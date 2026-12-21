package com.stefan.tvbrightness;

import android.app.*;
import android.content.*;
import android.os.*;
import android.util.Log;
import java.util.concurrent.*;
import org.json.JSONObject;

public class ControlService extends Service {
    static final boolean HAS_BOX = !Config.LED_KEY.isEmpty();
    private static final String TAG = "TvControls";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService boxThread = Executors.newSingleThreadExecutor();
    private final ExecutorService tvThread = Executors.newSingleThreadExecutor();
    private final Runnable reconcile = () -> schedule();
    private SharedPreferences prefs;
    private HudController hud;
    private CastWake castWake;
    private PendingIntent alarm;
    private int tvRevision, boxRevision, failures;
    private long lastWake;
    private final JSONObject pending = new JSONObject();
    private Integer pendingLevel;
    private Boolean pendingAuto;
    Samsung tv;
    JSONObject box;
    boolean tvFailed, boxFailed;
    int level, offset, speed;
    boolean auto, enabled;

    private final BroadcastReceiver events = new ScreenEvents();

    private final class ScreenEvents extends BroadcastReceiver {
        @Override public void onReceive(Context context, Intent intent) {
            String action = intent.getAction();
            castWake.onEvent(action);
            if (Intent.ACTION_SCREEN_OFF.equals(action)) hud.close();
            else if (Intent.ACTION_SCREEN_ON.equals(action)
                    || Intent.ACTION_TIME_CHANGED.equals(action)
                    || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
                if (Intent.ACTION_SCREEN_ON.equals(action)) lastWake = SystemClock.elapsedRealtime();
                main.removeCallbacks(reconcile);
                main.postDelayed(reconcile, 1500);
            }
        }
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("tv", "TV controls", NotificationManager.IMPORTANCE_LOW));
        startForeground(1, new Notification.Builder(this, "tv").setContentTitle("TV quick settings")
            .setSmallIcon(android.R.drawable.ic_menu_manage).build());
        prefs = getSharedPreferences("tv_brightness_hud", MODE_PRIVATE);
        enabled = HAS_BOX && prefs.getBoolean("daylight", false);
        offset = prefs.getInt("offset", 0);
        speed = prefs.getInt("speed", 1);
        hud = new HudController(this);
        castWake = new CastWake(this, main);
        alarm = PendingIntent.getForegroundService(this, 0, new Intent(this, ControlService.class)
            .setAction("solar"), PendingIntent.FLAG_IMMUTABLE);
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_DREAMING_STARTED);
        filter.addAction(Intent.ACTION_DREAMING_STOPPED);
        filter.addAction(Intent.ACTION_TIME_CHANGED);
        filter.addAction(Intent.ACTION_TIMEZONE_CHANGED);
        registerReceiver(events, filter);
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        String action = intent == null ? null : intent.getAction();
        if (CommandReceiver.MENU.equals(action)) {
            if (hud.open()) hud.close();
            else {
                hud.show();
                refresh();
            }
        } else if (CommandReceiver.TOGGLE.equals(action)) {
            if (HAS_BOX) toggle();
            else changeTv(null, !prefs.getBoolean("auto", false));
        } else schedule();
        return START_STICKY;
    }

    void refresh() {
        if (pendingLevel == null && pendingAuto == null) sendTv.run();
        if (HAS_BOX && pending.length() == 0) sendBox.run();
    }

    void changeTv(Integer value, Boolean sensor) {
        if (value != null) pendingLevel = level = value;
        if (sensor != null) pendingAuto = auto = sensor;
        tvRevision++;
        main.removeCallbacks(sendTv);
        main.postDelayed(sendTv, 110);
    }

    private final Runnable sendTv = () -> readOrUpdateTv(true);

    private void readOrUpdateTv(boolean retryOnWake) {
        int rev = ++tvRevision;
        Integer value = pendingLevel;
        Boolean sensor = pendingAuto;
        pendingLevel = null;
        pendingAuto = null;
        tvThread.execute(() -> {
            try {
                Samsung state = Samsung.exchange(value, sensor);
                main.post(() -> {
                    if (rev != tvRevision) return;
                    tv = state;
                    level = state.level;
                    auto = state.auto;
                    prefs.edit().putBoolean("auto", auto).apply();
                    tvFailed = false;
                    hud.render();
                });
            } catch (Exception ex) {
                main.post(() -> {
                    if (rev != tvRevision) return;
                    // Vetro can return 404 for several seconds after HDMI wake. Only retry the read.
                    if (retryOnWake && SystemClock.elapsedRealtime() - lastWake < 15000) {
                        main.postDelayed(() -> {
                            if (rev == tvRevision && hud.open()) readOrUpdateTv(false);
                        }, 2000);
                    }
                    Log.w(TAG, "Samsung unavailable", ex);
                    tvFailed = true;
                    tv = null;
                    hud.render();
                });
            }
        });
    }

    void setSchedule(boolean active, int minutes) {
        enabled = active;
        offset = minutes;
        prefs.edit().putBoolean("daylight", enabled).putInt("offset", offset)
            .remove("manualUntil").apply();
        failures = 0;
        main.removeCallbacks(reconcile);
        main.postDelayed(reconcile, 280);
    }

    private void schedule() {
        AlarmManager am = getSystemService(AlarmManager.class);
        if (!enabled) {
            am.cancel(alarm);
            return;
        }
        long now = System.currentTimeMillis();
        Solar solar = Solar.at(now, offset);
        arm(am, solar.next);
        if (prefs.getLong("manualUntil", 0) <= now) {
            if (pending.length() > 0) sendBox.run();
            sendScheduled(solar.lights);
        }
    }

    private void arm(AlarmManager am, long next) {
        if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms())
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm);
        Log.i(TAG, "Next LED check " + java.time.Instant.ofEpochMilli(next));
    }

    private void manual() {
        if (enabled) prefs.edit().putLong("manualUntil", Solar.at(System.currentTimeMillis(), offset).next).apply();
    }

    void changeBox(String key, Object value) {
        if ("20".equals(key)) manual();
        put(pending, key, value);
        put(box, key, value);
        boxRevision++;
        main.removeCallbacks(sendBox);
        main.postDelayed(sendBox, 110);
    }

    private static void put(JSONObject obj, String key, Object value) {
        try { obj.put(key, value); }
        catch (org.json.JSONException ex) { throw new IllegalArgumentException(ex); }
    }

    private final Runnable sendBox = this::flushBox;

    private void flushBox() {
        main.removeCallbacks(sendBox);
        JSONObject changes = new JSONObject();
        java.util.Iterator<String> keys = pending.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            put(changes, key, pending.opt(key));
            keys.remove();
        }
        request(changes.length() > 0 ? changes : null, false, false);
    }

    private void toggle() {
        manual();
        if (pending.length() > 0) sendBox.run();
        request(null, true, false);
    }

    private void sendScheduled(boolean on) {
        JSONObject changes = new JSONObject();
        put(changes, "20", on);
        request(changes, false, true);
    }

    private void request(JSONObject changes, boolean toggle, boolean scheduled) {
        int rev = ++boxRevision;
        PowerManager.WakeLock lock = getSystemService(PowerManager.class)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tv:led");
        lock.acquire(20000);
        boxThread.execute(() -> {
            try {
                JSONObject state;
                if (toggle || scheduled) {
                    state = FancyLeds.exchange(null);
                    boolean on = state.getBoolean("20");
                    if (toggle || on != changes.getBoolean("20"))
                        state = FancyLeds.exchange(new JSONObject().put("20", !on));
                } else state = FancyLeds.exchange(changes);
                JSONObject result = state;
                main.post(() -> {
                    if (scheduled) failures = 0;
                    if (rev == boxRevision) {
                        box = result;
                        boxFailed = false;
                        int code = FancyLeds.code(box);
                        if (code >= 0 && code <= 2) {
                            speed = code;
                            prefs.edit().putInt("speed", speed).apply();
                        }
                        hud.render();
                    }
                    if (toggle) hud.notice(result.optBoolean("20") ? "LED backlight on" : "LED backlight off");
                });
            } catch (Exception ex) {
                Log.w(TAG, "Sync Box unavailable", ex);
                main.post(() -> {
                    if (rev == boxRevision) {
                        boxFailed = true;
                        box = null;
                        hud.render();
                    }
                    if (toggle) hud.notice("Sync Box unavailable");
                    if (scheduled && enabled) {
                        failures++;
                        scheduleRetry();
                    }
                });
            } finally {
                if (lock.isHeld()) lock.release();
            }
        });
    }

    private void scheduleRetry() {
        if (failures > 4) return;
        long now = System.currentTimeMillis();
        arm(getSystemService(AlarmManager.class),
            Math.min(Solar.at(now, offset).next, now + (15000L << (failures - 1))));
    }

    @Override public void onDestroy() {
        unregisterReceiver(events);
        castWake.stop();
        hud.close();
        main.removeCallbacksAndMessages(null);
        boxThread.shutdown();
        tvThread.shutdown();
        super.onDestroy();
    }
}
