@file:Suppress("DEPRECATION", "OVERRIDE_DEPRECATION") // android.preference.PreferenceActivity and friends

package org.exarhteam.iitc_mobile.prefs

import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.preference.PreferenceActivity
import android.preference.PreferenceActivity.Header
import android.text.InputType
import android.view.LayoutInflater
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ListAdapter
import android.widget.TextView
import android.widget.Toast
import org.exarhteam.iitc_mobile.IITC_FileManager
import org.exarhteam.iitc_mobile.IITC_NotificationHelper
import org.exarhteam.iitc_mobile.IITC_PluginManager
import org.exarhteam.iitc_mobile.IITC_StorageManager
import org.exarhteam.iitc_mobile.Log
import org.exarhteam.iitc_mobile.R
import org.exarhteam.iitc_mobile.fragments.PluginsFragment
import java.util.TreeMap

/**
 * Preference activity for managing IITC plugins.
 */
class PluginPreferenceActivity : PreferenceActivity() {

    private var mHeaders: MutableList<Header>? = null

    private lateinit var mFileManager: IITC_FileManager

    private var mLastFolderAccessState = false
    private var mFolderAccessStateInitialized = false

    override fun setListAdapter(adapter: ListAdapter?) {
        // mHeaders is null on state restore (onBuildHeaders skipped); invalidateHeaders() in onCreate rebuilds
        val headers = mHeaders
        if (adapter == null || headers == null) {
            super.setListAdapter(adapter)
        } else {
            super.setListAdapter(HeaderAdapter(this, headers))
        }
    }

    override fun onBuildHeaders(target: MutableList<Header>) {
        mHeaders = target

        actionBar!!.setDisplayHomeAsUpEnabled(true)

        // notify about external plugins
        val nh = IITC_NotificationHelper(this)
        nh.showNotice(IITC_NotificationHelper.NOTICE_EXTPLUGINS)

        // Always rebuild plugin data to catch new installations
        setUpPluginPreferenceScreen()
        addHeaders()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // on tablets, select a default fragment BEFORE calling super onCreate
        // otherwise the application will crash, because the first header (the
        // category) does not have a fragment assigned
        if (onIsMultiPane()) {
            intent.putExtra(PreferenceActivity.EXTRA_SHOW_FRAGMENT, PluginsFragment::class.java.name)
        }

        mFileManager = IITC_FileManager(this)

        val uri = intent.data
        if (uri != null) {
            mFileManager.installPlugin(uri, true)
        }

        // state restore re-creates fragments inside super.onCreate before onBuildHeaders runs;
        // populate plugin data up front so fragments can read sAssetPlugins/sUserPlugins
        if (savedInstanceState != null) {
            setUpPluginPreferenceScreen()
        }

        super.onCreate(savedInstanceState)

        // state restore skips onBuildHeaders; force rebuild to populate mHeaders
        if (mHeaders == null) {
            invalidateHeaders()
        }

        // Fix for legacy PreferenceActivity not setting fitsSystemWindows on some devices
        val contentView = findViewById<View>(android.R.id.content)
        if (contentView is ViewGroup && contentView.childCount > 0) {
            val mainLayout = contentView.getChildAt(0)
            if (mainLayout is LinearLayout && !mainLayout.fitsSystemWindows) {
                mainLayout.fitsSystemWindows = true
            }
        }
    }

    override fun onResume() {
        super.onResume()

        // Check if folder access state has changed since last check
        val currentFolderAccess = mFileManager.storageManager.hasPluginsFolderAccess()

        if (!mFolderAccessStateInitialized) {
            // First time - store the state
            mLastFolderAccessState = currentFolderAccess
            mFolderAccessStateInitialized = true
        } else if (currentFolderAccess != mLastFolderAccessState) {
            // State changed - invalidate headers to reload plugins
            invalidateHeaders()
            mLastFolderAccessState = currentFolderAccess
        }

        // Select the displayed fragment in the headers (when using a tablet) :
        // This should be done by Android, it is a bug fix
        // thx to http://stackoverflow.com/a/16793839
        val headers = mHeaders
        if (headers != null) {
            val displayedFragment = intent.getStringExtra(PreferenceActivity.EXTRA_SHOW_FRAGMENT)
            if (displayedFragment != null) {
                for (header in headers) {
                    if (displayedFragment == header.fragment) {
                        switchToHeader(header)
                        break
                    }
                }
            }
        }

        // Check for pending plugin installation
        val pendingUri = getSharedPreferences("IITC_Mobile", MODE_PRIVATE)
            .getString("pending_plugin_install", null)
        if (pendingUri != null) {
            getSharedPreferences("IITC_Mobile", MODE_PRIVATE).edit()
                .remove("pending_plugin_install").apply()
            mFileManager.installPlugin(Uri.parse(pendingUri), true)
        }
    }

