package org.exarhteam.iitc_mobile

import android.app.Activity
import android.app.Dialog
import android.os.Build
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.ListView
import androidx.appcompat.widget.Toolbar
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

object WindowInsetsHelper {

    /**
     * Setup window insets for edge-to-edge display on preference activities
     *
     * @param activity The activity to setup window insets for
     */
    @JvmStatic
    fun setupPreferenceActivityInsets(activity: Activity) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            return
        }

        val rootView = activity.findViewById<View>(android.R.id.content)!!
        ViewCompat.setOnApplyWindowInsetsListener(rootView) { v, windowInsets ->
            val systemBarsInsets = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars())

            // Apply only side and top insets - let system handle bottom normally
            v.setPadding(
                systemBarsInsets.left,   // Handle side notches/bars
                systemBarsInsets.top,    // Handle status bar
                systemBarsInsets.right,  // Handle side notches/bars
                0                        // Don't override bottom - standard behavior
            )

            // Configure ListView when fragment is loaded
            v.post {
                val listView = v.findViewById<View>(android.R.id.list)
                if (listView is ListView) {
                    // Allow content to be visible behind system bars
                    listView.clipToPadding = false

                    // Also apply padding to ListView itself to ensure proper spacing
                    listView.setPadding(
                        listView.paddingLeft,
                        listView.paddingTop,
                        listView.paddingRight,
                        systemBarsInsets.bottom
                    )
                }
            }

            windowInsets
        }

        ViewCompat.requestApplyInsets(rootView)
    }

    /**
     * Setup window insets for main activity with DrawerLayout
     *
     * @param activity The main IITC activity
     */
    @JvmStatic
    fun setupMainActivityInsets(activity: IITC_Mobile) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            return
        }

        // Disable automatic keyboard adjustments so we can handle IME insets manually
        activity.window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING)

        val drawerLayout = activity.findViewById<View>(R.id.drawer_layout)!!
        drawerLayout.post {
            ViewCompat.setOnApplyWindowInsetsListener(drawerLayout) { _, windowInsets ->
                val systemBarsInsets = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars())
                val displayCutoutInsets = windowInsets.getInsets(WindowInsetsCompat.Type.displayCutout())
                val imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime())

                // Combine system bars and display cutout insets to handle both system buttons and camera
                val leftInset = Math.max(systemBarsInsets.left, displayCutoutInsets.left)
                val rightInset = Math.max(systemBarsInsets.right, displayCutoutInsets.right)
                val topInset = Math.max(systemBarsInsets.top, displayCutoutInsets.top)
                val bottomInset = Math.max(systemBarsInsets.bottom, displayCutoutInsets.bottom)

                applyMainActivityInsets(activity, topInset, leftInset, rightInset, bottomInset, imeInsets.bottom)
                windowInsets
            }

            ViewCompat.requestApplyInsets(drawerLayout)
        }
    }

    /**
     * Setup window insets for preference dialog screens
     *
     * @param dialog The preference dialog to setup insets for
     */
    @JvmStatic
    fun setupDialogInsets(dialog: Dialog?) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            return
        }

        if (dialog == null) {
            return
        }

        val dialogContentView = dialog.findViewById<View>(android.R.id.content)
        if (dialogContentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(dialogContentView) { v, windowInsets ->
                val systemBarsInsets = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars())

                // Apply insets to avoid overlapping with system bars
                v.setPadding(
                    systemBarsInsets.left,   // Handle side notches/bars in landscape
                    systemBarsInsets.top,    // Handle status bar
                    systemBarsInsets.right,  // Handle side notches/bars in landscape
                    systemBarsInsets.bottom  // Handle navigation bar
                )

                windowInsets
            }
        }
    }

    /**
     * Apply window insets to all views in the main activity.
     *
     * The map runs edge to edge under the status bar (the web side gets the top inset as CSS), and the
     * toolbar is a bottom bar that takes the navigation bar inset. While the keyboard is up, the whole
     * content area is lifted above it, so the bar and the debug panel stay visible.
     */
    private fun applyMainActivityInsets(
        activity: IITC_Mobile, statusBarHeight: Int,
        systemBarLeft: Int, systemBarRight: Int, systemBarBottom: Int,
        imeBottom: Int
    ) {
        val imeVisible = imeBottom > systemBarBottom
        val displayMetrics = activity.resources.displayMetrics

        val mainContent = activity.findViewById<View>(R.id.main_content)
        mainContent?.setPadding(0, 0, 0, if (imeVisible) imeBottom else 0)

        // Bottom bar: sides for landscape bars and cutouts, bottom for the navigation bar
        val toolbar = activity.findViewById<Toolbar>(R.id.iitc_toolbar)
        toolbar?.setPadding(
            systemBarLeft,
            0,
            systemBarRight,
            if (imeVisible) 0 else systemBarBottom
        )

        val statusBarScrim = activity.findViewById<View>(R.id.statusBarScrim)
        if (statusBarScrim != null) {
            val scrimParams = statusBarScrim.layoutParams
            scrimParams.height = statusBarHeight
            statusBarScrim.layoutParams = scrimParams
        }

        // Debug panel sits above the bottom bar, so it needs only the side insets
        val debugPanel = activity.findViewById<View>(R.id.viewDebug)
        debugPanel?.setPadding(
            systemBarLeft,
            debugPanel.paddingTop,
            systemBarRight,
            0
        )

        val debugRecyclerView = activity.findViewById<View>(R.id.lvDebug)
        debugRecyclerView?.setPadding(
            systemBarLeft,
            statusBarHeight,
            systemBarRight,
            debugRecyclerView.paddingBottom
        )

        // Selected portal button floats over the map's bottom-left corner
        val portalStatus = activity.findViewById<View>(R.id.portalStatus)
        if (portalStatus != null) {
            val params = portalStatus.layoutParams as ViewGroup.MarginLayoutParams
            val margin = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 12f, displayMetrics).toInt()
            params.setMargins(margin + systemBarLeft, margin, margin + systemBarRight, margin)
            portalStatus.layoutParams = params
        }

        // Handle floating action button in debug layout
        val debugScrollButton = activity.findViewById<View>(R.id.debugScrollButton)
        if (debugScrollButton != null) {
            val fabParams = debugScrollButton.layoutParams as ViewGroup.MarginLayoutParams

            // Get original margins from XML (16dp)
            val originalMargin = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 16f, displayMetrics).toInt()

            fabParams.setMargins(
                originalMargin + systemBarLeft,
                originalMargin,
                originalMargin + systemBarRight,
                originalMargin
            )
            debugScrollButton.layoutParams = fabParams
        }

        // Navigation drawers run from below the status bar down to the top of the bottom bar
        val bottomBarHeight = activity.resources.getDimensionPixelSize(R.dimen.bottom_bar_height)
        val drawerBottomMargin = bottomBarHeight + (if (imeVisible) imeBottom else systemBarBottom)

        val leftDrawer = activity.findViewById<View>(R.id.left_drawer)
        if (leftDrawer != null) {
            val marginParams = leftDrawer.layoutParams as ViewGroup.MarginLayoutParams
            marginParams.topMargin = 0
            marginParams.bottomMargin = drawerBottomMargin

            // Get original width in pixels
            val originalWidthPx = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 180f, displayMetrics).toInt()

            // Adjust width to compensate for left padding
            marginParams.width = originalWidthPx + systemBarLeft
            leftDrawer.layoutParams = marginParams

            leftDrawer.setPadding(
                systemBarLeft,
                statusBarHeight,
                leftDrawer.paddingRight,
                0
            )
        }

        val rightDrawer = activity.findViewById<View>(R.id.right_drawer)
        if (rightDrawer != null) {
            val marginParams = rightDrawer.layoutParams as ViewGroup.MarginLayoutParams
            marginParams.topMargin = 0
            marginParams.bottomMargin = drawerBottomMargin

            // Get original width in pixels
            val originalWidthPx = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 260f, displayMetrics).toInt()

            // Adjust width to compensate for right padding
            marginParams.width = originalWidthPx + systemBarRight
            rightDrawer.layoutParams = marginParams

            rightDrawer.setPadding(
                rightDrawer.paddingLeft,
                statusBarHeight,
                systemBarRight,
                0
            )
        }

        // Update WebView safe area insets for CSS
        val webView: IITC_WebView? = activity.webView
        webView?.setSafeAreaInsets(statusBarHeight, systemBarRight, systemBarBottom, systemBarLeft)
    }
}
