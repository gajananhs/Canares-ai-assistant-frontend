package com.canares.callmonitor;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.PowerManager;

import java.util.HashMap;
import java.util.Map;

/**
 * Everything the background receiver needs, kept where it can be read with no
 * JavaScript running: whether cover is on, where to report, and the device
 * token to report with. The token can do one thing only (report a call event
 * for this account), which is why it is safe to keep in app-private
 * preferences rather than behind the JS side's secure store.
 */
final class CallMonitorStore {
  private static final String PREFS = "canares_call_monitor";
  private static final String KEY_ENABLED = "enabled";
  private static final String KEY_REPORT_URL = "reportUrl";
  private static final String KEY_DEVICE_TOKEN = "deviceToken";
  private static final String KEY_IN_CALL = "inCall";
  private static final String KEY_SESSION_STARTED_AT = "sessionStartedAt";
  private static final String KEY_LAST_CALL_LOG_ID = "lastCallLogId";
  private static final String KEY_JOB_SEQ = "jobSeq";
  private static final String KEY_LAST_RESULT = "lastResult";
  private static final String KEY_LAST_RESULT_AT = "lastResultAt";
  private static final String KEY_LAST_CALL_AT = "lastCallAt";

  /** Far above the small ids other schedulers in the app count up from. */
  private static final int JOB_ID_BASE = 0x43414C00;
  private static final int JOB_ID_SLOTS = 64;

  private final Context context;
  private final SharedPreferences prefs;

  CallMonitorStore(Context context) {
    this.context = context.getApplicationContext();
    this.prefs = this.context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
  }

  boolean isEnabled() {
    return prefs.getBoolean(KEY_ENABLED, false) && getDeviceToken() != null && getReportUrl() != null;
  }

  String getReportUrl() {
    return prefs.getString(KEY_REPORT_URL, null);
  }

  String getDeviceToken() {
    return prefs.getString(KEY_DEVICE_TOKEN, null);
  }

  void configure(String reportUrl, String deviceToken) {
    prefs.edit()
        .putBoolean(KEY_ENABLED, true)
        .putString(KEY_REPORT_URL, reportUrl)
        .putString(KEY_DEVICE_TOKEN, deviceToken)
        .putBoolean(KEY_IN_CALL, false)
        .remove(KEY_LAST_RESULT)
        .remove(KEY_LAST_RESULT_AT)
        .apply();
  }

  /** Stops reporting and forgets the token. `result` says why, for the settings screen. */
  void disable(String result) {
    SharedPreferences.Editor editor = prefs.edit()
        .putBoolean(KEY_ENABLED, false)
        .remove(KEY_DEVICE_TOKEN)
        .putBoolean(KEY_IN_CALL, false);
    if (result != null) {
      editor.putString(KEY_LAST_RESULT, result).putLong(KEY_LAST_RESULT_AT, System.currentTimeMillis());
    }
    editor.apply();
  }

  boolean inCall() {
    return prefs.getBoolean(KEY_IN_CALL, false);
  }

  long sessionStartedAt() {
    return prefs.getLong(KEY_SESSION_STARTED_AT, 0L);
  }

  void beginSession(long now) {
    prefs.edit().putBoolean(KEY_IN_CALL, true).putLong(KEY_SESSION_STARTED_AT, now).apply();
  }

  void endSession(long now) {
    prefs.edit().putBoolean(KEY_IN_CALL, false).putLong(KEY_LAST_CALL_AT, now).apply();
  }

  long lastReportedCallLogId() {
    return prefs.getLong(KEY_LAST_CALL_LOG_ID, 0L);
  }

  void setLastReportedCallLogId(long id) {
    if (id > lastReportedCallLogId()) prefs.edit().putLong(KEY_LAST_CALL_LOG_ID, id).apply();
  }

  int nextJobId() {
    int seq = (prefs.getInt(KEY_JOB_SEQ, 0) + 1) % JOB_ID_SLOTS;
    prefs.edit().putInt(KEY_JOB_SEQ, seq).apply();
    return JOB_ID_BASE + seq;
  }

  void recordResult(String result) {
    prefs.edit().putString(KEY_LAST_RESULT, result).putLong(KEY_LAST_RESULT_AT, System.currentTimeMillis()).apply();
  }

  boolean hasPermission(String permission) {
    return context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
  }

  boolean isBatteryUnrestricted() {
    PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
    return power != null && power.isIgnoringBatteryOptimizations(context.getPackageName());
  }

  /** What the settings screen shows. Times are epoch milliseconds, 0 for "never". */
  Map<String, Object> status() {
    Map<String, Object> out = new HashMap<>();
    out.put("enabled", isEnabled());
    out.put("phoneStatePermission", hasPermission(Manifest.permission.READ_PHONE_STATE));
    out.put("callLogPermission", hasPermission(Manifest.permission.READ_CALL_LOG));
    out.put("batteryUnrestricted", isBatteryUnrestricted());
    out.put("lastCallAt", (double) prefs.getLong(KEY_LAST_CALL_AT, 0L));
    out.put("lastResult", prefs.getString(KEY_LAST_RESULT, null));
    out.put("lastResultAt", (double) prefs.getLong(KEY_LAST_RESULT_AT, 0L));
    return out;
  }
}
