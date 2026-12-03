@file:Suppress("DEPRECATION", "OVERRIDE_DEPRECATION") // android.preference, ProgressDialog

package org.exarhteam.iitc_mobile.fragments

import android.app.AlertDialog
import android.app.ProgressDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.preference.ListPreference
import android.preference.Preference
import android.preference.PreferenceCategory
import android.preference.PreferenceFragment
import android.preference.PreferenceManager
import android.preference.PreferenceScreen
import android.text.InputType
import android.view.ViewGroup
import android.widget.EditText
import android.widget.Toast
import android.widget.Toolbar
import org.exarhteam.iitc_mobile.BuildConfig
import org.exarhteam.iitc_mobile.IntroActivity
import org.exarhteam.iitc_mobile.Log
import org.exarhteam.iitc_mobile.R
import org.exarhteam.iitc_mobile.WindowInsetsHelper
import org.exarhteam.iitc_mobile.channel.Channel
import org.exarhteam.iitc_mobile.channel.ChannelDownloader
import org.exarhteam.iitc_mobile.channel.ChannelManager
import org.exarhteam.iitc_mobile.prefs.AboutDialogPreference
import org.exarhteam.iitc_mobile.prefs.DeepLinkPermissionPreference
import org.exarhteam.iitc_mobile.prefs.ShareDebugInfoPreference

