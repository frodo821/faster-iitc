package org.exarhteam.iitc_mobile

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.Build
import android.os.storage.StorageManager
import android.preference.PreferenceManager
import androidx.documentfile.provider.DocumentFile
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream

/**
 * Manages storage access for IITC Mobile using Storage Access Framework (SAF).
 */
class IITC_StorageManager(private val context: Context) {
    @Suppress("DEPRECATION")
    private val prefs: SharedPreferences = PreferenceManager.getDefaultSharedPreferences(context)
    private var pluginsFolder: DocumentFile? = null
    private var iitcFolder: DocumentFile? = null

    init {
        loadSavedFolders()
    }

    /**
     * Load previously saved folder references from preferences
     */
    private fun loadSavedFolders() {
        val pluginsUri = prefs.getString(PREF_PLUGINS_FOLDER_URI, null)
        val iitcUri = prefs.getString(PREF_IITC_FOLDER_URI, null)

        if (pluginsUri != null) {
            try {
                val uri = Uri.parse(pluginsUri)
                val path = uri.path
                if (path != null && path.contains("/document/")) {
                    val docId = uri.lastPathSegment
                    if (docId != null && docId.contains(":")) {
                        if (iitcUri != null && hasUriPermission(Uri.parse(iitcUri))) {
                            val folder = DocumentFile.fromTreeUri(context, Uri.parse(iitcUri))
                            iitcFolder = folder
                            if (folder != null) {
                                pluginsFolder = folder.findFile("plugins")
                            }
                        }
                    }
                } else if (hasUriPermission(uri)) {
                    pluginsFolder = DocumentFile.fromTreeUri(context, uri)
                }
            } catch (e: Exception) {
                Log.e("Failed to load plugins folder", e)
            }
        }

        if (iitcUri != null) {
            try {
                val uri = Uri.parse(iitcUri)
                if (hasUriPermission(uri)) {
                    iitcFolder = DocumentFile.fromTreeUri(context, uri)
                }
            } catch (e: Exception) {
                Log.e("Failed to load IITC folder", e)
            }
        }
    }

    /**
     * Check if we have persistent permission for the given URI
     */
    private fun hasUriPermission(uri: Uri): Boolean =
        context.contentResolver.persistedUriPermissions.any {
            it.uri == uri && it.isReadPermission && it.isWritePermission
        }

    /**
     * Check if we have access to plugins folder
     */
    fun hasPluginsFolderAccess(): Boolean {
        val folder = pluginsFolder
        return folder != null && folder.exists() && folder.canWrite()
    }

