package org.exarhteam.iitc_mobile

import android.app.AlertDialog
import android.content.Context
import android.content.SharedPreferences
import android.preference.PreferenceManager

/**
 * Handles data migrations between app versions
 */
class IITC_MigrationHelper(private val context: Context) {
    @Suppress("DEPRECATION")
    private val prefs: SharedPreferences = PreferenceManager.getDefaultSharedPreferences(context)

    /**
     * Performs all necessary migrations
     */
    fun performMigrations() {
        migrateToSafPlugins()
        migrateFullscreenNavbarDefault()
    }

    /**
     * Migrates plugin preferences from full file paths to filenames only
     * for Storage Access Framework compatibility
     */
    // Log.d with the "Migration" tag is deprecated, kept for the same log output
    @Suppress("DEPRECATION")
    private fun migrateToSafPlugins() {
        if (prefs.getBoolean("saf_plugins_migrated", false)) {
            return
        }

        var hasUserPlugins = false
        val editor = prefs.edit()
        val allPrefs: Map<String, *> = HashMap(prefs.all)

        for ((key, value) in allPrefs) {
            // Check if this is a plugin path
            if (key.startsWith("/") && key.endsWith(".user.js")) {
                if (value is Boolean) {
                    Log.d("Migration", "plugin $key value $value")
                    val filename = key.substring(key.lastIndexOf('/') + 1)
                    editor.putBoolean(filename, value)
                    editor.remove(key)

                    // Track if any user plugins were enabled
                    if (value) {
                        Log.d("Migration", "plugin $key - ENABLED")
                        hasUserPlugins = true
                    }
                }
            }
        }

        // Sync user-location plugin with location settings
        // This ensures that when user-location becomes a standard plugin,
        // it matches the user's location preference setting
        val locationMode = prefs.getString("pref_user_location_mode", "0")
        val locationEnabled = locationMode!! != "0"
        val userLocationPluginEnabled = prefs.getBoolean("user-location.user.js", false)

        if (locationEnabled && !userLocationPluginEnabled) {
            Log.d("Migration", "Enabling user-location plugin to match location settings")
            editor.putBoolean("user-location.user.js", true)
        }

        editor.putBoolean("saf_plugins_migrated", true)
        editor.apply()

        // Show dialog if user had enabled plugins and folder access not granted yet
        if (hasUserPlugins && context is IITC_Mobile) {
            if (!context.fileManager.storageManager.hasPluginsFolderAccess()) {
                showMigrationDialog(context)
            }
        }
    }

    /**
     * Adds FS_NAVBAR (16) to fullscreen defaults for users who never changed the setting
     * Previously the default was {2, 4}; now it is {2, 4, 16}
     */
    private fun migrateFullscreenNavbarDefault() {
        if (prefs.getBoolean("fullscreen_navbar_migrated", false)) {
            return
        }

        val oldDefault: Set<String> = hashSetOf("2", "4")
        val stored = prefs.getStringSet("pref_fullscreen", null)

        if (stored != null && stored == oldDefault) {
            val newValue = HashSet(stored)
            newValue.add("16")
            prefs.edit().putStringSet("pref_fullscreen", newValue).apply()
        }

        prefs.edit().putBoolean("fullscreen_navbar_migrated", true).apply()
    }

    /**
     * Shows dialog explaining the need for folder access after migration
     */
    private fun showMigrationDialog(activity: IITC_Mobile) {
        AlertDialog.Builder(activity)
            .setTitle(R.string.migration_saf_title)
            .setMessage(R.string.migration_saf_message)
            .setPositiveButton(R.string.migration_saf_button_grant) { _, _ ->
                activity.fileManager.storageManager.requestFolderAccess(activity)
            }
            .setNegativeButton(R.string.migration_saf_button_later, null)
            .show()
    }
}
