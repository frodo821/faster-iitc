package org.exarhteam.iitc_mobile

import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.SharedPreferences
import android.content.res.AssetManager
import android.net.Uri
import android.preference.PreferenceManager
import android.text.Html
import android.util.Base64
import android.util.Base64OutputStream
import android.webkit.WebResourceResponse
import android.widget.Toast
import org.exarhteam.iitc_mobile.IITC_Mobile.ResponseHandler
import org.exarhteam.iitc_mobile.async.UpdateScript
import org.exarhteam.iitc_mobile.channel.ChannelManager
import org.exarhteam.iitc_mobile.prefs.PluginInfo
import org.exarhteam.iitc_mobile.prefs.PluginPreferenceActivity
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.net.URL
import java.net.URLEncoder
import java.nio.charset.Charset

// Strings and the served bytes use the platform default charset, as the Java version did (UTF-8 on Android).
class IITC_FileManager(private val mActivity: Activity) {

    // update interval is 2 days by default
    private var mUpdateInterval: Long = (1000 * 60 * 60 * 24 * 7).toLong()

    @Suppress("DEPRECATION")
    private val mPrefs: SharedPreferences = PreferenceManager.getDefaultSharedPreferences(mActivity)
    private val mAssetManager: AssetManager = mActivity.assets
    val storageManager: IITC_StorageManager = IITC_StorageManager(mActivity)
    private val mPluginManager: IITC_PluginManager = IITC_PluginManager.getInstance()
    private var mChannelManager: ChannelManager? = null

    fun setChannelManager(channelManager: ChannelManager?) {
        mChannelManager = channelManager
    }

    @Throws(IOException::class)
    fun getAssetFile(filename: String): InputStream? {
        if (mPrefs.getBoolean("pref_dev_checkbox", false)) {
            val devFolder = storageManager.getDevFolder()
            if (devFolder != null) {
                val file = devFolder.findFile(filename)
                if (file != null && file.exists()) {
                    try {
                        return storageManager.openPluginInputStream(file)
                    } catch (e: IOException) {
                        showDevFileNotFoundError(filename)
                        Log.w(e)
                    }
                } else {
                    showDevFileNotFoundError(filename)
                }
            }
        }

        // Try channel cache for core script when a remote channel is active
        val channelManager = mChannelManager
        if (channelManager != null &&
            channelManager.currentChannel.isRemote &&
            channelManager.isChannelReady()
        ) {
            val content = channelManager.readCore()
            if (content != null) {
                return ByteArrayInputStream(content.toByteArray(Charset.defaultCharset()))
            }
        }

        // Fall back to asset folder
        return mAssetManager.open(filename)
    }

    private fun showDevFileNotFoundError(filename: String) {
        mActivity.runOnUiThread {
            Toast.makeText(
                mActivity,
                "File " + filename + " not found in dev folder. " +
                    "Disable developer mode or add iitc files to the dev folder.",
                Toast.LENGTH_SHORT
            ).show()
        }
    }

    private fun getFileRequest(uri: Uri): WebResourceResponse = FileRequest(uri)

    private fun getScript(uri: Uri): WebResourceResponse {
        val stream = try {
            getAssetFile(uri.path!!.substring(1))
        } catch (e: IOException) {
            Log.w(e)
            return EMPTY
        }

        val data = prepareUserScript(stream)

        return WebResourceResponse("application/javascript", "UTF-8", data)
    }

    private fun getPlugin(filename: String): WebResourceResponse {
        if (!mPrefs.getBoolean(filename, false)) {
            Log.e("Attempted to inject plugin that is not enabled: $filename")
            return EMPTY
        }

        val plugin = mPluginManager.getPlugin(filename)
        if (plugin == null) {
            Log.e("Plugin not found: $filename")
            return EMPTY
        }

        try {
            val content = mPluginManager.readPluginContent(plugin, storageManager, mAssetManager)
            if (content.isEmpty()) {
                Log.e("Plugin content is empty: $filename")
                return EMPTY
            }

            val data = prepareUserScript(ByteArrayInputStream(content.toByteArray(Charset.defaultCharset())))
            return WebResourceResponse("application/javascript", "UTF-8", data)
        } catch (e: Exception) {
            Log.w("Could not load plugin: $filename", e)
            // Disable the plugin if it fails to load
            mPrefs.edit().remove(filename).apply()
            return EMPTY
        }
    }