    override fun onBackPressed() {
        super.onBackPressed()
        actionBar!!.setTitle(R.string.activity_plugins)
    }

    override fun onCreateOptionsMenu(menu: Menu): Boolean {
        menuInflater.inflate(R.menu.plugins, menu)
        return super.onCreateOptionsMenu(menu)
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        when (item.itemId) {
            android.R.id.home -> { // exit settings when home button (iitc icon) is pressed
                onBackPressed()
                return true
            }
            R.id.menu_plugins_add -> {
                if (checkStorageAccess()) {
                    showPluginFileChooser()
                }
                return true
            }
            R.id.menu_plugins_add_url -> {
                if (checkStorageAccess()) {
                    showPluginUrlDialog()
                }
                return true
            }
            else -> return super.onOptionsItemSelected(item)
        }
    }

    private fun checkStorageAccess(): Boolean {
        val storageManager = mFileManager.storageManager
        if (!storageManager.hasPluginsFolderAccess()) {
            AlertDialog.Builder(this)
                .setTitle(R.string.plugins_folder_access_title)
                .setMessage(R.string.plugins_folder_access_message)
                .setPositiveButton(android.R.string.ok) { _, _ -> storageManager.requestFolderAccess(this) }
                .setNegativeButton(android.R.string.cancel, null)
                .show()
            return false
        }
        return true
    }

    private fun showPluginFileChooser() {
        val target = Intent(Intent.ACTION_GET_CONTENT)
        target.type = "*/*"
        val mimeTypes = arrayOf("application/javascript", "text/plain", "text/javascript", "application/octet-stream")
        target.putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes)
        target.addCategory(Intent.CATEGORY_OPENABLE)

