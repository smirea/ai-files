package com.stefan.tvbrightness;

import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.PowerManager;
import android.util.Log;
import java.util.List;

// SmartTube omits turnScreenOn on its activities, so DIAL casts launch underneath
// Aerial Views (DreamActivity) and pause. While dreaming or asleep, watch SmartTube's
// foreground usage timestamp and briefly launch WakeActivity to dismiss the dream.
final class CastWake {
    private static final String TAG = "TvControls";
    private static final String SMARTTUBE_PKG = "org.smarttube.stable";
    private static final long SETTLE_MS = 1000L;
    private static final long POLL_MS = 400L;
    private static final long COOLDOWN_MS = 3000L;

    private final Context context;
    private final Handler main;
    private final UsageStatsManager usageStats;
    private final PowerManager power;

    private boolean dreaming;
    private boolean screenOff;
    private boolean watching;
    private long baselineMs;
    private long lastWakeMs;

    private final Runnable latchBaseline = new Runnable() {
        @Override public void run() {
            if (!dreaming && !screenOff) return;
            baselineMs = smartTubeLastUsed();
            Log.i(TAG, "CastWake watching (baseline=" + baselineMs + ")");
            main.removeCallbacks(poll);
            main.postDelayed(poll, POLL_MS);
        }
    };

    private final Runnable poll = new Runnable() {
        @Override public void run() {
            if (!dreaming && !screenOff) return;
            long last = smartTubeLastUsed();
            if (last > baselineMs) {
                baselineMs = last;
                wakeTv();
            }
            if (dreaming || screenOff) {
                main.postDelayed(this, POLL_MS);
            }
        }
    };

    CastWake(Context context, Handler main) {
        this.context = context;
        this.main = main;
        this.usageStats = context.getSystemService(UsageStatsManager.class);
        this.power = context.getSystemService(PowerManager.class);
        if (power != null && !power.isInteractive()) {
            screenOff = true;
            startWatching();
        }
    }

    void onEvent(String action) {
        if (Intent.ACTION_DREAMING_STARTED.equals(action)) {
            dreaming = true;
            startWatching();
        } else if (Intent.ACTION_DREAMING_STOPPED.equals(action)) {
            dreaming = false;
            if (!screenOff) stopWatching();
        } else if (Intent.ACTION_SCREEN_OFF.equals(action)) {
            screenOff = true;
            startWatching();
        } else if (Intent.ACTION_SCREEN_ON.equals(action)) {
            screenOff = false;
            if (!dreaming) stopWatching();
        }
    }

    void stop() {
        dreaming = false;
        screenOff = false;
        stopWatching();
    }

    private void startWatching() {
        if (watching || usageStats == null) return;
        watching = true;
        // Wait briefly so SmartTube pausing when the screensaver appears does not false-trigger.
        main.removeCallbacks(latchBaseline);
        main.removeCallbacks(poll);
        main.postDelayed(latchBaseline, SETTLE_MS);
    }

    private void stopWatching() {
        watching = false;
        main.removeCallbacks(latchBaseline);
        main.removeCallbacks(poll);
    }

    private long smartTubeLastUsed() {
        if (usageStats == null) return 0L;
        // Use the full range so clock jumps or future-dated in-memory buckets never hide current stats.
        List<UsageStats> stats = usageStats.queryUsageStats(
            UsageStatsManager.INTERVAL_DAILY, 0L, Long.MAX_VALUE
        );
        if (stats == null) return 0L;
        long latest = 0L;
        for (UsageStats s : stats) {
            if (!SMARTTUBE_PKG.equals(s.getPackageName())) continue;
            long t = s.getLastTimeUsed();
            if (Build.VERSION.SDK_INT >= 29) {
                t = Math.max(t, s.getLastTimeVisible());
            }
            if (t > latest) latest = t;
        }
        return latest;
    }

    private void wakeTv() {
        long now = System.currentTimeMillis();
        if (now - lastWakeMs < COOLDOWN_MS) return;
        lastWakeMs = now;
        Log.i(TAG, "SmartTube cast while dreaming/asleep -> waking TV");
        try {
            if (power != null) {
                @SuppressWarnings("deprecation")
                PowerManager.WakeLock lock = power.newWakeLock(
                    PowerManager.FULL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                    "tv:castwake-svc"
                );
                lock.acquire(1500L);
            }
        } catch (Throwable ex) {
            Log.w(TAG, "Cast wake service lock failed", ex);
        }
        try {
            Intent wake = new Intent(context, WakeActivity.class);
            wake.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION);
            context.startActivity(wake);
        } catch (Throwable ex) {
            Log.w(TAG, "WakeActivity start failed", ex);
        }
    }
}
