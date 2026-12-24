package com.canares.callmonitor

import android.content.Context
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

  override fun definition() = ModuleDefinition {
    Name("CanaresCallMonitor")

    Function("configure") { reportUrl: String, deviceToken: String ->
      CallMonitorStore(context).configure(reportUrl, deviceToken)
    }

    Function("disable") {
      CallMonitorStore(context).disable(null)
    }

    Function("getStatus") {
      CallMonitorStore(context).status()
    }
  }
}
