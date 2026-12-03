package org.exarhteam.iitc_mobile.channel

/**
 * Represents an update channel for IITC scripts
 */
enum class Channel(
    /**
     * The string key used in SharedPreferences and storage paths
     */
    val key: String,
    /**
     * Default base URL for this channel, or null for BUILTIN/CUSTOM
     */
    val defaultUrl: String?
) {
    BUILTIN("builtin", null),
    RELEASE("release", "https://iitc.app/build/release"),
    BETA("beta", "https://iitc.app/build/beta"),
    CUSTOM("custom", null);

    /**
     * Whether this channel requires network to fetch scripts
     */
    val isRemote: Boolean
        get() = this != BUILTIN

    companion object {
        /**
         * Parse a channel from its preference key string
         */
        @JvmStatic
        fun fromKey(key: String?): Channel {
            if (key == null) return BUILTIN
            return entries.firstOrNull { it.key == key } ?: BUILTIN
        }
    }
}
