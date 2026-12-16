package com.stefan.tvbrightness;

import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.view.*;
import android.widget.*;
import java.util.Arrays;
import static android.view.KeyEvent.*;

final class HudController {
    private static final int INK = 0xff10181d, LIGHT = 0xfff6f8fe, MINT = 0xff8af1cb, MUTED = 0xffb7c3cc;
    private final ControlService service;
    private final WindowManager windows;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable dismiss = this::close;
    private LinearLayout panel;
    private TextView toast;
    private int row;
    private boolean leds;

    HudController(ControlService service) {
        this.service = service;
        windows = service.getSystemService(WindowManager.class);
    }

    private int dp(int size) {
        return Math.round(size * service.getResources().getDisplayMetrics().density);
    }

    private GradientDrawable surface(int color, int radius) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(radius));
        return shape;
    }

    private TextView label(String title, int size, int color) {
        TextView text = new TextView(service);
        text.setText(title);
        text.setTextSize(size);
        text.setSingleLine(true);
        text.setTextColor(color);
        text.setGravity(Gravity.CENTER_VERTICAL);
        text.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        return text;
    }

    private WindowManager.LayoutParams params(boolean interactive) {
        int flags = WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN;
        if (!interactive) flags |= WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        WindowManager.LayoutParams p = new WindowManager.LayoutParams(
            interactive ? dp(320) : -2, -2, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            flags, PixelFormat.TRANSLUCENT);
        p.gravity = interactive ? Gravity.END | Gravity.CENTER_VERTICAL : Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        if (interactive) p.x = dp(26);
        else p.y = dp(34);
        p.setTitle("TV quick settings");
        return p;
    }

    boolean open() { return panel != null; }

    private final class MenuPanel extends LinearLayout {
        MenuPanel() { super(HudController.this.service); }
        @Override public boolean dispatchKeyEvent(KeyEvent event) {
            int key = event.getKeyCode();
            if (key != KEYCODE_BACK && key != KEYCODE_ENTER && key != KEYCODE_DPAD_CENTER
                    && (key < KEYCODE_DPAD_UP || key > KEYCODE_DPAD_RIGHT))
                return super.dispatchKeyEvent(event);
            if (event.getAction() == ACTION_DOWN && (event.getRepeatCount() == 0
                    || key == KEYCODE_DPAD_LEFT || key == KEYCODE_DPAD_RIGHT)) handle(key, event.getRepeatCount());
            return true;
        }
    }

    void show() {
        leds = false;
        row = 0;
        panel = new MenuPanel();
        panel.setFocusableInTouchMode(true);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(12), dp(14), dp(12), dp(12));
        GradientDrawable background = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{0xfa222e37, 0xfa10161e});
        background.setCornerRadius(dp(22));
        background.setStroke(dp(1), 0x36ffffff);
        panel.setBackground(background);
        render();
        windows.addView(panel, params(true));
        panel.requestFocus();
        panel.setAlpha(0);
        panel.setTranslationX(dp(25));
        panel.animate().translationX(0).alpha(1).setDuration(145).start();
        resetTimeout();
    }

    void close() {
        main.removeCallbacks(dismiss);
        if (open()) windows.removeViewImmediate(panel);
        panel = null;
    }

    private void resetTimeout() {
        main.removeCallbacks(dismiss);
        main.postDelayed(dismiss, 10000);
    }

    void notice(String message) {
        if (toast != null) windows.removeViewImmediate(toast);
        TextView view = label(message, 16, MINT);
        toast = view;
        view.setPadding(dp(20), dp(10), dp(20), dp(10));
        view.setBackground(surface(0xfa10161e, 24));
        windows.addView(view, params(false));
        main.postDelayed(() -> {
            if (toast == view) {
                windows.removeViewImmediate(view);
                toast = null;
            }
        }, 1800);
    }

    private void handle(int key, int repeat) {
        resetTimeout();
        boolean ok = key == KEYCODE_ENTER || key == KEYCODE_DPAD_CENTER;
        int dir = key == KEYCODE_DPAD_LEFT ? -1 : 1;
        ControlService s = service;
        int last = leds ? 7 : ControlService.HAS_BOX ? 2 : 1;
        if (key == KEYCODE_BACK) {
            if (!leds) { close(); return; }
            leds = false;
            row = 2;
        } else if (key == KEYCODE_DPAD_DOWN || key == KEYCODE_DPAD_UP) {
            row = clamp(row + (key == KEYCODE_DPAD_DOWN ? 1 : -1), 0, last);
        } else if (!leds) {
            if (row == 2) {
                if (ok || dir == 1) {
                    leds = true;
                    row = 0;
                    s.refresh();
                }
            } else if (s.tv == null) s.refresh();
            else if (row == 0 && !ok) s.changeTv(clamp(s.level + dir, 1, 50), null);
            else if (row == 1 && repeat == 0) s.changeTv(null, ok ? !s.auto : dir > 0);
        } else if (row == 6) {
            if (repeat == 0) s.setSchedule(ok ? !s.enabled : dir > 0, s.offset);
        } else if (row == 7) {
            s.setSchedule(s.enabled, ok ? 0 : clamp(s.offset + dir * 5, -120, 120));
        } else if (s.box == null) s.refresh();
        else {
            int code = FancyLeds.code(s.box);
            switch (row) {
                case 0:
                    if (repeat == 0) s.changeBox("20", ok ? !s.box.optBoolean("20") : dir > 0);
                    break;
                case 1: case 4:
                    String dp = row == 1 ? "22" : "108";
                    if (!ok) s.changeBox(dp, clamp(s.box.optInt(dp) + dir * 50, 10, 1000));
                    break;
                case 2:
                    int index = Math.floorMod(Math.max(0, code - 2) + dir, FancyLeds.MODES.length);
                    s.changeBox("25", FancyLeds.scene(index == 0 ? s.speed : index + 2));
                    break;
                case 3:
                    s.speed = Math.floorMod(s.speed + dir, 3);
                    s.changeBox("25", FancyLeds.scene(s.speed));
                    break;
                case 5:
                    int sat = Arrays.asList(FancyLeds.SATURATION).indexOf(s.box.optString("115"));
                    s.changeBox("115", FancyLeds.SATURATION[Math.floorMod(sat + dir, 3)]);
            }
        }
        render();
    }

    private static int clamp(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }

    private void item(int index, String name, String value, int percent) {
        boolean active = row == index;
        LinearLayout line = new LinearLayout(service);
        line.setGravity(Gravity.CENTER_VERTICAL);
        line.setPadding(dp(13), 0, dp(13), 0);
        if (active) line.setBackground(surface(MINT, 12));
        line.addView(label(name, 15, active ? INK : LIGHT), new LinearLayout.LayoutParams(0, -1, 1));
        if (percent >= 0) {
            FrameLayout bar = new FrameLayout(service);
            bar.setBackground(surface(active ? 0x30000000 : 0x33ffffff, 3));
            View fill = new View(service);
            fill.setBackground(surface(active ? INK : MINT, 3));
            bar.addView(fill, Math.max(dp(2), dp(74) * percent / 100), -1);
            line.addView(bar, dp(74), dp(5));
        }
        TextView detail = label(value, 14, active ? INK : "On".equals(value) ? MINT : MUTED);
        detail.setGravity(Gravity.CENTER_VERTICAL | Gravity.END);
        if (percent >= 0) detail.setMinWidth(dp(51));
        line.addView(detail);
        panel.addView(line, -1, dp(leds ? 41 : 49));
    }

    private void divider() {
        View rule = new View(service);
        rule.setBackgroundColor(0x30ffffff);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, dp(1));
        lp.setMargins(dp(12), dp(5), dp(12), dp(5));
        panel.addView(rule, lp);
    }

    private String on(boolean value) { return value ? "On" : "Off"; }

    void render() {
        if (!open()) return;
        ControlService s = service;
        panel.removeAllViews();
        TextView heading = label(leds ? "‹   LED backlight" : "★   Quick settings", 21, LIGHT);
        heading.setPadding(dp(11), 0, 0, dp(7));
        panel.addView(heading, -1, dp(47));
        String unavailable = s.boxFailed ? "Offline" : "…";
        String power = s.box == null ? unavailable : on(s.box.optBoolean("20"));
        String hint = "←  →   Adjust      •      Back   Close";
        if (!leds) {
            String tv = s.tvFailed ? "Offline" : "…";
            item(0, "TV brightness", s.tv == null ? tv : s.level * 2 + "%", s.tv == null ? -1 : s.level * 2);
            item(1, "Auto brightness", s.tv == null ? tv : on(s.auto), -1);
            if (ControlService.HAS_BOX) {
                divider();
                item(2, "LED backlight", power + "    ›", -1);
            }
            if (row == 2) hint = "OK   Open      •      Hold ★   Toggle LEDs";
            else if (s.tvFailed) hint = "Samsung offline   •   OK to retry";
            else if (row == 1) hint = "OK   Toggle      •      Back   Close";
        } else {
            item(0, "Power", power, -1);
            int brightness = s.box == null ? -1 : Math.round(s.box.optInt("22") / 10f);
            int diffusion = s.box == null ? -1 : Math.round(s.box.optInt("108") / 10f);
            int code = s.box == null ? -1 : FancyLeds.code(s.box);
            item(1, "Brightness", s.box == null ? unavailable : brightness + "%", brightness);
            item(2, "Mode", s.box == null ? unavailable : code < 0 ? "Custom" :
                FancyLeds.MODES[Math.max(0, code - 2)], -1);
            item(3, "Sync speed", s.box == null ? unavailable : FancyLeds.SPEED[s.speed], -1);
            item(4, "Diffusion", s.box == null ? unavailable : diffusion + "%", diffusion);
            String sat = s.box == null ? unavailable : s.box.optString("115", "—");
            item(5, "Saturation", sat.isEmpty() ? "—" : Character.toUpperCase(sat.charAt(0)) + sat.substring(1), -1);
            divider();
            item(6, "Daytime auto-off", on(s.enabled), -1);
            item(7, "Sunset offset", (s.offset > 0 ? "+" : "") + s.offset + " min", -1);
            hint = "←  →   Adjust      •      Back   Return";
            if (row == 0) hint = s.enabled ? "OK   Override until next light change" : "OK   Toggle      •      Back   Return";
            if (row == 3 && code > 2) hint = "Adjust to switch to HDMI sync";
            if (row == 6) hint = "Off at sunrise   •   On at sunset + offset";
            if (row == 7) hint = "←  →   5 minutes      •      OK   Reset";
            if (s.boxFailed && row < 6) hint = "Sync Box offline   •   OK to retry";
        }
        TextView footer = label(hint, 12, MUTED);
        footer.setPadding(dp(12), dp(5), 0, 0);
        panel.addView(footer, -1, dp(33));
    }
}
