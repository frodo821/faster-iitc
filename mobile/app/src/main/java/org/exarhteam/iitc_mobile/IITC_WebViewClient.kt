package org.exarhteam.iitc_mobile

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.app.Dialog
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.net.http.SslError
import android.preference.PreferenceManager
import android.webkit.HttpAuthHandler
import android.webkit.SslErrorHandler
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.TextView
import java.io.ByteArrayInputStream

class IITC_WebViewClient(private val mIitc: IITC_Mobile) : WebViewClient() {

    private var mIitcInjected = false
    private val mTileManager = IITC_TileManager(mIitc)

    @Suppress("DEPRECATION")
    private val mSharedPrefs: SharedPreferences = PreferenceManager.getDefaultSharedPreferences(mIitc)

    // no other way for AlertDialog
    @SuppressLint("InflateParams")
    private fun createSignInDialog(
        handler: HttpAuthHandler, host: String?, realm: String?,
        username: String?, password: String?
    ): Dialog {
        val v = mIitc.layoutInflater.inflate(R.layout.dialog_http_authentication, null)
        val tvUsername = v.findViewById<TextView>(R.id.username)
        val tvPassword = v.findViewById<TextView>(R.id.password)
        val title = String.format(mIitc.getString(R.string.sign_in_to), host, realm)

        if (username != null) tvUsername.text = username
        if (password != null) tvPassword.text = password

        return AlertDialog.Builder(mIitc)
            .setView(v)
            .setTitle(title)
            .setCancelable(true)
            .setPositiveButton(R.string.sign_in_action) { _, _ ->
                handler.proceed(tvUsername.text.toString(), tvPassword.text.toString())
            }
            .setNegativeButton(android.R.string.cancel) { dialog, _ -> dialog.cancel() }
            .setOnCancelListener { handler.cancel() }
            .create()
    }

    private fun loadScripts(view: IITC_WebView) {
        val scripts = mutableListOf<String>()

        // Get all enabled plugins through PluginManager
        val enabledPlugins = IITC_PluginManager.getInstance().getEnabledPlugins(mSharedPrefs)

        for (plugin in enabledPlugins) {
            scripts.add("plugin" + DOMAIN + "/" + plugin.filename)
        }

        scripts.add("script$DOMAIN/total-conversion-build.user.js")

        val js = "(function(){['" + scripts.joinToString("','") + "'].forEach(function(src) {" +
                "var script = document.createElement('script');script.src = '//'+src;" +
                "(document.body || document.head || document.documentElement).appendChild(script);" +
                "});})();"

        view.loadJS(js)
    }

    override fun onPageFinished(view: WebView, url: String) {
        if (url.startsWith("https://intel.ingress.com")) {
            if (mIitcInjected) return
            Log.d("injecting iitc..")
            loadScripts(view as IITC_WebView)
            view.applySafeAreaInsets()
            mIitcInjected = true
        }
        super.onPageFinished(view, url)
    }

    override fun onReceivedHttpAuthRequest(view: WebView?, handler: HttpAuthHandler, host: String?, realm: String?) {
        var username: String? = null
        var password: String? = null

        val reuseHttpAuthUsernamePassword = handler.useHttpAuthUsernamePassword()

        if (reuseHttpAuthUsernamePassword && view != null) {
            @Suppress("DEPRECATION")
            val credentials = view.getHttpAuthUsernamePassword(host, realm)
            if (credentials != null && credentials.size == 2) {
                username = credentials[0]
                password = credentials[1]
            }
        }

        if (username != null && password != null) {
            handler.proceed(username, password)
        } else {
            createSignInDialog(handler, host, realm, username, password).show()
        }
    }

    /**
     * this method is called automatically when the Google login form is opened.
     */
    override fun onReceivedLoginRequest(view: WebView?, realm: String?, account: String?, args: String?) {
        // Log.d("iitcm", "Login requested: " + realm + " " + account + " " + args);
        // mIitc.onReceivedLoginRequest(this, view, realm, account, args);
    }

    /**
     * Notify the host application that an SSL error occurred while loading a
     * resource. The host application must call either handler.cancel() or
     * handler.proceed(). Note that the decision may be retained for use in
     * response to future SSL errors. The default behavior is to cancel the
     * load.
     *
     * @param view    The WebView that is initiating the callback.
     * @param handler An SslErrorHandler object that will handle the user's
     *                response.
     * @param error   The SSL error object.
     */
    override fun onReceivedSslError(view: WebView?, handler: SslErrorHandler, error: SslError) {
        val builder = AlertDialog.Builder(mIitc)
        var message = when (error.primaryError) {
            SslError.SSL_UNTRUSTED -> "The certificate authority is not trusted."
            SslError.SSL_EXPIRED -> "The certificate has expired."
            SslError.SSL_IDMISMATCH -> "The certificate Hostname mismatch."
            SslError.SSL_NOTYETVALID -> "The certificate is not yet valid."
            else -> "SSL Certificate error."
        }
        message += " Do you want to continue anyway?"

        builder.setTitle("SSL Certificate Error")
        builder.setMessage(message)
        builder.setPositiveButton("continue") { _, _ -> handler.proceed() }
        builder.setNegativeButton(android.R.string.cancel) { _, _ -> handler.cancel() }
        val dialog = builder.create()
        dialog.show()
    }

    fun reset() {
        mIitcInjected = false
    }

