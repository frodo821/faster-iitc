package org.exarhteam.iitc_mobile.share

import android.app.ActionBar
import android.app.FragmentTransaction
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.preference.PreferenceManager
import android.view.MenuItem
import androidx.core.app.NavUtils
import androidx.core.content.FileProvider
import androidx.fragment.app.FragmentActivity
import androidx.viewpager.widget.ViewPager
import org.exarhteam.iitc_mobile.BuildConfig
import org.exarhteam.iitc_mobile.Log
import org.exarhteam.iitc_mobile.R
import org.exarhteam.iitc_mobile.WindowInsetsHelper
import java.io.File

// Action bar tabs, ViewPager.setOnPageChangeListener and onActivityResult are deprecated; kept as in Java.
@Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
class ShareActivity : FragmentActivity(), ActionBar.TabListener {

    private lateinit var mComparator: IntentComparator
    private lateinit var mFragmentAdapter: FragmentAdapter
    private lateinit var mGenerator: IntentGenerator
    private var mSharedPrefs: SharedPreferences? = null
    private var mViewPager: ViewPager? = null

    val intentComparator: IntentComparator
        get() = mComparator

    private fun addTab(intents: List<Intent>, label: Int, icon: Int) {
        val fragment = IntentListFragment()
        val args = Bundle()
        args.putParcelableArrayList("intents", ArrayList(intents))
        args.putString("title", getString(label))
        args.putInt("icon", icon)
        fragment.arguments = args
        mFragmentAdapter.add(fragment)
    }

    private fun getIntelUrl(ll: String, zoom: Int, isPortal: Boolean): String {
        var url = "https://intel.ingress.com/?ll=$ll&z=$zoom"
        if (isPortal) {
            url += "&pll=$ll"
        }
        return url
    }

    private fun setSelected(position: Int) {
        // Activity not fully loaded yet (may occur during tab creation)
        val prefs = mSharedPrefs ?: return

        prefs
            .edit()
            .putInt("pref_share_selected_tab", position)
            .apply()
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (REQUEST_START_INTENT == requestCode) {
            setResult(resultCode, data)
            // parent activity can now clean up
            finish()
            return
        }

        super.onActivityResult(requestCode, resultCode, data)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_share)

        // Setup window insets for edge-to-edge display
        WindowInsetsHelper.setupPreferenceActivityInsets(this)

        mComparator = IntentComparator(this)
        mGenerator = IntentGenerator(this)

        mFragmentAdapter = FragmentAdapter(supportFragmentManager)

        val prefs = PreferenceManager.getDefaultSharedPreferences(this)
        mSharedPrefs = prefs

        val actionBar = this.actionBar!!
        actionBar.setDisplayHomeAsUpEnabled(true)

        val intent = intent
        val type = intent.getStringExtra(EXTRA_TYPE)
        // from portallinks/permalinks we build 3 intents (share / geo / vanilla-intel-link)
        if (TYPE_PERMALINK == type || TYPE_PORTAL_LINK == type) {
            val title = intent.getStringExtra("title")
            val lat = intent.getDoubleExtra("lat", 0.0)
            val lng = intent.getDoubleExtra("lng", 0.0)
            val ll = "$lat,$lng"
            val zoom = intent.getIntExtra("zoom", 0)
            val guid = intent.getStringExtra("guid")

            val url = getIntelUrl(ll, zoom, TYPE_PORTAL_LINK == type)
            var primeUrl: String? = null
            if (guid != null) {
                primeUrl = "https://link.ingress.com/portal/$guid"
            }

            actionBar.title = title

            addTab(mGenerator.getShareIntents(title, url, "text/plain"), R.string.tab_share, R.drawable.ic_action_share)
            addTab(mGenerator.getGeoIntents(title, ll, zoom), R.string.tab_map, R.drawable.ic_action_place)
            addTab(mGenerator.getBrowserIntents(title, url), R.string.tab_browser, R.drawable.ic_action_web_site)
            if (primeUrl != null) {
                addTab(mGenerator.getBrowserIntents(title, primeUrl), R.string.tab_prime, R.drawable.ic_ingress_prime)
            }
        } else if (TYPE_STRING == type) {
            val title = getString(R.string.app_name)
            val shareString = intent.getStringExtra("shareString")

            addTab(mGenerator.getShareIntents(title, shareString, "text/plain"), R.string.tab_share, R.drawable.ic_action_share)
        } else if (TYPE_FILE == type) {
            val uri = intent.getParcelableExtra<Uri>("uri")!!
            val mime = intent.getStringExtra("type")

            addTab(mGenerator.getShareIntents(uri, mime), R.string.tab_share, R.drawable.ic_action_share)
        } else if (TYPE_URL == type) {
            val title = intent.getStringExtra(Intent.EXTRA_TITLE)
            val string = intent.data!!.toString()
            val contentType = intent.getStringExtra(EXTRA_CONTENT_TYPE)
            addTab(mGenerator.getShareIntents(title, string, contentType), R.string.tab_share, R.drawable.ic_action_share)
        } else {
            Log.w("Unknown sharing type: $type")
            setResult(RESULT_CANCELED)
            finish()
            return
        }