        try {
            startActivityForResult(
                Intent.createChooser(target, getString(R.string.file_browser_choose_file)),
                COPY_PLUGIN_REQUEST
            )
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, getString(R.string.file_browser_is_required), Toast.LENGTH_LONG).show()
        }
    }

    private fun showPluginUrlDialog() {
        val builder = AlertDialog.Builder(this)
        builder.setTitle(R.string.menu_plugins_add_url)

        val input = EditText(this)
        input.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
        builder.setView(input)

        builder.setPositiveButton(android.R.string.ok) { _, _ ->
            val url = input.text.toString()
            val uri = Uri.parse(url)
            if (uri != null) {
                mFileManager.installPlugin(uri, true)
            }
        }
        builder.setNegativeButton(android.R.string.cancel) { dialog, _ -> dialog.cancel() }

        builder.show()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        when (requestCode) {
            PERMISSION_REQUEST_CODE ->
                if (grantResults.isEmpty() || grantResults[0] != PackageManager.PERMISSION_GRANTED) {
                    Toast.makeText(this, getString(R.string.plugins_permission_denied), Toast.LENGTH_LONG).show()
                } else {
                    Toast.makeText(this, getString(R.string.plugins_permission_granted), Toast.LENGTH_LONG).show()
                }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        when (requestCode) {
            COPY_PLUGIN_REQUEST -> {
                val uri = data?.data
                if (uri != null) {
                    mFileManager.installPlugin(uri, true)
                    return
                }
            }
            IITC_StorageManager.REQUEST_FOLDER_ACCESS -> {
                if (resultCode == RESULT_OK && data != null) {
                    val treeUri = data.data
                    if (treeUri != null) {
                        mFileManager.storageManager.handleFolderSelection(treeUri)
                        invalidateHeaders()
                        Toast.makeText(this, R.string.plugins_permission_granted, Toast.LENGTH_SHORT).show()
                    }
                }
            }
            else -> super.onActivityResult(requestCode, resultCode, data)
        }
    }

    override fun isValidFragment(fragmentName: String?): Boolean = PluginsFragment::class.java.name == fragmentName

    private fun setUpPluginPreferenceScreen() {
        // Clear previous data
        sAssetPlugins.clear()
        sUserPlugins.clear()

        // Load all plugins through PluginManager
        val devMode = getSharedPreferences("IITC_Mobile", MODE_PRIVATE)
            .getBoolean("pref_dev_checkbox", false)

        IITC_PluginManager.getInstance().loadAllPlugins(
            mFileManager.storageManager,
            assets,
            devMode
        )

        // Get plugins grouped by category from PluginManager
        val pluginsByCategory = IITC_PluginManager.getInstance().getPluginsByCategory()

        // Convert PluginManager data to legacy format for UI
        for ((category, categoryPlugins) in pluginsByCategory) {
            for (plugin in categoryPlugins) {
                val isUserPlugin = plugin.isUser

                // Get or create category list
                val targetMap = if (isUserPlugin) sUserPlugins else sAssetPlugins

                // Convert Plugin to PluginInfo with proper key
                val pluginInfo = PluginInfo(plugin.info)
                pluginInfo.key = plugin.filename
                pluginInfo.isUserPlugin = isUserPlugin

                targetMap.getOrPut(category) { ArrayList() }.add(pluginInfo)
            }
        }

        Log.d(
            "Plugin preference screen setup complete. Asset categories: " +
                sAssetPlugins.size + ", User categories: " + sUserPlugins.size
        )
    }

    private fun addHeaders() {
        val headers = mHeaders!!
        if (sUserPlugins.isNotEmpty()) {
            val category = Header()
            category.title = getString(R.string.plugins_user_plugins)
            headers.add(category)
            for ((key, value) in sUserPlugins) {
                if (value.isNotEmpty()) {
                    addHeader(key, true)
                }
            }
        }
        if (sAssetPlugins.isNotEmpty()) {
            val category = Header()
            category.title = getString(R.string.plugins_official_plugins)
            headers.add(category)
            for (key in sAssetPlugins.keys) {
                addHeader(key, false)
            }
        }
    }

    private fun addHeader(title: String, userPlugin: Boolean) {
        val bundle = Bundle()
        bundle.putString("category", title)
        bundle.putBoolean("userPlugin", userPlugin)
        val newHeader = Header()
        newHeader.title = title
        newHeader.fragmentArguments = bundle
        newHeader.fragment = "org.exarhteam.iitc_mobile.fragments.PluginsFragment"
        mHeaders!!.add(newHeader)
    }

    /*
     * This code is only for header categories. Thx to Android that we haven't this by default and
     * thx to Stackoverflow for this post: http://stackoverflow.com/a/18720212
     */
    private class HeaderAdapter(context: Context, objects: List<Header>) :
        ArrayAdapter<Header>(context, 0, objects) {

        private class HeaderViewHolder {
            var title: TextView? = null
            var summary: TextView? = null
        }

        private val mInflater: LayoutInflater =
            context.getSystemService(Context.LAYOUT_INFLATER_SERVICE) as LayoutInflater

        override fun getItemViewType(position: Int): Int = getHeaderType(getItem(position)!!)

        override fun areAllItemsEnabled(): Boolean = false // because of categories

        override fun isEnabled(position: Int): Boolean = getItemViewType(position) != HEADER_TYPE_CATEGORY

        override fun getViewTypeCount(): Int = HEADER_TYPE_COUNT

        override fun hasStableIds(): Boolean = true

        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
            val holder: HeaderViewHolder
            val header = getItem(position)!!
            val headerType = getHeaderType(header)
            var view: View? = null

            if (convertView == null) {
                holder = HeaderViewHolder()
                when (headerType) {
                    HEADER_TYPE_CATEGORY -> {
                        view = TextView(context, null, android.R.attr.listSeparatorTextViewStyle)
                        holder.title = view
                    }
                    HEADER_TYPE_NORMAL -> {
                        view = mInflater.inflate(R.layout.preference_header_item, parent, false)
                        holder.title = view.findViewById(R.id.plug_pref_title)
                        holder.summary = view.findViewById(R.id.plug_pref_summary)
                    }
                }
                view!!.tag = holder
            } else {
                view = convertView
                holder = view.tag as HeaderViewHolder
            }

            // All view fields must be updated every time, because the view may be recycled
            when (headerType) {
                HEADER_TYPE_CATEGORY -> holder.title!!.text = header.getTitle(context.resources)
                HEADER_TYPE_NORMAL -> {
                    holder.title!!.text = header.getTitle(context.resources)
                    val summary = header.getSummary(context.resources)
                    if (!summary.isNullOrEmpty()) {
                        holder.summary!!.visibility = View.VISIBLE
                        holder.summary!!.text = summary
                    } else {
                        holder.summary!!.visibility = View.GONE
                    }
                }
            }

            return view
        }

        companion object {
            const val HEADER_TYPE_CATEGORY = 0
            const val HEADER_TYPE_NORMAL = 1
            private const val HEADER_TYPE_COUNT = HEADER_TYPE_NORMAL + 1

            fun getHeaderType(header: Header): Int =
                if (header.fragment == null && header.intent == null) HEADER_TYPE_CATEGORY else HEADER_TYPE_NORMAL
        }
    }

    companion object {
        private const val COPY_PLUGIN_REQUEST = 1
        private const val PERMISSION_REQUEST_CODE = 3

        // we use a tree map to have a map with alphabetical order
        private val sAssetPlugins = TreeMap<String, ArrayList<PluginInfo>>()
        private val sUserPlugins = TreeMap<String, ArrayList<PluginInfo>>()

        // called by Plugins Fragment
        @JvmStatic
        fun getPluginInfo(key: String?, userPlugin: Boolean): ArrayList<PluginInfo>? {
            if (userPlugin) return sUserPlugins[key]

            return sAssetPlugins[key]
        }
    }
}
