package org.exarhteam.iitc_mobile

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Message
import android.webkit.ConsoleMessage
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.MimeTypeMap
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.Toast

/**
 * Created by cradle on 12/21/13.
 */
class IITC_WebChromeClient internal constructor(private val mIitc: IITC_Mobile) : WebChromeClient() {

    /**
     * our WebChromeClient should share geolocation with the iitc script.
     * allow access by default
     */
    override fun onGeolocationPermissionsShowPrompt(origin: String?, callback: GeolocationPermissions.Callback) {
        callback.invoke(origin, true, false)
    }

    /**
     * display progress bar in activity
     */
    override fun onProgressChanged(view: WebView?, newProgress: Int) {
        super.onProgressChanged(view, newProgress)

        // maximum for newProgress is 100
        // maximum for setProgress is 10,000
        @Suppress("DEPRECATION")
        mIitc.setProgress(newProgress * 100)
    }

    /**
     * remove splash screen if any JS error occurs
     */
    override fun onConsoleMessage(message: ConsoleMessage): Boolean {
        if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
            mIitc.setLoadingState(false)
        }

        if (Log.log(message)) return true // message was handled

        return super.onConsoleMessage(message)
    }

    /**
     * show file chooser for WebView on Android >= 16
     * (not an override: older WebViews call it by name, and proguard-rules.pro keeps it)
     */
    @Suppress("unused", "UNUSED_PARAMETER")
    fun openFileChooser(uploadFile: ValueCallback<Uri>?, acceptType: String?, capture: String?) {
        Log.d("Opening file chooser")
        val intent = Intent(Intent.ACTION_GET_CONTENT)
        intent.addCategory(Intent.CATEGORY_OPENABLE)
        try {
            mIitc.startActivityForResult(intent, FileRequestHandlerBelowLollipop(uploadFile))
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(mIitc, mIitc.getString(R.string.file_browser_is_required), Toast.LENGTH_LONG).show()
        }
    }

    private inner class FileRequestHandlerBelowLollipop(
        private val filePathCallback: ValueCallback<Uri>?
    ) : IITC_Mobile.ResponseHandler {

        override fun onActivityResult(resultCode: Int, data: Intent?) {
            mIitc.deleteResponseHandler(this) // to enable garbage collection

            val uri = data!!.data
            if (uri != null) {
                filePathCallback!!.onReceiveValue(uri)
            }
        }
    }

    private fun convertToMimeTypes(acceptTypes: Array<out String?>): Array<String?> {
        val results = HashSet<String?>()
        val mtm = MimeTypeMap.getSingleton()
        for (acceptType in acceptTypes) {
            if (acceptType == null) {
                continue
            }
            var convertedType: String? = null
            if (acceptType.contains("/")) {
                convertedType = acceptType
            } else if (acceptType.startsWith(".") && mtm.hasExtension(acceptType.substring(1))) {
                convertedType = mtm.getMimeTypeFromExtension(acceptType.substring(1))
            }
            if (convertedType == null || convertedType == "*/*") {
                return arrayOf()
            }
            results.add(Intent.normalizeMimeType(convertedType))
        }
        return results.toTypedArray()
    }

    /**
     * show file chooser
     */
    override fun onShowFileChooser(
        webView: WebView?,
        filePathCallback: ValueCallback<Array<Uri>>?,
        fileChooserParams: FileChooserParams
    ): Boolean {
        Log.d("Opening file chooser")
        val intent = fileChooserParams.createIntent()
        if (fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
        val mimeTypes = convertToMimeTypes(fileChooserParams.acceptTypes)
        intent.type = if (mimeTypes.size == 1) mimeTypes[0] else "*/*"
        if (mimeTypes.size > 1) {
            intent.putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes)
        }
        val handler = FileRequestHandler(filePathCallback)
        try {
            mIitc.startActivityForResult(intent, handler)
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(mIitc, mIitc.getString(R.string.file_browser_is_required), Toast.LENGTH_LONG).show()
            handler.cancel()
            return false
        }
        return true
    }

    private inner class FileRequestHandler(
        private var filePathCallback: ValueCallback<Array<Uri>>?
    ) : IITC_Mobile.ResponseHandler {

        fun cancel() {
            filePathCallback = null
        }

        override fun onActivityResult(resultCode: Int, data: Intent?) {
            mIitc.deleteResponseHandler(this) // to enable garbage collection

            // If no file is specified
            if (data == null) {
                filePathCallback!!.onReceiveValue(null)
                return
            }

            var uris: Array<Uri>? = null
            if (data.data != null) {
                uris = FileChooserParams.parseResult(resultCode, data)
            } else if (data.clipData != null) {
                val clipData = data.clipData!!
                val uriList = ArrayList<Uri>()
                for (i in 0 until clipData.itemCount) {
                    val uri = clipData.getItemAt(i).uri
                    if (uri != null) {
                        uriList.add(uri)
                    }
                }
                uris = uriList.toTypedArray()
            }
            if (uris != null && filePathCallback != null) {
                filePathCallback!!.onReceiveValue(uris)
            }
        }
    }

    override fun onJsAlert(view: WebView, url: String?, message: String?, result: JsResult): Boolean {
        return IITC_JsDialogHelper(IITC_JsDialogHelper.ALERT, view, url, message, null, result).shouldInterrupt()
    }

    override fun onJsBeforeUnload(view: WebView, url: String?, message: String?, result: JsResult): Boolean {
        return IITC_JsDialogHelper(IITC_JsDialogHelper.UNLOAD, view, url, message, null, result).shouldInterrupt()
    }

    override fun onJsConfirm(view: WebView, url: String?, message: String?, result: JsResult): Boolean {
        return IITC_JsDialogHelper(IITC_JsDialogHelper.CONFIRM, view, url, message, null, result).shouldInterrupt()
    }

    override fun onJsPrompt(
        view: WebView,
        url: String?,
        message: String?,
        defaultValue: String?,
        result: JsPromptResult
    ): Boolean {
        return IITC_JsDialogHelper(IITC_JsDialogHelper.PROMPT, view, url, message, defaultValue, result)
            .shouldInterrupt()
    }

    override fun onCreateWindow(view: WebView?, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
        // Disallow automatic popup
        if (!isUserGesture) return false

        val newWebView = IITC_WebViewPopup(mIitc)
        val transport = resultMsg.obj as WebView.WebViewTransport
        transport.webView = newWebView
        resultMsg.sendToTarget()

        return true
    }
}
