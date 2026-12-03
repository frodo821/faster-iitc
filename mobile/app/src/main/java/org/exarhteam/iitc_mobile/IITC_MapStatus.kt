package org.exarhteam.iitc_mobile

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.View
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.TextView
import org.json.JSONException
import org.json.JSONObject

/**
 * The native stand-in for IITC's status bar: a floating button over the map that shows the selected
 * portal and opens the info pane, the map status (handed to the bottom bar) and a thin loading line
 * along the bottom of the map.
 */
class IITC_MapStatus(private val mIitc: IITC_Mobile) {
    private val mDensity: Float = mIitc.resources.displayMetrics.density
    private val mButton: View = mIitc.findViewById(R.id.portalStatus)
    private val mInfoIcon: ImageView = mIitc.findViewById(R.id.portalStatusIcon)
    private val mPortalInfo: View = mIitc.findViewById(R.id.portalStatusInfo)
    private val mLevel: TextView = mIitc.findViewById(R.id.portalStatusLevel)
    private val mTitle: TextView = mIitc.findViewById(R.id.portalStatusTitle)
    private val mHealth: TextView = mIitc.findViewById(R.id.portalStatusHealth)
    private val mResonators: ResonatorBarView = mIitc.findViewById(R.id.portalStatusResonators)
    private val mProgress: ProgressBar = mIitc.findViewById(R.id.mapProgress)
    private val mButtonBackground = GradientDrawable()

    private var mHasPortal = false

    init {
        @Suppress("DEPRECATION")
        mButtonBackground.setColor(mIitc.resources.getColor(R.color.bottom_bar_background))
        mButtonBackground.cornerRadius = 24 * mDensity
        mButton.background = mButtonBackground

        mInfoIcon.setImageDrawable(IITC_IconDrawable(mIitc, "info", Color.WHITE))
        mButton.setOnClickListener { mIitc.switchToPane(IITC_NavigationHelper.Pane.INFO) }

        showNoPortal()
    }

    /**
     * Shows the portal status sent by IITC's statusbar.
     *
     * @param json the data of IITC.statusbar.portal.getData() as JSON, "null" when nothing is selected
     */
    fun setPortalStatus(json: String?) {
        var data: JSONObject? = null
        try {
            if (json != null && "null" != json) data = JSONObject(json)
        } catch (e: JSONException) {
            Log.w(e)
        }

        if (data == null) {
            showNoPortal()
            return
        }

        mHasPortal = true
        mInfoIcon.visibility = View.GONE
        mPortalInfo.visibility = View.VISIBLE

        val neutral = data.optBoolean("isNeutral", false)
        val levelColor = parseColor(data.opt("levelColor")?.toString(), COLOR_NEUTRAL)

        mLevel.text = "L" + (if (neutral) 0 else data.optInt("level", 0))
        val badge = GradientDrawable()
        badge.cornerRadius = 4 * mDensity
        badge.setColor(if (neutral) 0xff555555.toInt() else levelColor)
        mLevel.background = badge

        mTitle.text = data.optString("title", "")
        mHealth.text = if (neutral) "" else data.optInt("health", 0).toString() + "%"

        val resonators = data.optJSONArray("resonators")
        if (resonators != null) {
            val fill = FloatArray(ResonatorBarView.SLOTS)
            val colors = IntArray(ResonatorBarView.SLOTS)
            var i = 0
            while (i < ResonatorBarView.SLOTS && i < resonators.length()) {
                val reso = resonators.optJSONObject(i)
                if (reso != null) {
                    fill[i] = reso.optDouble("healthPct", 0.0).toFloat() / 100f
                    colors[i] = parseColor(reso.opt("levelColor")?.toString(), Color.WHITE)
                }
                i++
            }
            mResonators.setResonators(fill, colors)
            mResonators.visibility = View.VISIBLE
        } else {
            mResonators.visibility = View.GONE
        }

        mButtonBackground.setStroke(Math.round(2 * mDensity), teamColor(data.optString("team", "")))
        mButton.alpha = if (data.optBoolean("isLoading", false)) 0.7f else 1f
        mButton.contentDescription = mTitle.text
    }