        val viewPager = findViewById<ViewPager>(R.id.pager)!!
        mViewPager = viewPager
        viewPager.adapter = mFragmentAdapter

        viewPager.setOnPageChangeListener(object : ViewPager.SimpleOnPageChangeListener() {
            override fun onPageSelected(position: Int) {
                if (actionBar.navigationMode != ActionBar.NAVIGATION_MODE_STANDARD) {
                    actionBar.setSelectedNavigationItem(position)
                }
                setSelected(position)
            }
        })

        for (i in 0 until mFragmentAdapter.count) {
            val fragment = mFragmentAdapter.getItem(i) as IntentListFragment

            actionBar.addTab(
                actionBar
                    .newTab()
                    .setText(fragment.title)
                    .setIcon(fragment.icon)
                    .setTabListener(this)
            )
        }

        // read the selected tab from prefs before enabling tab mode
        // setNavigationMode calls our OnPageChangeListener, resetting the pref to 0
        val selected = prefs.getInt("pref_share_selected_tab", 0)

        if (mFragmentAdapter.count > 1) {
            actionBar.navigationMode = ActionBar.NAVIGATION_MODE_TABS
        }

        if (selected < mFragmentAdapter.count) {
            viewPager.currentItem = selected
            if (actionBar.navigationMode != ActionBar.NAVIGATION_MODE_STANDARD) {
                actionBar.setSelectedNavigationItem(selected)
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        mComparator.save()
    }

    fun launch(intent: Intent) {
        mComparator.trackIntentSelection(intent)
        mGenerator.cleanup(intent)

        // we should wait for the new intent to be finished so the calling activity (IITC_Mobile) can clean up
        startActivityForResult(intent, REQUEST_START_INTENT)
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        when (item.itemId) {
            android.R.id.home -> {
                NavUtils.navigateUpFromSameTask(this)
                return true
            }
        }
        return super.onOptionsItemSelected(item)
    }

    override fun onTabReselected(tab: ActionBar.Tab, fragmentTransaction: FragmentTransaction) {}

    override fun onTabSelected(tab: ActionBar.Tab, fragmentTransaction: FragmentTransaction) {
        val position = tab.position
        mViewPager!!.currentItem = position
        setSelected(position)
    }

    override fun onTabUnselected(tab: ActionBar.Tab, fragmentTransaction: FragmentTransaction) {}

    companion object {
        private const val EXTRA_TYPE = "share-type"
        private const val EXTRA_CONTENT_TYPE = "content-type"
        private const val REQUEST_START_INTENT = 1
        private const val TYPE_FILE = "file"
        private const val TYPE_PERMALINK = "permalink"
        private const val TYPE_PORTAL_LINK = "portal_link"
        private const val TYPE_STRING = "string"
        private const val TYPE_URL = "url"

        @JvmStatic
        fun forFile(context: Context, file: File, type: String?): Intent {
            val uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                FileProvider.getUriForFile(context, BuildConfig.APPLICATION_ID + ".provider", file)
            } else {
                Uri.fromFile(file)
            }
            return Intent(context, ShareActivity::class.java)
                .putExtra(EXTRA_TYPE, TYPE_FILE)
                .putExtra("uri", uri)
                .putExtra("type", type)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        @JvmStatic
        fun forUri(context: Context, uri: Uri?, type: String?): Intent {
            return Intent(context, ShareActivity::class.java)
                .putExtra(EXTRA_TYPE, TYPE_FILE)
                .putExtra("uri", uri)
                .putExtra("type", type)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        @JvmStatic
        fun forPosition(
            context: Context, lat: Double, lng: Double, zoom: Int,
            title: String?, isPortal: Boolean, guid: String?
        ): Intent {
            return Intent(context, ShareActivity::class.java)
                .putExtra(EXTRA_TYPE, if (isPortal) TYPE_PORTAL_LINK else TYPE_PERMALINK)
                .putExtra("lat", lat)
                .putExtra("lng", lng)
                .putExtra("zoom", zoom)
                .putExtra("title", title)
                .putExtra("guid", guid)
                .putExtra("isPortal", isPortal)
        }

        @JvmStatic
        fun forUrl(context: Context, title: String?, url: String?): Intent {
            return Intent(context, ShareActivity::class.java)
                .putExtra(EXTRA_TYPE, TYPE_URL)
                .putExtra(EXTRA_CONTENT_TYPE, "text/x-uri")
                .putExtra(Intent.EXTRA_TITLE, title)
                .setData(Uri.parse(url))
        }

        @JvmStatic
        fun forString(context: Context, str: String?): Intent {
            return Intent(context, ShareActivity::class.java)
                .putExtra(EXTRA_TYPE, TYPE_STRING)
                .putExtra("shareString", str)
        }
    }
}
