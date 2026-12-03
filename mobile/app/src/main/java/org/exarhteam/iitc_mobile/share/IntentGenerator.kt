package org.exarhteam.iitc_mobile.share

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import org.exarhteam.iitc_mobile.Log
import org.exarhteam.iitc_mobile.R
import java.io.UnsupportedEncodingException
import java.net.URLEncoder

class IntentGenerator(private val mContext: Context) {

    private val mPackageManager: PackageManager = mContext.packageManager

    private fun containsCopyIntent(targets: List<Intent>): Boolean {
        for (intent in targets) {
            for (handler in KNOWN_COPY_HANDLERS) {
                if (handler == intent.component) return true
            }
        }
        return false
    }

    private fun resolveTargets(intent: Intent): ArrayList<Intent> {
        val packageName = mContext.packageName

        var flags = 0
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags = PackageManager.MATCH_ALL
        }

        @Suppress("DEPRECATION")
        val activityList = mPackageManager.queryIntentActivities(intent, flags)
        @Suppress("DEPRECATION")
        val defaultTarget = mPackageManager.resolveActivity(intent, flags)

        val list = ArrayList<Intent>(activityList.size)

        for (resolveInfo in activityList) {
            val activity = resolveInfo.activityInfo
            val component = ComponentName(activity.packageName, activity.name)

            // remove IITCm from list (we only want other apps)
            if (activity.packageName == packageName) continue

            // bug in package manager. not exported activities shouldn't even appear here
            // (usually you would have to compare the package name as well, but since we ignore our own activities,
            // this isn't necessary)
            if (!activity.exported) continue

            val targetIntent = Intent(intent)
                .setComponent(component)
                .putExtra(EXTRA_FLAG_TITLE, activity.loadLabel(mPackageManager))

            if (defaultTarget != null &&
                resolveInfo.activityInfo.name == defaultTarget.activityInfo.name &&
                resolveInfo.activityInfo.packageName == defaultTarget.activityInfo.packageName
            ) {
                targetIntent.putExtra(EXTRA_FLAG_IS_DEFAULT, true)
            }

            list.add(targetIntent)
        }

        return list
    }

    fun cleanup(intent: Intent) {
        intent.removeExtra(EXTRA_FLAG_IS_DEFAULT)
        intent.removeExtra(EXTRA_FLAG_TITLE)
    }

    fun getBrowserIntents(title: String?, url: String): List<Intent> {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
            .addCategory(Intent.CATEGORY_BROWSABLE)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            intent.addFlags(Intent.FLAG_ACTIVITY_REQUIRE_NON_BROWSER)
        }

        return ensureCopyIntentPresent(intent, resolveTargets(intent))
    }

    fun getGeoIntents(title: String?, mLl: String, mZoom: Int): ArrayList<Intent> {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(String.format("geo:%s?z=%d", mLl, mZoom)))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        val targets = resolveTargets(intent)

        // According to https://developer.android.com/guide/components/intents-common.html, markers can be labeled.
        // Unfortunately, only Google Maps supports this, most other apps fail
        for (target in targets) {
            val cn = target.component!!
            if ("com.google.android.apps.maps" == cn.packageName) {
                try {
                    val encodedTitle = URLEncoder.encode(title, "UTF-8")
                    target.data = Uri.parse(String.format("geo:0,0?q=%s%%20(%s)&z=%d", mLl, encodedTitle, mZoom))
                } catch (e: UnsupportedEncodingException) {
                    Log.w(e)
                }
                break
            }
        }

        return targets
    }

    /**
     * get a list of intents capable of sharing a plain text string
     *
     * @param title description of the shared string
     * @param text the string to be shared
     * @param contentType MIME type
     */
    fun getShareIntents(title: String?, text: String?, contentType: String?): List<Intent> {
        val intent = Intent(Intent.ACTION_SEND)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .setType(contentType)
            .putExtra(Intent.EXTRA_SUBJECT, title)
            .putExtra(Intent.EXTRA_TEXT, text)

        return ensureCopyIntentPresent(intent, resolveTargets(intent))
    }

    private fun ensureCopyIntentPresent(intent: Intent, targets: MutableList<Intent>): List<Intent> {
        if (!containsCopyIntent(targets)) {
            // add SendToClipboard intent in case Drive is not installed
            targets.add(
                Intent(intent)
                    .setComponent(ComponentName(mContext, SendToClipboard::class.java))
                    .putExtra(EXTRA_FLAG_TITLE, mContext.getString(R.string.activity_share_to_clipboard))
            )
        }

        return targets
    }

    /**
     * get a list of intents capable of sharing the given content
     *
     * @param uri URI of a file to share
     * @param type MIME type of the file
     */
    fun getShareIntents(uri: Uri, type: String?): ArrayList<Intent> {
        val intent = Intent(Intent.ACTION_SEND)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .setType(type)
            .putExtra(Intent.EXTRA_SUBJECT, uri.lastPathSegment)
            .putExtra(Intent.EXTRA_STREAM, uri)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        val targets = resolveTargets(intent)

        targets.add(
            Intent(intent)
                .setComponent(ComponentName(mContext, SaveToFile::class.java))
                .putExtra(EXTRA_FLAG_TITLE, mContext.getString(R.string.activity_save_to_file))
        )

        return targets
    }

    companion object {
        private const val EXTRA_FLAG_IS_DEFAULT = "IITCM_IS_DEFAULT"
        private const val EXTRA_FLAG_TITLE = "IITCM_TITLE"
        private val KNOWN_COPY_HANDLERS = hashSetOf(
            ComponentName(
                "com.google.android.apps.docs",
                "com.google.android.apps.docs.app.SendTextToClipboardActivity"
            ),
            ComponentName(
                "com.aokp.romcontrol",
                "com.aokp.romcontrol.ShareToClipboard"
            )
        )

        @JvmStatic
        fun getTitle(intent: Intent): String {
            var title = ""
            if (intent.hasExtra(EXTRA_FLAG_TITLE)) {
                title = intent.getCharSequenceExtra(EXTRA_FLAG_TITLE)!!.toString()
            }

            // Samsung WiFi Direct Sharing seems to not provide a title.
            // Not directly reproducible without having a Samsung device.

            if ("" == title) {
                Log.w(
                    "Intent has no title!\n" +
                        "Intent:\n" + intent.toUri(Intent.URI_INTENT_SCHEME) + "\n" +
                        "Extras:\n" + intent.extras!!.toString()
                )
                return "unknown"
            }

            return title
        }

        @JvmStatic
        fun isDefault(intent: Intent): Boolean {
            return intent.hasExtra(EXTRA_FLAG_IS_DEFAULT) && intent.getBooleanExtra(EXTRA_FLAG_IS_DEFAULT, false)
        }
    }
}
