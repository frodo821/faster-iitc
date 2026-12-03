package org.exarhteam.iitc_mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.preference.PreferenceManager
import androidx.core.app.NotificationManagerCompat

class UpdateCheckerReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if ("HIDE_FOREVER" == intent.action) {
            @Suppress("DEPRECATION")
            val sharedPreferences = PreferenceManager.getDefaultSharedPreferences(context)
            val editor = sharedPreferences.edit()
            editor.putBoolean("pref_check_for_updates", false)
            editor.apply()

            // Cancel the notification
            val notificationManager = NotificationManagerCompat.from(context)
            notificationManager.cancel(1)
        }
    }
}
