package org.exarhteam.iitc_mobile

import android.app.Application
import android.preference.PreferenceManager
import java.io.File

/*
 * To write the WebView cache to external storage we need to override the
 * getCacheDir method of the main application. Some internal Android code seems
 * to call getApplicationContext().getCacheDir(); instead of
 * getContext().getCacheDir(); to decide where to store and read cached files.
 */
class IITC_Application : Application() {

    override fun getCacheDir(): File {
        return if (useExternalStorage()) {
            externalCacheDir ?: super.getCacheDir()
        } else {
            super.getCacheDir()
        }
    }

    override fun getFilesDir(): File {
        return if (useExternalStorage()) {
            getExternalFilesDir(null) ?: super.getFilesDir()
        } else {
            super.getFilesDir()
        }
    }

    @Suppress("DEPRECATION")
    private fun useExternalStorage(): Boolean =
        PreferenceManager.getDefaultSharedPreferences(this).getBoolean("pref_external_storage", false)
}