    private fun showNoPortal() {
        mHasPortal = false
        mInfoIcon.visibility = View.VISIBLE
        mPortalInfo.visibility = View.GONE
        mButtonBackground.setStroke(0, Color.TRANSPARENT)
        mButton.alpha = 1f
        mButton.contentDescription = mIitc.getString(R.string.pane_info)
    }

    /**
     * Turns the map status sent by IITC's statusbar into the text the bottom bar shows.
     *
     * @param json the data of IITC.statusbar.map.getData() as JSON
     */
    fun setMapStatus(json: String?) {
        val data: JSONObject
        try {
            data = JSONObject(json!!)
        } catch (e: JSONException) {
            Log.w(e)
            return
        }

        val text = SpannableStringBuilder()

        val levels = data.optJSONObject("portalLevels")
        if (levels != null) {
            if (levels.optBoolean("hasPortals", false)) {
                text.append("portals")
            } else if (levels.optInt("minLinkLength", 0) > 0) {
                text.append("links >").append(levels.optString("formattedLength", ""))
            } else {
                text.append("all links")
            }
        }

        val map = data.optJSONObject("mapStatus")
        if (map != null) {
            if (text.isNotEmpty()) text.append(" · ")
            text.append("map: ").append(map.optString("short", ""))
            if (!map.isNull("progressPercent")) {
                text.append(" ").append(map.optInt("progressPercent").toString()).append("%")
            }
        }

        val requests = data.optJSONObject("requests")
        if (requests != null) {
            val active = requests.optInt("active", 0)
            val failed = requests.optInt("failed", 0)
            if (active > 0) text.append(" · ").append(active.toString()).append(" req")
            if (failed > 0) {
                text.append(" · ")
                val start = text.length
                text.append(failed.toString()).append(" failed")
                text.setSpan(ForegroundColorSpan(COLOR_FAILED), start, text.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }

        mIitc.navigationHelper.setMapStatus(text)
    }

    /**
     * @param progress 0..1 while the map loads, 1 when done, -1 when it is unknown
     */
    fun setProgress(progress: Double) {
        if (progress == -1.0) {
            mProgress.isIndeterminate = true
            mProgress.visibility = View.VISIBLE
        } else if (progress >= 1) {
            mProgress.visibility = View.GONE
        } else {
            mProgress.isIndeterminate = false
            mProgress.progress = Math.round(progress * mProgress.max).toInt()
            mProgress.visibility = View.VISIBLE
        }
    }

    /**
     * Shows the floating button only while the map itself is on screen.
     */
    fun setVisible(visible: Boolean) {
        mButton.visibility = if (visible) View.VISIBLE else View.GONE
    }

    fun hasPortal(): Boolean {
        return mHasPortal
    }

    companion object {
        private const val COLOR_ENL = 0xff03dc03.toInt()
        private const val COLOR_RES = 0xff0088ff.toInt()
        private const val COLOR_MAC = 0xffff0028.toInt()
        private const val COLOR_NEUTRAL = 0xffff6600.toInt()
        private const val COLOR_FAILED = 0xffff6666.toInt()

        private fun teamColor(team: String?): Int {
            if (team == null || team.isEmpty()) return COLOR_NEUTRAL
            return when (Character.toUpperCase(team[0])) {
                'E' -> COLOR_ENL
                'R' -> COLOR_RES
                'M' -> COLOR_MAC
                else -> COLOR_NEUTRAL
            }
        }

        private fun parseColor(color: String?, fallback: Int): Int {
            if (color == null || color.isEmpty() || "null" == color) return fallback
            return try {
                Color.parseColor(color)
            } catch (e: IllegalArgumentException) {
                fallback
            }
        }
    }
}
