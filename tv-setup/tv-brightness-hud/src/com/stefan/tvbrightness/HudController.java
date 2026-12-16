package com.stefan.tvbrightness;

import android.animation.ObjectAnimator;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.ClipDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

public class HudController {
    private static final String AVOC = "busctl --system call org.tizen.tv.avoc /org/tizen/tv/avoc org.tizen.tv.avoc.AvOutputControl";

    // Samsung Tizen panel backlight runs 0..50 (2% per step).
    private static final int[] BL_VALUES = {3, 10, 20, 30, 40, 50};
    private static final int[] PCT_VALUES = {5, 20, 40, 60, 80, 100};
    private static final long HIDE_DELAY_MS = 2200L;

    private static HudController instance;

    private final Context appCtx;
    private final WindowManager wm;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService netExecutor = Executors.newSingleThreadExecutor();
    private final SharedPreferences prefs;

    private int currentIdx;
    private boolean autoOn;
    private int hudGeneration = 0;

    private final AtomicInteger pendingBacklight = new AtomicInteger(-1);
    private final AtomicInteger pendingAuto = new AtomicInteger(-1);

    private LinearLayout rootView;
    private TextView iconView;
    private ProgressBar progressBar;
    private TextView pctView;
    private TextView autoBadge;
    private GradientDrawable autoBadgeBg;
    private ObjectAnimator barAnim;
    private boolean isAttached = false;

    private final Runnable hideRunnable = new HideTask(this);

    private static final class HideTask implements Runnable {
        private final HudController owner;

        HideTask(HudController owner) {
            this.owner = owner;
        }

        @Override
        public void run() {
            owner.beginFadeOut();
        }
    }

    private static final class DetachTask implements Runnable {
        private final HudController owner;
        private final int generation;

        DetachTask(HudController owner, int generation) {
            this.owner = owner;
            this.generation = generation;
        }

        @Override
        public void run() {
            owner.detachIfGeneration(generation);
        }
    }

    private static final class SyncTask implements Runnable {
        private final HudController owner;
        private final BroadcastReceiver.PendingResult pending;

        SyncTask(HudController owner, BroadcastReceiver.PendingResult pending) {
            this.owner = owner;
            this.pending = pending;
        }

        @Override
        public void run() {
            try {
                owner.flushPending();
            } finally {
                if (pending != null) {
                    try {
                        pending.finish();
                    } catch (Throwable ignored) {}
                }
            }
        }
    }

    private HudController(Context appCtx) {
        this.appCtx = appCtx;
        this.wm = (WindowManager) appCtx.getSystemService(Context.WINDOW_SERVICE);
        this.prefs = appCtx.getSharedPreferences("tv_brightness_hud", Context.MODE_PRIVATE);
        this.currentIdx = prefs.getInt("idx", 5);
        this.autoOn = prefs.getBoolean("auto", false);
        if (this.currentIdx < 0 || this.currentIdx >= BL_VALUES.length) {
            this.currentIdx = 5;
        }
    }

    public static synchronized HudController get(Context appCtx) {
        if (instance == null) {
            instance = new HudController(appCtx);
        }
        return instance;
    }

    public void cycleBrightness(BroadcastReceiver.PendingResult pending) {
        currentIdx = (currentIdx + 1) % BL_VALUES.length;
        prefs.edit().putInt("idx", currentIdx).apply();
        int bl = BL_VALUES[currentIdx];
        showHud(PCT_VALUES[currentIdx], autoOn);
        pendingBacklight.set(bl);
        netExecutor.execute(new SyncTask(this, pending));
    }

    public void toggleAuto(BroadcastReceiver.PendingResult pending) {
        autoOn = !autoOn;
        prefs.edit().putBoolean("auto", autoOn).apply();
        showHud(PCT_VALUES[currentIdx], autoOn);
        pendingAuto.set(autoOn ? 1 : 0);
        netExecutor.execute(new SyncTask(this, pending));
    }

    void flushPending() {
        int bl = pendingBacklight.getAndSet(-1);
        int auto = pendingAuto.getAndSet(-1);
        StringBuilder cmd = new StringBuilder();
        if (bl >= 0) {
            // Second arg 1 persists backlight; 0 only previews for ~1s on Tizen 10.
            cmd.append(AVOC).append(" SetBacklight ii ").append(bl).append(" 1 >/dev/null;");
        }
        if (auto >= 0) {
            cmd.append(AVOC).append(" SetEcoSensor ii 0 ").append(auto).append(" >/dev/null;");
            cmd.append(AVOC).append(" SetEcoSensor ii 1 ").append(auto).append(" >/dev/null;");
        }
        if (cmd.length() == 0) return;
        postExec(cmd.toString());
    }

