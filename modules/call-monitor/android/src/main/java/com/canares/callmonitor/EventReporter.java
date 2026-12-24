package com.canares.callmonitor;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

final class EventReporter {
  /** No HTTP status: the request never completed (no network, timeout, server asleep). */
  static final int NO_RESPONSE = -1;

  private EventReporter() {}

  static int post(String url, String deviceToken, String json, int connectTimeoutMs, int readTimeoutMs) {
    HttpURLConnection connection = null;
    try {
      connection = (HttpURLConnection) new URL(url).openConnection();
      connection.setRequestMethod("POST");
      connection.setConnectTimeout(connectTimeoutMs);
      connection.setReadTimeout(readTimeoutMs);
      connection.setDoOutput(true);
      connection.setRequestProperty("Content-Type", "application/json");
      connection.setRequestProperty("Accept", "application/json");
      connection.setRequestProperty("Authorization", "Bearer " + deviceToken);
      byte[] body = json.getBytes(StandardCharsets.UTF_8);
      connection.setFixedLengthStreamingMode(body.length);
      OutputStream out = connection.getOutputStream();
      try {
        out.write(body);
      } finally {
        out.close();
      }
      int status = connection.getResponseCode();
      drain(status >= 400 ? connection.getErrorStream() : connection.getInputStream());
      return status;
    } catch (IOException | RuntimeException e) {
      return NO_RESPONSE;
    } finally {
      if (connection != null) connection.disconnect();
    }
  }

  private static void drain(InputStream in) {
    if (in == null) return;
    try {
      byte[] buffer = new byte[1024];
      while (in.read(buffer) != -1) {
        // discarded: only the status matters here
      }
    } catch (IOException ignored) {
      // nothing to do
    } finally {
      try {
        in.close();
      } catch (IOException ignored) {
        // nothing to do
      }
    }
  }

  /** Whether a status means "this report will never be accepted, move on". */
  static boolean isPermanentRejection(int status) {
    return status >= 400 && status < 500 && status != 401 && status != 408 && status != 429;
  }
}
