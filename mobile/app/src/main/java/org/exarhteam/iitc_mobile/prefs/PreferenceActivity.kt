@file:Suppress("DEPRECATION", "OVERRIDE_DEPRECATION") // onBackPressed, getFragmentManager

package org.exarhteam.iitc_mobile.prefs

import android.app.Activity
import android.content.Context
import android.content.res.Resources
import android.os.Bundle
import android.view.MenuItem
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import com.akexorcist.localizationactivity.core.LocalizationActivityDelegate
import com.akexorcist.localizationactivity.core.OnLocaleChangedListener
import org.exarhteam.iitc_mobile.WindowInsetsHelper
import org.exarhteam.iitc_mobile.fragments.MainSettings

class PreferenceActivity : Activity(), OnLocaleChangedListener {
    private val localizationDelegate = LocalizationActivityDelegate(this)

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(localizationDelegate.attachBaseContext(newBase))
    }

    override fun getApplicationContext(): Context =
        localizationDelegate.getApplicationContext(super.getApplicationContext())

    override fun getResources(): Resources = localizationDelegate.getResources(super.getResources())

    // Just override method locale change event
    override fun onBeforeLocaleChanged() {}

    override fun onAfterLocaleChanged() {}

    override fun onResume() {
        super.onResume()
        localizationDelegate.onCreate()
        localizationDelegate.onResume(this)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Fix for proper ActionBar spacing
        val contentView = findViewById<View>(android.R.id.content)
        if (contentView is ViewGroup && contentView.childCount > 0) {
            val mainLayout = contentView.getChildAt(0)
            if (mainLayout is LinearLayout && !mainLayout.fitsSystemWindows) {
                mainLayout.fitsSystemWindows = true
            }
        }

        // Setup window insets for edge-to-edge display
        WindowInsetsHelper.setupPreferenceActivityInsets(this)

        val settings = MainSettings()

        actionBar!!.setHomeButtonEnabled(true)
        actionBar!!.setDisplayHomeAsUpEnabled(true)

        // iitc version
        val bundle = intent.extras
        settings.arguments = bundle

        // Display the fragment as the main content.
        fragmentManager
            .beginTransaction()
            .replace(android.R.id.content, settings)
            .commit()
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        return when (item.itemId) {
            android.R.id.home -> { // exit settings when home button (iitc icon) is pressed
                onBackPressed()
                true
            }
            else -> super.onOptionsItemSelected(item)
        }
    }
}
