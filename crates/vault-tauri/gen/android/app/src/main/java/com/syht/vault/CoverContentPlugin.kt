package com.syht.vault

import android.app.Activity
import android.content.ContentResolver
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.security.MessageDigest

@InvokeArg
class StageCoverArgs {
  lateinit var uri: String
  var maximumBytes: Int = 0
}

@InvokeArg
class StageVaultArgs {
  lateinit var uri: String
  var maximumBytes: Long = 0
}

@InvokeArg
class WriteVaultArgs {
  lateinit var uri: String
  lateinit var path: String
}

@TauriPlugin
class CoverContentPlugin(private val activity: Activity) : Plugin(activity) {
  private val staging = File(activity.cacheDir, "vault-cover-input.tmp")

  init {
    staging.delete()
    activity.cacheDir.listFiles { _, name ->
      name.startsWith("vault-document-") && name.endsWith(".tmp")
    }?.forEach { it.delete() }
  }

  @Command
  fun stageVault(invoke: Invoke) {
    Thread {
      var file: File? = null
      try {
        val args = invoke.parseArgs(StageVaultArgs::class.java)
        val uri = Uri.parse(args.uri)
        require(uri.scheme == ContentResolver.SCHEME_CONTENT)
        require(args.maximumBytes in 1..5L * 1024 * 1024 * 1024)
        val target = File.createTempFile("vault-document-", ".tmp", activity.cacheDir)
        file = target
        checkNotNull(activity.contentResolver.openInputStream(uri)).use { input ->
          target.outputStream().use { output ->
            val buffer = ByteArray(64 * 1024)
            var transferred = 0L
            while (true) {
              val count = input.read(buffer)
              if (count < 0) break
              transferred += count
              require(transferred <= args.maximumBytes)
              output.write(buffer, 0, count)
            }
          }
        }
        val name = runCatching {
          activity.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor -> if (cursor.moveToFirst()) cursor.getString(0) else null }
        }.getOrNull()
        invoke.resolve(JSObject().apply {
          put("path", target.absolutePath)
          put("name", name)
        })
      } catch (_: Exception) {
        file?.delete()
        invoke.reject("Could not read the selected Vault document.")
      }
    }.start()
  }

  @Command
  fun writeVault(invoke: Invoke) {
    Thread {
      var selected: Uri? = null
      try {
        val args = invoke.parseArgs(WriteVaultArgs::class.java)
        val uri = Uri.parse(args.uri)
        require(uri.scheme == ContentResolver.SCHEME_CONTENT)
        selected = uri
        val source = File(args.path)
        val expected = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(64 * 1024)
        val resolver = activity.contentResolver
        checkNotNull(resolver.openOutputStream(uri, "wt")).use { output ->
          source.inputStream().use { input ->
            while (true) {
              val count = input.read(buffer)
              if (count < 0) break
              output.write(buffer, 0, count)
              expected.update(buffer, 0, count)
            }
          }
        }
        val actual = MessageDigest.getInstance("SHA-256")
        var remaining = source.length()
        checkNotNull(resolver.openInputStream(uri)).use { input ->
          while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            remaining -= count
            require(remaining >= 0)
            actual.update(buffer, 0, count)
          }
        }
        require(remaining == 0L && actual.digest().contentEquals(expected.digest()))
        invoke.resolve(JSObject())
      } catch (_: Exception) {
        selected?.let { uri ->
          runCatching { DocumentsContract.deleteDocument(activity.contentResolver, uri) }
        }
        invoke.reject("Could not verify the exported Vault document.")
      }
    }.start()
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
