package org.exarhteam.iitc_mobile

import android.app.PendingIntent
import android.app.PictureInPictureParams
import android.app.RemoteAction
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.drawable.Icon
import android.os.Build
import android.util.Rational
import androidx.annotation.RequiresApi
import androidx.core.content.ContextCompat
import org.exarhteam.iitc_mobile.IITC_NavigationHelper.Pane

/**
 * Picture-in-picture: the map alone, in a small window over other apps, with buttons to follow the user's location
 * and to zoom (Android 8.0 and later). The system moves and resizes the window; the map takes no touch in it.
 */
class IITC_PictureInPicture(private val mIitc: IITC_Mobile) {

    /** Whether the activity is shown in picture-in-picture. */
    var isActive = false
        private set

    private var mActionBarWasShowing = true
    private var mReceiverRegistered = false

    private val mReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.getIntExtra(EXTRA_CONTROL, -1)) {
                CONTROL_FOLLOW -> mIitc.userLocation.toggleFollow()
                CONTROL_ZOOM_OUT -> mIitc.webView.loadJS("window.map.zoomOut();")
                CONTROL_ZOOM_IN -> mIitc.webView.loadJS("window.map.zoomIn();")
            }
        }
    }

    fun isSupported(): Boolean {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                mIitc.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
    }

    /** Shows the map in picture-in-picture. */
    fun enter() {
        if (!isSupported() || mIitc.isLoading || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        mIitc.switchToPane(Pane.MAP)
        mIitc.navigationHelper.closeDrawers()
        try {
            mIitc.enterPictureInPictureMode(params())
        } catch (e: IllegalStateException) {
            // the user turned picture-in-picture off for the app
            Log.w(e)
        }
    }

    /** Updates the buttons, as the follow mode changes. */
    fun update() {
        if (!isActive || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        mIitc.setPictureInPictureParams(params())
    }

    fun onModeChanged(inPictureInPicture: Boolean) {
        if (inPictureInPicture == isActive) return
        isActive = inPictureInPicture
        val navigation = mIitc.navigationHelper
        if (inPictureInPicture) {
            ContextCompat.registerReceiver(mIitc, mReceiver, IntentFilter(ACTION_CONTROL), ContextCompat.RECEIVER_NOT_EXPORTED)
            mReceiverRegistered = true
            mActionBarWasShowing = navigation.isActionBarShowing()
            navigation.hideActionBar()
            mIitc.webView.loadJS(
                "(function () {" +
                        "if (document.getElementById('iitcm-pip')) return;" +
                        "var style = document.createElement('style');" +
                        "style.id = 'iitcm-pip';" +
                        "style.textContent = '.leaflet-control-container, #updatestatus { display: none !important; }';" +
                        "document.head.appendChild(style);" +
                        "})();"
            )
        } else {
            if (mReceiverRegistered) {
                mIitc.unregisterReceiver(mReceiver)
                mReceiverRegistered = false
            }
            if (mActionBarWasShowing) navigation.showActionBar()
            mIitc.webView.loadJS("(function () { var style = document.getElementById('iitcm-pip'); if (style) style.remove(); })();")
        }
        mIitc.updateMapStatusVisibility()
    }

    @RequiresApi(Build.VERSION_CODES.O)
    private fun params(): PictureInPictureParams {
        val following = mIitc.userLocation.isFollowing()
        return PictureInPictureParams.Builder()
            .setAspectRatio(aspectRatio())
            .setActions(
                listOf(
                    action(
                        CONTROL_FOLLOW,
                        if (following) R.drawable.ic_pip_location_follow else R.drawable.ic_pip_location,
                        if (following) R.string.pip_stop_following else R.string.pip_follow
                    ),
                    action(CONTROL_ZOOM_OUT, R.drawable.ic_pip_zoom_out, R.string.pip_zoom_out),
                    action(CONTROL_ZOOM_IN, R.drawable.ic_pip_zoom_in, R.string.pip_zoom_in),
                )
            )
            .build()
    }

    // the shape the settings choose, square by default
    private fun aspectRatio(): Rational {
        return when (mIitc.prefs.getString(PREF_ASPECT, "square")) {
            "portrait" -> Rational(3, 4)
            "landscape" -> Rational(4, 3)
            "screen" -> mapAspectRatio()
            else -> Rational(1, 1)
        }
    }

    // the shape of the map as it is, within what picture-in-picture takes: from 1:2.39 to 2.39:1
    private fun mapAspectRatio(): Rational {
        val view = mIitc.webView
        val width = view.width.coerceAtLeast(1)
        val height = view.height.coerceAtLeast(1)
        return when {
            width * 100 > height * 239 -> Rational(239, 100)
            height * 100 > width * 239 -> Rational(100, 239)
            else -> Rational(width, height)
        }
    }

    @RequiresApi(Build.VERSION_CODES.O)
    private fun action(control: Int, icon: Int, title: Int): RemoteAction {
        val intent = Intent(ACTION_CONTROL).setPackage(mIitc.packageName).putExtra(EXTRA_CONTROL, control)
        val pending = PendingIntent.getBroadcast(mIitc, control, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val label = mIitc.getString(title)
        return RemoteAction(Icon.createWithResource(mIitc, icon), label, label, pending)
    }

    companion object {
        const val PREF_ASPECT = "pref_pip_aspect"
        private const val ACTION_CONTROL = "org.exarhteam.iitc_mobile.PIP_CONTROL"
        private const val EXTRA_CONTROL = "control"
        private const val CONTROL_FOLLOW = 1
        private const val CONTROL_ZOOM_OUT = 2
        private const val CONTROL_ZOOM_IN = 3
    }
}
