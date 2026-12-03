package org.exarhteam.iitc_mobile

import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URLConnection

/**
 * Utility class for common HTTP operations with tile servers.
 * Provides shared logic for setting proper headers and checking tile freshness.
 */
object TileHttpHelper {
    // Cache update interval: 2 months in milliseconds
    const val TILE_UPDATE_TIME = 2 * 30 * 24 * 60 * 60 * 1000L

    /**
     * Sets proper HTTP headers for tile requests to comply with tile server policies
     *
     * @param conn HTTP connection to configure
     * @param iitc IITC_Mobile instance for getting User-Agent and other settings
     * @param url Request URL for logging purposes
     * @throws IOException if connection setup fails
     */
    @JvmStatic
    @Throws(IOException::class)
    fun setTileRequestHeaders(conn: URLConnection, iitc: IITC_Mobile, url: String?) {
        val host = conn.url.host

        // Get User-Agent - use specific one for known hosts, fallback to IITC default for others
        val userAgent: String? = iitc.getUserAgentForHostname(host) ?: iitc.defaultUserAgent

        val referer: String? = IITC_Mobile.getIntelUrl()

        // Set headers
        conn.setRequestProperty("User-Agent", userAgent)
        conn.setRequestProperty("Referer", referer)

        // Set timeouts
        conn.connectTimeout = 10000 // 10 seconds
    }

    /**
     * Sets headers specifically for HEAD requests (validation).
     */
    @JvmStatic
    @Throws(IOException::class)
    fun setTileHeadRequestHeaders(conn: HttpURLConnection, iitc: IITC_Mobile, url: String?) {
        setTileRequestHeaders(conn, iitc, url)
        conn.requestMethod = "HEAD"
        conn.readTimeout = 5000 // 5 seconds for HEAD requests
    }

    /**
     * Sets headers for GET requests (downloading).
     */
    @JvmStatic
    @Throws(IOException::class)
    fun setTileGetRequestHeaders(conn: URLConnection, iitc: IITC_Mobile, url: String?) {
        setTileRequestHeaders(conn, iitc, url)
        conn.setRequestProperty("Accept", "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8")
        conn.readTimeout = 30000 // 30 seconds for downloads
    }

    /**
     * Checks if a cached tile file is outdated based on server's Last-Modified header
     * and local fallback rules.
     *
     * @param file Local tile file
     * @param serverLastModified Last-Modified timestamp from server (0 if not available)
     * @return true if tile should be updated, false if current cache is still valid
     */
    @JvmStatic
    fun shouldUpdateTile(file: File, serverLastModified: Long): Boolean {
        if (!file.exists()) {
            return true // File doesn't exist - need to download
        }

        val fileLM = file.lastModified()
        val systemTime = System.currentTimeMillis()

        if (serverLastModified != 0L) {
            // Server provided Last-Modified header - use it for comparison
            if (serverLastModified > fileLM) {
                Log.d("Tile outdated by server timestamp: $file")
                return true
            }
        } else {
            // No Last-Modified header - use 2 month rule
            if (fileLM <= systemTime - TILE_UPDATE_TIME) {
                Log.d("Tile outdated by age (>2 months): $file")
                return true
            }
        }

        return false // Tile is still valid
    }

    /**
     * Checks if tile is valid for immediate cache return (not too old).
     */
    @JvmStatic
    fun isTileValidForCache(file: File): Boolean {
        if (!file.exists() || file.length() == 0L) {
            return false
        }

        val fileLM = file.lastModified()
        val systemTime = System.currentTimeMillis()

        // Return cached tile if younger than 2 months
        return fileLM > systemTime - TILE_UPDATE_TIME
    }
}