    /**
     * Request folder access from user via SAF dialog
     * Attempts to open dialog at IITC_Mobile folder if it exists
     */
    fun requestFolderAccess(activity: Activity) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION or
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        )

        // Try to set initial URI to IITC_Mobile folder for Android 8.0+
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val initialUri = getInitialFolderUri()
            if (initialUri != null) {
                intent.putExtra("android.provider.extra.INITIAL_URI", initialUri)
            }
        }

        activity.startActivityForResult(intent, REQUEST_FOLDER_ACCESS)
    }

    /**
     * Get initial URI for folder picker dialog
     * Attempts to find IITC_Mobile folder in primary storage
     * @return URI pointing to IITC_Mobile folder if possible, null otherwise
     */
    private fun getInitialFolderUri(): Uri? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            // For Android 10+, use StorageManager to get primary storage volume
            try {
                val storageManager = context.getSystemService(Context.STORAGE_SERVICE) as StorageManager
                val primaryVolume = storageManager.primaryStorageVolume
                val volumeIntent = primaryVolume.createOpenDocumentTreeIntent()
                @Suppress("DEPRECATION")
                val rootUri = volumeIntent.getParcelableExtra<Uri>("android.provider.extra.INITIAL_URI")

                if (rootUri != null) {
                    // Convert root URI to point to IITC_Mobile folder:
                    // replace /root/ with /document/ and append IITC_Mobile
                    val scheme = rootUri.toString().replace("/root/", "/document/") + ":IITC_Mobile"
                    return Uri.parse(scheme)
                }
            } catch (e: Exception) {
                Log.w("Failed to create initial URI for IITC_Mobile folder", e)
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // For Android 8.0-9.0, try to construct URI manually
            try {
                return Uri.parse("content://com.android.externalstorage.documents/document/primary:IITC_Mobile")
            } catch (e: Exception) {
                Log.w("Failed to create initial URI for older Android version", e)
            }
        }

        return null
    }

    /**
     * Handle folder selection result from SAF dialog
     */
    fun handleFolderSelection(treeUri: Uri?) {
        if (treeUri == null) return

        // Take persistable permissions
        try {
            context.contentResolver.takePersistableUriPermission(
                treeUri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            )
        } catch (e: Exception) {
            Log.e("Failed to take persistable permission", e)
            return
        }

        val folder = DocumentFile.fromTreeUri(context, treeUri) ?: return

        iitcFolder = folder
        prefs.edit().putString(PREF_IITC_FOLDER_URI, treeUri.toString()).apply()

        // Find or create plugins subfolder
        val plugins = folder.findFile("plugins") ?: folder.createDirectory("plugins")
        if (plugins != null) {
            pluginsFolder = plugins
            prefs.edit().putString(PREF_PLUGINS_FOLDER_URI, plugins.uri.toString()).apply()
        }
    }

    /**
     * Get or create dev folder for development override plugins
     */
    fun getDevFolder(): DocumentFile? {
        val folder = iitcFolder ?: return null
        return folder.findFile("dev") ?: folder.createDirectory("dev")
    }

    /**
     * Get all user plugin files from plugins directory
     */
    fun getUserPlugins(): Array<DocumentFile> {
        if (!hasPluginsFolderAccess()) {
            return arrayOf()
        }

        val plugins = ArrayList<DocumentFile>()
        val allFiles = pluginsFolder!!.listFiles()

        for (file in allFiles) {
            if (file == null) continue

            try {
                val fileName = file.name
                val isFile = file.isFile

                if (isFile && fileName != null && fileName.endsWith(".user.js")) {
                    plugins.add(file)
                }
            } catch (e: SecurityException) {
                // Handle cases where file access is denied or file no longer exists
                Log.w("Skipping inaccessible file during plugin scan: " + e.message)
            } catch (e: IllegalArgumentException) {
                Log.w("Skipping inaccessible file during plugin scan: " + e.message)
            }
        }
        return plugins.toTypedArray()
    }

    /**
     * Create new plugin file in plugins directory
     */
    fun createPluginFile(fileName: String): DocumentFile? {
        if (!hasPluginsFolderAccess()) return null

        // Ensure .user.js extension
        val name = if (fileName.endsWith(".user.js")) fileName else "$fileName.user.js"

        return pluginsFolder!!.createFile("application/javascript", name)
    }

    /**
     * Delete plugin file by URI string
     */
    fun deletePlugin(uriString: String?): Boolean {
        return try {
            val file = DocumentFile.fromSingleUri(context, Uri.parse(uriString))
            file != null && file.delete()
        } catch (e: Exception) {
            Log.w("Failed to delete plugin", e)
            false
        }
    }

    /**
     * Open input stream for reading plugin content
     */
    @Throws(IOException::class)
    fun openPluginInputStream(plugin: DocumentFile): InputStream? =
        context.contentResolver.openInputStream(plugin.uri)

    /**
     * Open output stream for writing plugin content
     */
    @Throws(IOException::class)
    fun openPluginOutputStream(plugin: DocumentFile): OutputStream? =
        context.contentResolver.openOutputStream(plugin.uri, "wt")

    companion object {
        private const val PREF_PLUGINS_FOLDER_URI = "plugins_folder_uri"
        private const val PREF_IITC_FOLDER_URI = "iitc_folder_uri"
        const val REQUEST_FOLDER_ACCESS = 4001
    }
}
