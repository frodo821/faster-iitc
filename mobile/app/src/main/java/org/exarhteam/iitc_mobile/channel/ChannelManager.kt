package org.exarhteam.iitc_mobile.channel

import android.content.Context
import android.content.SharedPreferences
import android.preference.PreferenceManager

/**
 * Orchestrates channel storage and downloading
 * Single entry point for all channel-related operations
 */
class ChannelManager(context: Context) {

    @Suppress("DEPRECATION")
    private val prefs: SharedPreferences = PreferenceManager.getDefaultSharedPreferences(context)

    /**
     * The underlying storage (for use by PluginManager)
     */
    val storage = ChannelStorage(context)
    private val downloader = ChannelDownloader()

    init {
        instance = this
    }

    /**
     * The currently selected channel
     */
    val currentChannel: Channel
        get() = Channel.fromKey(prefs.getString(PREF_CHANNEL, Channel.BUILTIN.key))

    /**
     * Set the active channel
     */
    fun setChannel(channel: Channel) {
        prefs.edit().putString(PREF_CHANNEL, channel.key).apply()
    }

    /**
     * Custom channel URL
     */
    var customChannelUrl: String?
        get() = prefs.getString(PREF_CUSTOM_URL, "")
        set(url) {
            prefs.edit().putString(PREF_CUSTOM_URL, url).apply()
        }

    /**
     * Get the base URL for a channel
     */
    fun getBaseUrl(channel: Channel): String? {
        if (channel == Channel.CUSTOM) {
            return customChannelUrl
        }
        return channel.defaultUrl
    }

    /**
     * Check if a channel has cached scripts ready to use
     */
    fun isChannelReady(): Boolean {
        return isChannelReady(currentChannel)
    }

    /**
     * Check if a specific channel has cached scripts ready to use
     */
    fun isChannelReady(channel: Channel): Boolean {
        if (!channel.isRemote) return true // BUILTIN is always ready
        return storage.isChannelReady(channel)
    }

    /**
     * Get parsed metadata for the current channel, or null if not cached
     */
    fun getMetaData(): ChannelMetaData? {
        return getMetaData(currentChannel)
    }

    /**
     * Get parsed metadata for a specific channel, or null if not cached/BUILTIN
     */
    fun getMetaData(channel: Channel): ChannelMetaData? {
        if (!channel.isRemote) return null
        return storage.loadMetaJson(channel)
    }

    /**
     * Read the IITC core script from channel cache
     * Returns null for BUILTIN (caller should fall back to assets)
     */
    fun readCore(): String? {
        val channel = currentChannel
        if (!channel.isRemote) return null
        return storage.loadCoreScript(channel)
    }

    /**
     * Read a plugin script from channel cache
     * Returns null for BUILTIN or if plugin not cached
     */
    fun readPlugin(filename: String): String? {
        val channel = currentChannel
        if (!channel.isRemote) return null
        return storage.loadPlugin(channel, filename)
    }

    /**
     * Download/update scripts for the current channel
     * Must be called from a background thread
     */
    fun syncChannel(callback: ChannelDownloader.Callback) {
        val channel = currentChannel
        if (!channel.isRemote) {
            callback.onComplete()
            return
        }

        val baseUrl = getBaseUrl(channel)
        if (baseUrl.isNullOrEmpty()) {
            callback.onError("Channel URL is not configured")
            return
        }

        downloader.download(channel, baseUrl, storage, callback)
    }

    /**
     * Check if the current channel has updates available
     * Must be called from a background thread
     *
     * @return true if updates are available
     */
    fun checkForUpdates(): Boolean {
        val channel = currentChannel
        if (!channel.isRemote) return false

        val baseUrl = getBaseUrl(channel)
        if (baseUrl.isNullOrEmpty()) return false

        val storedValidator = storage.getCacheValidator(channel)
        val newValidator = downloader.checkForUpdate(baseUrl, storedValidator)
        return newValidator != null
    }

    /**
     * Clear cached data for a specific channel
     */
    fun clearChannel(channel: Channel) {
        storage.clearChannel(channel)
    }

    companion object {
        private var instance: ChannelManager? = null

        private const val PREF_CHANNEL = "pref_update_channel"
        private const val PREF_CUSTOM_URL = "pref_custom_channel_url"

        @JvmStatic
        fun getInstance(): ChannelManager? = instance
    }
}
