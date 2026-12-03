package org.exarhteam.iitc_mobile

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.res.Resources
import android.os.Bundle
import android.preference.PreferenceManager
import androidx.core.content.res.ResourcesCompat
import androidx.fragment.app.Fragment
import com.akexorcist.localizationactivity.core.LocalizationActivityDelegate
import com.akexorcist.localizationactivity.core.OnLocaleChangedListener
import com.github.appintro.AppIntro
import org.exarhteam.iitc_mobile.fragments.IntroSlide
import java.util.Locale

class IntroActivity : AppIntro(), OnLocaleChangedListener {
    private val localizationDelegate = LocalizationActivityDelegate(this)

    private lateinit var mLocalization: IITC_Localization
    private lateinit var mSharedPrefs: SharedPreferences

    public override fun onResume() {
        super.onResume()
        localizationDelegate.onResume(this)
    }

    override fun attachBaseContext(newBase: Context) {
        mLocalization = IITC_Localization()
        super.attachBaseContext(localizationDelegate.attachBaseContext(newBase))
    }

    override fun getApplicationContext(): Context =
        localizationDelegate.getApplicationContext(super.getApplicationContext())

    override fun getResources(): Resources = localizationDelegate.getResources(super.getResources())

    // Just override method locale change event
    override fun onBeforeLocaleChanged() {}

    override fun onAfterLocaleChanged() {}

    fun setLanguage(language: String) {
        localizationDelegate.setLanguage(this, language)
    }

    fun setLanguage(locale: Locale) {
        localizationDelegate.setLanguage(this, locale)
    }

    val currentLanguage: Locale
        get() = localizationDelegate.getLanguage(this)

    fun setRecommendedLocale() {
        setLanguage(mLocalization.recommendedLocale)
    }

    fun setEnglishLocale() {
        setLanguage(Locale.ENGLISH)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        mLocalization.initResources(resources)

        @Suppress("DEPRECATION")
        mSharedPrefs = PreferenceManager.getDefaultSharedPreferences(this)
        val isNeedOneTimeDefaultLanguageSelection =
            mSharedPrefs.getBoolean("isNeedOneTimeDefaultLanguageSelection", true)
        if (isNeedOneTimeDefaultLanguageSelection) {
            setRecommendedLocale()
            mSharedPrefs.edit().putBoolean("isNeedOneTimeDefaultLanguageSelection", false).apply()
        }

        localizationDelegate.addOnLocaleChangedListener(this)
        localizationDelegate.onCreate()
        super.onCreate(savedInstanceState)

        // App intro slides
        addSlide(IntroSlide.createInstance(R.layout.intro_welcome))
        addSlide(IntroSlide.createInstance(R.layout.intro_location))
        askForPermissions(
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
            2
        )

        addSlide(IntroSlide.createInstance(R.layout.intro_navigation))
        addSlide(IntroSlide.createInstance(R.layout.intro_layers))
        addSlide(IntroSlide.createInstance(R.layout.intro_plugins))

        setBarColor(ResourcesCompat.getColor(resources, R.color.iitc_blue_dark, null))
        isButtonsEnabled = true
        isVibrate = true
        vibrateDuration = 50
    }

    override fun onSkipPressed(currentFragment: Fragment?) {
        super.onSkipPressed(currentFragment)
        closeIntro()
    }

    override fun onDonePressed(currentFragment: Fragment?) {
        super.onDonePressed(currentFragment)
        closeIntro()
    }

    fun closeIntro() {
        mSharedPrefs.edit().putBoolean("firstStart", false).apply()
        mSharedPrefs.edit().putString("pref_language", currentLanguage.toString()).apply()

        // restart IITC_Mobile activity
        val intent = Intent(this, IITC_Mobile::class.java)
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        startActivity(intent)

        finish()
    }

    override fun onSlideChanged(oldFragment: Fragment?, newFragment: Fragment?) {
        super.onSlideChanged(oldFragment, newFragment)
        // Do something when the slide changes.
    }
}
