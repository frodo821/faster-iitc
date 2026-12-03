package org.exarhteam.iitc_mobile.async

import android.os.AsyncTask
import org.exarhteam.iitc_mobile.IITC_Mobile
import org.exarhteam.iitc_mobile.Log
import org.exarhteam.iitc_mobile.TileHttpHelper
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Background task to check if cached tiles are outdated using HEAD requests.
 * If a tile is outdated, it gets deleted from cache so that next request will fetch fresh version.
 */
@Suppress("DEPRECATION")
class TileValidationChecker(
    private val mFilePath: String,
    private val mIitc: IITC_Mobile
) : AsyncTask<String, Void, Boolean>() {

    @Deprecated("Deprecated in Java")
    override fun doInBackground(vararg urls: String): Boolean {
        try {
            val tileUrl = URL(urls[0])
            val conn = tileUrl.openConnection() as HttpURLConnection

            TileHttpHelper.setTileHeadRequestHeaders(conn, mIitc, urls[0])

            val file = File(mFilePath)
            if (!file.exists()) {
                return true // File doesn't exist, nothing to validate
            }

            val serverLastModified = conn.lastModified
            val shouldInvalidate = TileHttpHelper.shouldUpdateTile(file, serverLastModified)

            if (shouldInvalidate) {
                // Remove outdated tile from cache
                if (file.delete()) {
                    Log.d("Outdated tile removed from cache: $file")
                } else {
                    Log.w("Failed to remove outdated tile: $file")
                }
                return false // Indicate tile was invalidated
            }

            return true // Tile is still valid
        } catch (e: IOException) {
            Log.w("Failed to validate tile " + mFilePath + ": " + e.message)
            return true
        }
    }
}
