package org.exarhteam.iitc_mobile.share

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import org.exarhteam.iitc_mobile.R

class SendToClipboard : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: intent.data!!.toString()

        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

        val clip = ClipData.newPlainText("Copied Text ", text)
        clipboard.setPrimaryClip(clip)

        Toast.makeText(this, R.string.msg_copied, Toast.LENGTH_SHORT).show()

        finish()
        setResult(RESULT_OK)
    }

    companion object {
        @JvmStatic
        fun clipboard(context: Context, text: String?): Intent {
            val intent = Intent()
            intent.component = ComponentName(context, SendToClipboard::class.java)
            intent.putExtra(Intent.EXTRA_TEXT, text)
            return intent
        }
    }
}
