package org.exarhteam.iitc_mobile.share

import android.annotation.TargetApi
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.Window
import org.exarhteam.iitc_mobile.IITC_FileManager
import org.exarhteam.iitc_mobile.Log
import org.exarhteam.iitc_mobile.R
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException

@TargetApi(19)
@Suppress("DEPRECATION")
class SaveToFile : Activity(), Runnable {
    private var mData: Uri? = null

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQUEST_SAVE_FILE) {
            if (resultCode != RESULT_OK || data == null) {
                finish()
                return
            }
            mData = data.data
            Thread(this).start()
        }

        super.onActivityResult(requestCode, resultCode, data)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestWindowFeature(Window.FEATURE_INDETERMINATE_PROGRESS)
        setProgressBarIndeterminate(true)
        setProgressBarIndeterminateVisibility(true)

        setContentView(R.layout.dialog_progressbar)

        val intent = intent
        if (!(intent.hasExtra(Intent.EXTRA_STREAM) || intent.hasExtra(Intent.EXTRA_TEXT))) {
            setResult(RESULT_CANCELED)
            finish()
            return
        }

        var filename = intent.getStringExtra(Intent.EXTRA_SUBJECT)
        if (intent.hasExtra(Intent.EXTRA_STREAM)) {
            val src = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)!!
            if (src.lastPathSegment != null) filename = src.lastPathSegment
        }

        val request = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .setType(intent.type)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .putExtra(Intent.EXTRA_TITLE, filename)
        startActivityForResult(request, REQUEST_SAVE_FILE)
    }

    override fun run() {
        val intent = intent
        val data = mData
        if (data == null) {
            finish()
            return
        }

        try {
            val fdOut = contentResolver.openFileDescriptor(data, "w")!!
            val os = FileOutputStream(fdOut.fileDescriptor)

            if (intent.hasExtra(Intent.EXTRA_STREAM)) {
                val src = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)!!
                val fdIn = contentResolver.openFileDescriptor(src, "r")!!
                val input = FileInputStream(fdIn.fileDescriptor)
                IITC_FileManager.copyStream(input, os, true)
            } else if (intent.hasExtra(Intent.EXTRA_TEXT)) {
                os.write(intent.getStringExtra(Intent.EXTRA_TEXT)!!.toByteArray())
                os.close()
            }
            fdOut.close()
        } catch (e: IOException) {
            Log.w("Could not save file!", e)
        }
        finish()
    }

    private companion object {
        const val REQUEST_SAVE_FILE = 1
    }
}
