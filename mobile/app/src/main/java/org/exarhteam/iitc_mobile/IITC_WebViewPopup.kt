package org.exarhteam.iitc_mobile

import android.annotation.SuppressLint
import android.app.Dialog
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.AttributeSet
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient

@SuppressLint("SetJavaScriptEnabled")
class IITC_WebViewPopup : WebView {
    private lateinit var mSettings: WebSettings
    private lateinit var mIitc: IITC_Mobile

    private lateinit var mDialog: Dialog

    // init web view
    private fun iitc_init(c: Context) {
        if (isInEditMode) return
        mIitc = c as IITC_Mobile
        mSettings = settings
        mSettings.javaScriptEnabled = true
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false

        setWebContentsDebuggingEnabled(true)

        webChromeClient = object : WebChromeClient() {
            override fun onCloseWindow(view: WebView?) {
                Log.d("close popup window")
                mDialog.dismiss()
            }
        }
        webViewClient = object : WebViewClient() {
            // reload the view if the UserAgent needs to be changed wrt the url
            private fun reloadWithUserAgent(view: WebView, url: String): Boolean {
                val currentUA = view.settings.userAgentString

                val uri = Uri.parse(url)
                val uriHost = uri.host
                val targetUA = mIitc.getUserAgentForHostname(uriHost)

                if (targetUA == null || currentUA == targetUA) return false

                Log.d("change UA popup for url `$uriHost` to: `$targetUA`")
                view.settings.userAgentString = targetUA
                view.loadUrl(url)
                return true
            }

            @Deprecated("Deprecated in Java")
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
                val uri = Uri.parse(url)
                if (uri.isHierarchical && mIitc.isAllowedHostname(uri.host)) {
                    val uriHost = uri.host!!
                    val uriPath = uri.path
                    val uriQuery = uri.getQueryParameter("q")

                    // load intel into main view
                    if (uriHost == "intel.ingress.com") {
                        Log.d("popup: intel link requested, reset app and load into main view$url")
                        mIitc.reset()
                        mIitc.setLoadingState(true)
                        mIitc.loadUrl(url)
                        mDialog.dismiss()
                        return true
                    }

                    if ((uriHost.startsWith("google.") || uriHost.contains(".google."))
                        && uriPath!! == "/url" && uriQuery != null
                    ) {
                        Log.d("popup: redirect to: $uriQuery")
                        @Suppress("DEPRECATION")
                        return shouldOverrideUrlLoading(view, uriQuery)
                    }

                    if (mIitc.isInternalHostname(uriHost) || LoginUrlChecker.isLoginUrl(uri)) {
                        Log.d("Opening popup: $uri")
                        openDialogPopup()
                        return reloadWithUserAgent(view, url)
                    }
                }

                Log.d("popup: no login link, nor internal host, start external app to load url: $url")

                val intent = Intent(Intent.ACTION_VIEW, uri)
                // make new activity independent from iitcm
                intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
                mIitc.startActivity(intent)

                return true
            }
        }

        mDialog = Dialog(mIitc)
        mDialog.setContentView(this)
        val view: WebView = this
        mDialog.setOnCancelListener { view.destroy() }
        mDialog.setOnDismissListener { view.destroy() }
    }

    private fun openDialogPopup() {
        if (mDialog.isShowing) return

        // let the popup fill the screen
        val window = mDialog.window!!
        val layoutParams = WindowManager.LayoutParams()
        layoutParams.copyFrom(window.attributes)
        layoutParams.width = WindowManager.LayoutParams.MATCH_PARENT
        layoutParams.height = WindowManager.LayoutParams.MATCH_PARENT
        window.attributes = layoutParams

        mDialog.show()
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
}
