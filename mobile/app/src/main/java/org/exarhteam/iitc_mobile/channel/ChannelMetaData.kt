package org.exarhteam.iitc_mobile.channel

import org.json.JSONException
import org.json.JSONObject

/**
 * Parsed representation of a channel's meta.json file
 * Format matches the one used by lib-iitc-manager
 */
class ChannelMetaData private constructor(
    @JvmField val iitcVersion: String?,
    @JvmField val categories: Map<String, CategoryInfo>
) {
    /**
     * Get a flat list of all plugins across all categories
     * (excluding Obsolete and Deleted)
     */
    fun getAllPlugins(): List<PluginMeta> {
        val all = ArrayList<PluginMeta>()
        for ((catName, category) in categories) {
            if ("Obsolete" == catName || "Deleted" == catName) continue
            all.addAll(category.plugins)
        }
        return all
    }

    /**
     * Category information from meta.json
     */
    class CategoryInfo(
        @JvmField val name: String,
        @JvmField val description: String,
        @JvmField val plugins: List<PluginMeta>
    )

    /**
     * Plugin metadata from meta.json
     */
    class PluginMeta(
        @JvmField val filename: String,
        @JvmField val id: String,
        @JvmField val name: String,
        @JvmField val author: String,
        @JvmField val description: String,
        @JvmField val namespace: String,
        @JvmField val version: String
    )

    companion object {
        /**
         * Parse a meta.json string into a ChannelMetaData object
         *
         * Expected format:
         * {
         *   "iitc_version": "0.42.1",
         *   "categories": {
         *     "Info": {
         *       "name": "Info",
         *       "description": "...",
         *       "plugins": [
         *         { "filename": "ap-stats.user.js", "id": "ap-stats", "name": "...", "version": "0.4.2", ... }
         *       ]
         *     }
         *   }
         * }
         */
        @JvmStatic
        @Throws(JSONException::class)
        fun fromJson(json: String): ChannelMetaData {
            val root = JSONObject(json)

            val iitcVersion = if (root.has("iitc_version")) root.getString("iitc_version") else null
            val categories = LinkedHashMap<String, CategoryInfo>()

            val cats = root.getJSONObject("categories")
            val keys = cats.keys()
            while (keys.hasNext()) {
                val catKey = keys.next()
                val catObj = cats.getJSONObject(catKey)

                val name = catObj.optString("name", catKey)
                val description = catObj.optString("description", "")

                val plugins = ArrayList<PluginMeta>()
                if (catObj.has("plugins")) {
                    val pluginsArray = catObj.getJSONArray("plugins")
                    for (i in 0 until pluginsArray.length()) {
                        val p = pluginsArray.getJSONObject(i)
                        plugins.add(
                            PluginMeta(
                                p.getString("filename"),
                                p.optString("id", ""),
                                p.optString("name", ""),
                                p.optString("author", ""),
                                p.optString("description", ""),
                                p.optString("namespace", ""),
                                p.optString("version", "")
                            )
                        )
                    }
                }

                categories[catKey] = CategoryInfo(name, description, plugins)
            }

            return ChannelMetaData(iitcVersion, categories)
        }
    }
}
