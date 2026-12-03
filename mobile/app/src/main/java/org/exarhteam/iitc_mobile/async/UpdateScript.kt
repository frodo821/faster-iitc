package org.exarhteam.iitc_mobile.async

import android.content.Context
import android.net.Uri
import android.os.AsyncTask
import androidx.documentfile.provider.DocumentFile
import okhttp3.OkHttpClient
import okhttp3.Request
import org.exarhteam.iitc_mobile.IITC_FileManager
import org.exarhteam.iitc_mobile.Log
import org.exarhteam.iitc_mobile.prefs.PluginInfo
import java.io.IOException
import java.net.MalformedURLException
import java.net.URL

/**
 * AsyncTask for updating user plugins from remote sources.
 */
@Suppress("DEPRECATION")
class UpdateScript(
    private val mContext: Context?,
    private val mCallback: ScriptUpdatedFinishedCallback,
    private val mForceSecureUpdates: Boolean
) : AsyncTask<String, Void, Boolean>() {

    fun interface ScriptUpdatedFinishedCallback {
        fun scriptUpdateFinished(scriptName: String?, updated: Boolean?)
    }

    private var mScriptName: String? = null

    private val mClient = OkHttpClient()

    @Deprecated("Deprecated in Java")
    override fun doInBackground(vararg params: String): Boolean {
        try {
            val pluginUriString = params[0]

            if (mContext == null) {
                Log.e("UpdateScript requires context for SAF mode")
                return false
            }

            // Parse plugin URI and get DocumentFile
            val file = DocumentFile.fromSingleUri(mContext, Uri.parse(pluginUriString))
            if (file == null || !file.exists()) {
                Log.e("Plugin file not found: $pluginUriString")
                return false
            }

            // Read current plugin content
            val stream = mContext.contentResolver.openInputStream(file.uri)
            val script: String? = IITC_FileManager.readStream(stream)
            val mScriptInfo: PluginInfo = IITC_FileManager.getScriptInfo(script)

            mScriptName = mScriptInfo.name
            var updateURL: String? = mScriptInfo.updateURL
            var downloadURL: String? = mScriptInfo.downloadURL

            if (updateURL == null) updateURL = downloadURL
            if (updateURL == null) return false
            if (!isUpdateAllowed(updateURL)) return false

            // Download update metadata
            val updateMetaScript = downloadFile(updateURL) ?: return false
            val updateInfo: PluginInfo = IITC_FileManager.getScriptInfo(updateMetaScript)

            val remoteVersion: String? = updateInfo.version
            val localVersion: String? = mScriptInfo.version

            // Compare versions
            if (localVersion!!.compareTo(remoteVersion!!) >= 0) return false

            Log.d("Plugin $pluginUriString outdated\n$localVersion vs $remoteVersion")

            val updatedScript: String
            if (updateURL == downloadURL) {
                updatedScript = updateMetaScript
            } else {
                val updateDownloadURL: String? = updateInfo.downloadURL
                if (updateDownloadURL != null) {
                    downloadURL = updateDownloadURL
                }

                // Java's new URL(null) threw MalformedURLException here, caught below as an IOException
                if (!isUpdateAllowed(downloadURL)) return false
                updatedScript = downloadFile(downloadURL!!) ?: return false
            }

            Log.d("Updating plugin file...")

            // Write updated script
            mContext.contentResolver.openOutputStream(file.uri, "wt").use { out ->
                out!!.write(updatedScript.toByteArray())
            }

            Log.d("Plugin update complete")

            return true
        } catch (e: IOException) {
            Log.e("Failed to update plugin", e)
            return false
        }
    }

    @Throws(MalformedURLException::class)
    private fun isUpdateAllowed(url: String?): Boolean {
        if (URL(url).protocol == "https") return true

        return !mForceSecureUpdates
    }

    @Throws(IOException::class)
    private fun downloadFile(url: String): String? {
        val response = mClient.newCall(
            Request.Builder()
                .url(url)
                .get()
                .build()
        ).execute()
        val code = response.code()
        if (code != 200) {
            Log.d("Error when request \"$url\", code: $code")
            return null
        }
        val body = response.body()
        if (body == null) {
            Log.d("Empty response from $url")
            return null
        }
        return body.string()
    }

    @Deprecated("Deprecated in Java")
    override fun onPostExecute(updated: Boolean) {
        mCallback.scriptUpdateFinished(mScriptName, updated)
    }
}