    private fun getScriptInfo(stream: InputStream?): PluginInfo = getScriptInfo(readStream(stream))

    private fun prepareUserScript(stream: InputStream?): InputStream {
        var content = readStream(stream)
        val info = getScriptInfo(content)

        val jObject = JSONObject(info)
        val gmInfo = "var GM_info={\"script\":$jObject};\n"

        content = content.replace(WRAPPER_OLD, WRAPPER_NEW)

        return ByteArrayInputStream((gmInfo + content).toByteArray(Charset.defaultCharset()))
    }

    val fileRequestPrefix: String
        get() = "//file-request$DOMAIN/"

    @get:JvmName("getIITCVersion")
    @get:Throws(IOException::class)
    val iitcVersion: String?
        get() {
            val stream = getAssetFile("total-conversion-build.user.js")
            return getScriptInfo(stream).version
        }

    fun getResponse(uri: Uri): WebResourceResponse {
        var host = uri.host!!
        if (!host.endsWith(DOMAIN)) return EMPTY

        host = host.substring(0, host.length - DOMAIN.length)

        if ("script" == host) return getScript(uri)

        if ("plugin" == host) {
            var path = uri.path
            if (path == null) {
                @Suppress("DEPRECATION")
                Log.e("IITC_FileManager", "Plugin path is null for URI: $uri")
                return EMPTY
            }

            if (path.startsWith("/")) {
                path = path.substring(1)
            }

            return getPlugin(path)
        }

        if ("file-request" == host) return getFileRequest(uri)

        Log.e("could not generate response for url: $uri")
        return EMPTY
    }

    fun installPlugin(uri: Uri?, invalidateHeaders: Boolean) {
        if (uri == null) return

        if (!storageManager.hasPluginsFolderAccess()) {
            // Request folder access and remember the pending installation
            mActivity.runOnUiThread {
                AlertDialog.Builder(mActivity)
                    .setTitle(R.string.plugins_folder_access_title)
                    .setMessage(R.string.plugins_folder_access_message)
                    .setPositiveButton(android.R.string.ok) { _, _ ->
                        storageManager.requestFolderAccess(mActivity)
                        // Save pending installation URI
                        mPrefs.edit().putString("pending_plugin_install", uri.toString()).apply()
                    }
                    .setNegativeButton(android.R.string.cancel, null)
                    .show()
            }
            return
        }

        val text = String.format(mActivity.getString(R.string.install_dialog_msg), uri)

        @Suppress("DEPRECATION")
        val message = Html.fromHtml(text)

        // create alert dialog
        AlertDialog.Builder(mActivity)
            .setTitle(mActivity.getString(R.string.install_dialog_top))
            .setMessage(message)
            .setCancelable(true)
            .setPositiveButton(android.R.string.ok) { _, _ -> copyPlugin(uri, invalidateHeaders) }
            .setNegativeButton(android.R.string.cancel) { dialog, _ -> dialog.cancel() }
            .create()
            .show()
    }

    private fun copyPlugin(uri: Uri, invalidateHeaders: Boolean) {
        val thread = Thread {
            var success = false
            try {
                val url = uri.toString()
                val input: InputStream?
                val fileName: String?
                val uriScheme = uri.scheme
                if (uriScheme != null && uriScheme.contains("http")) {
                    val conn = URL(url).openConnection()
                    input = conn.getInputStream()
                    fileName = uri.lastPathSegment
                } else {
                    // we need 2 streams since an inputStream is useless after read once
                    // we read it twice because we first need the script ID for the fileName and
                    // afterwards reading it again while copying
                    input = mActivity.contentResolver.openInputStream(uri)
                    val isCopy = mActivity.contentResolver.openInputStream(uri)
                    fileName = getScriptInfo(isCopy).id + ".user.js"
                }

                val pluginFile = storageManager.createPluginFile(fileName!!)
                if (pluginFile != null) {
                    val os = storageManager.openPluginOutputStream(pluginFile)
                    copyStream(input, os, true)
                } else {
                    throw IOException("Failed to create plugin file")
                }

                success = true
                mActivity.runOnUiThread {
                    Toast.makeText(mActivity, R.string.plugin_install_successful, Toast.LENGTH_SHORT).show()
                }
            } catch (e: IOException) {
                onCopyPluginFailed(e)
            } catch (e: SecurityException) {
                onCopyPluginFailed(e)
            }
            if (success && invalidateHeaders && mActivity is PluginPreferenceActivity) {
                @Suppress("DEPRECATION")
                mActivity.runOnUiThread { mActivity.invalidateHeaders() }
            }
        }
        thread.start()
    }

