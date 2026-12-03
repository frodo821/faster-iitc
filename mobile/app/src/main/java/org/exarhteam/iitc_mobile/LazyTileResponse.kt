package org.exarhteam.iitc_mobile

import android.os.Build
import android.webkit.WebResourceResponse
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.URL
import java.util.concurrent.ConcurrentHashMap

class LazyTileResponse(
    private val url: String,
    private val cachePath: String,
    private val iitc: IITC_Mobile
) : WebResourceResponse(TYPE, ENCODING, null) {

    override fun getData(): InputStream? {
        var lock: Any
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            lock = fileLocks.computeIfAbsent(cachePath) { Any() }
        } else {
            lock = Any()
            val existing = fileLocks.putIfAbsent(cachePath, lock)
            if (existing != null) lock = existing
        }

        return try {
            synchronized(lock) {
                downloadAndCacheTile()
            }
        } catch (e: Exception) {
            Log.w("Tile download failed for " + url + ": " + e.message)
            null
        } finally {
            fileLocks.remove(cachePath)
        }
    }

    @Throws(IOException::class)
    private fun downloadAndCacheTile(): InputStream {
        val conn = URL(url).openConnection()

        TileHttpHelper.setTileGetRequestHeaders(conn, iitc, url)

        // Check if we need to update
        val file = File(cachePath)
        val serverLastModified = conn.lastModified

        // If file exists and is not outdated, return from cache instead
        if (!TileHttpHelper.shouldUpdateTile(file, serverLastModified)) {
            return BufferedInputStream(FileInputStream(file))
        }

        // Download and cache
        val inputStream = conn.getInputStream()
        Log.d("writing to file: $file")
        writeTileToFile(inputStream, file)

        // Return cached file
        return BufferedInputStream(FileInputStream(file))
    }

    @Throws(IOException::class)
    private fun writeTileToFile(inStream: InputStream, file: File) {
        file.parentFile!!.mkdirs()
        val outStream = FileOutputStream(file)
        IITC_FileManager.copyStream(inStream, outStream, true)
    }

    private companion object {
        const val TYPE = "image/*"
        val ENCODING: String? = null

        // Prevent concurrent writes to the same file
        val fileLocks = ConcurrentHashMap<String, Any>()
    }
}
