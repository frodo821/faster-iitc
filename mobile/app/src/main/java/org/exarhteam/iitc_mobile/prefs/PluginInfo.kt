package org.exarhteam.iitc_mobile.prefs

class PluginInfo : HashMap<String, String?> {

    var key: String? = null
    var isUserPlugin: Boolean = false
    var documentFileUri: String? = null

    private constructor() : super()

    constructor(other: PluginInfo) : super(other) {
        key = other.key
        isUserPlugin = other.isUserPlugin
        documentFileUri = other.documentFileUri
    }

    var id: String?
        get() = get(KEY_ID)
        set(id) {
            put(KEY_ID, id)
        }

    var version: String?
        get() = get(KEY_VERSION)
        set(version) {
            put(KEY_VERSION, version)
        }

    var name: String?
        get() = stripPrefix(get(KEY_NAME))
        set(name) {
            put(KEY_NAME, stripPrefix(name))
        }

    var description: String?
        get() = get(KEY_DESCRIPTION)
        set(description) {
            put(KEY_DESCRIPTION, description)
        }

    var category: String?
        get() = get(KEY_CATEGORY)
        set(category) {
            put(KEY_CATEGORY, category)
        }

    val updateURL: String?
        get() = get(KEY_UPDATE_URL)

    val downloadURL: String?
        get() = get(KEY_DOWNLOAD_URL)

    companion object {
        const val KEY_CATEGORY = "category"
        const val KEY_DESCRIPTION = "description"
        const val KEY_NAME = "name"
        const val KEY_VERSION = "version"
        const val KEY_ID = "id"
        const val KEY_UPDATE_URL = "updateURL"
        const val KEY_DOWNLOAD_URL = "downloadURL"

        @JvmStatic
        fun createEmpty(): PluginInfo {
            val info = PluginInfo()
            info.id = "unknown"
            info.version = "not found"
            info.name = "unknown"
            info.description = ""
            info.category = "Misc"
            return info
        }

        private fun stripPrefix(name: String?): String? =
            name?.replace("IITC Plugin: ", "")?.replace("IITC plugin: ", "")
    }
}
