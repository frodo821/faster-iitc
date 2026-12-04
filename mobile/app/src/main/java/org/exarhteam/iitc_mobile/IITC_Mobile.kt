package org.exarhteam.iitc_mobile

import android.app.ActionBar
import android.app.AlertDialog
import android.app.SearchManager
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import android.content.SharedPreferences.OnSharedPreferenceChangeListener
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.content.res.Resources
import android.graphics.Bitmap
import android.graphics.Bitmap.CompressFormat
import android.graphics.Canvas
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.preference.PreferenceManager
import android.view.KeyEvent
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.view.Window
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.EditText
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SearchView
import androidx.appcompat.widget.Toolbar
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.akexorcist.localizationactivity.core.LocalizationActivityDelegate
import com.akexorcist.localizationactivity.core.OnLocaleChangedListener
import com.melnykov.fab.FloatingActionButton
import org.exarhteam.iitc_mobile.IITC_NavigationHelper.Pane
import org.exarhteam.iitc_mobile.channel.ChannelDownloader
import org.exarhteam.iitc_mobile.channel.ChannelManager
import org.exarhteam.iitc_mobile.prefs.PluginPreferenceActivity
import org.exarhteam.iitc_mobile.prefs.PreferenceActivity
import org.exarhteam.iitc_mobile.share.ShareActivity
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.URISyntaxException
import java.util.Locale
import java.util.Stack
import java.util.Vector
import java.util.regex.Pattern

class IITC_Mobile : AppCompatActivity(), OnSharedPreferenceChangeListener, OnLocaleChangedListener {

    private val localizationDelegate = LocalizationActivityDelegate(this)
    private lateinit var mSharedPrefs: SharedPreferences
    private lateinit var mFileManager: IITC_FileManager
    private lateinit var mChannelManager: ChannelManager
    private lateinit var mIitcWebView: IITC_WebView
    private lateinit var mUserLocation: IITC_UserLocation
    private val mPictureInPicture = IITC_PictureInPicture(this)
    /** onPause left the WebView running, for picture-in-picture: onStop pauses it */
    private var mPausePending = false
    private lateinit var mNavigationHelper: IITC_NavigationHelper
    private lateinit var mMapSettings: IITC_MapSettings
    private lateinit var mMapStatus: IITC_MapStatus
    private val mResponseHandlers = Vector<ResponseHandler?>()
    private var mDexRunning = false
    private var mDexDesktopMode = true
    private var mDesktopMode = false
    private lateinit var mAdvancedMenu: Set<String>
    private var mSearchMenuItem: MenuItem? = null
    private lateinit var mImageLoading: View
    lateinit var mLvDebug: RecyclerView
    private lateinit var mLayoutDebug: View
    private lateinit var mViewDebug: View
    private lateinit var llm: LinearLayoutManager
    lateinit var debugScrollButton: FloatingActionButton
    private lateinit var mBtnToggleMap: ImageButton
    private lateinit var mEditCommand: EditText
    private var mDebugging = false
    private var mReloadNeeded = false
    private var mIsLoading = false
    private var mShowMapInDebug = false
    private var mPersistentZoom = false
    private val mDialogStack = Stack<String?>()
    private var mPermalink: String? = null
    private var mSearchTerm = ""
    private lateinit var mDesktopFilter: IntentFilter
    private lateinit var debugHistory: IITC_DebugHistory
    private var debugHistoryPosition = -1
    private var debugInputStore = ""
    private val mAllowedHostnames = HashMap<String, String>()
    private var mInternalHostnames: MutableSet<String?> = HashSet()
    private val mGoogleHostnamePattern = Pattern.compile("(^|\\.)google(\\.com|\\.co)?\\.\\w+$")

    private lateinit var mIITCDefaultUA: String
    private lateinit var mIITCOriginalUA: String
    private val mDesktopUA = "Mozilla/5.0 (X11; Linux x86_64; rv:17.0) Gecko/20130810 Firefox/17.0 Iceweasel/17.0.8"

    // Used for custom back stack handling
    private val mBackStack = Stack<Pane>()
    private var mCurrentPane: Pane = Pane.MAP
    private var mBackButtonPressed = false
    private lateinit var mBackPressedCallback: OnBackPressedCallback

    // Setup receiver to detect if Samsung DeX mode has been changed
    private val mDesktopModeReceiver: BroadcastReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val action = intent.action

