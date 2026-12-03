package org.exarhteam.iitc_mobile

import android.content.SharedPreferences
import android.content.res.AssetManager
import androidx.documentfile.provider.DocumentFile
import org.exarhteam.iitc_mobile.channel.ChannelManager
import org.exarhteam.iitc_mobile.prefs.PluginInfo
import java.io.IOException
import java.util.TreeMap
import java.util.concurrent.ConcurrentHashMap

/**
 * Central plugin management system for IITC Mobile.
 * Handles discovery, loading, and serving of plugins from multiple sources
 */
class IITC_PluginManager private constructor() {

    enum class PluginType {
        ASSET,   // Built-in plugins from assets (lowest priority)
        CHANNEL, // Plugins from remote channel (overrides assets)
        DEV,     // Development override plugins (medium priority)
        USER     // User-installed plugins (highest priority)
    }

    class Plugin(
        @JvmField val filename: String,      // Full filename including .user.js
        @JvmField val type: PluginType,      // Source type with priority
        @JvmField val info: PluginInfo,      // Plugin metadata
        @JvmField val file: DocumentFile?    // File reference for DEV/USER, null for ASSET
    ) {
        val isAsset: Boolean get() = type == PluginType.ASSET
        val isChannel: Boolean get() = type == PluginType.CHANNEL
        val isDev: Boolean get() = type == PluginType.DEV
        val isUser: Boolean get() = type == PluginType.USER
    }

    // Main registry: filename -> Plugin (highest priority only).
    // A java.util.HashMap on purpose: its iteration order is the order plugins get injected.
    private val plugins = HashMap<String, Plugin>()

    // Reference to ChannelManager for reading channel plugin content
    private var channelManager: ChannelManager? = null

    // Plugin cache with modification time tracking
    private class CachedPlugin(val content: String, val metadata: PluginInfo, val lastModified: Long)

    // Thread-safe cache for plugin data
    private val pluginCache: MutableMap<String, CachedPlugin> = ConcurrentHashMap()

    /**
     * Load and register all plugins from available sources, with optional channel support
     * Load order: assets -> channel (overrides assets) -> dev -> user
     */
    @JvmOverloads
    fun loadAllPlugins(
        storageManager: IITC_StorageManager,
        assetManager: AssetManager,
        devMode: Boolean,
        channelManager: ChannelManager? = null
    ) {
        plugins.clear()
        this.channelManager = channelManager

        loadAssetPlugins(assetManager)

        if (channelManager != null) {
            loadChannelPlugins(channelManager)
        }

        if (devMode) {
            loadDevPlugins(storageManager)
        }

        loadUserPlugins(storageManager)

        Log.d("PluginManager loaded " + plugins.size + " plugins")
    }

    /**
     * Load plugins from assets
     */
    private fun loadAssetPlugins(assetManager: AssetManager) {
        try {
            val assetFiles = assetManager.list("plugins") ?: return

            for (fileName in assetFiles) {
                if (!fileName.endsWith(".user.js")) continue

                val info = getPluginMetadata(fileName, PluginType.ASSET, null, null, assetManager)
                if (info != null && !isExcludedCategory(info.category)) {
                    plugins[fileName] = Plugin(fileName, PluginType.ASSET, info, null)
                }
            }
        } catch (e: IOException) {
            Log.e("Failed to list asset plugins", e)
        }
    }

    /**
     * Load plugins from remote channel cache
     * Channel plugins override asset plugins with the same filename
     */
    private fun loadChannelPlugins(channelManager: ChannelManager) {
        if (!channelManager.currentChannel.isRemote) return
        if (!channelManager.isChannelReady()) return

        val meta = channelManager.getMetaData() ?: return

        for (pluginMeta in meta.getAllPlugins()) {
            val content = channelManager.readPlugin(pluginMeta.filename)
            if (content.isNullOrEmpty()) continue

            val info = IITC_FileManager.getScriptInfo(content)
            if (!isExcludedCategory(info.category)) {
                // overrides ASSET if same filename
                plugins[pluginMeta.filename] = Plugin(pluginMeta.filename, PluginType.CHANNEL, info, null)
            }
        }

        // Remove asset plugins not present in the channel
        plugins.values.removeAll { it.type == PluginType.ASSET }
    }

    /**
     * Load plugins from dev directory
     */
    private fun loadDevPlugins(storageManager: IITC_StorageManager) {
        val devFolder = storageManager.getDevFolder()
        if (devFolder == null || !devFolder.exists()) return

        for (file in devFolder.listFiles()) {
            if (file == null) continue

            try {
                // Batch file property reads to minimize SAF IPC calls
                val fileName = file.name
                val isFile = file.isFile

                if (!isFile || fileName == null || !fileName.endsWith(".user.js")) {
                    continue
                }

                val info = getPluginMetadata(fileName, PluginType.DEV, file, storageManager, null)
                if (info != null && !isExcludedCategory(info.category)) {
                    info.documentFileUri = file.uri.toString()
                    plugins[fileName] = Plugin(fileName, PluginType.DEV, info, file)
                }
            } catch (e: SecurityException) {
                // Handle cases where file access is denied or file no longer exists
                Log.w("Skipping inaccessible dev plugin file: " + e.message)
            } catch (e: IllegalArgumentException) {
                Log.w("Skipping inaccessible dev plugin file: " + e.message)
            }
        }
    }