    private fun onCopyPluginFailed(e: Exception) {
        Log.w(e)
        mActivity.runOnUiThread {
            Toast.makeText(mActivity, R.string.plugin_install_failed, Toast.LENGTH_SHORT).show()
        }
    }

    fun updatePlugins(force: Boolean) {
        // do nothing if updates are disabled
        if (mUpdateInterval == 0L && !force) return
        // check last script update
        val lastUpdated = mPrefs.getLong("pref_last_plugin_update", 0)
        val now = System.currentTimeMillis()

        // return if no update wanted
        if (now - lastUpdated < mUpdateInterval && !force) return

        // Get enabled plugins and update them
        val forceSecureUpdates = mPrefs.getBoolean("pref_secure_updates", true)

        for (plugin in mPluginManager.getEnabledPlugins(mPrefs)) {
            if (plugin.isUser) {
                // Only update user plugins (asset plugins can't be updated)
                val pluginUri = plugin.file!!.uri.toString()
                @Suppress("DEPRECATION")
                UpdateScript(mActivity, ScriptUpdatedCallback(), forceSecureUpdates).execute(pluginUri)
            }
        }

        mPrefs.edit()
            .putLong("pref_last_plugin_update", now)
            .commit()
    }

    private inner class ScriptUpdatedCallback : UpdateScript.ScriptUpdatedFinishedCallback {
        override fun scriptUpdateFinished(scriptName: String?, updated: Boolean?) {
            if (!updated!!) {
                return
            }
            AlertDialog.Builder(mActivity)
                .setTitle(mActivity.getString(R.string.plugin_updated))
                .setMessage(scriptName)
                .setCancelable(true)
                .setPositiveButton(android.R.string.ok) { dialog, _ -> dialog.cancel() }
                .setNegativeButton(mActivity.getString(R.string.menu_reload)) { dialog, _ ->
                    dialog.cancel()
                    (mActivity as IITC_Mobile).reloadIITC()
                }
                .create()
                .show()
        }
    }

    fun setUpdateInterval(interval: Int) {
        // int arithmetic like the Java version (overflows above 24 days)
        mUpdateInterval = (1000 * 60 * 60 * 24 * interval).toLong()
    }

    // create two connected streams we can write to after the file has been read
    private inner class FileRequest(uri: Uri) :
        WebResourceResponse("application/javascript", "UTF-8", PipedInputStream()),
        ResponseHandler, Runnable {

        private var mData: Intent? = null
        private var mResultCode = 0
        private var mStreamOut: PipedOutputStream? = null

        // the function to call
        private val mFunctionName: String = uri.pathSegments[0]

        init {
            try {
                mStreamOut = PipedOutputStream(data as PipedInputStream)
            } catch (e: IOException) {
                Log.w(e)
            }

            // create the chooser Intent
            val target = Intent(Intent.ACTION_GET_CONTENT)
                .setType("*/*")
                .addCategory(Intent.CATEGORY_OPENABLE)
            val iitc = mActivity as IITC_Mobile

            Log.d("Request permissions")

            try {
                iitc.startActivityForResult(
                    Intent.createChooser(target, mActivity.getString(R.string.file_browser_choose_file)),
                    this
                )
            } catch (e: ActivityNotFoundException) {
                Toast.makeText(mActivity, mActivity.getString(R.string.file_browser_is_required), Toast.LENGTH_LONG)
                    .show()
            }
        }

        override fun onActivityResult(resultCode: Int, data: Intent?) {
            val iitc = mActivity as IITC_Mobile
            iitc.deleteResponseHandler(this) // to enable garbage collection

            mResultCode = resultCode
            mData = data

            // read file in new thread using Runnable interface, see run()
            Thread(this, "FileRequestReader").start()
        }

        override fun run() {
            val streamOut = mStreamOut
            try {
                val result = mData
                if (mResultCode == Activity.RESULT_OK && result != null) {
                    val uri = result.data!!

                    // now create a resource that basically looks like:
                    // someFunctionName('<url encoded filename>', '<base64 encoded content>');

                    val filename = uri.lastPathSegment
                    val call = mFunctionName + "('" + URLEncoder.encode(filename, "UTF-8") + "', '"
                    streamOut!!.write(call.toByteArray(Charset.defaultCharset()))

                    val encoder = Base64OutputStream(streamOut, Base64.NO_CLOSE or Base64.NO_WRAP or Base64.DEFAULT)

                    val fileinput = mActivity.contentResolver.openInputStream(uri)

                    copyStream(fileinput, encoder, true)

                    streamOut.write("');".toByteArray(Charset.defaultCharset()))
                }
            } catch (e: IOException) {
                Log.w(e)
            } finally {
                // try to close stream, but ignore errors
                try {
                    streamOut!!.close()
                } catch (e1: IOException) {
                }
            }
        }
    }

