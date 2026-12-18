package com.syht.vault

import android.app.Activity
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.io.FileNotFoundException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

@InvokeArg
class ProviderCredentialArgs {
  lateinit var provider: String
  var secret: String? = null
}

@TauriPlugin
class ProviderCredentialsPlugin(private val activity: Activity) : Plugin(activity) {
  private val alias = "vault-external-provider-credentials"
  private val lock = Any()

  @Command
  fun readCredential(invoke: Invoke) = perform(invoke) { args, file ->
    val result = JSObject()
    val stored = try {
      file.readFully()
    } catch (error: FileNotFoundException) {
      if (file.baseFile.exists() || backupFile(file).exists()) throw error
      null
    }
    if (stored != null) {
      require(stored.size in 29..1052)
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.DECRYPT_MODE, key(false), GCMParameterSpec(128, stored, 0, 12))
      cipher.updateAAD(args.provider.toByteArray(Charsets.UTF_8))
      result.put("secret", cipher.doFinal(stored, 12, stored.size - 12).toString(Charsets.UTF_8))
    }
    result
  }

  @Command
  fun saveCredential(invoke: Invoke) = perform(invoke) { args, file ->
    val secret = requireNotNull(args.secret)
    require(secret.length in 1..1024 && secret.all { it in '!'..'~' })
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key(true))
    require(cipher.iv.size == 12)
    cipher.updateAAD(args.provider.toByteArray(Charsets.UTF_8))
    val encrypted = cipher.iv + cipher.doFinal(secret.toByteArray(Charsets.UTF_8))
    val stream = file.startWrite()
    try {
      stream.write(encrypted)
      stream.fd.sync()
      file.finishWrite(stream)
    } catch (error: Exception) {
      file.failWrite(stream)
      throw error
    }
    check(file.readFully().contentEquals(encrypted))
    JSObject()
  }

  @Command
  fun removeCredential(invoke: Invoke) = perform(invoke) { _, file ->
    file.delete()
    check(!file.baseFile.exists() && !backupFile(file).exists())
    JSObject()
  }

  private fun backupFile(file: AtomicFile) = File(file.baseFile.path + ".bak")

  private fun perform(invoke: Invoke, action: (ProviderCredentialArgs, AtomicFile) -> JSObject) {
    synchronized(lock) {
      try {
        val args = invoke.parseArgs(ProviderCredentialArgs::class.java)
        require(args.provider in setOf("tmdb", "my_anime_list", "metron"))
        val file = AtomicFile(File(activity.noBackupFilesDir, "credential-${args.provider}"))
        invoke.resolve(action(args, file))
      } catch (_: Exception) {
        invoke.reject("The provider credential store is unavailable.")
      }
    }
  }

  private fun key(create: Boolean): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(alias, null) as? SecretKey)?.let { return it }
    require(create)
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    generator.init(
      KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .build()
    )
    return generator.generateKey()
  }
}