    private void postExec(String cmd) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(Config.VETRO_URL).openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(3000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Authorization", "Bearer " + Config.VETRO_TOKEN);
            conn.setRequestProperty("Content-Type", "text/plain; charset=utf-8");
            byte[] bytes = cmd.getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(bytes.length);
            OutputStream os = conn.getOutputStream();
            try {
                os.write(bytes);
            } finally {
                os.close();
            }
            conn.getResponseCode();
        } catch (Throwable ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, v, appCtx.getResources().getDisplayMetrics()));
    }

    private void ensureView() {
        if (rootView != null) return;

        rootView = new LinearLayout(appCtx);
        rootView.setOrientation(LinearLayout.HORIZONTAL);
        rootView.setGravity(Gravity.CENTER_VERTICAL);
        rootView.setPadding(dp(20), dp(13), dp(20), dp(13));
        rootView.setElevation(dp(12));

        GradientDrawable pillBg = new GradientDrawable();
        pillBg.setColor(0xF014171D);
        pillBg.setCornerRadius(dp(28));
        pillBg.setStroke(dp(1), 0x38FFFFFF);
        rootView.setBackground(pillBg);

        iconView = new TextView(appCtx);
        iconView.setText("\u2600\uFE0E");
        iconView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 21);
        iconView.setSingleLine(true);
        LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        iconLp.setMarginEnd(dp(14));
        rootView.addView(iconView, iconLp);

        progressBar = new ProgressBar(appCtx, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(1000);
        GradientDrawable track = new GradientDrawable();
        track.setColor(0x33FFFFFF);
        track.setCornerRadius(dp(5));
        GradientDrawable fill = new GradientDrawable();
        fill.setColor(0xFFFFFFFF);
        fill.setCornerRadius(dp(5));
        ClipDrawable clip = new ClipDrawable(fill, Gravity.START, ClipDrawable.HORIZONTAL);
        LayerDrawable layers = new LayerDrawable(new Drawable[]{track, clip});
        layers.setId(0, android.R.id.background);
        layers.setId(1, android.R.id.progress);
        progressBar.setProgressDrawable(layers);

        LinearLayout.LayoutParams barLp = new LinearLayout.LayoutParams(dp(220), dp(9));
        barLp.setMarginEnd(dp(14));
        rootView.addView(progressBar, barLp);

        pctView = new TextView(appCtx);
        pctView.setTextColor(Color.WHITE);
        pctView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        pctView.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        pctView.setSingleLine(true);
        pctView.setMinWidth(dp(50));
        pctView.setGravity(Gravity.END);
        LinearLayout.LayoutParams pctLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        pctLp.setMarginEnd(dp(12));
        rootView.addView(pctView, pctLp);

        autoBadge = new TextView(appCtx);
        autoBadge.setSingleLine(true);
        autoBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        autoBadge.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        autoBadge.setPadding(dp(10), dp(4), dp(10), dp(4));
        autoBadgeBg = new GradientDrawable();
        autoBadgeBg.setCornerRadius(dp(12));
        autoBadge.setBackground(autoBadgeBg);
        LinearLayout.LayoutParams badgeLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        rootView.addView(autoBadge, badgeLp);
    }

    void beginFadeOut() {
        if (!isAttached || rootView == null) return;
        int gen = hudGeneration;
        rootView.animate()
            .alpha(0f)
            .setDuration(220)
            .withEndAction(new DetachTask(this, gen))
            .start();
    }

    void detachIfGeneration(int gen) {
        if (gen != hudGeneration || !isAttached || rootView == null) return;
        try {
            wm.removeViewImmediate(rootView);
        } catch (Throwable ignored) {}
        isAttached = false;
    }

    private void showHud(int pct, boolean isAutoOn) {
        ensureView();
        hudGeneration++;
        mainHandler.removeCallbacks(hideRunnable);
        rootView.animate().cancel();
        rootView.animate().setListener(null);

        iconView.setTextColor(isAutoOn ? 0xFF64D2FF : 0xFFFFD166);
        pctView.setText(pct + "%");
        if (isAutoOn) {
            autoBadge.setText("AUTO ON");
            autoBadge.setTextColor(0xFF64D2FF);
            autoBadgeBg.setColor(0x2E64D2FF);
            autoBadgeBg.setStroke(dp(1), 0x6664D2FF);
        } else {
            autoBadge.setText("AUTO OFF");
            autoBadge.setTextColor(0xAAFFFFFF);
            autoBadgeBg.setColor(0x18FFFFFF);
            autoBadgeBg.setStroke(dp(1), 0x26FFFFFF);
        }

        int targetProgress = pct * 10;
        if (!isAttached) {
            progressBar.setProgress(targetProgress);
            rootView.setAlpha(0f);
            WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                    | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                    | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT
            );
            params.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
            params.y = dp(52);
            wm.addView(rootView, params);
            isAttached = true;
            rootView.animate().alpha(1f).setDuration(120).start();
        } else {
            rootView.setAlpha(1f);
            if (barAnim != null) barAnim.cancel();
            barAnim = ObjectAnimator.ofInt(progressBar, "progress", progressBar.getProgress(), targetProgress);
            barAnim.setDuration(120);
            barAnim.setInterpolator(new DecelerateInterpolator());
            barAnim.start();
        }

        mainHandler.postDelayed(hideRunnable, HIDE_DELAY_MS);
    }
}
