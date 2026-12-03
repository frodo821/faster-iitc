package org.exarhteam.iitc_mobile.share

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.PackageManager.NameNotFoundException
import android.util.DisplayMetrics
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.TextView
import org.exarhteam.iitc_mobile.Log
import org.exarhteam.iitc_mobile.R
import kotlin.math.roundToInt

internal class IntentAdapter(context: Context) : ArrayAdapter<Intent>(context, android.R.layout.simple_list_item_1) {

    private val mPackageManager: PackageManager = getContext().packageManager

    override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
        val inflater = (context as Activity).layoutInflater
        val view = inflater.inflate(android.R.layout.simple_list_item_1, parent, false) as TextView

        val item = getItem(position)!!

        view.text = IntentGenerator.getTitle(item)
        view.compoundDrawablePadding = context.resources.getDimension(R.dimen.icon_margin).toInt()

        // get icon and scale it manually to ensure that all have the same size
        val dm = DisplayMetrics()
        @Suppress("DEPRECATION")
        (context as Activity).windowManager.defaultDisplay.getMetrics(dm)
        val densityScale = dm.density
        val scaledWidth = MDPI_PX * densityScale
        val scaledHeight = MDPI_PX * densityScale

        try {
            val icon = mPackageManager.getActivityIcon(item)
            icon.setBounds(0, 0, scaledWidth.roundToInt(), scaledHeight.roundToInt())
            view.setCompoundDrawables(icon, null, null, null)
        } catch (e: NameNotFoundException) {
            Log.e(e)
        }

        return view
    }

    fun setIntents(intents: MutableList<Intent>) {
        intents.sortWith((context as ShareActivity).intentComparator)

        setNotifyOnChange(false)
        clear()
        addAll(intents)
        notifyDataSetChanged()
    }

    private companion object {
        const val MDPI_PX = 36
    }
}
