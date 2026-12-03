package org.exarhteam.iitc_mobile

import android.content.SharedPreferences
import android.graphics.drawable.Animatable
import android.os.Bundle
import android.os.Handler
import android.preference.PreferenceManager
import android.view.MenuItem
import android.view.View
import android.view.ViewGroup
import android.widget.AdapterView
import android.widget.AdapterView.OnItemClickListener
import android.widget.ArrayAdapter
import android.widget.ListView
import android.widget.TextView
import androidx.appcompat.app.ActionBar
import androidx.appcompat.app.ActionBarDrawerToggle
import androidx.appcompat.content.res.AppCompatResources
import androidx.appcompat.widget.Toolbar
import androidx.drawerlayout.widget.DrawerLayout

class IITC_NavigationHelper(
    private val mIitc: IITC_Mobile,
    private val mActionBar: ActionBar,
    private val mToolbar: Toolbar
) : ActionBarDrawerToggle(
    mIitc, mIitc.findViewById<DrawerLayout>(R.id.drawer_layout),
    mToolbar, R.string.drawer_open, R.string.drawer_close
), OnItemClickListener {

    // Show/hide the up arrow on the very left
    // getActionBar().setDisplayHomeAsUpEnabled(enabled);

    // Show/hide the activity icon/logo
    // getActionBar().setDisplayShowHomeEnabled(enabled);

    // Show/hide the activity title
    // getActionBar().setDisplayShowTitleEnabled(enabled);

    // Makes the icon/title clickable
    // getActionBar().setHomeButtonEnabled(enabled);

    // the state is declared before the init block below, which already reads it
    private var mDexRunning = false
    private var mDexDesktopMode = true
    private var mDesktopMode = false
    private var mPane: Pane = Pane.MAP
    private var mHighlighter: String? = null
    private var mMapStatus: CharSequence? = null

    // null = none shown yet, true = hamburger shown, false = arrow shown
    private var mIconIsMenu: Boolean? = null
    private var mLastDrawerSlideOffset = 0f

    private val mDrawerLeft: ListView = mIitc.findViewById(R.id.left_drawer)
    private val mDrawerRight: View = mIitc.findViewById(R.id.right_drawer)
    private val mDrawerLayout: DrawerLayout = mIitc.findViewById(R.id.drawer_layout)

    @Suppress("DEPRECATION")
    private val mPrefs: SharedPreferences = PreferenceManager.getDefaultSharedPreferences(mIitc)
    private val mNavigationAdapter: NavigationAdapter
    private val mNotificationHelper: IITC_NotificationHelper

    init {
        mDexRunning = mIitc.isDexRunning

        mActionBar.setDisplayShowHomeEnabled(true) // show icon

        mNavigationAdapter = NavigationAdapter()
        mDrawerLeft.adapter = mNavigationAdapter
        mDrawerLeft.onItemClickListener = this
        mDrawerLeft.setItemChecked(0, true)
        @Suppress("DEPRECATION")
        mDrawerLayout.setDrawerListener(this)
        mNotificationHelper = IITC_NotificationHelper(mIitc)

        onPrefChanged() // also calls updateViews()

        mToolbar.setNavigationOnClickListener {
            if (mPane === Pane.MAP) {
                if (mDrawerLayout.isDrawerOpen(mDrawerLeft)) {
                    mDrawerLayout.closeDrawer(mDrawerLeft)
                } else {
                    mDrawerLayout.openDrawer(mDrawerLeft)
                }
            } else {
                mIitc.switchToPane(Pane.MAP)
            }
        }
    }

    private fun setNavigationIconAnimated(resId: Int) {
        val avd = AppCompatResources.getDrawable(mIitc, resId)
        mToolbar.navigationIcon = avd
        if (avd is Animatable) {
            avd.start()
        }
    }

    private fun updateViews(animate: Boolean = false) {
        val position = mNavigationAdapter.getPosition(mPane)
        if (position >= 0 && position < mNavigationAdapter.count) {
            mDrawerLeft.setItemChecked(position, true)
        } else {
            mDrawerLeft.setItemChecked(mDrawerLeft.checkedItemPosition, false)
        }

        // Never use setDrawerIndicatorEnabled(true) - DrawerArrowDrawable uses hardware layers
        // that cause BLASTBufferQueue sync issues with the WebView compositor on Android 12+
        isDrawerIndicatorEnabled = false

        if (isDesktopActive()) {
            mActionBar.setDisplayHomeAsUpEnabled(false) // Hide "up" indicator
            mActionBar.setHomeButtonEnabled(false) // Make icon unclickable
            mActionBar.title = null
            mDrawerLayout.setDrawerLockMode(DrawerLayout.LOCK_MODE_LOCKED_CLOSED, mDrawerLeft)
            mDrawerLayout.setDrawerLockMode(DrawerLayout.LOCK_MODE_UNLOCKED, mDrawerRight)
            mToolbar.navigationIcon = null
            mIconIsMenu = null
        } else {
            if (mIitc.isLoading) {
                mActionBar.setDisplayHomeAsUpEnabled(false) // Hide "up" indicator
                mActionBar.setHomeButtonEnabled(false)
                mDrawerLayout.setDrawerLockMode(DrawerLayout.LOCK_MODE_LOCKED_CLOSED)
                mToolbar.navigationIcon = null
                mIconIsMenu = null
            } else {
                mDrawerLayout.setDrawerLockMode(DrawerLayout.LOCK_MODE_UNLOCKED)
                mActionBar.setDisplayHomeAsUpEnabled(false)
                mActionBar.setHomeButtonEnabled(false)

                val wantMenu = mPane === Pane.MAP && !mDrawerLayout.isDrawerOpen(mDrawerLeft)
                if (animate && mIconIsMenu != null && mIconIsMenu != wantMenu) {
                    setNavigationIconAnimated(if (wantMenu) R.drawable.ic_arrow_anim else R.drawable.ic_menu_anim)
                } else {
                    mToolbar.navigationIcon = AppCompatResources.getDrawable(
                        mIitc, if (wantMenu) R.drawable.ic_menu_anim else R.drawable.ic_arrow_anim
                    )
                }
                mIconIsMenu = wantMenu
            }

            if (mPane !== Pane.MAP && !mDrawerLayout.isDrawerOpen(mDrawerLeft)) {
                mActionBar.title = mPane.label
            } else {
                mActionBar.title = null
            }
        }

        // The bottom bar carries no app name: on the map it names the active highlighter, if any,
        // over the map status
        val mapVisible = isDesktopActive() || mPane === Pane.MAP
        if (mapVisible && !isDrawerOpened() && !mIitc.isLoading) {
            mActionBar.title = if ("No Highlights" == mHighlighter) null else mHighlighter
            mActionBar.subtitle = mMapStatus
        } else {
            mActionBar.subtitle = null
        }

        mIitc.updateMapStatusVisibility()
    }

    fun addPane(name: String?, label: String?, icon: String?) {
        val ligature = icon?.let { LEGACY_ICONS[it] } ?: icon
        mNavigationAdapter.add(Pane.withFontIcon(name, label, ligature))
    }

    fun closeDrawers() {
        mDrawerLayout.closeDrawers()
    }

    fun getPane(id: String?): Pane {
        for (i in 0 until mNavigationAdapter.count) {
            val pane = mNavigationAdapter.getItem(i)!!
            if (pane.name!! == id) return pane
        }
        throw IllegalArgumentException("Unknown pane: $id")
    }

    fun hideActionBar() {
        mActionBar.hide()
    }

    fun isActionBarShowing(): Boolean {
        return mActionBar.isShowing
    }

    fun isDrawerOpened(): Boolean {
        return mDrawerLayout.isDrawerOpen(mDrawerLeft) || mDrawerLayout.isDrawerOpen(mDrawerRight)
    }

    fun isDesktopActive(): Boolean {
        return mDesktopMode || (mDexRunning && mDexDesktopMode)
    }

    override fun onDrawerClosed(drawerView: View) {
        super.onDrawerClosed(drawerView)
        if (drawerView === mDrawerLeft) {
            mLastDrawerSlideOffset = 0f
        }

        // delay invalidating to prevent flickering in case another drawer is opened
        @Suppress("DEPRECATION")
        Handler().postDelayed({
            mIitc.invalidateOptionsMenu()
            updateViews()
        }, 200)
    }

    override fun onDrawerOpened(drawerView: View) {
        super.onDrawerOpened(drawerView)
        if (drawerView === mDrawerLeft) {
            mLastDrawerSlideOffset = 1f
        }
        mIitc.invalidateOptionsMenu()
        updateViews()
        mDrawerLayout.closeDrawer(if (drawerView == mDrawerLeft) mDrawerRight else mDrawerLeft)
    }

    override fun onDrawerSlide(drawerView: View, slideOffset: Float) {
        super.onDrawerSlide(drawerView, slideOffset)
        if (drawerView !== mDrawerLeft) return
        if (slideOffset == mLastDrawerSlideOffset) return
        val opening = slideOffset > mLastDrawerSlideOffset
        mLastDrawerSlideOffset = slideOffset
        if (opening && mIconIsMenu == true) {
            setNavigationIconAnimated(R.drawable.ic_menu_anim)
            mIconIsMenu = false
        } else if (!opening && mPane === Pane.MAP && mIconIsMenu == false) {
            setNavigationIconAnimated(R.drawable.ic_arrow_anim)
            mIconIsMenu = true
        }
    }

    override fun onItemClick(parent: AdapterView<*>?, view: View?, position: Int, id: Long) {
        val item = mNavigationAdapter.getItem(position)!!
        mIitc.switchToPane(item)

        if (item === Pane.INFO) {
            mNotificationHelper.showNotice(IITC_NotificationHelper.NOTICE_INFO)
        }

        mDrawerLayout.closeDrawer(mDrawerLeft)
    }

    fun onLoadingStateChanged() {
        updateViews()
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        if (item.itemId == android.R.id.home) {
            mDrawerLayout.closeDrawer(mDrawerRight)
        }

        return super.onOptionsItemSelected(item)
    }

    @Suppress("UNUSED_PARAMETER")
    fun onPostCreate(savedInstanceState: Bundle?) {
        // Sync the toggle state after onRestoreInstanceState has occurred.
        syncState()
    }

    // Samsung DeX mode has been changed
    fun onDexModeChanged(activity: Boolean) {
        mDexRunning = activity
        updateViews()
    }

    fun onPrefChanged() {
        mDexDesktopMode = mPrefs.getBoolean("pref_dex_desktop", true)
        mDesktopMode = mPrefs.getBoolean("pref_force_desktop", false)
        updateViews()
    }

    fun openRightDrawer() {
        if (mDrawerLayout.getDrawerLockMode(mDrawerRight) == DrawerLayout.LOCK_MODE_UNLOCKED) {
            mDrawerLayout.openDrawer(mDrawerRight)
        }
    }

    fun reset() {
        mPane = Pane.MAP
        mNavigationAdapter.reset()
        updateViews()
    }

    @Suppress("UNUSED_PARAMETER")
    fun setDebugMode(enabled: Boolean) {
        mNavigationAdapter.reset()
    }

    fun setMapStatus(status: CharSequence?) {
        mMapStatus = status
        updateViews()
    }

    fun setHighlighter(name: String?) {
        mHighlighter = name
        updateViews()
    }

    fun showActionBar() {
        mActionBar.show()
    }

    fun switchTo(pane: Pane) {
        mPane = pane

        if (pane == Pane.INFO) mNotificationHelper.showNotice(IITC_NotificationHelper.NOTICE_SHARING)
        updateViews(true)
    }

    private inner class NavigationAdapter : ArrayAdapter<Pane>(mIitc, R.layout.list_item_selectable) {
        init {
            reset()
        }

        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
            val view = super.getView(position, convertView, parent) as TextView
            val item = getItem(position)!!

            if (item.label_resource != 0) {
                item.label = mIitc.getString(item.label_resource)
            }

            view.text = item.label

            val icon = IITC_IconDrawable(mIitc, item.iconLigature, view.currentTextColor)
            view.setCompoundDrawablesWithIntrinsicBounds(icon, null, null, null)

            return view
        }

        fun reset() {
            clear()

            add(Pane.INFO)
            add(Pane.ALL)
            add(Pane.FACTION)
            add(Pane.ALERTS)
        }
    }

    class Pane private constructor(
        @JvmField var name: String?,
        @JvmField var label: String?,
        @JvmField var label_resource: Int,
        internal val iconLigature: String?
    ) {
        // Panes are told apart by name; Pane.MAP and friends are also compared by identity
        override fun equals(other: Any?): Boolean {
            if (other == null) return false
            if (other.javaClass != javaClass) return false

            val pane = other as Pane
            return name!! == pane.name
        }

        override fun hashCode(): Int {
            return name!!.hashCode()
        }

        companion object {
            @JvmField
            val ALL = withFontIcon("all", R.string.pane_all, "campaign")

            @JvmField
            val FACTION = withFontIcon("faction", R.string.pane_faction, "group")

            @JvmField
            val ALERTS = withFontIcon("alerts", R.string.pane_alerts, "notifications")

            @JvmField
            val INFO = withFontIcon("info", R.string.pane_info, "info")

            @JvmField
            val MAP = withFontIcon("map", R.string.pane_map, "map")

            @JvmStatic
            fun withFontIcon(name: String?, label: String?, ligature: String?): Pane {
                return Pane(name, label, 0, ligature)
            }

            @JvmStatic
            fun withFontIcon(name: String?, label_resource: Int, ligature: String?): Pane {
                return Pane(name, null, label_resource, ligature)
            }
        }
    }

    companion object {
        /**
         * Drawable names that plugins outside this repository still pass to addPane, each mapped to the
         * icon that stands in for it.
         */
        private val LEGACY_ICONS: Map<String, String> = hashMapOf(
            "ic_action_about" to "info",
            "ic_action_add_to_queue" to "add_circle",
            "ic_action_cc_bcc" to "mail",
            "ic_action_copy" to "content_copy",
            "ic_action_data_usage" to "bar_chart",
            "ic_action_error" to "warning",
            "ic_action_error_red" to "error",
            "ic_action_full_screen" to "fullscreen",
            "ic_action_group" to "group",
            "ic_action_location_follow" to "my_location",
            "ic_action_location_found" to "location_on",
            "ic_action_new" to "add",
            "ic_action_new_event" to "event",
            "ic_action_paste" to "content_paste",
            "ic_action_place" to "place",
            "ic_action_refresh" to "sync",
            "ic_action_return_from_full_screen" to "fullscreen_exit",
            "ic_action_save" to "save",
            "ic_action_search" to "search",
            "ic_action_share" to "share",
            "ic_action_star" to "star",
            "ic_action_view_as_list" to "list",
            "ic_action_view_as_list_compact" to "view_list",
            "ic_action_warning" to "warning",
            "ic_action_warning_yellow" to "warning",
            "ic_action_web_site" to "public",
            "ic_drawer" to "menu",
            "ic_iitcm" to "map",
            "ic_missions" to "flag"
        )
    }
}
