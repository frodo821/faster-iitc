package org.exarhteam.iitc_mobile

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View
import kotlin.math.min

/**
 * Eight resonator slots in compass order, starting from north: each one filled to its resonator's
 * health in the resonator's level color.
 */
class ResonatorBarView(context: Context, attrs: AttributeSet?) : View(context, attrs) {
    private val mFill = FloatArray(SLOTS)
    private val mColors = IntArray(SLOTS)
    private val mTrackPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val mFillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val mRect = RectF()
    private val mGap: Float

    init {
        mTrackPaint.color = 0x33ffffff
        mGap = 2 * resources.displayMetrics.density
    }

    /**
     * @param fill   health of each slot, 0..1 (0 for an empty slot)
     * @param colors color of each slot
     */
    fun setResonators(fill: FloatArray, colors: IntArray) {
        System.arraycopy(fill, 0, mFill, 0, SLOTS)
        System.arraycopy(colors, 0, mColors, 0, SLOTS)
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        val width = (width - paddingLeft - paddingRight).toFloat()
        val height = (height - paddingTop - paddingBottom).toFloat()
        val slot = (width - mGap * (SLOTS - 1)) / SLOTS
        val radius = height / 2
        val top = paddingTop.toFloat()

        for (i in 0 until SLOTS) {
            val left = paddingLeft + i * (slot + mGap)
            mRect.set(left, top, left + slot, top + height)
            canvas.drawRoundRect(mRect, radius, radius, mTrackPaint)

            if (mFill[i] > 0) {
                mRect.right = left + slot * min(1f, mFill[i])
                mFillPaint.color = if (mColors[i] != 0) mColors[i] else Color.WHITE
                canvas.drawRoundRect(mRect, radius, radius, mFillPaint)
            }
        }
    }

    companion object {
        const val SLOTS = 8
    }
}
