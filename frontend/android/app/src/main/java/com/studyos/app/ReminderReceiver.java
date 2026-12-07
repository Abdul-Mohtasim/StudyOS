package com.studyos.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Fires when a scheduled study reminder is due, and handles the "Remind me later" button. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        int id = intent.getIntExtra("id", 1);
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");
        String mood = intent.getStringExtra("mood");
        if (ReminderScheduler.ACTION_SNOOZE.equals(intent.getAction())) {
            ReminderScheduler.snooze(context, id, title, body, mood);
            return;
        }
        if (ReminderScheduler.ACTION_STREAK_KEEP.equals(intent.getAction())) {
            ReminderScheduler.streakKeep(context);
            return;
        }
        if ("streakalert".equals(intent.getStringExtra("kind"))) {
            // "1 hour left" / "15 minutes left": the same notification again with a sound
            ReminderScheduler.streakAlert(context, intent.getLongExtra("endAt", 0L), body);
            return;
        }
        if ("streakrisk".equals(intent.getStringExtra("kind"))) {
            // always the same notification (STREAK_RISK_ID), whatever day this alarm was set for, so studying can remove it
            ReminderScheduler.showStreakRisk(context, ReminderScheduler.STREAK_RISK_ID, intent.getLongExtra("endAt", 0L), body, mood);
            return;
        }
        ReminderScheduler.show(context, id, title, body, mood);
    }
}
