package org.exarhteam.iitc_mobile

import android.annotation.SuppressLint
import android.content.Context
import android.content.SharedPreferences
import android.net.ConnectivityManager
import android.net.NetworkInfo
import android.os.Build
import android.preference.PreferenceManager
import android.util.AttributeSet
import android.webkit.CookieManager
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.Toast
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.exarhteam.iitc_mobile.async.CheckHttpResponse

@SuppressLint("SetJavaScriptEnabled")
class IITC_WebView : WebView {

    private lateinit var mSettings: WebSettings
    private lateinit var mIitcWebViewClient: IITC_WebViewClient
    private lateinit var mIitcWebChromeClient: IITC_WebChromeClient
    private lateinit var mJsInterface: IITC_JSInterface
    private lateinit var mIitc: IITC_Mobile
    private lateinit var mSharedPrefs: SharedPreferences
    private var mFullscreenStatus = 0
    private var mInsetsController: WindowInsetsControllerCompat? = null
    private var mDisableJs = false
    private var defaultZoom = 0
    private var mSafeAreaTopPx = 0
    private var mSafeAreaBottomPx = 0
    private var mSafeAreaLeftPx = 0
    private var mSafeAreaRightPx = 0

    // init web view
    private fun iitc_init(c: Context) {
        if (isInEditMode) return
        mIitc = c as IITC_Mobile
        @Suppress("DEPRECATION")
        mSharedPrefs = PreferenceManager.getDefaultSharedPreferences(mIitc)

        mSettings = settings
        defaultZoom = mSettings.textZoom
        mSettings.javaScriptEnabled = true
        mSettings.domStorageEnabled = true
        mSettings.allowFileAccess = true
        mSettings.setGeolocationEnabled(true)

        setSupportPopup(true)
        setWebViewZoom(mSharedPrefs.getString("pref_webview_zoom", "-1")!!.toInt())

        // Set _ncc cookie to disable Niantic's cookie consent banner
        try {
            val cookieManager = CookieManager.getInstance()
            cookieManager.setAcceptCookie(true)
            cookieManager.setCookie("https://signin.nianticspatial.com", "_ncc=0; Path=/; Domain=.nianticspatial.com")
        } catch (e: Exception) {
            Log.w("Could not set _ncc cookie: " + e.message)
        }

        // enable mixed content (http on https...needed for some map tiles) mode
        setWebContentsDebuggingEnabled(true)
        mSettings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        mJsInterface = IITC_JSInterface(mIitc)

        addJavascriptInterface(mJsInterface, "app")

        mIitcWebChromeClient = IITC_WebChromeClient(mIitc)
        setWebChromeClient(mIitcWebChromeClient)
        mIitcWebViewClient = IITC_WebViewClient(mIitc)
        setWebViewClient(mIitcWebViewClient)
    }

    // constructors -------------------------------------------------
    constructor(context: Context) : super(context) {
        iitc_init(context)
    }

    constructor(context: Context, attrs: AttributeSet?) : super(context, attrs) {
        iitc_init(context)
    }

    constructor(context: Context, attrs: AttributeSet?, defStyle: Int) : super(context, attrs, defStyle) {
        iitc_init(context)
    }

    // ----------------------------------------------------------------

    override fun loadUrl(url: String) {
        if (url.startsWith("javascript:")) {
            // do nothing if script is enabled;
            if (mDisableJs) {
                Log.d("javascript injection disabled...return")
                return
            }
            loadJS(url.substring("javascript:".length))
        } else {
            // Niantic no longer allows connections without https
            val httpsUrl = url.replace("http://", "https://")

            // disable splash screen if a http error code is responded
            @Suppress("DEPRECATION")
            CheckHttpResponse(mIitc).execute(httpsUrl)

            // Set User Agent with respect to given URL (Google/Facebook or fake user agent)
            mIitcWebViewClient.setUserAgentForUrl(this, httpsUrl)
            Log.d("loading url: $httpsUrl")
            super.loadUrl(httpsUrl)
        }
    }

    fun loadJS(js: String) {
        try {
            evaluateJavascript(js, null)
        } catch (e: IllegalStateException) {
            Log.e(e)
        }
    }

