package org.exarhteam.iitc_mobile

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.view.Surface
import androidx.core.app.ActivityCompat
import org.exarhteam.iitc_mobile.compass.Compass
import org.exarhteam.iitc_mobile.compass.CompassListener

class IITC_UserLocation(private val mIitc: IITC_Mobile) : CompassListener, LocationListener {

    private val mCompass: Compass? = Compass.getDefaultCompass(mIitc)
    private var mFollowing = false
    private var mLastLocation: Location? = null

    // Acquire a reference to the Location Manager
    private val mLocationManager: LocationManager? =
        mIitc.getSystemService(Context.LOCATION_SERVICE) as LocationManager?
    private var mLocationRegistered = false
    private var mMode = 0
    private var mOrientation = 0.0
    private var mOrientationRegistered = false
    private var mRunning = false
    private var mHaveRuntimePermissions = false

    // Checks whether two providers are the same
    private fun isSameProvider(provider1: String?, provider2: String?): Boolean {
        if (provider1 == null) {
            return provider2 == null
        }
        return provider1 == provider2
    }

    private fun setOrientation(orientation: Double?) {
        // we have a transition defined for the rotation
        // changes to the orientation should always be less than 180°
        var value = orientation
        if (value != null) {
            while (value < mOrientation - 180) value += 360
            while (value > mOrientation + 180) value -= 360
            mOrientation = value
        }

        mIitc.webView.loadJS(
            "if(window.plugin && window.plugin.userLocation)" +
                    "window.plugin.userLocation.onOrientationChange(" + value.toString() + ");"
        )
    }

    private fun updateListeners() {
        if (ActivityCompat.checkSelfPermission(mIitc, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED &&
            ActivityCompat.checkSelfPermission(mIitc, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED
        ) {
            ActivityCompat.requestPermissions(
                mIitc,
                arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                REQ_PERMISSIONS_LOCATION
            )
            return
        } else {
            mHaveRuntimePermissions = true
        }
        val useLocation = mRunning && mMode != 0 && !mIitc.isLoading && mHaveRuntimePermissions
        val useOrientation = useLocation && mMode == 2

        if (useLocation && !mLocationRegistered) {
            try {
                mLocationManager!!.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0, 0f, this)
            } catch (e: IllegalArgumentException) {
                // if the given provider doesn't exist
                Log.w(e)
            }
            try {
                mLocationManager!!.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0, 0f, this)
            } catch (e: IllegalArgumentException) {
                // if the given provider doesn't exist
                Log.w(e)
            }
            mLocationRegistered = true
        }
        if (!useLocation && mLocationRegistered) {
            mLocationManager!!.removeUpdates(this)
            mLocationRegistered = false
        }

        if (useOrientation && !mOrientationRegistered && mCompass != null) {
            mCompass.registerListener(this)
            mOrientationRegistered = true
        }
        if ((!useOrientation || mCompass == null) && mOrientationRegistered) {
            mCompass?.unregisterListener(this)
            mOrientationRegistered = false
        }
    }

    /**
     * Determines whether one Location reading is better than the current Location fix
     *
     * @param location            The new Location that you want to evaluate
     * @param currentBestLocation The current Location fix, to which you want to compare the new one
     *
     * code copied from http://developer.android.com/guide/topics/location/strategies.html#BestEstimate
     */
    private fun isBetterLocation(location: Location, currentBestLocation: Location?): Boolean {
        if (currentBestLocation == null) {
            // A new location is always better than no location
            return true
        }

        // Check whether the new location fix is newer or older
        val timeDelta = location.time - currentBestLocation.time
        val isSignificantlyNewer = timeDelta > TWO_MINUTES
        val isSignificantlyOlder = timeDelta < -TWO_MINUTES
        val isNewer = timeDelta > 0

        // If it's been more than two minutes since the current location, use the new location
        // because the user has likely moved
        if (isSignificantlyNewer) {
            return true
            // If the new location is more than two minutes older, it must be worse
        } else if (isSignificantlyOlder) {
            return false
        }

        // Check whether the new location fix is more or less accurate
        val accuracyDelta = (location.accuracy - currentBestLocation.accuracy).toInt()
        val isLessAccurate = accuracyDelta > 0
        val isMoreAccurate = accuracyDelta < 0
        val isSignificantlyLessAccurate = accuracyDelta > 100

        // Check if the old and new location are from the same provider
        val isFromSameProvider = isSameProvider(location.provider, currentBestLocation.provider)

        // Determine location quality using a combination of timeliness and accuracy
        if (isMoreAccurate) {
            return true
        } else if (isNewer && !isLessAccurate) {
            return true
        } else if (isNewer && !isSignificantlyLessAccurate && isFromSameProvider) {
            return true
        }
        return false
    }

