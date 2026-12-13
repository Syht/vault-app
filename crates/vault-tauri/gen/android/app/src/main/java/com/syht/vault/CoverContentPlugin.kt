package com.syht.vault

import android.app.Activity
import android.content.ContentResolver
import android.net.Uri
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class StageCoverArgs {
  lateinit var uri: String
  var maximumBytes: Int = 0
}

@TauriPlugin
class CoverContentPlugin(private val activity: Activity) : Plugin(activity) {
  private val staging = File(activity.cacheDir, "vault-cover-input.tmp")

  init {
    staging.delete()
  }

  @Command
  fun stageCover(invoke: Invoke) {
    Thread {
      try {
        val args = invoke.parseArgs(StageCoverArgs::class.java)
        val uri = Uri.parse(args.uri)
        require(uri.scheme == ContentResolver.SCHEME_CONTENT)
        require(args.maximumBytes in 1 until Int.MAX_VALUE)
        val limit = args.maximumBytes + 1
        // The resolver's stream respects the provider's asset offset and declared length.
        val size = checkNotNull(activity.contentResolver.openInputStream(uri)).use { input ->
          staging.outputStream().use { output ->
            val buffer = ByteArray(8192)
            var transferred = 0
            while (transferred < limit) {
              val count = input.read(buffer, 0, minOf(buffer.size, limit - transferred))
              if (count < 0) break
              output.write(buffer, 0, count)
              transferred += count
            }
            transferred
          }
        }
        val result = JSObject()
        if (size > args.maximumBytes) {
          staging.delete()
        } else {
          result.put("path", staging.absolutePath)
        }
        invoke.resolve(result)
      } catch (_: Exception) {
        staging.delete()
        invoke.reject("Could not read the selected cover.")
      }
    }.start()
  }
}
