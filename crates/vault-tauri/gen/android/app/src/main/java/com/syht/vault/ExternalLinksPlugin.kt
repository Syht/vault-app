package com.syht.vault

import android.app.Activity
import android.content.Intent
import android.net.Uri
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@InvokeArg
class OpenLinkArgs {
  lateinit var url: String
}

@TauriPlugin
class ExternalLinksPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun openLink(invoke: Invoke) {
    activity.runOnUiThread {
      try {
        val uri = Uri.parse(invoke.parseArgs(OpenLinkArgs::class.java).url)
        require(uri.scheme == "https")
        activity.startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
        invoke.resolve()
      } catch (_: Exception) {
        invoke.reject("Could not open the external source.")
      }
    }
  }
}