class MainSettings : PreferenceFragment() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        addPreferencesFromResource(R.xml.preferences)

        // set versions
        val iitcVersion = arguments.getString("iitc_version")
        val originalUserAgent = arguments.getString("iitc_originalUserAgent")
        val userAgent = arguments.getString("iitc_userAgent")

        var buildVersion: String? = "unknown"

        val pm = activity.packageManager
        try {
            val info = pm.getPackageInfo(activity.packageName, 0)
            buildVersion = info.versionName
        } catch (e: PackageManager.NameNotFoundException) {
            Log.w(e)
        }

        // Button to open the start screen
        val showAppintroScreen = findPreference("show_appintro_screen")
        showAppintroScreen.setOnPreferenceClickListener {
            val i = Intent(activity, IntroActivity::class.java)
            startActivity(i)
            true
        }

        val prefLanguage = findPreference("pref_language")
        prefLanguage.setOnPreferenceChangeListener { _, _ ->
            activity.recreate()
            true
        }

        val prefShareDebug = findPreference("pref_debug_info") as ShareDebugInfoPreference
        prefShareDebug.setVersions(iitcVersion, buildVersion)
        prefShareDebug.setUserAgents(originalUserAgent, userAgent)

        val prefAbout = findPreference("pref_about") as AboutDialogPreference
        prefAbout.setVersions(iitcVersion, buildVersion)

        val prefUserLocationMode = findPreference("pref_user_location_mode") as ListPreference
        prefUserLocationMode.setOnPreferenceChangeListener { preference, newValue ->
            val mode = Integer.parseInt(newValue as String)
            preference.summary = resources.getStringArray(R.array.pref_user_location_titles)[mode]
            true
        }

        val value = preferenceManager.sharedPreferences.getString("pref_user_location_mode", "0")
        val mode = Integer.parseInt(value!!)
        prefUserLocationMode.summary = resources.getStringArray(R.array.pref_user_location_titles)[mode]

        // picture-in-picture needs Android 8.0 and a device that offers it
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.O ||
            !activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
        ) {
            (findPreference("pref_ui_cat") as PreferenceCategory).removePreference(findPreference("pref_pip_aspect"))
        }

        if (!BuildConfig.ENABLE_CHECK_APP_UPDATES) {
            val updateCheckPref = findPreference("pref_check_for_updates")
            val category = findPreference("pref_mics") as PreferenceCategory
            category.removePreference(updateCheckPref)
        }

        // Update channel preference
        val prefChannel = findPreference("pref_update_channel") as ListPreference?
        prefChannel?.setOnPreferenceChangeListener { _, newValue ->
            val channelKey = newValue as String
            val channel = Channel.fromKey(channelKey)

            if (channel == Channel.CUSTOM) {
                showCustomChannelUrlDialog { syncChannel() }
                return@setOnPreferenceChangeListener true
            }

            if (channel.isRemote) {
                syncChannel()
            }
            true
        }

        // Force channel update button
        val prefForceChannel = findPreference("pref_force_channel_update")
        prefForceChannel?.setOnPreferenceClickListener {
            val channelManager = ChannelManager.getInstance()
            if (channelManager != null && channelManager.currentChannel.isRemote) {
                syncChannel()
            } else {
                Toast.makeText(activity, R.string.channel_builtin, Toast.LENGTH_SHORT).show()
            }
            true
        }
    }

    private fun showCustomChannelUrlDialog(onConfirm: (() -> Unit)?) {
        val channelManager = ChannelManager.getInstance()
        if (channelManager == null || activity == null) return

        val input = EditText(activity)
        input.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
        input.setText(channelManager.customChannelUrl)
        input.hint = "https://"

        val dialog = AlertDialog.Builder(activity)
            .setTitle(R.string.pref_custom_channel_url)
            .setView(input)
            .setPositiveButton(android.R.string.ok) { _, _ ->
                val url = input.text.toString().trim()
                channelManager.customChannelUrl = url
                onConfirm?.invoke()
            }
            .setNeutralButton("PR", null)
            .setNegativeButton(android.R.string.cancel, null)
            .show()

        dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
            input.setText("https://iitc.app/build/artifact/PR")
            input.setSelection(input.text.length)
            input.requestFocus()
        }
    }

    private fun syncChannel() {
        val channelManager = ChannelManager.getInstance()
        if (channelManager == null || activity == null) return

        val progress = ProgressDialog(activity)
        progress.setMessage(getString(R.string.channel_downloading))
        progress.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL)
        progress.setCancelable(false)
        progress.show()

        Thread {
            channelManager.syncChannel(object : ChannelDownloader.Callback {
                override fun onProgress(current: Int, total: Int) {
                    activity?.runOnUiThread {
                        progress.max = total
                        progress.progress = current
                    }
                }

                override fun onComplete() {
                    PreferenceManager.getDefaultSharedPreferences(activity)
                        .edit()
                        .putLong("pref_last_channel_sync", System.currentTimeMillis())
                        .apply()
                    activity?.runOnUiThread {
                        progress.dismiss()
                        Toast.makeText(activity, R.string.channel_download_complete, Toast.LENGTH_SHORT).show()
                    }
                }

                override fun onError(message: String?) {
                    activity?.runOnUiThread {
                        progress.dismiss()
                        Toast.makeText(activity, R.string.channel_download_failed, Toast.LENGTH_SHORT).show()
                    }
                }
            })
        }.start()
    }

    override fun onResume() {
        super.onResume()

        // Notify deep link preference about activity resume
        val deepLinkPref = findPreference("pref_deep_link_permission") as DeepLinkPermissionPreference?
        deepLinkPref?.setParentCategory(findPreference("pref_tweaks_cat") as PreferenceCategory?)
    }

    // we want a home button + HomeAsUpEnabled in nested preferences
    // for some odd reasons android is not able to do this by default
    // so we need some additional hacks...
    // thx to http://stackoverflow.com/a/16800527/2638486 !!
    override fun onPreferenceTreeClick(preferenceScreen: PreferenceScreen?, preference: Preference): Boolean {
        val title = preference.title!!.toString()
        if (title == getString(R.string.pref_advanced_options) || title == getString(R.string.pref_about_title)) {
            initializeActionBar(preference as PreferenceScreen)
        }
        return super.onPreferenceTreeClick(preferenceScreen, preference)
    }

    companion object {
        // Apply custom home button area click listener to close the PreferenceScreen
        // because PreferenceScreens are dialogs which swallow
        // events instead of passing to the activity
        // Related Issue: https://code.google.com/p/android/issues/detail?id=4611
        @JvmStatic
        fun initializeActionBar(preferenceScreen: PreferenceScreen) {
            val dialog = preferenceScreen.dialog ?: return

            dialog.actionBar?.setDisplayHomeAsUpEnabled(true)

            // Setup window insets for the dialog
            WindowInsetsHelper.setupDialogInsets(dialog)

            // PreferenceScreen opens as a Dialog whose action bar uses a Toolbar.
            // Toolbar handles navigation clicks via setNavigationOnClickListener.
            // Find the Toolbar after layout and attach a dismiss listener.
            dialog.window!!.decorView.post {
                val toolbar = findToolbar(dialog.window!!.decorView as ViewGroup)
                toolbar?.setNavigationOnClickListener { dialog.dismiss() }
            }
        }

        private fun findToolbar(group: ViewGroup): Toolbar? {
            for (i in 0 until group.childCount) {
                val child = group.getChildAt(i)
                if (child is Toolbar) {
                    return child
                }
                if (child is ViewGroup) {
                    val toolbar = findToolbar(child)
                    if (toolbar != null) return toolbar
                }
            }
            return null
        }
    }
}
