package com.stefan.tvbrightness;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class CommandReceiver extends BroadcastReceiver {
    public static final String ACTION_CYCLE = "com.stefan.tvbrightness.CYCLE";
    public static final String ACTION_TOGGLE_AUTO = "com.stefan.tvbrightness.TOGGLE_AUTO";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        HudController controller = HudController.get(context.getApplicationContext());
        String action = intent.getAction();
        if (ACTION_CYCLE.equals(action)) {
            PendingResult pending = goAsync();
            controller.cycleBrightness(pending);
        } else if (ACTION_TOGGLE_AUTO.equals(action)) {
            PendingResult pending = goAsync();
            controller.toggleAuto(pending);
        }
    }
}
