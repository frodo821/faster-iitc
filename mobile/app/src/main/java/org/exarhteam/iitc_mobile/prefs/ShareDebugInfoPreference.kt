@file:Suppress("DEPRECATION", "OVERRIDE_DEPRECATION") // android.preference, Html.fromHtml(String)

package org.exarhteam.iitc_mobile.prefs

import android.app.AlertDialog
import android.content.Context
import android.os.Build
import android.preference.Preference
import android.preference.PreferenceManager
import android.text.Html
import android.util.AttributeSet
import android.view.LayoutInflater
import android.view.View
import android.widget.Button
import android.widget.TextView
import org.exarhteam.iitc_mobile.BuildConfig
import org.exarhteam.iitc_mobile.IITC_PluginManager
import org.exarhteam.iitc_mobile.R
import org.exarhteam.iitc_mobile.share.SendToClipboard
import org.exarhteam.iitc_mobile.share.ShareActivity

class ShareDebugInfoPreference(context: Context, attrs: AttributeSet?) : Preference(context, attrs) {
    private var iitcVersion: String? = null
    private var buildVersion: String? = null
    private var originalUserAgent: String? = null
    private var userAgent: String? = null

    override fun onClick() {
        super.onClick()

        val layoutInflater = context.getSystemService(Context.LAYOUT_INFLATER_SERVICE) as LayoutInflater
        val dialogView = layoutInflater.inflate(R.layout.debug_info_dialog, null)

        dialogView.findViewById<TextView>(R.id.debug_info_dialog_text).text = Html.fromHtml(createDialogText())

        val dialog = AlertDialog.Builder(context)
            .setTitle(R.string.debug_info_dialog_title)
            .setView(dialogView)
            .create()

        val shareBtn = dialogView.findViewById<Button>(R.id.btnShare)
        shareBtn.setOnClickListener { v ->
            v.context.startActivity(ShareActivity.forString(v.context, getDialogText(dialogView)))
        }

        val copyBtn = dialogView.findViewById<Button>(R.id.btnCopy)
        copyBtn.setOnClickListener { v ->
            v.context.startActivity(SendToClipboard.clipboard(v.context, getDialogText(dialogView)))
        }

        val okBtn = dialogView.findViewById<Button>(R.id.btnOk)
        okBtn.setOnClickListener { dialog.cancel() }

        dialog.show()
    }

    private fun createDialogText(): String {
        val manufacturer = Build.MANUFACTURER
        val model = Build.MODEL
        val version = Build.VERSION.SDK_INT
        val versionRelease = Build.VERSION.RELEASE

        return context.getString(
            R.string.debug_info_dialog_text, manufacturer, model, version, versionRelease, buildVersion,
            BuildConfig.BUILD_TYPE, iitcVersion, originalUserAgent, userAgent,
            getBooleanDescription("pref_fake_user_agent", false), getUserPluginCount()
        )
    }

    private fun getDialogText(dialogView: View): String =
        dialogView.findViewById<TextView>(R.id.debug_info_dialog_text).text.toString()

    private fun getUserPluginCount(): Int {
        val preferences = PreferenceManager.getDefaultSharedPreferences(context)
        return IITC_PluginManager.getInstance().getEnabledUserPluginCount(preferences)
    }

    private fun getBooleanDescription(prefPopup: String, defaultValue: Boolean): String {
        val value = sharedPreferences.getBoolean(prefPopup, defaultValue)
        if (value) {
            return context.getString(R.string.pref_enabled)
        }
        return context.getString(R.string.pref_disabled)
    }

    fun setVersions(iitcVersion: String?, buildVersion: String?) {
        this.iitcVersion = iitcVersion
        this.buildVersion = buildVersion
    }

    fun setUserAgents(originalUserAgent: String?, userAgent: String?) {
        this.originalUserAgent = originalUserAgent
        this.userAgent = userAgent
    }
}
