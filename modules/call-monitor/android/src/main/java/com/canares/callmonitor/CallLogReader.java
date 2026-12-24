package com.canares.callmonitor;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.provider.CallLog;

import java.util.ArrayList;
import java.util.List;

final class CallLogReader {
  private CallLogReader() {}

  /**
   * Call-log rows newer than both `sinceMillis` and `afterId`, oldest first.
   * Returns null when the call-log permission is missing or the read fails —
   * distinct from an empty list, which means "nothing written yet".
   */
  static List<CallRow> readSince(Context context, long sinceMillis, long afterId) {
    if (context.checkSelfPermission(Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) {
      return null;
    }
    List<CallRow> rows = new ArrayList<>();
    Cursor cursor = null;
    try {
      cursor = context.getContentResolver().query(
          CallLog.Calls.CONTENT_URI,
          new String[] {CallLog.Calls._ID, CallLog.Calls.NUMBER, CallLog.Calls.TYPE, CallLog.Calls.DATE},
          CallLog.Calls.DATE + " >= ? AND " + CallLog.Calls._ID + " > ?",
          new String[] {String.valueOf(sinceMillis), String.valueOf(afterId)},
          CallLog.Calls.DATE + " ASC");
      if (cursor == null) return null;
      while (cursor.moveToNext()) {
        rows.add(new CallRow(cursor.getLong(0), cursor.getString(1), cursor.getInt(2), cursor.getLong(3)));
      }
      return rows;
    } catch (RuntimeException e) {
      // SecurityException if the permission was revoked mid-read; anything
      // else an OEM's call-log provider chooses to throw.
      return null;
    } finally {
      if (cursor != null) cursor.close();
    }
  }
}
