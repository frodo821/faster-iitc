package org.exarhteam.iitc_mobile.share

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.content.pm.ResolveInfo
import org.exarhteam.iitc_mobile.Log
import java.io.FileNotFoundException
import java.io.IOException
import java.io.ObjectInputStream
import java.io.ObjectOutputStream
import java.io.Serializable

class IntentComparator internal constructor(private val mActivity: ShareActivity) : Comparator<Intent> {

    private var mIntentMap = HashMap<Component, Int>()

    init {
        load()
    }

    private fun load() {
        var objectIn: ObjectInputStream? = null

        try {
            val fileIn = mActivity.openFileInput(INTENT_MAP_FILE)
            objectIn = ObjectInputStream(fileIn)
            @Suppress("UNCHECKED_CAST")
            mIntentMap = objectIn.readObject() as HashMap<Component, Int>
        } catch (e: FileNotFoundException) {
            // Do nothing
        } catch (e: IOException) {
            Log.w(e)
        } catch (e: ClassNotFoundException) {
            Log.w(e)
        } finally {
            if (objectIn != null) {
                try {
                    objectIn.close()
                } catch (e: IOException) {
                    Log.w(e)
                }
            }
        }
    }

    override fun compare(lhs: Intent, rhs: Intent): Int {
        var order: Int

        // we might be merging multiple intents, so there could be more than one default
        if (IntentGenerator.isDefault(lhs) && !IntentGenerator.isDefault(rhs)) return -1
        if (IntentGenerator.isDefault(rhs) && !IntentGenerator.isDefault(lhs)) return 1

        val lComponent = lhs.component!!
        val rComponent = rhs.component!!

        // Show more frequently used items in top
        val lCount = mIntentMap[Component(lComponent)] ?: 0
        val rCount = mIntentMap[Component(rComponent)] ?: 0

        if (lCount > rCount) return -1
        if (lCount < rCount) return 1

        // still no order. fall back to alphabetical order
        order = IntentGenerator.getTitle(lhs).compareTo(IntentGenerator.getTitle(rhs))
        if (order != 0) return order
        order = lComponent.packageName.compareTo(rComponent.packageName)
        if (order != 0) return order

        order = lComponent.className.compareTo(rComponent.className)
        if (order != 0) return order

        return 0
    }

    fun save() {
        var objectOut: ObjectOutputStream? = null
        try {
            val fileOut = mActivity.openFileOutput(INTENT_MAP_FILE, Activity.MODE_PRIVATE)
            objectOut = ObjectOutputStream(fileOut)
            objectOut.writeObject(mIntentMap)
            fileOut.fd.sync()
        } catch (e: IOException) {
            Log.w(e)
        } finally {
            if (objectOut != null) {
                try {
                    objectOut.close()
                } catch (e: IOException) {
                    Log.w(e)
                }
            }
        }
    }

    fun trackIntentSelection(intent: Intent) {
        val component = Component(intent.component!!)

        val counter = mIntentMap[component]
        mIntentMap[component] = if (counter == null) 1 else counter + 1
    }

    /**
     * Stored with Java serialization in [INTENT_MAP_FILE]: keep the class name, the fields and
     * serialVersionUID as they are, or the saved counts can no longer be read.
     */
    class Component() : Serializable {
        @JvmField
        var name: String? = null

        @JvmField
        var packageName: String? = null

        constructor(cn: ComponentName) : this() {
            name = cn.className
            packageName = cn.packageName
        }

        constructor(info: ResolveInfo) : this() {
            name = info.activityInfo.name
            packageName = info.activityInfo.applicationInfo.packageName
        }

        override fun equals(other: Any?): Boolean {
            if (this === other) return true

            if (other == null) return false
            if (other.javaClass != this.javaClass) return false

            val c = other as Component

            return name == c.name && packageName == c.packageName
        }

        override fun hashCode(): Int {
            var hc = 2
            val hashMultiplier = 7

            hc += name?.hashCode() ?: 0
            hc *= hashMultiplier
            hc += packageName?.hashCode() ?: 0

            return hc
        }

        override fun toString(): String {
            val name = name!!
            return packageName + "/" +
                if (name.startsWith("$packageName.")) name.substring(packageName!!.length) else name
        }

        companion object {
            private const val serialVersionUID = -5043782754318376792L
        }
    }

    private companion object {
        const val INTENT_MAP_FILE = "share_intent_map"
    }
}
