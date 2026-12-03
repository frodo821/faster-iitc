package org.exarhteam.iitc_mobile

import android.content.Context
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import androidx.core.content.res.ResourcesCompat
import kotlin.math.roundToInt

/**
 * One icon of the bundled Material Symbols font, addressed by the same ligature name the
 * userscript uses in its markup, such as "star".
 *
 * Sized as an action icon: a 32dp box with the glyph filling 24dp of it.
 */
class IITC_IconDrawable(context: Context, ligature: String?, color: Int) : Drawable() {
    private val mLigature: String
    private val mPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val mSize: Int
    private val mHasGlyph: Boolean

    init {
        if (sTypeface == null) {
            sTypeface = ResourcesCompat.getFont(context, R.font.iitc_icons)
        }

        val density = context.resources.displayMetrics.density
        mSize = (BOX_DP * density).roundToInt()

        mPaint.typeface = sTypeface
        mPaint.textSize = GLYPH_DP * density
        mPaint.textAlign = Paint.Align.CENTER
        mPaint.color = color

        // an icon shapes into a single glyph one em wide, so a name still several characters wide
        // names no icon of this font and gives way to the default one
        mHasGlyph = sTypeface != null
        mLigature = if (mHasGlyph && shapesToOneGlyph(ligature)) ligature!! else DEFAULT_LIGATURE
    }

    private fun shapesToOneGlyph(name: String?): Boolean {
        // a null name throws, as Paint.measureText did in Java
        return mPaint.measureText(name!!) <= mPaint.textSize * 1.5f
    }

    override fun getIntrinsicWidth(): Int = mSize

    override fun getIntrinsicHeight(): Int = mSize

    override fun draw(canvas: Canvas) {
        if (!mHasGlyph) return

        val bounds = bounds
        val metrics = mPaint.fontMetrics
        val baseline = bounds.exactCenterY() - (metrics.ascent + metrics.descent) / 2f
        canvas.drawText(mLigature, bounds.exactCenterX(), baseline, mPaint)
    }

    override fun setAlpha(alpha: Int) {
        mPaint.alpha = alpha
        invalidateSelf()
    }

    override fun setColorFilter(colorFilter: ColorFilter?) {
        mPaint.colorFilter = colorFilter
        invalidateSelf()
    }

    @Deprecated("Deprecated in Java")
    override fun getOpacity(): Int = PixelFormat.TRANSLUCENT

    companion object {
        /** Stands in for a pane that names no icon, and for a name this font has none for. */
        const val DEFAULT_LIGATURE = "extension"

        private const val BOX_DP = 32f
        private const val GLYPH_DP = 24f

        private var sTypeface: Typeface? = null
    }
}