    /**
     * Load plugins from user directory
     */
    private fun loadUserPlugins(storageManager: IITC_StorageManager) {
        for (file in storageManager.getUserPlugins()) {
            val fileName = file.name ?: continue

            val info = getPluginMetadata(fileName, PluginType.USER, file, storageManager, null)
            if (info != null && !isExcludedCategory(info.category)) {
                info.documentFileUri = file.uri.toString()
                plugins[fileName] = Plugin(fileName, PluginType.USER, info, file)
            }
        }
    }

    /**
     * Get cached plugin data, reading from file if needed
     */
    private fun getCachedPluginData(
        filename: String, type: PluginType, file: DocumentFile?,
        storageManager: IITC_StorageManager?, assetManager: AssetManager?
    ): CachedPlugin? {
        // Channel plugins - read from ChannelManager
        if (type == PluginType.CHANNEL) {
            val channelManager = channelManager ?: return null
            val content = channelManager.readPlugin(filename)
            if (content.isNullOrEmpty()) return null
            val metadata = IITC_FileManager.getScriptInfo(content)
            return CachedPlugin(content, metadata, 0)
        }

        // Asset plugins - no caching needed (fast access), read directly
        if (type == PluginType.ASSET) {
            return try {
                val stream = assetManager!!.open("plugins/$filename")
                val content = IITC_FileManager.readStream(stream)
                val metadata = IITC_FileManager.getScriptInfo(content)
                CachedPlugin(content, metadata, 0)
            } catch (e: IOException) {
                Log.e("Failed to read asset plugin: $filename", e)
                null
            }
        }

        // File-based plugins (DEV/USER) - check modification time for caching
        if (file == null) {
            Log.e("Plugin file is null for non-asset plugin: $filename")
            return null
        }

        val cacheKey = "$type:$filename"
        var cached = pluginCache[cacheKey]

        // Get modification time only if we have cached data to compare
        var currentModified: Long = 0
        if (cached != null) {
            try {
                currentModified = file.lastModified()
            } catch (e: SecurityException) {
                // File no longer accessible, invalidate cache
                pluginCache.remove(cacheKey)
                cached = null
            } catch (e: IllegalArgumentException) {
                pluginCache.remove(cacheKey)
                cached = null
            }
        }

        // Return cached data if file hasn't been modified
        if (cached != null && cached.lastModified == currentModified) {
            return cached
        }

        // File has been modified or not cached yet - read fresh content
        try {
            val stream = storageManager!!.openPluginInputStream(file)
            val content = IITC_FileManager.readStream(stream)
            val metadata = IITC_FileManager.getScriptInfo(content)

            // Get current modification time for caching
            if (currentModified == 0L) {
                currentModified = try {
                    file.lastModified()
                } catch (e: SecurityException) {
                    // Use -1 to indicate unreliable timestamp, will cause cache miss
                    -1
                } catch (e: IllegalArgumentException) {
                    -1
                }
            }

            val fresh = CachedPlugin(content, metadata, currentModified)
            pluginCache[cacheKey] = fresh
            return fresh
        } catch (e: IOException) {
            Log.e("Failed to read plugin: $filename", e)
            return null
        }
    }

    /**
     * Get plugin metadata with caching for file-based plugins
     */
    private fun getPluginMetadata(
        filename: String, type: PluginType, file: DocumentFile?,
        storageManager: IITC_StorageManager?, assetManager: AssetManager?
    ): PluginInfo? = getCachedPluginData(filename, type, file, storageManager, assetManager)?.metadata

    /**
     * Check if plugin category should be excluded
     */
    private fun isExcludedCategory(category: String?): Boolean = "Deleted" == category

    /**
     * Get plugin by filename
     */
    fun getPlugin(filename: String?): Plugin? = plugins[filename]

    /**
     * Get all enabled plugins according to preferences
     */
    fun getEnabledPlugins(prefs: SharedPreferences): List<Plugin> =
        plugins.values.filter { isPluginEnabled(it.filename, prefs) }

    /**
     * Check if plugin is enabled in preferences
     */
    fun isPluginEnabled(filename: String?, prefs: SharedPreferences): Boolean = prefs.getBoolean(filename, false)

    /**
     * Read plugin content with caching for file-based plugins
     */
    fun readPluginContent(plugin: Plugin, storageManager: IITC_StorageManager?, assetManager: AssetManager?): String =
        getCachedPluginData(plugin.filename, plugin.type, plugin.file, storageManager, assetManager)?.content ?: ""

    /**
     * Get all plugins grouped by category for UI display
     */
    fun getPluginsByCategory(): Map<String, List<Plugin>> {
        val result = TreeMap<String, MutableList<Plugin>>()

        for (plugin in plugins.values) {
            val category = plugin.info.category ?: "Misc"
            result.getOrPut(category) { ArrayList() }.add(plugin)
        }

        return result
    }

    /**
     * Get all plugins of specific type
     */
    fun getPluginsByType(type: PluginType): List<Plugin> = plugins.values.filter { it.type == type }

    /**
     * Get count of enabled user plugins
     */
    fun getEnabledUserPluginCount(prefs: SharedPreferences): Int =
        getPluginsByType(PluginType.USER).count { isPluginEnabled(it.filename, prefs) }

    /**
     * Clear all loaded plugins (for testing or reloading)
     */
    fun clear() {
        plugins.clear()
        pluginCache.clear()
    }

    companion object {
        private var instance: IITC_PluginManager? = null

        /**
         * Get singleton instance of PluginManager
         */
        @JvmStatic
        @Synchronized
        fun getInstance(): IITC_PluginManager {
            return instance ?: IITC_PluginManager().also { instance = it }
        }
    }
}
