@file:Suppress("DEPRECATION", "OVERRIDE_DEPRECATION") // android.preference

package org.exarhteam.iitc_mobile.prefs

import android.app.Activity
import android.content.Context
import android.preference.Preference
import android.preference.PreferenceCategory
import android.preference.PreferenceManager
import android.util.AttributeSet
import org.exarhteam.iitc_mobile.IITC_DeepLinkHandler

/**
 * Smart preference that manages deep link permissions and controls its own visibility
 */
class DeepLinkPermissionPreference : Preference {

    private var mDeepLinkHandler: IITC_DeepLinkHandler? = null
    private var mParentCategory: PreferenceCategory? = null
    private var mIsAttached = false

    constructor(context: Context, attrs: AttributeSet?) : super(context, attrs) {
        init()
    }

    constructor(context: Context, attrs: AttributeSet?, defStyle: Int) : super(context, attrs, defStyle) {
        init()
    }

    private fun init() {
        // Initialize deep link handler when we have context
        val context = context
        if (context is Activity) {
            mDeepLinkHandler = IITC_DeepLinkHandler(context)
        }
    }

    override fun onAttachedToHierarchy(preferenceManager: PreferenceManager?) {
        super.onAttachedToHierarchy(preferenceManager)
        mIsAttached = true

        // Update visibility after attachment
        updateVisibility()
    }

    override fun onAttachedToActivity() {
        super.onAttachedToActivity()

        // Reinitialize handler with activity context
        val context = context
        if (context is Activity) {
            mDeepLinkHandler = IITC_DeepLinkHandler(context)
        }

        // Check visibility when activity becomes available
        updateVisibility()
    }

    /**
     * Sets the category that contains this preference (Preference.getParent() requires API 26)
     */
    fun setParentCategory(category: PreferenceCategory?) {
        mParentCategory = category
        updateVisibility()
    }

    /**
     * Call this method when returning from system settings to update visibility
     */
    fun onActivityResumed() {
        updateVisibility()
    }

    override fun onClick() {
        super.onClick()

        mDeepLinkHandler?.showDeepLinkPermissionDialog()
    }

    /**
     * Update preference visibility based on current deep link handler status
     */
    private fun updateVisibility() {
        val handler = mDeepLinkHandler
        if (!mIsAttached || handler == null) {
            return
        }

        val parentCategory = mParentCategory ?: return

        val isDefaultHandler = handler.isDefaultDeepLinkHandler()

        if (isDefaultHandler == null || isDefaultHandler) {
            // Hide preference if app is already default handler or the check is unsupported
            parentCategory.removePreference(this)
        } else {
            // Show preference if app is not default handler
            if (parentCategory.findPreference(key) == null) {
                parentCategory.addPreference(this)
            }
        }
    }
}
