package org.exarhteam.iitc_mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.Build
import android.preference.PreferenceManager
import androidx.core.app.NotificationCompat
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException

class UpdateChecker(
    private val context: Context,
    private val buildType: String,
    private val currentVersionCode: Int
) {
    @Suppress("DEPRECATION")
    private val preferences: SharedPreferences = PreferenceManager.getDefaultSharedPreferences(context)

    fun checkForUpdates() {
        if (buildType != "beta" && buildType != "release") {
            return
        }

        if (!migratePreferences() && preferences.getBoolean("pref_check_for_updates", true)) {
            Thread {
                try {
                    val client = OkHttpClient()
                    val request = Request.Builder()
                        .url("https://iitc.app/build/$buildType/version_fdroid.txt")
                        .build()
                    client.newCall(request).execute().use { response ->
                        if (response.isSuccessful) {
                            val responseBody = response.body()!!.string()
                            val remoteVersionName = extractVersionName(responseBody)
                            val remoteVersionCode = extractVersionCode(responseBody)

                            if (remoteVersionCode > currentVersionCode) {
                                showUpdateNotification(remoteVersionName)
                            }
                        }
                    }
                } catch (e: IOException) {
                    e.printStackTrace()
                }
            }.start()
        }
    }

    //XXX: migration of previous settings - can be removed some time later
    private fun migratePreferences(): Boolean {
        val sharedPreferences = context.getSharedPreferences(SHARED_PREFS, Context.MODE_PRIVATE)
        val hideForever = sharedPreferences.all[HIDE_FOREVER]
        if (hideForever != null && hideForever as Boolean) {
            val oldPrefsEditor = sharedPreferences.edit()
            oldPrefsEditor.remove(HIDE_FOREVER)
            oldPrefsEditor.apply()

            val newPrefsEditor = preferences.edit()
            newPrefsEditor.putBoolean("pref_check_for_updates", false)
            newPrefsEditor.apply()
            return true
        }
        return false
    }

    private fun extractVersionCode(responseBody: String): Int {
        for (line in responseBody.split("\n")) {
            if (line.startsWith("versionCode=")) {
                return line.substring("versionCode=".length).toInt()
            }
        }
        return -1
    }

    private fun extractVersionName(responseBody: String): String? {
        for (line in responseBody.split("\n")) {
            if (line.startsWith("versionName=")) {
                return line.substring("versionName=".length)
            }
        }
        return null
    }

    private fun showUpdateNotification(remoteVersionName: String?) {
        val channelId = "update_notification_channel"
        val downloadUrl = "https://iitc.app/build/$buildType/IITC_Mobile-$buildType.apk"

        val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                context.getString(R.string.update_notifications_channel_name),
                NotificationManager.IMPORTANCE_HIGH
            )
            notificationManager.createNotificationChannel(channel)
        }

        val downloadIntent = Intent(Intent.ACTION_VIEW, Uri.parse(downloadUrl))

        var pendingIntentFlags = PendingIntent.FLAG_IMMUTABLE
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            pendingIntentFlags = 0
        }
        val downloadPendingIntent = PendingIntent.getActivity(context, 0, downloadIntent, pendingIntentFlags)

        val notificationTitle = context.getString(R.string.update_notifications_title)
        val notificationText = String.format(context.getString(R.string.update_notifications_text), remoteVersionName)
        val notificationActionHideForever = context.getString(R.string.update_notifications_action_hide_forever)
        val builder = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_iitcm)
            .setContentTitle(notificationTitle)
            .setContentText(notificationText)
            .setContentIntent(downloadPendingIntent)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)

        // Add "Hide Forever" action
        val hideForeverIntent = Intent(context, UpdateCheckerReceiver::class.java)
        hideForeverIntent.action = "HIDE_FOREVER"

        var broadcastFlags = PendingIntent.FLAG_UPDATE_CURRENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            broadcastFlags = broadcastFlags or PendingIntent.FLAG_IMMUTABLE
        }
        val hideForeverPendingIntent = PendingIntent.getBroadcast(context, 0, hideForeverIntent, broadcastFlags)

        builder.addAction(R.drawable.ic_action_warning, notificationActionHideForever, hideForeverPendingIntent)

        val notification = builder.build()
        notificationManager.notify(1, notification)
    }

    private companion object {
        const val SHARED_PREFS = "UpdateCheckerPrefs"
        const val HIDE_FOREVER = "HideForever"
    }
}
