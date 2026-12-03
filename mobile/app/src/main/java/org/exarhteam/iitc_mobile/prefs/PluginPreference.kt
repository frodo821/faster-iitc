@file:Suppress("DEPRECATION", "OVERRIDE_DEPRECATION") // android.preference

package org.exarhteam.iitc_mobile.prefs

import android.app.AlertDialog
import android.content.Context
import android.net.Uri
import android.preference.CheckBoxPreference
import android.view.ContextMenu
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import org.exarhteam.iitc_mobile.R
import org.exarhteam.iitc_mobile.share.ShareActivity

// multiline checkbox preference
class PluginPreference(context: Context) : CheckBoxPreference(context) {

    var onConfirmDelete: Runnable? = null

    var pluginInfo: PluginInfo? = null
        set(pluginInfo) {
            field = pluginInfo
            key = pluginInfo!!.key
            title = pluginInfo.name
            summary = pluginInfo.description
        }

    override fun onBindView(view: View) {
        super.onBindView(view)
        makeMultiline(view)
        if (pluginInfo!!.isUserPlugin) {
            setupContextMenu(view)
        }
    }

    protected fun makeMultiline(view: View) {
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) {
                makeMultiline(view.getChildAt(index))
            }
        } else if (view is TextView) {
            view.isSingleLine = false
            view.ellipsize = null
        }
    }

    private fun setupContextMenu(view: View) {
        view.setOnCreateContextMenuListener { menu, _, _ ->
            val info = pluginInfo!!
            val downloadURL = info.downloadURL
            val updateURL = info.updateURL
            if (downloadURL != null) {
                addShareUrlMenuItem(menu, R.string.menu_share_plugin_download_url, downloadURL)
            }
            if (updateURL != null && updateURL != downloadURL) {
                addShareUrlMenuItem(menu, R.string.menu_share_plugin_update_url, updateURL)
            }
            val sharePluginMenu = menu.add(R.string.menu_share_plugin_file)
            sharePluginMenu.setOnMenuItemClickListener {
                val uriString = pluginInfo!!.documentFileUri
                if (uriString != null) {
                    val uri = Uri.parse(uriString)
                    context.startActivity(ShareActivity.forUri(context, uri, "application/javascript"))
                }
                true
            }
            val deleteItem = menu.add(R.string.menu_delete_plugin)
            deleteItem.setOnMenuItemClickListener {
                val context = context
                AlertDialog.Builder(context)
                    .setMessage(context.getString(R.string.delete_plugin_question, title))
                    .setPositiveButton(R.string.button_confirm_description) { _, _ -> confirmDelete() }
                    .setNegativeButton(R.string.button_cancel_description) { _, _ -> }
                    .show()
                true
            }
        }
        view.setOnClickListener { onClick() }
    }

    private fun addShareUrlMenuItem(menu: ContextMenu, menuItemTextId: Int, url: String) {
        val menuItem = menu.add(menuItemTextId)
        menuItem.setOnMenuItemClickListener {
            context.startActivity(ShareActivity.forUrl(context, pluginInfo!!.name, url))
            true
        }
    }

    private fun confirmDelete() {
        // disable the option to prevent plugin from loading
        isChecked = false
        onConfirmDelete?.run()
    }
}
