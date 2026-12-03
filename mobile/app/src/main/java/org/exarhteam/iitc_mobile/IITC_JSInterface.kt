package org.exarhteam.iitc_mobile

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.pm.PackageManager
import android.webkit.JavascriptInterface
import android.widget.Toast
import org.exarhteam.iitc_mobile.IITC_NavigationHelper.Pane
import org.exarhteam.iitc_mobile.share.ShareActivity

/**
 * JavaScript interface for communication between IITC script and Android app.
 * Provides access to native Android functionality from within the WebView.
 *
 * The page sees it as `window.app`: keep every method's name, parameter count and types.
 */
class IITC_JSInterface internal constructor(
    // context of main activity
    private val mIitc: IITC_Mobile
) {

    // open dialog to send geo intent for navigation apps like gmaps or waze etc...
    @JavascriptInterface
    fun intentPosLink(lat: Double, lng: Double, zoom: Int, title: String?, isPortal: Boolean) {
        intentPosLink(lat, lng, zoom, title, isPortal, null)
    }

    @JavascriptInterface
    fun intentPosLink(lat: Double, lng: Double, zoom: Int, title: String?, isPortal: Boolean, guid: String?) {
        mIitc.startActivity(ShareActivity.forPosition(mIitc, lat, lng, zoom, title, isPortal, guid))
    }

    // share a string to the IITC share activity. only uses the share tab.
    @JavascriptInterface
    fun shareString(str: String?) {
        mIitc.startActivity(ShareActivity.forString(mIitc, str))
    }

    // disable javascript injection while spinner is enabled
    // prevent the spinner from closing automatically
    @JavascriptInterface
    fun spinnerEnabled(en: Boolean) {
        mIitc.webView.disableJS(en)
    }

    // copy link to specific portal to android clipboard
    @JavascriptInterface
    fun copy(s: String?) {
        val clipboard = mIitc.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val clip = ClipData.newPlainText("Copied Text ", s)
        clipboard.setPrimaryClip(clip)
        Toast.makeText(mIitc, "copied to clipboard", Toast.LENGTH_SHORT).show()
    }

    @JavascriptInterface
    fun getVersionCode(): Int {
        var versionCode = 0
        try {
            val pInfo = mIitc.packageManager.getPackageInfo(mIitc.packageName, 0)
            @Suppress("DEPRECATION")
            versionCode = pInfo.versionCode
        } catch (e: PackageManager.NameNotFoundException) {
            Log.w(e)
        }
        return versionCode
    }

    @JavascriptInterface
    fun getVersionName(): String? {
        var buildVersion: String? = "unknown"
        val pm = mIitc.packageManager
        try {
            val info = pm.getPackageInfo(mIitc.packageName, 0)
            buildVersion = info.versionName
        } catch (e: PackageManager.NameNotFoundException) {
            Log.w(e)
        }
        return buildVersion
    }

    @JavascriptInterface
    fun switchToPane(id: String?) {
        mIitc.runOnUiThread {
            val pane = try {
                mIitc.navigationHelper.getPane(id)
            } catch (e: IllegalArgumentException) {
                Pane.MAP
            }

            mIitc.setCurrentPane(pane)
        }
    }

    @JavascriptInterface
    fun dialogFocused(id: String?) {
        mIitc.setFocusedDialog(id)
    }

    @JavascriptInterface
    fun dialogOpened(id: String?, open: Boolean) {
        mIitc.dialogOpened(id, open)
    }

    @JavascriptInterface
    fun bootFinished() {
        Log.d("...boot finished")

        mIitc.runOnUiThread {
            mIitc.setLoadingState(false)

            mIitc.mapSettings.onBootFinished()
        }
    }

    // get layers and list them in a dialog
    @JavascriptInterface
    fun setLayers(base_layer: String?, overlay_layer: String?) {
        mIitc.runOnUiThread { mIitc.mapSettings.setLayers(base_layer, overlay_layer) }
    }

    @JavascriptInterface
    fun addPortalHighlighter(name: String?) {
        mIitc.runOnUiThread { mIitc.mapSettings.addPortalHighlighter(name) }
    }

    @JavascriptInterface
    fun setActiveHighlighter(name: String?) {
        mIitc.runOnUiThread { mIitc.mapSettings.setActiveHighlighter(name) }
    }

    @JavascriptInterface
    fun addPane(name: String?, label: String?, icon: String?) {
        mIitc.runOnUiThread { mIitc.navigationHelper.addPane(name, label, icon) }
    }

    // some plugins may have no specific icons...add a default icon
    @JavascriptInterface
    fun addPane(name: String?, label: String?) {
        mIitc.runOnUiThread { mIitc.navigationHelper.addPane(name, label, IITC_IconDrawable.DEFAULT_LIGATURE) }
    }

    @JavascriptInterface
    fun showZoom(): Boolean {
        val pm = mIitc.packageManager
        val hasMultitouch = pm.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN_MULTITOUCH)
        val forcedZoom = mIitc.prefs.getBoolean("pref_user_zoom", false)
        return forcedZoom || !hasMultitouch
    }

    @JavascriptInterface
    fun setFollowMode(follow: Boolean) {
        mIitc.runOnUiThread { mIitc.userLocation.setFollowMode(follow) }
    }

    @JavascriptInterface
    fun setProgress(progress: Double) {
        mIitc.runOnUiThread { mIitc.mapStatus.setProgress(progress) }
    }

    // the bridge passes only strings, so IITC's statusbar sends its data as JSON
    @JavascriptInterface
    fun setPortalStatusJson(json: String?) {
        mIitc.runOnUiThread { mIitc.mapStatus.setPortalStatus(json) }
    }

    @JavascriptInterface
    fun setMapStatusJson(json: String?) {
        mIitc.runOnUiThread { mIitc.mapStatus.setMapStatus(json) }
    }

    @JavascriptInterface
    fun getFileRequestUrlPrefix(): String? {
        return mIitc.fileManager.fileRequestPrefix
    }

    @JavascriptInterface
    fun setPermalink(href: String?) {
        mIitc.setPermalink(href)
    }

    @JavascriptInterface
    fun saveFile(filename: String?, type: String?, content: String?) {
        mIitc.runOnUiThread {
            // the request starts itself
            mIitc.fileManager.FileSaveRequest(filename, type, content)
        }
    }

    @JavascriptInterface
    fun reloadIITC() {
        mIitc.runOnUiThread { mIitc.reloadIITC() }
    }

    @JavascriptInterface
    fun reloadIITC(clearCache: Boolean) {
        mIitc.runOnUiThread {
            if (clearCache) mIitc.webView.clearCache(true)
            mIitc.reloadIITC()
        }
    }

    @JavascriptInterface
    fun addInternalHostname(hostname: String?) {
        mIitc.addInternalHostname(hostname)
    }
}
