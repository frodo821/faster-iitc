package org.exarhteam.iitc_mobile

import android.net.Uri

object LoginUrlChecker {

    @JvmStatic
    fun isLoginUrl(uri: Uri): Boolean {
        val uriHost: String? = uri.host
        val uriPath: String? = uri.path

        // A null host throws as in Java, which dereferenced it unchecked
        return isFacebookAuth(uriHost!!, uriPath) ||
            isGoogleAuth(uriHost) ||
            isAppleAuth(uriHost) ||
            isNianticAuth(uriHost)
    }

    private fun isFacebookAuth(uriHost: String, uriPath: String?): Boolean {
        return uriHost.endsWith("facebook.com") &&
            (uriPath!!.contains("oauth") || uriPath.startsWith("/login") || uriPath == "/checkpoint/" ||
                uriPath == "/cookie/consent_prompt/")
    }

    private fun isGoogleAuth(uriHost: String): Boolean {
        return uriHost.startsWith("accounts.google.") ||
            uriHost.startsWith("appengine.google.") ||
            uriHost.startsWith("accounts.youtube.") ||
            uriHost.startsWith("myaccount.google.") ||
            uriHost.startsWith("gds.google.")
    }

    private fun isAppleAuth(uriHost: String): Boolean {
        return uriHost == "appleid.apple.com"
    }

    private fun isNianticAuth(uriHost: String): Boolean {
        return uriHost.startsWith("signin.nianticlabs.") ||
            uriHost.startsWith("signin.nianticspatial.")
    }
}
