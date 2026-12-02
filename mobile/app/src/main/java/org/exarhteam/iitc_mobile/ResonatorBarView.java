package org.exarhteam.iitc_mobile;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.view.View;

/**
 * Eight resonator slots in compass order, starting from north: each one filled to its resonator's
 * health in the resonator's level color.
 */
public class ResonatorBarView extends View {
    public static final int SLOTS = 8;

    private final float[] mFill = new float[SLOTS];
    private final int[] mColors = new int[SLOTS];
    private final Paint mTrackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint mFillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF mRect = new RectF();
    private final float mGap;

    public ResonatorBarView(final Context context, final AttributeSet attrs) {
        super(context, attrs);
        mTrackPaint.setColor(0x33ffffff);
        mGap = 2 * getResources().getDisplayMetrics().density;
    }

    /**
     * @param fill   health of each slot, 0..1 (0 for an empty slot)
     * @param colors color of each slot
     */
    public void setResonators(final float[] fill, final int[] colors) {
        System.arraycopy(fill, 0, mFill, 0, SLOTS);
        System.arraycopy(colors, 0, mColors, 0, SLOTS);
        invalidate();
    }

    @Override
    protected void onDraw(final Canvas canvas) {
        final float width = getWidth() - getPaddingLeft() - getPaddingRight();
        final float height = getHeight() - getPaddingTop() - getPaddingBottom();
        final float slot = (width - mGap * (SLOTS - 1)) / SLOTS;
        final float radius = height / 2;
        final float top = getPaddingTop();

        for (int i = 0; i < SLOTS; i++) {
            final float left = getPaddingLeft() + i * (slot + mGap);
            mRect.set(left, top, left + slot, top + height);
            canvas.drawRoundRect(mRect, radius, radius, mTrackPaint);

            if (mFill[i] > 0) {
                mRect.right = left + slot * Math.min(1f, mFill[i]);
                mFillPaint.setColor(mColors[i] != 0 ? mColors[i] : Color.WHITE);
                canvas.drawRoundRect(mRect, radius, radius, mFillPaint);
            }
        }
    }
}