    inner class FileSaveRequest(filename: String?, type: String?, content: String?) : ResponseHandler, Runnable {
        private var mData: Intent? = null
        private val mIitc: IITC_Mobile = mActivity as IITC_Mobile
        private val mContent: String? = content

        init {
            val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
                .setType(type)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .putExtra(Intent.EXTRA_TITLE, filename)

            mIitc.startActivityForResult(intent, this)
        }

        override fun onActivityResult(resultCode: Int, data: Intent?) {
            mIitc.deleteResponseHandler(this)

            if (resultCode != Activity.RESULT_OK || data == null) return

            mData = data

            Thread(this, "FileSaveRequest").start()
        }

        override fun run() {
            val result = mData ?: return

            val uri = result.data

            try {
                val fd = mIitc.contentResolver.openFileDescriptor(uri!!, "w")!!

                try {
                    val os = FileOutputStream(fd.fileDescriptor)
                    os.write(mContent!!.toByteArray(Charset.defaultCharset()))
                    os.close()
                } catch (e: IOException) {
                    Log.w("Could not save file!", e)
                }
                fd.close()
            } catch (e: IOException) {
                Log.w("Could not save file!", e)
            }
        }
    }

    companion object {
        private val EMPTY =
            WebResourceResponse("text/plain", "UTF-8", ByteArrayInputStream("".toByteArray()))
        private const val WRAPPER_NEW = "wrapper(info);"
        private const val WRAPPER_OLD =
            "script.appendChild(document.createTextNode('('+ wrapper +')('+JSON.stringify(info)+');'));\n" +
                "(document.body || document.head || document.documentElement).appendChild(script);"

        const val DOMAIN = ".iitcm.localhost"

        private val HEADER_LINE = Regex("^\\s*//\\s*@(\\S+)(.*)$")

        /**
         * copies the contents of a stream into another stream and (optionally) closes the output stream afterwards
         *
         * @param inStream    the stream to read from
         * @param outStream   the stream to write to
         * @param closeOutput whether to close the output stream when finished
         * @throws IOException
         */
        @JvmStatic
        @Throws(IOException::class)
        fun copyStream(inStream: InputStream?, outStream: OutputStream?, closeOutput: Boolean) {
            // in case Android includes Apache commons IO in the future, this function should be replaced by IOUtils.copy
            val buffer = ByteArray(4096)

            try {
                val input = inStream!!
                while (true) {
                    val len = input.read(buffer)
                    if (len == -1) break
                    outStream!!.write(buffer, 0, len)
                }
            } finally {
                if (outStream != null && closeOutput) outStream.close()
            }
        }

        @JvmStatic
        fun getScriptInfo(js: String?): PluginInfo {
            val info = PluginInfo.createEmpty()
            var header = ""
            // get metadata of javascript file
            if (js != null && js.contains("==UserScript==") && js.contains("==/UserScript==")) {
                header = js.substring(js.indexOf("==UserScript=="), js.indexOf("==/UserScript=="))
            }

            for (headerLine in header.lineSequence()) {
                val m = HEADER_LINE.matchEntire(headerLine) ?: continue
                // String.trim() of Java: strips chars <= ' ', not Unicode whitespace
                info[m.groupValues[1]] = m.groupValues[2].trim { it <= ' ' }
            }
            return info
        }

        @JvmStatic
        fun readStream(stream: InputStream?): String {
            val os = ByteArrayOutputStream()

            try {
                copyStream(stream, os, true)
            } catch (e: IOException) {
                Log.w(e)
                return ""
            }
            return os.toString()
        }
    }
}
