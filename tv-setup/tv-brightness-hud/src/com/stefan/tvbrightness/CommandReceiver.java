package com.stefan.tvbrightness;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class CommandReceiver extends BroadcastReceiver {
    // Keep the action names already bound to short and long presses in Key Mapper.
    static final String MENU = "com.stefan.tvbrightness.CYCLE";
    static final String TOGGLE = "com.stefan.tvbrightness.TOGGLE_AUTO";

    @Override public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (MENU.equals(action) || TOGGLE.equals(action) || Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action) || "com.stefan.tvbrightness.START".equals(action)) {
            context.startForegroundService(new Intent(context, ControlService.class).setAction(action));
        }
    }
}
