package org.exarhteam.iitc_mobile.channel

import android.content.Context
import android.content.SharedPreferences
import org.exarhteam.iitc_mobile.Log
import org.json.JSONException
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException

/**
 * Manages file I/O for cached channel data
 * Scripts are stored in internal app storage: files/channel/{channel_name}/
 */
class ChannelStorage(private val context: Context) {

    private val prefs: SharedPreferences = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)

    /**
     * Get the root directory for a channel's cached data
     */
    fun getChannelDir(channel: Channel): File {
        return File(context.filesDir, CHANNEL_DIR + "/" + channel.key)
    }

    /**
     * Save raw meta.json content for a channel
     */
    @Throws(IOException::class)
    fun saveMetaJson(channel: Channel, rawJson: String) {
        writeFile(File(getChannelDir(channel), META_JSON), rawJson)
    }

    /**
     * Load and parse meta.json for a channel, or null if not cached
     */
    fun loadMetaJson(channel: Channel): ChannelMetaData? {
        val json = readFile(File(getChannelDir(channel), META_JSON)) ?: return null
        return try {
            ChannelMetaData.fromJson(json)
        } catch (e: JSONException) {
            Log.e("Failed to parse cached meta.json for channel " + channel.key, e)
            null
        }
    }

    /**
     * Save the IITC core script for a channel
     */
    @Throws(IOException::class)
    fun saveCoreScript(channel: Channel, content: String) {
        writeFile(File(getChannelDir(channel), CORE_SCRIPT), content)
    }

    /**
     * Load the IITC core script for a channel, or null if not cached
     */
    fun loadCoreScript(channel: Channel): String? {
        return readFile(File(getChannelDir(channel), CORE_SCRIPT))
    }

    /**
     * Save a plugin script for a channel
     */
    @Throws(IOException::class)
    fun savePlugin(channel: Channel, filename: String, content: String) {
        val pluginsDir = File(getChannelDir(channel), PLUGINS_DIR)
        writeFile(File(pluginsDir, filename), content)
    }

    /**
     * Load a plugin script for a channel, or null if not cached
     */
    fun loadPlugin(channel: Channel, filename: String): String? {
        val pluginsDir = File(getChannelDir(channel), PLUGINS_DIR)
        return readFile(File(pluginsDir, filename))
    }

    /**
     * Check if a channel has cached core script (minimum requirement to be "ready")
     */
    fun isChannelReady(channel: Channel): Boolean {
        val coreFile = File(getChannelDir(channel), CORE_SCRIPT)
        return coreFile.exists() && coreFile.length() > 0
    }

    /**
     * Get stored cache validator (ETag or Last-Modified) for a channel
     */
    fun getCacheValidator(channel: Channel): String? {
        return prefs.getString(PREF_CACHE_VALIDATOR_PREFIX + channel.key, null)
    }

    /**
     * Store cache validator (ETag or Last-Modified) for a channel
     */
    fun setCacheValidator(channel: Channel, validator: String?) {
        prefs.edit().putString(PREF_CACHE_VALIDATOR_PREFIX + channel.key, validator).apply()
    }

    /**
     * Delete all cached data for a channel
     */
    fun clearChannel(channel: Channel) {
        deleteRecursive(getChannelDir(channel))
        prefs.edit().remove(PREF_CACHE_VALIDATOR_PREFIX + channel.key).apply()
    }

    @Throws(IOException::class)
    private fun writeFile(file: File, content: String) {
        val parent = file.parentFile
        if (parent != null && !parent.exists() && !parent.mkdirs()) {
            throw IOException("Failed to create directory: " + parent.absolutePath)
        }
        FileOutputStream(file).use { fos -> fos.write(content.toByteArray(Charsets.UTF_8)) }
    }

    private fun readFile(file: File): String? {
        if (!file.exists()) return null
        return try {
            FileInputStream(file).use { fis ->
                val bos = ByteArrayOutputStream()
                val buf = ByteArray(4096)
                var len: Int
                while (fis.read(buf).also { len = it } != -1) {
                    bos.write(buf, 0, len)
                }
                bos.toString("UTF-8")
            }
        } catch (e: IOException) {
            Log.e("Failed to read file: " + file.absolutePath, e)
            null
        }
    }

    private fun deleteRecursive(file: File) {
        if (file.isDirectory) {
            file.listFiles()?.forEach { deleteRecursive(it) }
        }
        if (!file.delete()) {
            Log.w("Failed to delete: " + file.absolutePath)
        }
    }

    private companion object {
        const val CHANNEL_DIR = "channel"
        const val META_JSON = "meta.json"
        const val CORE_SCRIPT = "total-conversion-build.user.js"
        const val PLUGINS_DIR = "plugins"
        const val PREF_NAME = "channel_storage"
        const val PREF_CACHE_VALIDATOR_PREFIX = "cache_validator_"
    }
}