    fun hasCurrentLocation(): Boolean {
        if (!mLocationRegistered) return false
        return mLastLocation != null
    }

    fun isFollowing(): Boolean {
        return mFollowing
    }

    fun locate(persistentZoom: Boolean) {
        // do not touch the javascript while iitc boots
        if (mIitc.isLoading) return

        val location = mLastLocation ?: return

        mIitc.webView.loadJS(
            "if(window.plugin && window.plugin.userLocation)" +
                    "window.plugin.userLocation.locate(" +
                    location.latitude + ", " + location.longitude + ", " +
                    location.accuracy + ", " + persistentZoom + ");"
        )
    }

    override fun onCompassChanged(x: Float, y: Float, z: Float) {
        var orientation = Math.toDegrees(x.toDouble())

        @Suppress("DEPRECATION")
        val rotation = mIitc.windowManager.defaultDisplay.rotation
        when (rotation) {
            Surface.ROTATION_90 -> orientation += 90
            Surface.ROTATION_180 -> orientation += 180
            Surface.ROTATION_270 -> orientation += 270
        }

        setOrientation(orientation)
    }

    fun onLoadingStateChanged() {
        updateListeners()
    }

    override fun onLocationChanged(location: Location) {
        if (!isBetterLocation(location, mLastLocation)) return

        mLastLocation = location

        // do not touch the javascript while iitc boots
        if (mIitc.isLoading) return

        mIitc.webView.loadJS(
            "if(window.plugin && window.plugin.userLocation)" +
                    "window.plugin.userLocation.onLocationChange(" +
                    location.latitude + ", " + location.longitude + ");"
        )
    }

    override fun onProviderDisabled(provider: String) {
    }

    override fun onProviderEnabled(provider: String) {
    }

    fun onStart() {
        mRunning = true
        updateListeners()

        // in case we just switched from loc+sensor to loc-only, let javascript know
        if (mMode == 1) {
            setOrientation(null)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {
    }

    fun onStop() {
        mRunning = false
        updateListeners()
    }

    fun reset() {
        setFollowMode(false)
    }

    fun setFollowMode(follow: Boolean) {
        mFollowing = follow
        mIitc.invalidateOptionsMenu()
        mIitc.pictureInPicture.update()
    }

    /**
     * Follows the user's location from here on, or stops following it: one press, where the menu takes two (center,
     * then follow). Keeps the zoom.
     */
    fun toggleFollow() {
        // do not touch the javascript while iitc boots
        if (mIitc.isLoading) return

        // locating while following stops it
        if (mFollowing) {
            locate(true)
            return
        }

        val location = mLastLocation
        if (location == null) {
            // no fix yet: the map asks the browser once
            mIitc.webView.loadJS("window.map.locate({ setView: true, maxZoom: window.map.getZoom() });")
            return
        }
        mIitc.webView.loadJS(
            "if (window.plugin && window.plugin.userLocation) {" +
                    "window.plugin.userLocation.follow = true;" +
                    "if (window.app && window.app.setFollowMode) window.app.setFollowMode(true);" +
                    "}" +
                    "window.map.setView([" + location.latitude + ", " + location.longitude + "], window.map.getZoom());"
        )
    }

    /**
     * set the location mode to use. Available modes:
     * 0: don't show user's position
     * 1: show user's position
     * 2: show user's position and orientation
     *
     * @return whether a reload is needed to reflect the changes made to the preferences
     */
    fun setLocationMode(mode: Int): Boolean {
        val needsReload = (mode == 0 && mMode != 0) || (mode != 0 && mMode == 0)
        mMode = mode

        return needsReload
    }

    fun onRuntimePermissionsGranted() {
        updateListeners()
    }

    companion object {
        private const val TWO_MINUTES = 1000 * 60 * 2
        const val REQ_PERMISSIONS_LOCATION = 0x0000FF01
    }
}
