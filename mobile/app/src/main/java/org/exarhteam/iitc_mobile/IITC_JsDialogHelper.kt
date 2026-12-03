/*
 * Copyright (C) 2013 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// package android.webkit;
package org.exarhteam.iitc_mobile

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Context
import android.content.DialogInterface
import android.view.LayoutInflater
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.URLUtil
import android.webkit.WebView
import android.widget.EditText
import android.widget.TextView
import java.net.MalformedURLException
import java.net.URL

/**
 * Helper class to create JavaScript dialogs. It is used by
 * different WebView implementations.
 *
 * @hide Helper class for internal use
 */
class IITC_JsDialogHelper(
    private val mType: Int,
    view: WebView,
    private val mUrl: String?,
    private val mMessage: String?,
    private val mDefaultValue: String?,
    private val mResult: JsResult
) {

    init {
        showDialog(view.context)
    }

    @SuppressLint("InflateParams")
    private fun showDialog(context: Context) {
        val title: String?
        val displayMessage: String?
        val positiveTextId: Int
        val negativeTextId: Int
        if (mType == UNLOAD) {
            title = context.getString(R.string.js_dialog_before_unload_title)
            displayMessage = context.getString(R.string.js_dialog_before_unload, mMessage)
            positiveTextId = R.string.js_dialog_before_unload_positive_button
            negativeTextId = R.string.js_dialog_before_unload_negative_button
        } else {
            title = getJsDialogTitle(context)
            displayMessage = mMessage
            positiveTextId = android.R.string.ok
            negativeTextId = android.R.string.cancel
        }
        val builder = AlertDialog.Builder(context)
        builder.setTitle(title)
        builder.setOnCancelListener(CancelListener())
        if (mType != PROMPT) {
            builder.setMessage(displayMessage)
            builder.setPositiveButton(positiveTextId, PositiveListener(null))
        } else {
            val view = LayoutInflater.from(context).inflate(R.layout.js_prompt, null)
            val edit = view.findViewById<EditText>(R.id.value)
            edit.setText(mDefaultValue)
            builder.setPositiveButton(positiveTextId, PositiveListener(edit))
            view.findViewById<TextView>(R.id.message).text = mMessage
            builder.setView(view)
        }
        if (mType != ALERT) {
            builder.setNegativeButton(negativeTextId, CancelListener())
        }
        builder.show()
    }

    private inner class CancelListener : DialogInterface.OnCancelListener, DialogInterface.OnClickListener {
        override fun onCancel(dialog: DialogInterface?) {
            mResult.cancel()
        }

        override fun onClick(dialog: DialogInterface?, which: Int) {
            mResult.cancel()
        }
    }

    private inner class PositiveListener(private val mEdit: EditText?) : DialogInterface.OnClickListener {
        override fun onClick(dialog: DialogInterface?, which: Int) {
            if (mEdit == null) {
                mResult.confirm()
            } else {
                (mResult as JsPromptResult).confirm(mEdit.text.toString())
            }
        }
    }

    private fun getJsDialogTitle(context: Context): String? {
        var title = mUrl
        if (URLUtil.isDataUrl(mUrl)) {
            // For data: urls, we just display 'JavaScript' similar to Chrome.
            title = context.getString(R.string.js_dialog_title_default)
        } else {
            try {
                val alertUrl = URL(mUrl)
                // For example: "The page at 'http://www.mit.edu' says:"
                title = context.getString(R.string.js_dialog_title, alertUrl.protocol + "://" + alertUrl.host)
            } catch (ex: MalformedURLException) {
                // do nothing. just use the url as the title
            }
        }
        return title
    }

    fun shouldInterrupt(): Boolean {
        return true
    }

    companion object {
        // Dialog types
        const val ALERT = 1
        const val CONFIRM = 2
        const val PROMPT = 3
        const val UNLOAD = 4
    }
}
