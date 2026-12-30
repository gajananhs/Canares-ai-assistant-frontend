package com.canares.callmonitor

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import android.net.Uri
import android.os.Bundle
import android.telecom.TelecomManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The JavaScript side's only way in (see src/lib/callMonitor.ts): switch
 * reporting on with a device token, switch it off, and read back what the
 * background receiver has been doing. Everything that runs while the app is
 * closed lives in the Java classes beside this file.
 */
class CallMonitorModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private var tones: ToneGenerator? = null

  override fun definition() = ModuleDefinition {
    Name("CanaresCallMonitor")

    Function("configure") { reportUrl: String, deviceToken: String ->
      CallMonitorStore(context).configure(reportUrl, deviceToken)
    }

    Function("disable") {
      CallMonitorStore(context).disable(null)
    }

    // Places a call forwarding code. Uri.fromParts keeps "+", "*" and "#" exactly
    // as given, with no tel: link to encode or parse. Needs CALL_PHONE, which
    // JavaScript asks for first.
    Function("dialCode") { code: String ->
      val telecom = context.getSystemService(Context.TELECOM_SERVICE) as TelecomManager
      telecom.placeCall(Uri.fromParts("tel", code, null), Bundle())
    }

    // The keypad's tones, from the phone's own generator so they start at once.
    // 0-9 are the digits, 10 is "*" and 11 is "#", at the media volume.
    Function("playTone") { tone: Int ->
      if (tone in 0..11) {
        try {
          val generator = tones ?: ToneGenerator(AudioManager.STREAM_MUSIC, 80).also { tones = it }
          generator.startTone(tone, 100)
        } catch (e: RuntimeException) {
          // No tone generator to be had: the keypad still dials, silently.
        }
      }
      Unit
    }

    OnDestroy {
      tones?.release()
      tones = null
    }

    Function("getStatus") {
      CallMonitorStore(context).status()
    }
  }
}
