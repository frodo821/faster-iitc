package org.exarhteam.iitc_mobile;

import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.view.View;
import android.widget.ImageView;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The native stand-in for IITC's status bar: a floating button over the map that shows the selected
 * portal and opens the info pane, the map status (handed to the bottom bar) and a thin loading line
 * along the bottom of the map.
 */
public class IITC_MapStatus {
    private static final int COLOR_ENL = 0xff03dc03;
    private static final int COLOR_RES = 0xff0088ff;
    private static final int COLOR_MAC = 0xffff0028;
    private static final int COLOR_NEUTRAL = 0xffff6600;
    private static final int COLOR_FAILED = 0xffff6666;

    private final IITC_Mobile mIitc;
    private final View mButton;
    private final ImageView mInfoIcon;
    private final View mPortalInfo;
    private final TextView mLevel;
    private final TextView mTitle;
    private final TextView mHealth;
    private final ResonatorBarView mResonators;
    private final ProgressBar mProgress;
    private final GradientDrawable mButtonBackground;
    private final float mDensity;

    private boolean mHasPortal = false;

    public IITC_MapStatus(final IITC_Mobile iitc) {
        mIitc = iitc;
        mDensity = iitc.getResources().getDisplayMetrics().density;

        mButton = iitc.findViewById(R.id.portalStatus);
        mInfoIcon = iitc.findViewById(R.id.portalStatusIcon);
        mPortalInfo = iitc.findViewById(R.id.portalStatusInfo);
        mLevel = iitc.findViewById(R.id.portalStatusLevel);
        mTitle = iitc.findViewById(R.id.portalStatusTitle);
        mHealth = iitc.findViewById(R.id.portalStatusHealth);
        mResonators = iitc.findViewById(R.id.portalStatusResonators);
        mProgress = iitc.findViewById(R.id.mapProgress);

        mButtonBackground = new GradientDrawable();
        mButtonBackground.setColor(iitc.getResources().getColor(R.color.bottom_bar_background));
        mButtonBackground.setCornerRadius(24 * mDensity);
        mButton.setBackground(mButtonBackground);

        mInfoIcon.setImageDrawable(new IITC_IconDrawable(iitc, "info", Color.WHITE));
        mButton.setOnClickListener(v -> mIitc.switchToPane(IITC_NavigationHelper.Pane.INFO));

        showNoPortal();
    }

    /**
     * Shows the portal status sent by IITC's statusbar.
     *
     * @param json the data of IITC.statusbar.portal.getData() as JSON, "null" when nothing is selected
     */
    public void setPortalStatus(final String json) {
        JSONObject data = null;
        try {
            if (json != null && !"null".equals(json)) data = new JSONObject(json);
        } catch (final JSONException e) {
            Log.w(e);
        }

        if (data == null) {
            showNoPortal();
            return;
        }

        mHasPortal = true;
        mInfoIcon.setVisibility(View.GONE);
        mPortalInfo.setVisibility(View.VISIBLE);

        final boolean neutral = data.optBoolean("isNeutral", false);
        final int levelColor = parseColor(data.optString("levelColor", null), COLOR_NEUTRAL);

        mLevel.setText("L" + (neutral ? 0 : data.optInt("level", 0)));
        final GradientDrawable badge = new GradientDrawable();
        badge.setCornerRadius(4 * mDensity);
        badge.setColor(neutral ? 0xff555555 : levelColor);
        mLevel.setBackground(badge);

        mTitle.setText(data.optString("title", ""));
        mHealth.setText(neutral ? "" : data.optInt("health", 0) + "%");

        final JSONArray resonators = data.optJSONArray("resonators");
        if (resonators != null) {
            final float[] fill = new float[ResonatorBarView.SLOTS];
            final int[] colors = new int[ResonatorBarView.SLOTS];
            for (int i = 0; i < ResonatorBarView.SLOTS && i < resonators.length(); i++) {
                final JSONObject reso = resonators.optJSONObject(i);
                if (reso == null) continue;
                fill[i] = (float) reso.optDouble("healthPct", 0) / 100f;
                colors[i] = parseColor(reso.optString("levelColor", null), Color.WHITE);
            }
            mResonators.setResonators(fill, colors);
            mResonators.setVisibility(View.VISIBLE);
        } else {
            mResonators.setVisibility(View.GONE);
        }

        mButtonBackground.setStroke(Math.round(2 * mDensity), teamColor(data.optString("team", "")));
        mButton.setAlpha(data.optBoolean("isLoading", false) ? 0.7f : 1f);
        mButton.setContentDescription(mTitle.getText());
    }