            if ("android.app.action.ENTER_KNOX_DESKTOP_MODE" == action) {
                // Samsung DeX Mode has been entered
                mDexRunning = true
                mNavigationHelper.onDexModeChanged(true)
            } else if ("android.app.action.EXIT_KNOX_DESKTOP_MODE" == action) {
                // Samsung DeX mode has been exited
                mDexRunning = false
                mNavigationHelper.onDexModeChanged(false)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // enable webview debug for debug builds
        if (0 != (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE)) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        // get status of Samsung DeX Mode at creation
        val config = resources.configuration
        try {
            val configClass: Class<*> = config.javaClass
            if (configClass.getField("SEM_DESKTOP_MODE_ENABLED").getInt(configClass)
                == configClass.getField("semDesktopModeEnabled").getInt(config)
            ) {
                mDexRunning = true // Samsung DeX mode enabled
            }
        } catch (e: NoSuchFieldException) {
            //Handle the NoSuchFieldException
        } catch (e: IllegalAccessException) {
            //Handle the IllegalAccessException
        } catch (e: IllegalArgumentException) {
            //Handle the IllegalArgumentException
        }

        // Define webview user agent for known external hosts
        mIITCOriginalUA = WebSettings.getDefaultUserAgent(this)
        mIITCDefaultUA = sanitizeUserAgent(mIITCOriginalUA)
        val googleUA = mIITCDefaultUA

        // IITC-Mobile User-Agent for tile servers with strip build details after first dash
        var version = BuildConfig.VERSION_NAME
        val dashIndex = version.indexOf('-')
        if (dashIndex != -1) {
            version = version.substring(0, dashIndex)
        }
        val iitcMobileUA = "IITC-Mobile/$version (https://github.com/IITC-CE/ingress-intel-total-conversion)"

        mAllowedHostnames["intel.ingress.com"] = mIITCDefaultUA
        mAllowedHostnames["google.com"] = googleUA
        mAllowedHostnames["youtube.com"] = googleUA
        mAllowedHostnames["facebook.com"] = mDesktopUA
        mAllowedHostnames["login.ingress.com"] = mIITCDefaultUA
        mAllowedHostnames["appleid.apple.com"] = mIITCDefaultUA
        mAllowedHostnames["signin.nianticlabs.com"] = mIITCDefaultUA
        mAllowedHostnames["signin.nianticspatial.com"] = mIITCDefaultUA
        mAllowedHostnames["openstreetmap.org"] = iitcMobileUA
        mAllowedHostnames["openstreetmap.fr"] = iitcMobileUA

        // enable progress bar above action bar
        // must be called BEFORE calling parent method
        @Suppress("DEPRECATION")
        requestWindowFeature(Window.FEATURE_PROGRESS)

        super.onCreate(savedInstanceState)

        debugHistory = IITC_DebugHistory(50)

        setContentView(R.layout.activity_main)

        // Setup window insets for edge-to-edge display
        WindowInsetsHelper.setupMainActivityInsets(this)

        mBackPressedCallback = object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                handleBackPressed()
            }
        }
        onBackPressedDispatcher.addCallback(this, mBackPressedCallback)

        debugScrollButton = findViewById(R.id.debugScrollButton)

        mImageLoading = findViewById(R.id.imageLoading)
        mIitcWebView = findViewById(R.id.iitc_webview)
        mLayoutDebug = findViewById(R.id.layoutDebug)
        mLvDebug = findViewById(R.id.lvDebug)
        mViewDebug = findViewById(R.id.viewDebug)
        mBtnToggleMap = findViewById(R.id.btnToggleMapVisibility)
        mEditCommand = findViewById(R.id.editCommand)
        mEditCommand.setOnKeyListener { v, keyCode, event ->
            if (keyCode == KeyEvent.KEYCODE_ENTER && event.isCtrlPressed) {
                onBtnRunCodeClick(v)
                return@setOnKeyListener true
            }
            false
        }
        mEditCommand.setOnEditorActionListener { v, actionId, _ ->
            if (EditorInfo.IME_ACTION_GO == actionId ||
                EditorInfo.IME_ACTION_SEND == actionId ||
                EditorInfo.IME_ACTION_DONE == actionId
            ) {
                onBtnRunCodeClick(v)

                val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
                imm.hideSoftInputFromWindow(v.windowToken, 0)

                return@setOnEditorActionListener true
            }
            false
        }

        mLvDebug.adapter = IITC_LogAdapter(this)

        llm = LinearLayoutManager(this)
        llm.stackFromEnd = true
        mLvDebug.layoutManager = llm

        // do something if user changed something in the settings
        @Suppress("DEPRECATION")
        mSharedPrefs = PreferenceManager.getDefaultSharedPreferences(this)
        mSharedPrefs.registerOnSharedPreferenceChangeListener(this)

        // enable/disable mDexDesktopMode mode on menu create and url load
        mDexDesktopMode = mSharedPrefs.getBoolean("pref_dex_desktop", true)

        // enable/disable mDesktopMode mode on menu create and url load
        mDesktopMode = mSharedPrefs.getBoolean("pref_force_desktop", false)

        // enable/disable advance menu
        val menuDefaults = resources.getStringArray(R.array.pref_android_menu_default)
        mAdvancedMenu = mSharedPrefs.getStringSet("pref_android_menu_options", HashSet(menuDefaults.asList()))!!

        mPersistentZoom = mSharedPrefs.getBoolean("pref_persistent_zoom", false)

        val restoreDebugHstory = mSharedPrefs.getStringSet("debug_history", HashSet())

        if (restoreDebugHstory != null) {
            for (item in restoreDebugHstory) {
                debugHistory.push(item)
            }
        }

        mChannelManager = ChannelManager(this)

        mFileManager = IITC_FileManager(this)
        mFileManager.setUpdateInterval(mSharedPrefs.getString("pref_update_plugins_interval", "7")!!.toInt())
        mFileManager.setChannelManager(mChannelManager)

        // Perform data migrations
        val migrationHelper = IITC_MigrationHelper(this)
        migrationHelper.performMigrations()

        // get fullscreen status from settings
        mIitcWebView.updateFullscreenStatus()

        // Initialize PluginManager
        val devMode = mSharedPrefs.getBoolean("pref_dev_checkbox", false)
        IITC_PluginManager.getInstance().loadAllPlugins(
            mFileManager.storageManager,
            assets,
            devMode,
            mChannelManager
        )

        mUserLocation = IITC_UserLocation(this)
        mUserLocation.setLocationMode(mSharedPrefs.getString("pref_user_location_mode", "0")!!.toInt())

        // compat actionbar
        val toolbar = findViewById<Toolbar>(R.id.iitc_toolbar)
        setSupportActionBar(toolbar)

        // native status: selected portal button, map status and loading line
        mMapStatus = IITC_MapStatus(this)

        // pass ActionBar to helper because we deprecated getActionBar
        mNavigationHelper = IITC_NavigationHelper(this, super.getSupportActionBar()!!, toolbar)

        mMapSettings = IITC_MapSettings(this)

        // Clear the back stack
        mBackStack.clear()

        // Setup Samsung DeX Desktop detection
        mDesktopFilter = IntentFilter()
        mDesktopFilter.addAction("UiModeManager.SEM_ACTION_ENTER_KNOX_DESKTOP_MODE")
        mDesktopFilter.addAction("UiModeManager.SEM_ACTION_EXIT_KNOX_DESKTOP_MODE")
        ContextCompat.registerReceiver(
            this, mDesktopModeReceiver, mDesktopFilter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        )

        // Check for app updates
        if (BuildConfig.ENABLE_CHECK_APP_UPDATES) {
            val buildType = BuildConfig.BUILD_TYPE
            val currentVersionCode = BuildConfig.VERSION_CODE
            val updateChecker = UpdateChecker(this, buildType, currentVersionCode)
            updateChecker.checkForUpdates()
        }

        // Background sync for remote channel
        if (mChannelManager.currentChannel.isRemote) {
            val channelInterval = mSharedPrefs.getString("pref_channel_update_interval", "1")!!.toInt()
            if (channelInterval > 0) {
                val lastSync = mSharedPrefs.getLong("pref_last_channel_sync", 0)
                val now = System.currentTimeMillis()
                val intervalMs = 1000L * 60 * 60 * 24 * channelInterval
                if (now - lastSync >= intervalMs) {
                    Thread {
                        if (mChannelManager.checkForUpdates()) {
                            Log.d("Channel update available, syncing...")
                            mChannelManager.syncChannel(object : ChannelDownloader.Callback {
                                override fun onProgress(current: Int, total: Int) {}

                                override fun onComplete() {
                                    Log.d("Channel sync complete")
                                    mSharedPrefs.edit()
                                        .putLong("pref_last_channel_sync", System.currentTimeMillis())
                                        .apply()
                                    runOnUiThread {
                                        val devModeNow = mSharedPrefs.getBoolean("pref_dev_checkbox", false)
                                        IITC_PluginManager.getInstance().loadAllPlugins(
                                            mFileManager.storageManager,
                                            assets,
                                            devModeNow,
                                            mChannelManager
                                        )
                                    }
                                }

                                override fun onError(message: String?) {
                                    Log.w("Channel sync failed: $message")
                                }
                            })
                        }
                    }.start()
                }
            }
        }

        this.firstTimeIntro()

        handleIntent(intent, true)
    }

    override fun onSharedPreferenceChanged(sharedPreferences: SharedPreferences, key: String?) {
        when (key!!) {
            "pref_force_desktop" -> {
                mDesktopMode = sharedPreferences.getBoolean("pref_force_desktop", false)
                mNavigationHelper.onPrefChanged()
            }
            "pref_dex_desktop" -> {
                mDexDesktopMode = sharedPreferences.getBoolean("pref_dex_desktop", true)
                mNavigationHelper.onPrefChanged()
            }
            "pref_user_location_mode" -> {
                val mode = mSharedPrefs.getString("pref_user_location_mode", "0")!!.toInt()
                if (mUserLocation.setLocationMode(mode)) mReloadNeeded = true

                // Sync plugin checkbox state with location mode preference
                val shouldBeEnabled = mode != 0
                val isCurrentlyEnabled = mSharedPrefs.getBoolean("user-location.user.js", false)

                if (shouldBeEnabled != isCurrentlyEnabled) {
                    val editor = mSharedPrefs.edit()
                    editor.putBoolean("user-location.user.js", shouldBeEnabled)
                    editor.apply()
                }
                return
            }
            "user-location.user.js" -> {
                // Sync location mode preference when user-location plugin checkbox changes
                val pluginEnabled = sharedPreferences.getBoolean(key, false)
                val currentMode = mSharedPrefs.getString("pref_user_location_mode", "0")

                if (pluginEnabled && "0" == currentMode) {
                    // Enable location mode when plugin is enabled (default to show position)
                    val editor = mSharedPrefs.edit()
                    editor.putString("pref_user_location_mode", "1")
                    editor.apply()
                } else if (!pluginEnabled && "0" != currentMode) {
                    // Disable location mode when plugin is disabled
                    val editor = mSharedPrefs.edit()
                    editor.putString("pref_user_location_mode", "0")
                    editor.apply()
                }
                return
            }
            "pref_language" -> {
                val lang = mSharedPrefs.getString("pref_language", this.getCurrentLanguage().toString())!!
                this.setLanguage(lang)
                return
            }
            "pref_persistent_zoom" -> {
                mPersistentZoom = mSharedPrefs.getBoolean("pref_persistent_zoom", false)
                return
            }
            "pref_fullscreen" -> {
                mIitcWebView.updateFullscreenStatus()
                if (::mNavigationHelper.isInitialized) mNavigationHelper.onPrefChanged()
                return
            }
            "pref_android_menu_options" -> {
                val menuDefaults = resources.getStringArray(R.array.pref_android_menu_default)
                mAdvancedMenu = mSharedPrefs.getStringSet("pref_android_menu_options", HashSet(menuDefaults.asList()))!!
                mNavigationHelper.setDebugMode(mAdvancedMenu.contains("menu_debug"))
                invalidateOptionsMenu()
                // no reload needed
                return
            }
            "pref_last_plugin_update" -> {
                val forceUpdate = sharedPreferences.getLong("pref_last_plugin_update", 0)
                if (forceUpdate == 0L) mFileManager.updatePlugins(true)
                return
            }
            "pref_update_plugins_interval" -> {
                val interval = mSharedPrefs.getString("pref_update_plugins_interval", "7")!!.toInt()
                mFileManager.setUpdateInterval(interval)
                return
            }
            "pref_dev_checkbox" -> {
                // Reload PluginManager when dev mode changes
                val devMode = sharedPreferences.getBoolean("pref_dev_checkbox", false)
                IITC_PluginManager.getInstance().loadAllPlugins(
                    mFileManager.storageManager,
                    assets,
                    devMode,
                    mChannelManager
                )
                mReloadNeeded = true
                return
            }
            "pref_update_channel" -> {
                // Reload PluginManager when channel changes
                val devMode = sharedPreferences.getBoolean("pref_dev_checkbox", false)
                IITC_PluginManager.getInstance().loadAllPlugins(
                    mFileManager.storageManager,
                    assets,
                    devMode,
                    mChannelManager
                )
                mReloadNeeded = true
                return
            }
            "pref_press_twice_to_exit",
            "pref_share_selected_tab",
            "pref_messages",
            "pref_secure_updates",
            "pref_external_storage" -> {
                // no reload needed
                return
            }
            "pref_webview_zoom" -> {
                mIitcWebView.setWebViewZoom(mSharedPrefs.getString("pref_webview_zoom", "-1")!!.toInt())
            }
        }

        mReloadNeeded = true
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent, false)
    }

    // handles ingress intel url intents, search intents, geo intents and javascript file intents
    private fun handleIntent(intent: Intent, onCreate: Boolean) {
        val action = intent.action
        val uri = intent.data
        val hasViewUri = Intent.ACTION_VIEW == action && uri != null && uri.scheme != null

        if (hasViewUri) {
            Log.d("intent received url: $uri")

            if (uri.scheme == "http" || uri.scheme == "https") {
                if (uri.host != null
                    && (uri.host == "ingress.com" || uri.host!!.endsWith(".ingress.com"))
                ) {
                    Log.d("loading url...")
                    loadUrl(uri.toString())
                    return
                }
            }

            if (uri.scheme == "iitc") {
                // Convert iitc:// scheme to https://intel.ingress.com/ URL
                val convertedUrl = mIntelUrl + uri.schemeSpecificPart
                Log.d("loading iitc deep link: $uri -> $convertedUrl")
                loadUrl(convertedUrl)
                return
            }

            if (uri.scheme == "geo") {
                try {
                    handleGeoUri(uri)
                    return
                } catch (e: URISyntaxException) {
                    Log.w(e)
                    AlertDialog.Builder(this)
                        .setTitle(R.string.intent_error)
                        .setMessage(e.reason)
                        .setNeutralButton(android.R.string.ok) { dialog, _ -> dialog.dismiss() }
                        .create()
                        .show()
                }
            }
        }

        if (Intent.ACTION_SEARCH == action) {
            val query = intent.getStringExtra(SearchManager.QUERY)
            val searchView = mSearchMenuItem!!.actionView as SearchView
            searchView.setQuery(query, false)
            searchView.clearFocus()

            search(query!!, true)

            return
        }

        if (onCreate) {
            val cookieManager = CookieManager.getInstance()
            cookieManager.setAcceptThirdPartyCookies(mIitcWebView, true)
            loadUrl(mIntelUrl)
        }
    }

    private fun search(term: String, confirmed: Boolean) {
        if (term.isEmpty() && !confirmed) return

        val escaped = term.replace("'", "\\'")
        mIitcWebView.loadUrl(
            "javascript:if(window.search&&window.search.doSearch){window.search.doSearch('" + escaped +
                    "'," + confirmed + ");}"
        )
    }

    @Throws(URISyntaxException::class)
    private fun handleGeoUri(uri: Uri) {
        val parts = uri.schemeSpecificPart.split("?", limit = 2)
        var lat: Double? = null
        var lon: Double? = null
        var z: Int? = null
        var searchTerm: String? = null

        // parts[0] may contain an 'uncertainty' parameter, delimited by a semicolon
        val pos = parts[0].split(";", limit = 2)[0].split(",", limit = 2)
        if (pos.size == 2) {
            try {
                lat = pos[0].toDouble()
                lon = pos[1].toDouble()
            } catch (e: NumberFormatException) {
                lat = null
                lon = null
            }
        }

        if (parts.size > 1) { // query string present
            // search for z=
            for (param in parts[1].split("&")) {
                if (param.startsWith("z=")) {
                    try {
                        z = param.substring(2).toInt()
                    } catch (e: NumberFormatException) {
                    }
                }
                if (param.startsWith("q=")) {
                    searchTerm = param.substring(2)
                    val pattern = Pattern.compile("^(-?\\d+(\\.\\d+)?),(-?\\d+(\\.\\d+)?)\\s*\\(.+\\)")
                    val matcher = pattern.matcher(searchTerm)
                    if (matcher.matches()) {
                        try {
                            lat = matcher.group(1)!!.toDouble()
                            lon = matcher.group(3)!!.toDouble()
                            searchTerm = null // if we have a position, we don't need the search term
                        } catch (e: NumberFormatException) {
                            lat = null
                            lon = null
                        }
                    }
                }
            }
        }

        if (lat != null && lon != null) {
            var url = "$mIntelUrl?ll=$lat,$lon"
            if (z != null) {
                url += "&z=$z"
            }
            loadUrl(url)
            return
        }

        if (searchTerm != null) {
            if (mIsLoading) {
                mSearchTerm = searchTerm
                loadUrl(mIntelUrl)
            } else {
                search(searchTerm, true)
            }
            return
        }

        throw URISyntaxException(uri.toString(), "position could not be parsed")
    }

    override fun onStart() {
        super.onStart()

        if (mReloadNeeded) {
            Log.d("preference had changed...reload needed")
            reloadIITC()
        }

        mUserLocation.onStart()
    }

    override fun onResume() {
        super.onResume()
        mPausePending = false
        mIitcWebView.resumeTimers()
        mIitcWebView.onResume()
        localizationDelegate.onCreate()
        localizationDelegate.onResume(this)
    }

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(localizationDelegate.attachBaseContext(newBase))
    }

    override fun getApplicationContext(): Context {
        return localizationDelegate.getApplicationContext(super.getApplicationContext())
    }

    override fun getResources(): Resources {
        return localizationDelegate.getResources(super.getResources())
    }

    // Just override method locale change event
    override fun onBeforeLocaleChanged() {}

    override fun onAfterLocaleChanged() {}

    fun setLanguage(language: String) {
        localizationDelegate.setLanguage(this, language)
    }

    fun getCurrentLanguage(): Locale {
        return localizationDelegate.getLanguage(this)
    }

    override fun onPause() {
        super.onPause()
        // in picture-in-picture the map stays live; it pauses once the window closes (onStop)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode) {
            mPausePending = true
            return
        }
        mIitcWebView.pauseTimers()
        mIitcWebView.onPause()
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        mPictureInPicture.onModeChanged(isInPictureInPictureMode)
    }

    override fun onStop() {
        super.onStop()
        Log.d("stopping iitcm")
        // a picture-in-picture window closed: the map did not pause with onPause. Only then: timers are paused for
        // every WebView of the app, and another instance of this activity may already be resumed
        if (mPausePending) {
            mPausePending = false
            mIitcWebView.pauseTimers()
            mIitcWebView.onPause()
        }
        mIitcWebView.loadUrl("javascript: window.idleSet();")
        mUserLocation.onStop()
    }

    override fun onDestroy() {
        unregisterReceiver(mDesktopModeReceiver)
        super.onDestroy()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)

        mNavigationHelper.onConfigurationChanged(newConfig)

        Log.d("configuration changed...restoring...reset idleTimer")
        mIitcWebView.loadUrl("javascript: window.idleTime = 0")
        mIitcWebView.loadUrl("javascript: IITC.statusbar.map.update()")
    }

    override fun onPostCreate(savedInstanceState: Bundle?) {
        super.onPostCreate(savedInstanceState)
        mNavigationHelper.onPostCreate(savedInstanceState)
    }

    // we want a self defined behavior for the back button
    private fun handleBackPressed() {
        // exit fullscreen mode if it is enabled and action bar is disabled or the back stack is empty
        if (mIitcWebView.isInFullscreen() && mBackStack.isEmpty()) {
            mIitcWebView.toggleFullscreen()
            return
        }

        // close drawer if opened
        if (mNavigationHelper.isDrawerOpened()) {
            mNavigationHelper.closeDrawers()
            return
        }

        // kill all open iitc dialogs
        if (!mDialogStack.isEmpty()) {
            val id = mDialogStack.pop()
            mIitcWebView.loadUrl(
                "javascript: " +
                        "var selector = $(window.DIALOGS['" + id + "']); " +
                        "selector.dialog('close'); " +
                        "selector.remove();"
            )
            return
        }

        // Pop last item from backstack and pretend the relevant menu item was clicked
        if (!mBackStack.isEmpty()) {
            backStackPop()
            mBackButtonPressed = true
            return
        }

        if (mBackButtonPressed || !mSharedPrefs.getBoolean("pref_press_twice_to_exit", false)) {
            // let the system handle this press, then take the events over again:
            // back on the task root sends the app to the background without destroying it
            mBackPressedCallback.isEnabled = false
            onBackPressedDispatcher.onBackPressed()
            mBackPressedCallback.isEnabled = true
        } else {
            mBackButtonPressed = true
            Toast.makeText(this, getString(R.string.toast_press_twice_to_exit), Toast.LENGTH_SHORT).show()
            // reset back button after 2 seconds
            @Suppress("DEPRECATION")
            Handler().postDelayed({ mBackButtonPressed = false }, 2000)
        }
    }

    fun backStackPop() {
        // shouldn't be called when back stack is empty
        // catch wrong usage
        if (mBackStack.isEmpty()) {
            mBackStack.push(Pane.MAP)
        }

        val pane = mBackStack.pop()
        switchToPane(pane)
    }

    fun setCurrentPane(pane: Pane) {
        // ensure no double adds
        if (pane === mCurrentPane) return

        // map pane is top-lvl. clear stack.
        if (pane === Pane.MAP) {
            mBackStack.clear()
        }
        // don't push current pane to backstack if this method was called via back button
        else if (!mBackButtonPressed) mBackStack.push(mCurrentPane)

        mBackButtonPressed = false
        mCurrentPane = pane
        mNavigationHelper.switchTo(pane)
    }

    fun switchToPane(pane: Pane) {
        if (mNavigationHelper.isDesktopActive()) return
        mIitcWebView.loadUrl("javascript: window.show('" + pane.name + "');")
    }

    val isDexRunning: Boolean
        get() = mDexRunning

    val isDebugging: Boolean
        get() = mDebugging

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode == KeyEvent.KEYCODE_SEARCH) {
            mSearchMenuItem!!.expandActionView()

            val tv = mSearchMenuItem!!.actionView as SearchView
            tv.setQuery(mSearchTerm, false)
            tv.requestFocus()
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onCreateOptionsMenu(menu: Menu): Boolean {
        // Inflate the menu; this adds items to the action bar if it is present.
        menuInflater.inflate(R.menu.main, menu)
        // Get the SearchView and set the searchable configuration
        val searchManager = getSystemService(Context.SEARCH_SERVICE) as SearchManager
        mSearchMenuItem = menu.findItem(R.id.menu_search)
        val searchView = mSearchMenuItem!!.actionView as SearchView
        // Assumes current activity is the searchable activity
        searchView.setSearchableInfo(searchManager.getSearchableInfo(componentName))
        searchView.setIconifiedByDefault(false) // Do not iconify the widget; expand it by default
        searchView.setOnQueryTextListener(object : SearchView.OnQueryTextListener {
            override fun onQueryTextSubmit(query: String): Boolean {
                mSearchTerm = query
                search(query, true)
                return true
            }

            override fun onQueryTextChange(query: String): Boolean {
                if (query.isNotEmpty()) {
                    mSearchTerm = query
                    search(query, false)
                }
                return true
            }
        })

        // the SearchView does not allow submitting an empty query, so we catch the clear button
        val buttonClear = searchView.findViewById<View>(
            resources.getIdentifier("android:id/search_close_btn", null, null)
        )
        buttonClear?.setOnClickListener {
            searchView.setQuery("", false)
            search("", true)
        }
        return true
    }

    override fun onPrepareOptionsMenu(menu: Menu): Boolean {
        var visible = false
        if (::mNavigationHelper.isInitialized) visible = !mNavigationHelper.isDrawerOpened()
        if (mIsLoading) visible = false

        (menu.findItem(R.id.menu_search).actionView as SearchView).setQuery(mSearchTerm, false)

        for (i in 0 until menu.size()) {
            val item = menu.getItem(i)
            val enabled = mAdvancedMenu.contains(resources.getResourceEntryName(item.itemId))

            when (item.itemId) {
                R.id.action_settings -> item.isVisible = true

                R.id.menu_open_plugins -> item.isVisible = enabled

                R.id.menu_toggle_fullscreen -> {
                    item.isChecked = mIitcWebView.isInFullscreen()
                    item.setIcon(
                        if (mIitcWebView.isInFullscreen()) R.drawable.ic_action_return_from_full_screen
                        else R.drawable.ic_action_full_screen
                    )
                }

                R.id.menu_locate -> {
                    item.isVisible = enabled && visible
                    item.isEnabled = !mIsLoading
                    item.setIcon(
                        if (mUserLocation.isFollowing()) R.drawable.ic_action_location_follow
                        else R.drawable.ic_action_location_found
                    )
                }

                R.id.menu_debug -> {
                    item.isVisible = enabled
                    item.isChecked = mDebugging
                }

                R.id.menu_pip -> item.isVisible = mPictureInPicture.isSupported() && !mIsLoading

                else -> item.isVisible = enabled && visible
            }
        }

        return super.onPrepareOptionsMenu(menu)
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        if (mNavigationHelper.onOptionsItemSelected(item)) return true

        // Handle item selection
        when (item.itemId) {
            android.R.id.home -> {
                switchToPane(Pane.MAP)
                return true
            }
            R.id.menu_reload -> {
                reloadIITC()
                return true
            }
            R.id.menu_pip -> {
                mPictureInPicture.enter()
                return true
            }
            R.id.menu_toggle_fullscreen -> {
                mIitcWebView.toggleFullscreen()
                return true
            }
            R.id.menu_layer_chooser -> {
                mNavigationHelper.openRightDrawer()
                return true
            }
            R.id.menu_locate -> { // get the users current location and focus it on map
                switchToPane(Pane.MAP)

                if (mUserLocation.hasCurrentLocation()) {
                    // if gps location is displayed we can use a better location without any costs
                    mUserLocation.locate(mPersistentZoom)
                } else {
                    // get location from network by default
                    mIitcWebView.loadUrl(
                        "javascript: window.map.locate({setView : true" +
                                (if (mPersistentZoom) ", maxZoom : map.getZoom()" else "") + "});"
                    )
                }
                return true
            }
            R.id.action_settings -> { // start settings activity
                val intent = Intent(this, PreferenceActivity::class.java)
                intent.putExtra("iitc_userAgent", mIITCDefaultUA)
                intent.putExtra("iitc_originalUserAgent", mIITCOriginalUA)
                try {
                    intent.putExtra("iitc_version", mFileManager.iitcVersion)
                } catch (e: IOException) {
                    Log.w(e)
                    return true
                }
                startActivity(intent)
                return true
            }
            R.id.menu_clear_cookies -> {
                val cm = CookieManager.getInstance()
                @Suppress("DEPRECATION")
                cm.removeAllCookie()
                return true
            }
            R.id.menu_send_screenshot -> {
                sendScreenshot()
                return true
            }
            R.id.menu_open_plugins -> {
                val intentPlugins = Intent(this, PluginPreferenceActivity::class.java)
                startActivity(intentPlugins)
                return true
            }
            R.id.menu_debug -> {
                mDebugging = !mDebugging
                updateViews()
                invalidateOptionsMenu()

                // TODO remove debugging stuff from JS?
                return true
            }
            else -> return false
        }
    }

    override fun getCacheDir(): File {
        return applicationContext.cacheDir
    }

    fun reloadIITC() {
        loadUrl(mIntelUrl)
        mReloadNeeded = false
    }

    // vp=f enables mDesktopMode mode...vp=m is the default mobile view
    private fun addUrlParam(url: String): String {
        return url + (if (url.contains("?")) '&' else '?') + "vp=" + (if (mNavigationHelper.isDesktopActive()) 'f' else 'm')
    }

    fun reset() {
        mNavigationHelper.reset()
        mMapSettings.reset()
        mUserLocation.reset()
        mIitcWebView.getWebViewClient().reset()
        mBackStack.clear()
        mCurrentPane = Pane.MAP
        mInternalHostnames = HashSet()
    }

    // inject the iitc-script and load the intel url
    // plugins are injected onPageFinished
    fun loadUrl(url: String) {
        reset()
        setLoadingState(true)
        mIitcWebView.loadUrl(addUrlParam(url))
    }

    val webView: IITC_WebView
        get() = mIitcWebView

    fun startActivityForResult(launch: Intent, handler: ResponseHandler) {
        var index = mResponseHandlers.indexOf(handler)
        if (index == -1) {
            mResponseHandlers.add(handler)
            index = mResponseHandlers.indexOf(handler)
        }

        @Suppress("DEPRECATION")
        startActivityForResult(launch, RESULT_FIRST_USER + index)
    }

    fun deleteResponseHandler(handler: ResponseHandler) {
        val index = mResponseHandlers.indexOf(handler)
        if (index != -1) {
            // set value to null to enable garbage collection, but don't remove it to keep indexes
            mResponseHandlers[index] = null
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        // Handle folder selection for storage access
        if (requestCode == IITC_StorageManager.REQUEST_FOLDER_ACCESS) {
            if (resultCode == RESULT_OK && data != null) {
                val treeUri = data.data
                if (treeUri != null && ::mFileManager.isInitialized) {
                    mFileManager.storageManager.handleFolderSelection(treeUri)

                    // Reload PluginManager to pick up migrated plugins
                    val devMode = mSharedPrefs.getBoolean("pref_dev_checkbox", false)
                    IITC_PluginManager.getInstance().loadAllPlugins(
                        mFileManager.storageManager,
                        assets,
                        devMode
                    )

                    // Check for pending plugin installation
                    val pendingUri = mSharedPrefs.getString("pending_plugin_install", null)
                    if (pendingUri != null) {
                        mSharedPrefs.edit().remove("pending_plugin_install").apply()
                        mFileManager.installPlugin(Uri.parse(pendingUri), false)
                    }

                    // Reload IITC to apply changes
                    reloadIITC()
                }
            }
            return
        }

        val index = requestCode - RESULT_FIRST_USER

        try {
            val handler = mResponseHandlers[index]
            handler!!.onActivityResult(resultCode, data)
        } catch (e: ArrayIndexOutOfBoundsException) {
            @Suppress("DEPRECATION")
            super.onActivityResult(requestCode, resultCode, data)
        }
    }

    // remove dialog and add it back again
    // to ensure it is the last element of the list
    // focused dialogs should be closed first
    fun setFocusedDialog(id: String?) {
        Log.d("Dialog $id focused")
        mDialogStack.remove(id)
        mDialogStack.push(id)
    }

    // called by the javascript interface
    fun dialogOpened(id: String?, open: Boolean) {
        if (open) {
            Log.d("Dialog $id added")
            if (!mDialogStack.contains(id)) {
                mDialogStack.push(id)
            }
        } else {
            Log.d("Dialog $id closed")
            mDialogStack.remove(id)
        }
    }

    fun setLoadingState(isLoading: Boolean) {
        if (isLoading == mIsLoading) return

        if (mSearchTerm.isNotEmpty() && mIsLoading && !isLoading) {
            @Suppress("DEPRECATION")
            Handler().postDelayed({ search(mSearchTerm, true) }, 5000)
        }

        mIsLoading = isLoading
        mNavigationHelper.onLoadingStateChanged()
        mUserLocation.onLoadingStateChanged()
        invalidateOptionsMenu()
        updateViews()
        if (!isLoading) mFileManager.updatePlugins(false)
    }

    private fun updateViews() {
        val wasDebugging = mViewDebug.visibility == View.VISIBLE

        if (!mDebugging) {
            mViewDebug.visibility = View.GONE
            mLayoutDebug.visibility = View.GONE

            if (mIsLoading && !mSharedPrefs.getBoolean("pref_disable_splash", false)) {
                mIitcWebView.visibility = View.GONE
                mImageLoading.visibility = View.VISIBLE
            } else {
                mIitcWebView.visibility = View.VISIBLE
                mImageLoading.visibility = View.GONE
            }
        } else {
            // if the debug container is invisible (and we are about to show it), select the text box
            val select = mViewDebug.visibility != View.VISIBLE

            mImageLoading.visibility = View.GONE // never show splash screen while debugging
            mViewDebug.visibility = View.VISIBLE

            if (select) {
                mEditCommand.requestFocus()
                mEditCommand.selectAll()
            }

            if (mShowMapInDebug) {
                mBtnToggleMap.setImageResource(R.drawable.ic_view_list_white)
                mIitcWebView.visibility = View.VISIBLE
                mLayoutDebug.visibility = View.GONE
            } else {
                mBtnToggleMap.setImageResource(R.drawable.ic_map_white)
                mIitcWebView.visibility = View.GONE
                mLayoutDebug.visibility = View.VISIBLE
            }
        }

        updateMapStatusVisibility()

        // Update safe area insets when debug mode changes
        if (wasDebugging != mDebugging) {
            mIitcWebView.applySafeAreaInsets()
        }
    }

    @Suppress("UNUSED_PARAMETER")
    fun onBtnRunCodeClick(v: View?) {
        val code = mEditCommand.text.toString()
        val obj = JSONObject()
        try {
            obj.put("code", code)
        } catch (e: JSONException) {
            Log.w(e)
            return
        }
        debugHistoryPosition = -1
        debugHistory.push(code)
        mEditCommand.setText("")

        val stored: Set<String> = HashSet(debugHistory.stackArray.asList())
        mSharedPrefs.edit().putStringSet("debug_history", stored).apply()

        // throwing an exception will be reported by WebView
        val js = "(function(obj){var result;" +
                "console.log('>>> ' + obj.code);" +
                "try{result=eval(obj.code);}catch(e){if(e.stack) console.error(e.stack);throw e;}" +
                "if(result!==undefined) console.log(result===null?null:result.toString());" +
                "})(" + obj.toString() + ");"

        mIitcWebView.loadJS(js)
    }

    /**
     * onClick handler for R.id.btnToggleMapVisibility, assigned in activity_main.xml
     */
    @Suppress("UNUSED_PARAMETER")
    fun onToggleMapVisibility(v: View?) {
        mShowMapInDebug = !mShowMapInDebug
        updateViews()
    }

    /**
     * onClick handler for R.id.btnClearLog, assigned in activity_main.xml
     */
    @Suppress("UNUSED_PARAMETER")
    fun onClearLog(v: View?) {
        (mLvDebug.adapter as IITC_LogAdapter).clear()
    }

    private fun setDebugCursorToEnd() {
        mEditCommand.setSelection(mEditCommand.text.length)
    }

    /**
     * onClick handler for R.id.btnDebugUp, assigned in activity_main.xml
     */
    @Suppress("UNUSED_PARAMETER")
    fun onDebugHistoryUp(v: View?) {
        if (debugHistoryPosition >= debugHistory.size - 1) return

        if (debugHistoryPosition < 0) {
            debugInputStore = mEditCommand.text.toString()
        }

        debugHistoryPosition += 1
        mEditCommand.setText(debugHistory.peek(debugHistoryPosition))
        setDebugCursorToEnd()
    }

    /**
     * onClick handler for R.id.btnDebugDown, assigned in activity_main.xml
     */
    @Suppress("UNUSED_PARAMETER")
    fun onDebugHistoryDown(v: View?) {
        if (debugHistoryPosition < 0) return
        debugHistoryPosition -= 1

        val text = if (debugHistoryPosition < 0) {
            debugInputStore
        } else {
            debugHistory.peek(debugHistoryPosition)
        }

        mEditCommand.setText(text)
        setDebugCursorToEnd()
    }

    /**
     * onClick handler for R.id.btnDebugLeft, assigned in activity_main.xml
     */
    @Suppress("UNUSED_PARAMETER")
    fun onDebugCursorMoveLeft(v: View?) {
        mEditCommand.setSelection(debugCursorMove(false))
    }

    /**
     * onClick handler for R.id.btnDebugRight, assigned in activity_main.xml
     */
    @Suppress("UNUSED_PARAMETER")
    fun onDebugCursorMoveRight(v: View?) {
        mEditCommand.setSelection(debugCursorMove(true))
    }

    private fun debugCursorMove(right: Boolean): Int {
        mEditCommand.requestFocus()
        var pos = mEditCommand.selectionEnd
        val len = mEditCommand.length()

        if (right && pos < len) {
            pos += 1
        } else if (!right && pos > 0) {
            pos -= 1
        }

        return pos
    }

    val isLoading: Boolean
        get() = mIsLoading

    fun firstTimeIntro() {
        val t = Thread {
            val isFirstStart = mSharedPrefs.getBoolean("firstStart", true)
            if (isFirstStart) {
                val i = Intent(this@IITC_Mobile, IntroActivity::class.java)
                runOnUiThread { startActivity(i) }
            }
        }
        t.start()
    }

    /**
     * @deprecated ActionBar related stuff should be handled by IITC_NavigationHelper
     */
    @Deprecated("ActionBar related stuff should be handled by IITC_NavigationHelper")
    override fun getActionBar(): ActionBar? {
        return super.getActionBar()
    }

    val mapStatus: IITC_MapStatus
        get() = mMapStatus

    /**
     * Shows the selected portal button only while the map itself is on screen.
     */
    fun updateMapStatusVisibility() {
        if (!::mMapStatus.isInitialized || !::mNavigationHelper.isInitialized || !::mIitcWebView.isInitialized) return
        val mapPane = mNavigationHelper.isDesktopActive() || mCurrentPane === Pane.MAP
        mMapStatus.setVisible(
            mapPane
                    && !mIsLoading
                    && mIitcWebView.visibility == View.VISIBLE
                    && !mIitcWebView.hidesStatusBar()
                    && !mPictureInPicture.isActive
        )
    }

    val navigationHelper: IITC_NavigationHelper
        get() = mNavigationHelper

    val pictureInPicture: IITC_PictureInPicture
        get() = mPictureInPicture

    val mapSettings: IITC_MapSettings
        get() = mMapSettings

    val fileManager: IITC_FileManager
        get() = mFileManager

    val channelManager: ChannelManager
        get() = mChannelManager

    val prefs: SharedPreferences
        get() = mSharedPrefs

    val userLocation: IITC_UserLocation
        get() = mUserLocation

    val defaultUserAgent: String
        get() = mIITCDefaultUA

    fun interface ResponseHandler {
        fun onActivityResult(resultCode: Int, data: Intent?)
    }

    fun setPermalink(href: String?) {
        mPermalink = href
    }

    private fun sendScreenshot() {
        Toast.makeText(this, R.string.msg_prepare_screenshot, Toast.LENGTH_SHORT).show()

        // Hack for Android >= 5.0 Lollipop
        // When hardware acceleration is enabled, it is not possible to create a screenshot.
        mIitcWebView.setLayerType(View.LAYER_TYPE_SOFTWARE, null)
        // After switch to software render, we need to redraw the webview, but of all the ways I have worked only resizing.
        val savedLayoutParams = mIitcWebView.layoutParams
        @Suppress("DEPRECATION")
        mIitcWebView.layoutParams = LinearLayout.LayoutParams(mIitcWebView.width + 10, LinearLayout.LayoutParams.FILL_PARENT)
        // This takes some time, so a timer is set.
        // After the screenshot is taken, the webview size and render type are returned to their original state.

        @Suppress("DEPRECATION")
        Handler().postDelayed({
            val bitmap = Bitmap.createBitmap(mIitcWebView.width, mIitcWebView.height, Bitmap.Config.ARGB_8888)
            mIitcWebView.draw(Canvas(bitmap))

            try {
                mIitcWebView.layoutParams = savedLayoutParams
                mIitcWebView.setLayerType(View.LAYER_TYPE_HARDWARE, null)
                Toast.makeText(this, R.string.msg_take_screenshot, Toast.LENGTH_SHORT).show()
                val file = File.createTempFile("IITC screenshot", ".png", externalCacheDir)
                if (!bitmap.compress(CompressFormat.PNG, 100, FileOutputStream(file))) {
                    // quality is ignored by PNG
                    throw IOException("Failed to compress bitmap")
                }
                startActivityForResult(ShareActivity.forFile(this, file, "image/png")) { _, _ ->
                    file.delete()
                }
            } catch (e: IOException) {
                Log.e("Failed to generate screenshot", e)
            }
        }, 2000)
    }

    fun clipboardCopy(msg: String?) {
        mIitcWebView.getJSInterface().copy(msg)
    }

    val isDebugEnd: Boolean
        get() {
            val visibleItemCount = mLvDebug.childCount
            val totalItemCount = llm.itemCount
            val firstVisibleItemPosition = llm.findFirstVisibleItemPosition()

            return ((visibleItemCount + firstVisibleItemPosition) >= totalItemCount
                    && firstVisibleItemPosition >= 0 || llm.itemCount < 1)
        }

    @Deprecated("Deprecated in Java")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        if (requestCode == IITC_UserLocation.REQ_PERMISSIONS_LOCATION && ::mUserLocation.isInitialized) {
            var grantedCount = 0
            for (i in grantResults.indices) {
                if (grantResults[i] == PackageManager.PERMISSION_GRANTED) {
                    grantedCount++
                }
            }
            if (grantedCount > 0) {
                mUserLocation.onRuntimePermissionsGranted()
            }
        }
        @Suppress("DEPRECATION")
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    }

    /**
     * Add host name that should be opened in the internal webview.
     * @param hostname host name.
     */
    fun addInternalHostname(hostname: String?) {
        mInternalHostnames.add(hostname)
    }

    /**
     * Opens a link in another app, independent of this one. Links of any scheme (mailto:, tel:, ...) end here, and
     * there may be no app for them, or no browser at all (work profiles): then a toast says so, instead of the
     * ActivityNotFoundException crashing the app (IITC-CE issue #1008).
     *
     * @param uri the link.
     */
    fun openExternally(uri: Uri) {
        val intent = Intent(Intent.ACTION_VIEW, uri)
        // make new activity independent from iitcm
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
        try {
            startActivity(intent)
        } catch (e: ActivityNotFoundException) {
            Log.w("no app to open $uri", e)
            Toast.makeText(this, getString(R.string.no_app_for_link, uri.toString()), Toast.LENGTH_LONG).show()
        }
    }

    /**
     * @param hostname host name.
     * @return `true` if a host name should be opened in the internal webview.
     */
    fun isInternalHostname(hostname: String?): Boolean {
        return mInternalHostnames.contains(hostname)
    }

    /**
     * @param hostname host name
     * @return `true` if host name is google.* or google.com?.* domain
     */
    fun isGoogleHostname(hostname: String?): Boolean {
        if (hostname!!.startsWith("google.") || hostname.contains(".google.")) {
            return mGoogleHostnamePattern.matcher(hostname).find()
        }
        return false
    }

    /**
     * @param hostname host name.
     * @return `true` if a host name allowed to be load in IITC.
     */
    fun isAllowedHostname(hostname: String?): Boolean {
        // shortcut for .google.* hostnames
        if (isGoogleHostname(hostname)) {
            return true
        }
        for (key in mAllowedHostnames.keys) {
            if (hostname == key) return true
            if (hostname!!.endsWith(".$key")) return true
        }
        return isInternalHostname(hostname)
    }

    /**
     * @param hostname host name.
     * @return `user-agent string` if a host name allowed to be load in IITC.
     */
    fun getUserAgentForHostname(hostname: String?): String? {
        if (mSharedPrefs.getBoolean("pref_fake_user_agent", false)) return mDesktopUA
        // shortcut for .google.* hostnames
        val host = if (isGoogleHostname(hostname)) "google.com" else hostname!!
        for ((key, value) in mAllowedHostnames) {
            if (host == key) return value
            if (host.endsWith(".$key")) return value
        }
        return null
    }

    fun sanitizeUserAgent(userAgent: String): String {
        // Hide webview postfix
        // Remove the "; wv" postfix from the user agent to hide WebView usage and present as a regular browser.
        var ua = userAgent.replace("; wv", "")

        // Regular expression to find the substring "Chrome/[N].0.0.0" where [N] is any number.
        // For some reason, Google disallows authorization if the Chrome version ends in ".0.0.0"
        val regex = "Chrome/(\\d+)\\.0\\.0\\.0"
        val pattern = Pattern.compile(regex)
        val matcher = pattern.matcher(ua)
        if (matcher.find()) {
            // Extract the version number [N] from the found match.
            val numberStr = matcher.group(1)!!
            val number = numberStr.toInt()

            // Create the replacement string in the format "Chrome/[N].0.0.1".
            val replacement = "Chrome/$number.0.0.1"

            // Replace the found match with the new version number in the user agent string.
            ua = ua.replaceFirst(Regex(regex), replacement)
        }
        return ua
    }

    companion object {
        private const val mIntelUrl = "https://intel.ingress.com/"

        @JvmStatic
        fun getIntelUrl(): String {
            return mIntelUrl
        }
    }
}
