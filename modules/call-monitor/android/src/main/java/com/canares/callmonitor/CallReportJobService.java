package com.canares.callmonitor;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.PersistableBundle;

/**
 * The slow path: used when the report could not be sent in the few seconds a
 * broadcast receiver is allowed (no network just then, or the server waking
 * from sleep). Android runs it once there is a connection and retries it with
 * its own backoff.
 */
public final class CallReportJobService extends JobService {
  private static final String EXTRA_SINCE = "since";
  private static final String EXTRA_SETTLE_MS = "settleMs";
  private static final int CONNECT_TIMEOUT_MS = 20000;
  /** Long on purpose: a sleeping free-tier server can take most of a minute to answer. */
  private static final int READ_TIMEOUT_MS = 75000;

  static void schedule(Context context, long sinceMillis, int settleMs) {
    Context app = context.getApplicationContext();
    JobScheduler scheduler = (JobScheduler) app.getSystemService(Context.JOB_SCHEDULER_SERVICE);
    if (scheduler == null) return;

    PersistableBundle extras = new PersistableBundle();
    extras.putLong(EXTRA_SINCE, sinceMillis);
    extras.putInt(EXTRA_SETTLE_MS, settleMs);
    int jobId = new CallMonitorStore(app).nextJobId();
    ComponentName service = new ComponentName(app, CallReportJobService.class);

    // Expedited where Android has it (12+): runs at once even for an app the
    // phone considers rarely used. It draws on a quota, so if Android refuses
    // it the same job is queued the ordinary way instead.
    if (Build.VERSION.SDK_INT >= 31) {
      try {
        JobInfo expedited = new JobInfo.Builder(jobId, service)
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setExtras(extras)
            .setExpedited(true)
            .build();
        if (scheduler.schedule(expedited) == JobScheduler.RESULT_SUCCESS) return;
      } catch (RuntimeException ignored) {
        // fall through to an ordinary job
      }
    }
    try {
      scheduler.schedule(new JobInfo.Builder(jobId, service)
          .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
          .setExtras(extras)
          .build());
    } catch (RuntimeException ignored) {
      // Nothing more can be done from here; the next call will try again.
    }
  }

  @Override
  public boolean onStartJob(final JobParameters params) {
    final Context app = getApplicationContext();
    final long since = params.getExtras().getLong(EXTRA_SINCE, System.currentTimeMillis() - 10L * 60L * 1000L);
    final int settleMs = params.getExtras().getInt(EXTRA_SETTLE_MS, 0);
    new Thread(new Runnable() {
      @Override
      public void run() {
        if (settleMs > 0) {
          try {
            Thread.sleep(settleMs);
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
          }
        }
        int result = CallReporter.run(app, since, CONNECT_TIMEOUT_MS, READ_TIMEOUT_MS);
        // EMPTY a second time means the call never reached the log; give up on it.
        jobFinished(params, result == CallReporter.RETRY);
      }
    }, "canares-call-report").start();
    return true;
  }

  @Override
  public boolean onStopJob(JobParameters params) {
    // Stopped by Android before it finished (network lost): ask for another go.
    return true;
  }
}