    private void showNoPortal() {
        mHasPortal = false;
        mInfoIcon.setVisibility(View.VISIBLE);
        mPortalInfo.setVisibility(View.GONE);
        mButtonBackground.setStroke(0, Color.TRANSPARENT);
        mButton.setAlpha(1f);
        mButton.setContentDescription(mIitc.getString(R.string.pane_info));
    }

    /**
     * Turns the map status sent by IITC's statusbar into the text the bottom bar shows.
     *
     * @param json the data of IITC.statusbar.map.getData() as JSON
     */
    public void setMapStatus(final String json) {
        final JSONObject data;
        try {
            data = new JSONObject(json);
        } catch (final JSONException e) {
            Log.w(e);
            return;
        }

        final SpannableStringBuilder text = new SpannableStringBuilder();

        final JSONObject levels = data.optJSONObject("portalLevels");
        if (levels != null) {
            if (levels.optBoolean("hasPortals", false)) {
                text.append("portals");
            } else if (levels.optInt("minLinkLength", 0) > 0) {
                text.append("links >").append(levels.optString("formattedLength", ""));
            } else {
                text.append("all links");
            }
        }

        final JSONObject map = data.optJSONObject("mapStatus");
        if (map != null) {
            if (text.length() > 0) text.append(" · ");
            text.append("map: ").append(map.optString("short", ""));
            if (!map.isNull("progressPercent")) {
                text.append(" ").append(String.valueOf(map.optInt("progressPercent"))).append("%");
            }
        }

        final JSONObject requests = data.optJSONObject("requests");
        if (requests != null) {
            final int active = requests.optInt("active", 0);
            final int failed = requests.optInt("failed", 0);
            if (active > 0) text.append(" · ").append(String.valueOf(active)).append(" req");
            if (failed > 0) {
                text.append(" · ");
                final int start = text.length();
                text.append(String.valueOf(failed)).append(" failed");
                text.setSpan(new ForegroundColorSpan(COLOR_FAILED), start, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
        }

        mIitc.getNavigationHelper().setMapStatus(text);
    }

    /**
     * @param progress 0..1 while the map loads, 1 when done, -1 when it is unknown
     */
    public void setProgress(final double progress) {
        if (progress == -1) {
            mProgress.setIndeterminate(true);
            mProgress.setVisibility(View.VISIBLE);
        } else if (progress >= 1) {
            mProgress.setVisibility(View.GONE);
        } else {
            mProgress.setIndeterminate(false);
            mProgress.setProgress((int) Math.round(progress * mProgress.getMax()));
            mProgress.setVisibility(View.VISIBLE);
        }
    }

    /**
     * Shows the floating button only while the map itself is on screen.
     */
    public void setVisible(final boolean visible) {
        mButton.setVisibility(visible ? View.VISIBLE : View.GONE);
    }

    public boolean hasPortal() {
        return mHasPortal;
    }

    private static int teamColor(final String team) {
        if (team == null || team.isEmpty()) return COLOR_NEUTRAL;
        switch (Character.toUpperCase(team.charAt(0))) {
            case 'E':
                return COLOR_ENL;
            case 'R':
                return COLOR_RES;
            case 'M':
                return COLOR_MAC;
            default:
                return COLOR_NEUTRAL;
        }
    }

    private static int parseColor(final String color, final int fallback) {
        if (color == null || color.isEmpty() || "null".equals(color)) return fallback;
        try {
            return Color.parseColor(color);
        } catch (final IllegalArgumentException e) {
            return fallback;
        }
    }
}
