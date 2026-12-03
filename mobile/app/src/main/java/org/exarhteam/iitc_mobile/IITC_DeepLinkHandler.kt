package org.exarhteam.iitc_mobile

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings

/**
 * Helper class for managing deep link permissions and default handler status
 */
class IITC_DeepLinkHandler(private val activity: Activity?) {

    /**
     * Check if the app is the default handler for Intel Map deep links
     * @return true if app is default handler, false if not, null if can't check or not supported
     */
    fun isDefaultDeepLinkHandler(): Boolean? {
        val activity = activity ?: return null

        // Only show deep link permission button on Android 12+ where system can reset the setting
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return null // Hide button on older Android - system doesn't reset deep link settings
        }

        return try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(IITC_Mobile.getIntelUrl()))
            val resolveInfo = activity.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
            val handler = resolveInfo?.activityInfo ?: return false
            activity.packageName == handler.packageName
        } catch (e: Exception) {
            Log.w("Error checking default deep link handler: " + e.message)
            null
        }
    }

    /**
     * Open app deep link settings for the current app
     * @return true if settings opened successfully
     */
    fun openDeepLinkSettings(): Boolean {
        val activity = activity ?: return false

        return try {
            val intent = Intent(Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS)
            intent.data = Uri.parse("package:" + activity.packageName)
            activity.startActivity(intent)
            true
        } catch (e: Exception) {
            Log.w("Error opening deep link settings: " + e.message)
            false
        }
    }

    /**
     * Show dialog asking user to enable IITC Mobile as default deep link handler
     */
    fun showDeepLinkPermissionDialog() {
        val activity = activity ?: return

        AlertDialog.Builder(activity)
            .setTitle(R.string.deep_link_permission_dialog_title)
            .setMessage(R.string.deep_link_permission_dialog_message)
            .setPositiveButton(R.string.deep_link_permission_dialog_enable) { _, _ -> openDeepLinkSettings() }
            .setNegativeButton(R.string.deep_link_permission_dialog_skip, null)
            .show()
    }
}
