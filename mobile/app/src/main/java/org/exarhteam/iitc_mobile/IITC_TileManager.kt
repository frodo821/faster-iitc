package org.exarhteam.iitc_mobile

import android.webkit.WebResourceResponse
import org.exarhteam.iitc_mobile.async.TileValidationChecker
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.net.URL

class IITC_TileManager internal constructor(private val mIitc: IITC_Mobile) {

    @Throws(Exception::class)
    fun getTile(url: String): WebResourceResponse {
        /*
         * We want to merge equal top lvl domains into one folder.
         * This saves traffic since many tile providers get one and the same tile from different subdomains.
         * Furthermore, it is easier for users to extend their tile-cache by tiles downloaded from PC.
         */
        val uri = URL(url)
        val tileHoster = uri.host
        val subdomains = tileHoster.split(Regex("\\.")).dropLastWhile { it.isEmpty() }
        val hostId = subdomains[subdomains.size - 2] + "." + subdomains[subdomains.size - 1]

        /*
         * now get the file path...example path:
         * /storage/emulated/0/Android/data/org.exarhteam.iitc_mobile/files/mqcdn.com/tiles/1.0.0/map/18/137397/89580.jpg
         */
        val filePath = uri.path
        var path = mIitc.application.filesDir.toString() + "/" + hostId + filePath
        if (uri.query != null) path += uri.query

        // do the tile management
        val file = File(path)
        if (TileHttpHelper.isTileValidForCache(file)) {
            // File exists and is not too old - return immediately
            // Also start background validation to check server's Last-Modified
            @Suppress("DEPRECATION")
            TileValidationChecker(path, mIitc).execute(url)

            val input = BufferedInputStream(FileInputStream(file))
            return WebResourceResponse(TYPE, ENCODING, input)
        } else {
            // file doesn't exist, is corrupted, or too old - use lazy loading
            return LazyTileResponse(url, path, mIitc)
        }
    }

    private companion object {
        const val TYPE = "image/*"
        val ENCODING: String? = null
    }
}
