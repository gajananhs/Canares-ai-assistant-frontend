package com.canares.callmonitor;

import android.content.Context;

import java.util.List;

/** Reads what the call log says happened and sends it. Shared by the fast path and the job. */
final class CallReporter {
  /** Nothing left to do. */
  static final int DONE = 0;
  /** The server could not be reached; try again later. */
  static final int RETRY = 1;
  /** The dialer has not written the call to the log yet; look again shortly. */
  static final int EMPTY = 2;

  private static final Object LOCK = new Object();
  /** Margin for a dialer stamping the call a moment before the broadcast said it began. */
  private static final long CLOCK_MARGIN_MS = 5000L;

  private CallReporter() {}

  static int run(Context context, long sinceMillis, int connectTimeoutMs, int readTimeoutMs) {
    // The fast path and the job can overlap; one report per call-log row.
    synchronized (LOCK) {
      CallMonitorStore store = new CallMonitorStore(context);
      if (!store.isEnabled()) return DONE;

      List<CallRow> rows =
          CallLogReader.readSince(context, sinceMillis - CLOCK_MARGIN_MS, store.lastReportedCallLogId());
      if (rows == null) {
        store.recordResult("no_call_log_permission");
        return DONE;
      }
      if (rows.isEmpty()) return EMPTY;

      for (CallRow row : rows) {
        String type = row.eventType();
        if (type == null) {
          store.setLastReportedCallLogId(row.id);
          continue;
        }
        int status = EventReporter.post(
            store.getReportUrl(), store.getDeviceToken(), row.toJson(), connectTimeoutMs, readTimeoutMs);
        if (status >= 200 && status < 300) {
          store.setLastReportedCallLogId(row.id);
          store.recordResult("sent:" + type);
        } else if (status == 401) {
          // The account signed this phone out (or set another one up).
          store.disable("signed_out");
          return DONE;
        } else if (EventReporter.isPermanentRejection(status)) {
          store.setLastReportedCallLogId(row.id);
          store.recordResult("rejected:" + status);
        } else {
          store.recordResult(status == EventReporter.NO_RESPONSE ? "waiting_for_network" : "server_error:" + status);
          return RETRY;
        }
      }
      return DONE;
    }
  }
}
