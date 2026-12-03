package org.exarhteam.iitc_mobile

import android.app.Activity
import android.app.AlertDialog
import android.content.SharedPreferences
import android.os.Environment
import android.preference.PreferenceManager
import android.text.Html
import android.text.method.LinkMovementMethod
import android.widget.CheckBox
import android.widget.TextView

class IITC_NotificationHelper(private val mActivity: Activity) {

    @Suppress("DEPRECATION")
    private val mPrefs: SharedPreferences = PreferenceManager.getDefaultSharedPreferences(mActivity)
    private var mDialogs = 0

    @Suppress("DEPRECATION")
    fun showNotice(which: Int) {
        if ((mPrefs.getInt("pref_messages", 0) and which) != 0 || (mDialogs and which) != 0) return

        val text: String = when (which) {
            NOTICE_INFO -> mActivity.getString(R.string.notice_info)
            NOTICE_EXTPLUGINS -> String.format(
                mActivity.getString(R.string.notice_extplugins),
                Environment.getExternalStorageDirectory().path + "/IITC_Mobile/plugins/"
            )
            NOTICE_SHARING -> mActivity.getString(R.string.notice_sharing)
            else -> return
        }

        val content = mActivity.layoutInflater.inflate(R.layout.dialog_notice, null)
        val message = content.findViewById<TextView>(R.id.tv_notice)!!
        message.text = Html.fromHtml(text)
        message.movementMethod = LinkMovementMethod.getInstance()

        val dialog = AlertDialog.Builder(mActivity)
            .setView(content)
            .setCancelable(true)
            .setPositiveButton(android.R.string.ok) { dialog, _ -> dialog.cancel() }
            .create()
        dialog.setOnDismissListener {
            mDialogs = mDialogs and which.inv()
            if (content.findViewById<CheckBox>(R.id.cb_do_not_show_again)!!.isChecked) {
                var value = mPrefs.getInt("pref_messages", 0)
                value = value or which

                mPrefs
                    .edit()
                    .putInt("pref_messages", value)
                    .commit()
            }
        }

        mDialogs = mDialogs or which
        dialog.show()
    }

    companion object {
        const val NOTICE_INFO = 1 shl 1
        const val NOTICE_EXTPLUGINS = 1 shl 3
        const val NOTICE_SHARING = 1 shl 4
        // next one would be 1<<5; (this results in 1,2,4,8,...)
    }
}
