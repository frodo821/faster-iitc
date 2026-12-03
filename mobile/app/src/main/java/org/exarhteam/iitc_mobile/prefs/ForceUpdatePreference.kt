@file:Suppress("DEPRECATION", "OVERRIDE_DEPRECATION") // android.preference

package org.exarhteam.iitc_mobile.prefs

import android.app.AlertDialog
import android.content.Context
import android.preference.Preference
import android.preference.PreferenceManager
import android.util.AttributeSet
import org.exarhteam.iitc_mobile.R

class ForceUpdatePreference(context: Context, attrs: AttributeSet?) : Preference(context, attrs) {

    override fun onClick() {
        super.onClick()
        AlertDialog.Builder(context)
            .setTitle(R.string.pref_force_plugin_update)
            .setMessage(R.string.pref_force_plugin_update_sum)
            .setCancelable(true)
            .setPositiveButton(android.R.string.ok) { dialog, _ ->
                PreferenceManager.getDefaultSharedPreferences(context)
                    .edit()
                    .putLong("pref_last_plugin_update", 0)
                    .apply()
                dialog.cancel()
            }
            .setNegativeButton(android.R.string.cancel) { dialog, _ -> dialog.cancel() }
            .create()
            .show()
    }
}
