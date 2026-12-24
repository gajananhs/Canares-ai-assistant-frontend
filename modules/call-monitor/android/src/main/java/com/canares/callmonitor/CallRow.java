package com.canares.callmonitor;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/** One row of the phone's call log, and how it is written for the backend. */
final class CallRow {
  // android.provider.CallLog.Calls.*_TYPE, spelled out so this class has no
  // Android dependency and can be exercised on a plain JVM.
  static final int TYPE_INCOMING = 1;
  static final int TYPE_OUTGOING = 2;
  static final int TYPE_MISSED = 3;
  static final int TYPE_REJECTED = 5;
  static final int TYPE_ANSWERED_EXTERNALLY = 7;

  final long id;
  final String number;
  final int type;
  final long date;

  CallRow(long id, String number, int type, long date) {
    this.id = id;
    this.number = number;
    this.type = type;
    this.date = date;
  }

  /** The backend's word for this row, or null for rows it has no use for (voicemail, blocked). */
  String eventType() {
    switch (type) {
      case TYPE_MISSED:
        return "missed";
      case TYPE_REJECTED:
        return "declined";
      case TYPE_INCOMING:
      case TYPE_ANSWERED_EXTERNALLY:
        return "answered";
      case TYPE_OUTGOING:
        return "outgoing";
      default:
        return null;
    }
  }

  /** Stable for this row, so a report retried after a dropped connection is recognised. */
  String eventId() {
    return "cl-" + id + "-" + date;
  }

  /** A withheld caller id reaches the call log as "", "-1", "-2" or "-3": sent as empty. */
  String dialableNumber() {
    if (number == null) return "";
    int digits = 0;
    for (int i = 0; i < number.length(); i++) {
      char c = number.charAt(i);
      if (c >= '0' && c <= '9') digits++;
    }
    return digits >= 3 ? number : "";
  }

  String toJson() {
    SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
    iso.setTimeZone(TimeZone.getTimeZone("UTC"));
    return "{\"eventId\":" + quote(eventId())
        + ",\"type\":" + quote(eventType())
        + ",\"phoneNumber\":" + quote(dialableNumber())
        + ",\"occurredAt\":" + quote(iso.format(new Date(date)))
        + "}";
  }

  static String quote(String value) {
    if (value == null) return "null";
    StringBuilder out = new StringBuilder(value.length() + 2).append('"');
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (c == '"' || c == '\\') out.append('\\').append(c);
      else if (c < 0x20) out.append(String.format(Locale.US, "\\u%04x", (int) c));
      else out.append(c);
    }
    return out.append('"').toString();
  }
}
