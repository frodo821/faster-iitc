package org.exarhteam.iitc_mobile

import android.content.res.Resources
import java.util.Locale

// How to use:
//
// 1. Create an instance of IITC_Localization() in attachBaseContext()
//    to get the device language before Android-Localization library initialization.
//
// 2. Call initResources(getResources()) method in onCreate()
//    to get a list of available languages from resources (pref_languages_values).

internal class IITC_Localization {
    private val systemLocale: String = Locale.getDefault().language
    private val systemLocaleLong: String = Locale.getDefault().toString()
    private var appLanguages: List<String>? = null

    fun initResources(res: Resources) {
        appLanguages = res.getStringArray(R.array.pref_languages_values).asList()
    }

    val recommendedLocale: String
        get() {
            val appLanguages = appLanguages!!
            if (appLanguages.contains(systemLocaleLong)) return systemLocaleLong
            if (appLanguages.contains(systemLocale)) return systemLocale
            return Locale.ENGLISH.toString()
        }
}
