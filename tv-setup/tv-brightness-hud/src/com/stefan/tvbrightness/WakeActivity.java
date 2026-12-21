package com.stefan.tvbrightness;

import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;
import android.view.WindowManager;

// Translucent activity with turnScreenOn=true to dismiss Android TV's DreamActivity
// (Aerial Views) and wake the display when SmartTube receives a cast in the background.
public class WakeActivity extends Activity {
    private static final String TAG = "TvControls";

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setShowWhenLocked(true);
        setTurnScreenOn(true);
        getWindow().addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
        );
        try {
            PowerManager pm = getSystemService(PowerManager.class);
            if (pm != null) {
                @SuppressWarnings("deprecation")
                PowerManager.WakeLock lock = pm.newWakeLock(
                    PowerManager.FULL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                    "tv:castwake"
                );
                lock.acquire(1500L);
            }
        } catch (Throwable ex) {
            Log.w(TAG, "Cast wake lock failed", ex);
        }
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            finish();
            overridePendingTransition(0, 0);
        }, 200L);
    }
}