    override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
        if (hasWindowFocus) {
            // if the webView has focus, JS should always be enabled
            mDisableJs = false
            // the system brings the bars back while the window is out of focus,
            // for example when the notification shade is pulled down
            if (isInFullscreen()) {
                hideSystemBars()
            }
        }
        super.onWindowFocusChanged(hasWindowFocus)
    }

    private fun getInsetsController(): WindowInsetsControllerCompat {
        return mInsetsController
            ?: WindowCompat.getInsetsController(mIitc.window, mIitc.window.decorView)
                .also { mInsetsController = it }
    }

    // hide the bars selected in the fullscreen preference
    private fun hideSystemBars() {
        val controller = getInsetsController()
        // the user can interact with the app while the bars are hidden and brings them
        // back temporarily by swiping from the edge of the screen
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE

        if ((mFullscreenStatus and FS_SYSBAR) != 0) {
            controller.hide(WindowInsetsCompat.Type.statusBars())
        }
        if ((mFullscreenStatus and FS_NAVBAR) != 0) {
            controller.hide(WindowInsetsCompat.Type.navigationBars())
        }
    }

    fun toggleFullscreen() {
        mFullscreenStatus = mFullscreenStatus xor FS_ENABLED

        // toggle notification bar
        if (isInFullscreen()) {
            // show a toast with instructions to exit the fullscreen mode again
            Toast.makeText(mIitc, "Press back button to exit fullscreen", Toast.LENGTH_SHORT).show()
            if ((mFullscreenStatus and FS_ACTIONBAR) != 0) {
                mIitc.navigationHelper.hideActionBar()
            }
            hideSystemBars()
            if ((mFullscreenStatus and FS_STATUSBAR) != 0) {
                loadUrl("javascript: $('#updatestatus').hide();")
            }
        } else {
            getInsetsController().show(WindowInsetsCompat.Type.systemBars())
            mIitc.navigationHelper.showActionBar()
            loadUrl("javascript: $('#updatestatus').show();")
        }
        mIitc.invalidateOptionsMenu()
        mIitc.updateMapStatusVisibility()

        // Update safe area insets when fullscreen mode changes
        applySafeAreaInsets()
    }

    fun updateFullscreenStatus() {
        val fullscreenDefaults = resources.getStringArray(R.array.pref_hide_fullscreen_defaults)
        val entries = mSharedPrefs.getStringSet("pref_fullscreen", HashSet(listOf(*fullscreenDefaults)))
        mFullscreenStatus = mFullscreenStatus and FS_ENABLED

        for (entry in entries!!) {
            mFullscreenStatus += entry.toInt()
        }
    }

    /**
     * Whether fullscreen is on and set to hide IITC's status bar.
     */
    fun hidesStatusBar(): Boolean {
        return isInFullscreen() && (mFullscreenStatus and FS_STATUSBAR) != 0
    }

    fun isInFullscreen(): Boolean {
        return (mFullscreenStatus and FS_ENABLED) != 0
    }

    override fun getWebViewClient(): IITC_WebViewClient {
        return mIitcWebViewClient
    }

    fun getJSInterface(): IITC_JSInterface {
        return mJsInterface
    }

    /**
     * Set CSS safe-area-inset values for web content
     */
    fun setSafeAreaInsets(topPx: Int, rightPx: Int, bottomPx: Int, leftPx: Int) {
        mSafeAreaTopPx = topPx
        mSafeAreaRightPx = rightPx
        mSafeAreaBottomPx = bottomPx
        mSafeAreaLeftPx = leftPx
        applySafeAreaInsets()
    }

    /**
     * Apply current safe area insets to CSS
     */
    fun applySafeAreaInsets() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            return
        }

        // Convert pixels to CSS pixels (density-independent)
        val density = context.resources.displayMetrics.density

        // Calculate effective values based on app state
        val isDebugging = mIitc.isDebugging

        // The map always runs under the status bar; the bottom edge is covered by the bottom bar
        // (or the debug panel) unless fullscreen has hidden the bar
        val bottomBarShown = mIitc.navigationHelper != null && mIitc.navigationHelper.isActionBarShowing()
        val topCss = Math.round(mSafeAreaTopPx / density)
        val rightCss = Math.round(mSafeAreaRightPx / density)
        val bottomCss = if (isDebugging || bottomBarShown) 0 else Math.round(mSafeAreaBottomPx / density)
        val leftCss = Math.round(mSafeAreaLeftPx / density)

        val safeAreaJs = String.format(
            "document.documentElement.style.setProperty('--safe-area-inset-top', '%dpx');" +
                    "document.documentElement.style.setProperty('--safe-area-inset-right', '%dpx');" +
                    "document.documentElement.style.setProperty('--safe-area-inset-bottom', '%dpx');" +
                    "document.documentElement.style.setProperty('--safe-area-inset-left', '%dpx');",
            topCss, rightCss, bottomCss, leftCss
        )

        loadJS(safeAreaJs)
    }

    @Suppress("DEPRECATION")
    fun isConnectedToWifi(): Boolean {
        val conMan = mIitc.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val wifi = conMan.getNetworkInfo(ConnectivityManager.TYPE_WIFI)

        // you can mark wifi networks as mobile hotspots
        // settings -> data usage -> menu -> mobile hotspots
        // ConnectivityManager.isActiveNetworkMeter returns if the currently used wifi-network
        // is ticked as mobile hotspot or not.
        // --> IITC_WebView.isConnectedToWifi should return 'false' if connected to mobile hotspot
        if (conMan.isActiveNetworkMetered) return false

        return wifi!!.state == NetworkInfo.State.CONNECTED
    }

    fun disableJS(`val`: Boolean) {
        mDisableJs = `val`
    }

    fun setSupportPopup(`val`: Boolean) {
        mSettings.setSupportMultipleWindows(`val`)
    }

    fun setWebViewZoom(zoom: Int) {
        if (zoom != -1) {
            mSettings.textZoom = zoom
        } else {
            mSettings.textZoom = defaultZoom
        }
    }

    companion object {
        // fullscreen modes
        const val FS_ENABLED = (1 shl 0)
        const val FS_SYSBAR = (1 shl 1)
        const val FS_ACTIONBAR = (1 shl 2)
        const val FS_STATUSBAR = (1 shl 3)
        const val FS_NAVBAR = (1 shl 4)
    }
}
