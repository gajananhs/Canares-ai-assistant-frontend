package com.canares.callmonitor;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.telephony.TelephonyManager;

/**
 * Wakes when a call on this phone starts or ends. When one ends it reports
 * what the call log says happened (missed, declined, answered, dialled), so
 * the backend can ring a missed caller back — see CallReporter.
 *
 * Does nothing at all unless cover has been switched on in the app, and never
 * listens to, records or interferes with the call itself.
 */
public final class PhoneStateReceiver extends BroadcastReceiver {
  /** The dialer writes the call log a moment after the call ends. */
  private static final int SETTLE_MS = 2000;
  /** A receiver has about ten seconds; with the wait above these keep the fast path to eight. */
  private static final int FAST_CONNECT_TIMEOUT_MS = 2500;
  private static final int FAST_READ_TIMEOUT_MS = 3500;

  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent == null || !TelephonyManager.ACTION_PHONE_STATE_CHANGED.equals(intent.getAction())) return;
    final Context app = context.getApplicationContext();
    CallMonitorStore store = new CallMonitorStore(app);
    if (!store.isEnabled()) return;

    String state = intent.getStringExtra(TelephonyManager.EXTRA_STATE);
    if (state == null) return;
    long now = System.currentTimeMillis();
    int action = CallSession.onState(store.inCall(), TelephonyManager.EXTRA_STATE_IDLE.equals(state));

    if (action == CallSession.BEGIN) {
      store.beginSession(now);
      return;
    }
    if (action != CallSession.END) return;

    final long since = CallSession.lookbackStart(store.sessionStartedAt(), now);
    store.endSession(now);

    // Try straight away, while Android is still holding the app awake for
    // this broadcast; hand over to the job if that does not get through.
    final PendingResult pending = goAsync();
    new Thread(new Runnable() {
      @Override
      public void run() {
        try {
          Thread.sleep(SETTLE_MS);
          int result = CallReporter.run(app, since, FAST_CONNECT_TIMEOUT_MS, FAST_READ_TIMEOUT_MS);
          if (result != CallReporter.DONE) {
            CallReportJobService.schedule(app, since, result == CallReporter.EMPTY ? SETTLE_MS : 0);
          }
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
          CallReportJobService.schedule(app, since, SETTLE_MS);
        } catch (RuntimeException e) {
          CallReportJobService.schedule(app, since, SETTLE_MS);
        } finally {
          pending.finish();
        }
      }
    }, "canares-call-report-fast").start();
  }
}