    /**
     * Check every external resource if it's okay to load it and maybe replace it with our own content.
     * This is used to block loading Niantic resources which aren’t required and to inject IITC early into the site.
     * via http://stackoverflow.com/a/8274881/1684530
     */
    @Deprecated("Deprecated in Java")
    override fun shouldInterceptRequest(view: WebView?, url: String): WebResourceResponse? {
        // if any tiles are requested, handle it with IITC_TileManager
        if (url.matches(".*tile.*jpg.*".toRegex()) // mapquest tiles | ovi tiles
            || url.matches(".*tile.*png.*".toRegex()) // cloudmade tiles
            || url.matches(".*mts.*googleapis.*".toRegex()) // google tiles
            || url.matches(".*khms.*googleapis.*".toRegex()) // google satellite tiles
            || url.matches(".*tile.*jpeg.*".toRegex()) // bing tiles
            || url.matches(".*maps.*yandex.*tiles.*".toRegex()) // yandex maps
            || url.matches(".*cartocdn.*png.*".toRegex()) // cartoDB tiles
        ) {
            return try {
                mTileManager.getTile(url)
            } catch (e: Exception) {
                Log.w(e)
                @Suppress("DEPRECATION")
                super.shouldInterceptRequest(view, url)
            }
        }

        if (url.contains("/css/common.css")) {
            // return custom stylesheet
            return WebResourceResponse("text/css", "UTF-8", STYLE)
        }

        if (url.contains("/css/ap_icons.css")
            || url.contains("/css/map_icons.css")
            || url.contains("/css/common.css")
            || url.contains("/css/misc_icons.css")
            || url.contains("/css/style_full.css")
            || url.contains("/css/style_mobile.css")
            || url.contains("/css/portalrender.css")
            || url.contains("/css/portalrender_mobile.css")
            || url.contains("js/analytics.js")
            || url.contains("google-analytics.com/ga.js")
        ) {
            // don't load stylesheets
            return WebResourceResponse("text/plain", "UTF-8", EMPTY)
        }

        val uri = Uri.parse(url)
        if (uri.host != null && uri.host!!.endsWith(DOMAIN) &&
            ("http" == uri.scheme || "https" == uri.scheme)
        ) return mIitc.fileManager.getResponse(uri)

        @Suppress("DEPRECATION")
        return super.shouldInterceptRequest(view, url)
    }

    fun setUserAgentForUrl(view: WebView, url: String): Boolean {
        val uri = Uri.parse(url)
        val uriHost = uri.host

        val currentUA = view.settings.userAgentString
        val targetUA = mIitc.getUserAgentForHostname(uriHost)
        if (targetUA == null || currentUA == targetUA) return false
        view.settings.userAgentString = targetUA
        Log.d("change UA for url `$uriHost` to: `$targetUA`")
        return true
    }

    private fun reloadWithUserAgent(view: WebView, url: String): Boolean {
        if (!setUserAgentForUrl(view, url)) return false

        val uri = Uri.parse(url)
        val uriHost = uri.host

        if (uriHost == "intel.ingress.com") {
            mIitc.reset()
            mIitc.setLoadingState(true)
        }
        view.loadUrl(url)
        return true
    }

    // start non-ingress-intel-urls in another app...
    @Deprecated("Deprecated in Java")
    override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
        val uri = Uri.parse(url)
        if (uri.isHierarchical && mIitc.isAllowedHostname(uri.host)) {
            if (reloadWithUserAgent(view, url)) return true

            val uriHost = uri.host!!
            val uriPath = uri.path
            val uriQuery = uri.getQueryParameter("q")
            if (uriHost == "intel.ingress.com") {
                Log.d("intel link requested, reset app and load $url")
                mIitc.reset()
                mIitc.setLoadingState(true)
                return false
            }
            if ((uriHost.startsWith("google.") || uriHost.contains(".google."))
                && uriPath!! == "/url" && uriQuery != null
            ) {
                Log.d("redirect to: $uriQuery")
                @Suppress("DEPRECATION")
                return shouldOverrideUrlLoading(view, uriQuery)
            }
            if (uriHost.endsWith("facebook.com")
                && (uriPath!!.contains("oauth") || uriPath == "/login.php" || uriPath == "/checkpoint/"
                        || uriPath == "/cookie/consent_prompt/")
            ) {
                Log.d("Facebook login")
                return false
            }
            if (uriHost.startsWith("accounts.google.") ||
                uriHost.startsWith("appengine.google.") ||
                uriHost.startsWith("accounts.youtube.") ||
                uriHost.startsWith("myaccount.google.")
            ) {
                Log.d("Google login")
                return false
            }
            if (uriHost.startsWith("login.ingress.com") ||
                uriHost.startsWith("signin.nianticlabs.") ||
                uriHost.startsWith("signin.nianticspatial.")
            ) {
                Log.d("Niantic login")
                return false
            }
            if (uriHost == "appleid.apple.com") {
                Log.d("Apple login")
                return false
            }
            if (mIitc.isInternalHostname(uriHost)) {
                Log.d("internal host")
                return false
            }
        }

        Log.d("no ingress intel link, start external app to load url: $url")
        val intent = Intent(Intent.ACTION_VIEW, uri)
        // make new activity independent from iitcm
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
        mIitc.startActivity(intent)
        return true
    }

    companion object {
        private val DOMAIN: String = IITC_FileManager.DOMAIN
        private val EMPTY = ByteArrayInputStream("".toByteArray())
        private val STYLE = ByteArrayInputStream(
            "body, #dashboard_container, #map_canvas { background: #000 !important; }".toByteArray()
        )
    }
}
