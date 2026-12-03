@file:Suppress("DEPRECATION", "OVERRIDE_DEPRECATION") // android.preference.PreferenceFragment

package org.exarhteam.iitc_mobile.fragments

import android.os.Bundle
import android.preference.PreferenceFragment
import android.preference.PreferenceScreen
import android.widget.Toast
import org.exarhteam.iitc_mobile.IITC_FileManager
import org.exarhteam.iitc_mobile.IITC_PluginManager
import org.exarhteam.iitc_mobile.IITC_StorageManager
import org.exarhteam.iitc_mobile.R
import org.exarhteam.iitc_mobile.prefs.PluginInfo
import org.exarhteam.iitc_mobile.prefs.PluginPreference
import org.exarhteam.iitc_mobile.prefs.PluginPreferenceActivity

/**
 * Fragment for displaying and managing plugins in a specific category.
 */
class PluginsFragment : PreferenceFragment() {

    private lateinit var mStorageManager: IITC_StorageManager

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // just a dummy to get the preferenceScreen
        addPreferencesFromResource(R.xml.pluginspreference)

        // alphabetical order
        preferenceScreen.isOrderingAsAdded = false

        // Initialize storage manager
        mStorageManager = IITC_FileManager(activity).storageManager

        val arguments = arguments
        if (arguments != null) {
            // get plugins category for this fragments and plugins list
            val category = arguments.getString("category")
            val userPlugin = arguments.getBoolean("userPlugin")
            val prefs = PluginPreferenceActivity.getPluginInfo(category, userPlugin)

            // add plugin checkbox preferences
            val preferenceScreen = preferenceScreen
            if (prefs != null) {
                for (pluginInfo in prefs) {
                    preferenceScreen.addPreference(createPluginPreference(prefs, preferenceScreen, pluginInfo))
                }
            }

            // set action bar stuff
            val bar = activity.actionBar!!
            bar.title = getString(R.string.pref_plugins) + ": " + category
            bar.setDisplayHomeAsUpEnabled(true)
        }
    }

    private fun createPluginPreference(
        prefs: ArrayList<PluginInfo>,
        preferenceScreen: PreferenceScreen,
        pluginInfo: PluginInfo
    ): PluginPreference {
        val preference = PluginPreference(activity)
        preference.setDefaultValue(false)
        preference.isPersistent = true
        preference.pluginInfo = pluginInfo

        if (pluginInfo.isUserPlugin) {
            preference.onConfirmDelete = Runnable {
                if (deletePlugin(pluginInfo)) {
                    Toast.makeText(activity, getString(R.string.plugin_deleted, pluginInfo.name), Toast.LENGTH_SHORT)
                        .show()
                    prefs.remove(pluginInfo)
                    preferenceScreen.removePreference(preference)
                } else {
                    Toast.makeText(activity, getString(R.string.plugin_delete_failed), Toast.LENGTH_SHORT).show()
                }
            }
        }
        return preference
    }

    private fun deletePlugin(pluginInfo: PluginInfo): Boolean {
        val pluginId = pluginInfo.key

        // Get the actual plugin from PluginManager to find the file
        val plugin = IITC_PluginManager.getInstance().getPlugin(pluginId)

        if (plugin == null || !plugin.isUser) {
            return false
        }

        return mStorageManager.deletePlugin(plugin.file!!.uri.toString())
    }
}
