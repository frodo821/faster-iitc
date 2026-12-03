package org.exarhteam.iitc_mobile.channel

import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.exarhteam.iitc_mobile.Log
import java.io.IOException

/**
 * Downloads channel data (meta.json, core script, plugins) from a remote URL
 */
class ChannelDownloader {

    /**
     * Callback for download progress and completion
     */
    interface Callback {
        fun onProgress(current: Int, total: Int)
        fun onComplete()
        fun onError(message: String?)
    }

    private val client = OkHttpClient()

    /**
     * Download all channel data from baseUrl and save to storage
     * Must be called from a background thread
     *
     * @param channel   the channel to download
     * @param baseUrl   base URL (e.g. "https://iitc.app/build/release")
     * @param storage   storage to save downloaded data
     * @param callback  progress/completion callback (called on the calling thread)
     */
    fun download(channel: Channel, baseUrl: String, storage: ChannelStorage, callback: Callback) {
        try {
            // Step 1: Download meta.json and extract cache validator
            val metaResult = downloadWithHeaders("$baseUrl/meta.json")
            if (metaResult == null) {
                callback.onError("Failed to download meta.json")
                return
            }
            storage.saveMetaJson(channel, metaResult.body)
            if (metaResult.cacheValidator != null) {
                storage.setCacheValidator(channel, metaResult.cacheValidator)
            }

            val meta = ChannelMetaData.fromJson(metaResult.body)
            val plugins = meta.getAllPlugins()
            val total = plugins.size + 1 // +1 for core script
            var current = 0

            // Step 2: Download core script
            callback.onProgress(current, total)
            val coreScript = downloadString("$baseUrl/total-conversion-build.user.js")
            if (coreScript == null) {
                callback.onError("Failed to download IITC core script")
                return
            }
            storage.saveCoreScript(channel, coreScript)
            current++

            // Step 3: Download each plugin
            for (plugin in plugins) {
                callback.onProgress(current, total)
                val pluginScript = downloadString(baseUrl + "/plugins/" + plugin.filename)
                if (pluginScript != null) {
                    storage.savePlugin(channel, plugin.filename, pluginScript)
                } else {
                    Log.w("Failed to download plugin: " + plugin.filename)
                }
                current++
            }

            callback.onProgress(total, total)
            callback.onComplete()
        } catch (e: Exception) {
            Log.e("Channel download failed", e)
            callback.onError("Download failed: " + e.message)
        }
    }

    /**
     * Check if remote meta.json has been modified since last download
     * Uses ETag with priority, falls back to Last-Modified
     *
     * @return new cache validator value if changed, null if unchanged or on error
     */
    fun checkForUpdate(baseUrl: String, storedCacheValidator: String?): String? {
        try {
            val request = Request.Builder()
                .url("$baseUrl/meta.json")
                .head()
                .build()

            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return null

                // No cache headers available — treat as changed
                val validator = extractCacheValidator(response) ?: return ""
                if (validator != storedCacheValidator) {
                    return validator
                }
                return null
            }
        } catch (e: IOException) {
            Log.w("Failed to check for channel update: " + e.message)
            return null
        }
    }

    private class DownloadResult(val body: String, val cacheValidator: String?)

    /**
     * Download a URL and return body + cache validator headers
     */
    @Throws(IOException::class)
    private fun downloadWithHeaders(url: String): DownloadResult? {
        val request = Request.Builder()
            .url(url)
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                Log.d("Error downloading \"" + url + "\", code: " + response.code())
                return null
            }
            val body = response.body()
            if (body == null) {
                Log.d("Empty response from $url")
                return null
            }
            return DownloadResult(body.string(), extractCacheValidator(response))
        }
    }

    @Throws(IOException::class)
    private fun downloadString(url: String): String? {
        return downloadWithHeaders(url)?.body
    }

    private companion object {
        /**
         * Extract cache validator from response: ETag if available, otherwise Last-Modified
         */
        fun extractCacheValidator(response: Response): String? {
            return response.header("ETag") ?: response.header("Last-Modified")
        }
    }
}
