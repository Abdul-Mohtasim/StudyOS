package com.studyos.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.graphics.Bitmap;
import android.service.notification.StatusBarNotification;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * StudyOS reminders, done natively with Android's AlarmManager (no third-party plugin).
 * The web app sends a list of {id, at(ms), title, body}; this class sets one alarm per item,
 * remembers them so they survive a phone restart, and shows the notification with the
 * StudyOS chime (res/raw/studyos_notify.mp3) when an alarm fires.
 */
public final class ReminderScheduler {

    // Android 8+ takes the sound from the channel and can't change it afterwards, so the id is versioned.
    public static final String CHANNEL_ID = "studyos-reminders-v5";
    private static final String[] OLD_CHANNELS = {"studyos-reminders-v2", "studyos-reminders-v3", "studyos-reminders-v4"};
    private static final String PREFS = "studyos_reminders";
    private static final String KEY_ITEMS = "items";

    private ReminderScheduler() {}

    private static Uri soundUri(Context context) {
        return Uri.parse("android.resource://" + context.getPackageName() + "/" + R.raw.studyos_notify);
    }

    public static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        for (String old : OLD_CHANNELS) {
            try {
                manager.deleteNotificationChannel(old);
            } catch (Exception ignored) {
                // not there
            }
        }
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return;

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID, "Study reminders", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Daily study reminders and streak warnings");
        AudioAttributes attributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        channel.setSound(soundUri(context), attributes);
        channel.enableVibration(true);
        channel.enableLights(true);
        manager.createNotificationChannel(channel);
    }

    public static final String ACTION_SNOOZE = "com.studyos.app.REMINDER_SNOOZE";
    public static final String FOCUS_CHANNEL = "studyos-focus-live-v1";
    public static final int FOCUS_ID = 9100;
    private static final long SNOOZE_MS = 30L * 60L * 1000L;

    private static Bitmap mascot(Context context, String mood, int px) {
        try {
            String m = (mood == null || mood.isEmpty()) ? "happy" : mood;
            return MascotRenderer.frame(context, m, 2, 0, 1, px, 1);
        } catch (Throwable t) {
            return null;
        }
    }

    public static void show(Context context, int id, String title, String body) {
        show(context, id, title, body, null);
    }

    /** A friendly reminder: mascot picture on the right, a coloured accent and a "Remind me later" button. */
    public static void show(Context context, int id, String title, String body, String mood) {
        ensureChannel(context);
        Intent open = new Intent(context, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String safeTitle = title == null || title.isEmpty() ? "StudyOS" : title;
        String safeBody = body == null ? "" : body;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_studyos)
            .setColor(0xFFE5484D)
            .setContentTitle(safeTitle)
            .setContentText(safeBody)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(contentIntent)
            .setSound(soundUri(context))      // Android 7 and older; newer versions use the channel
            .setVibrate(new long[] {0, 250, 150, 250});

        Bitmap big = mascot(context, mood, 256);
        if (big != null) builder.setLargeIcon(big);
        if (id < 9000) {
            Intent later = new Intent(context, ReminderReceiver.class)
                .setAction(ACTION_SNOOZE)
                .putExtra("id", id)
                .putExtra("title", safeTitle)
                .putExtra("body", safeBody)
                .putExtra("mood", mood == null ? "" : mood);
            PendingIntent laterIntent = PendingIntent.getBroadcast(
                context, 700000 + id, later, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            builder.addAction(0, "Remind me later", laterIntent);
        }

        try {
            NotificationManagerCompat.from(context).notify(id, builder.build());
        } catch (SecurityException ignored) {
            // notification permission not granted
        }
    }

    // ---- alarms -------------------------------------------------------------------------

    private static PendingIntent pending(Context context, int id, String title, String body, int flags) {
        return pending(context, id, title, body, "", flags);
    }

    private static PendingIntent pending(Context context, int id, String title, String body, String mood, int flags) {
        return pending(context, id, title, body, mood, "", 0L, flags);
    }

    private static PendingIntent pending(Context context, int id, String title, String body, String mood,
                                         String kind, long endAt, int flags) {
        Intent intent = new Intent(context, ReminderReceiver.class)
            .putExtra("id", id)
            .putExtra("title", title)
            .putExtra("body", body)
            .putExtra("mood", mood == null ? "" : mood)
            .putExtra("kind", kind == null ? "" : kind)
            .putExtra("endAt", endAt);
        return PendingIntent.getBroadcast(context, id, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * Reminders use plain exact alarms (setExactAndAllowWhileIdle), NOT setAlarmClock(): setAlarmClock
     * makes Android show an alarm-clock icon in the status bar for as long as a reminder is pending.
     * Android 12+ lets the user switch exact alarms off ("Alarms & reminders"); in that case we fall
     * back to setAndAllowWhileIdle, which can arrive a few minutes late but still fires.
     */
    public static boolean canScheduleExact(Context context) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return manager != null && manager.canScheduleExactAlarms();
    }

    private static void setAlarm(Context context, AlarmManager manager, JSONObject item) {
        int id = item.optInt("id");
        long at = item.optLong("at");
        PendingIntent pi = pending(context, id, item.optString("title"), item.optString("body"),
            item.optString("mood"), item.optString("kind"), item.optLong("endAt"), PendingIntent.FLAG_UPDATE_CURRENT);
        try {
            if (canScheduleExact(context)) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (SecurityException e) {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    private static JSONArray load(Context context) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            return new JSONArray(prefs.getString(KEY_ITEMS, "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static void save(Context context, JSONArray items) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_ITEMS, items.toString()).apply();
    }

    public static int scheduledCount(Context context) {
        long now = System.currentTimeMillis();
        JSONArray items = load(context);
        int count = 0;
        for (int i = 0; i < items.length(); i++) {
            if (items.optJSONObject(i) != null && items.optJSONObject(i).optLong("at") > now) count++;
        }
        return count;
    }

    public static void cancelAll(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        JSONArray items = load(context);
        if (manager != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                PendingIntent pi = pending(context, item.optInt("id"), "", "", PendingIntent.FLAG_NO_CREATE);
                if (pi != null) {
                    manager.cancel(pi);
                    pi.cancel();
                }
            }
        }
        save(context, new JSONArray());
    }

    /** Replace every scheduled reminder with this list. */
    public static int scheduleAll(Context context, JSONArray items) {
        cancelAll(context);
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null || items == null) return 0;

        long now = System.currentTimeMillis();
        JSONArray kept = new JSONArray();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null || item.optLong("at") <= now) continue;
            setAlarm(context, manager, item);
            kept.put(item);
        }
        save(context, kept);
        return kept.length();
    }

    /** After a phone restart or app update Android forgets alarms; set them again. */
    public static void restore(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        long now = System.currentTimeMillis();
        JSONArray items = load(context);
        JSONArray kept = new JSONArray();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null || item.optLong("at") <= now) continue;
            setAlarm(context, manager, item);
            kept.put(item);
        }
        save(context, kept);
        resumeStreakRisk(context);
    }

    /** "Remind me later": the same reminder again in 30 minutes. */
    public static void snooze(Context context, int id, String title, String body, String mood) {
        try {
            NotificationManagerCompat.from(context).cancel(id);
            AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (manager == null) return;
            long at = System.currentTimeMillis() + SNOOZE_MS;
            PendingIntent pi = pending(context, 800000 + id, title, body, mood, PendingIntent.FLAG_UPDATE_CURRENT);
            try {
                if (canScheduleExact(context)) manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                else manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } catch (SecurityException e) {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (Exception ignored) {
            // best effort
        }
    }

    // ---- live focus timer in the notification shade ---------------------------------------

    private static void ensureFocusChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || manager.getNotificationChannel(FOCUS_CHANNEL) != null) return;
        NotificationChannel channel = new NotificationChannel(
            FOCUS_CHANNEL, "Focus session", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Shows your running focus session with a live countdown");
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    /** "25:00" under an hour, "1:25:00" from one hour: the same text the Android timer view draws, so running and paused look alike. */
    public static String clockText(long sec) {
        long s = Math.max(0, sec);
        long h = s / 3600, m = (s % 3600) / 60, r = s % 60;
        String mm = (m < 10 ? "0" : "") + m, ss = (r < 10 ? "0" : "") + r;
        return h > 0 ? h + ":" + mm + ":" + ss : mm + ":" + ss;
    }

    private static void fillFocus(android.widget.RemoteViews rv, boolean running, long endAt, long leftSec,
                                  String label, String sub, boolean big) {
        rv.setTextViewText(R.id.nf_label, label);
        if (big) rv.setTextViewText(R.id.nf_sub, sub);
        // the app icon straight from the resources (no picture is sent with every update)
        rv.setImageViewResource(R.id.nf_icon, R.mipmap.ic_flame_default);
        if (running) {
            // The phone itself counts this down, so it keeps moving with the app closed, the screen off or the app killed.
            long base = android.os.SystemClock.elapsedRealtime() + Math.max(0L, endAt - System.currentTimeMillis());
            rv.setViewVisibility(R.id.nf_static, android.view.View.GONE);
            rv.setViewVisibility(R.id.nf_timer, android.view.View.VISIBLE);
            rv.setChronometer(R.id.nf_timer, base, null, true);
            if (Build.VERSION.SDK_INT >= 24) rv.setChronometerCountDown(R.id.nf_timer, true);
        } else {
            rv.setChronometer(R.id.nf_timer, android.os.SystemClock.elapsedRealtime(), null, false);
            rv.setViewVisibility(R.id.nf_timer, android.view.View.GONE);
            rv.setViewVisibility(R.id.nf_static, android.view.View.VISIBLE);
            rv.setTextViewText(R.id.nf_static, clockText(leftSec));
        }
    }

    public static PendingIntent focusOpenIntent(Context context) {
        Intent open = new Intent(context, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
            context, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * The focus-session notification. While it runs the timer is Android's own countdown (no service, no wake lock,
     * no battery cost). Paused it shows the stopped time. It removes itself when the round would have ended.
     */
    public static void focusLive(Context context, boolean running, long endAt, long leftSec,
                                 String title, String body, String mood) {
        try {
            ensureFocusChannel(context);
            boolean live = running && endAt > System.currentTimeMillis();
            String label = (title == null || title.isEmpty() ? "FOCUS SESSION" : title).toUpperCase() + (live ? "" : "  ·  PAUSED");
            String sub = body == null ? "" : body;
            android.widget.RemoteViews big = new android.widget.RemoteViews(context.getPackageName(), R.layout.notif_focus);
            android.widget.RemoteViews small = new android.widget.RemoteViews(context.getPackageName(), R.layout.notif_focus_small);
            fillFocus(big, live, endAt, leftSec, label, sub, true);
            fillFocus(small, live, endAt, leftSec, label, sub, false);
            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, FOCUS_CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_studyos)
                .setColor(0xFFFF7A2F)
                .setContentTitle(label)
                .setContentText(live ? sub : clockText(leftSec))
                .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
                .setCustomContentView(small)
                .setCustomBigContentView(big)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_PROGRESS)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(focusOpenIntent(context));
            if (live) builder.setTimeoutAfter(Math.max(1000L, endAt - System.currentTimeMillis() + 1500L));
            NotificationManagerCompat.from(context).notify(FOCUS_ID, builder.build());
        } catch (SecurityException ignored) {
            // notification permission not granted
        } catch (Throwable t) {
            android.util.Log.e("StudyOS", "focus notification failed", t);
        }
    }

    public static final int STREAK_RISK_ID = 2500;
    public static final String ACTION_STREAK_KEEP = "com.studyos.app.STREAK_KEEP";
    private static final int STREAK_KEEP_CODE = 2599;
    private static final String QUIET_CHANNEL = "studyos-streak-quiet-v1";
    private static final String KEY_SR_END = "sr_end";        // the end of the day the countdown is counting down to (ms)
    private static final String KEY_SR_LINE = "sr_line";      // the red line under the countdown
    private static final String KEY_SR_DONE = "sr_done_end";  // the day (its end, ms) whose streak was saved: nothing is shown for it any more
    private static final String KEY_SR_DONE2 = "sr_done_end2"; // a 24-hour deadline (ms) that the student has beaten by studying again: nothing is shown for it any more
    private static final long STREAK_KEEP_MS = 30L * 60L * 1000L;        // while the streak is unsaved, check every 30 minutes that the notification is still there

    private static SharedPreferences srPrefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The next local midnight after `now`: the moment the streak would break. */
    public static long endOfLocalDay(long now) {
        java.util.Calendar c = java.util.Calendar.getInstance();
        c.setTimeInMillis(now);
        c.set(java.util.Calendar.HOUR_OF_DAY, 0);
        c.set(java.util.Calendar.MINUTE, 0);
        c.set(java.util.Calendar.SECOND, 0);
        c.set(java.util.Calendar.MILLISECOND, 0);
        c.add(java.util.Calendar.DAY_OF_YEAR, 1);
        return c.getTimeInMillis();
    }

    /** A second channel for the re-posts: same notification, but no sound and no heads-up (the first one already made its noise). */
    private static void ensureQuietChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || manager.getNotificationChannel(QUIET_CHANNEL) != null) return;
        NotificationChannel channel = new NotificationChannel(
            QUIET_CHANNEL, "Streak countdown (quiet)", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("Keeps the streak countdown on screen until you save your streak");
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    /** Is the streak countdown still in the notification shade? When that cannot be read, say yes (better quiet than noisy). */
    private static boolean streakShowing(Context context) {
        try {
            NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return true;
            for (StatusBarNotification n : manager.getActiveNotifications()) {
                if (n.getId() == STREAK_RISK_ID) return true;
            }
            return false;
        } catch (Throwable t) {
            return true;
        }
    }

    private static PendingIntent streakKeepIntent(Context context, int flags) {
        Intent intent = new Intent(context, ReminderReceiver.class).setAction(ACTION_STREAK_KEEP);
        return PendingIntent.getBroadcast(context, STREAK_KEEP_CODE, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void scheduleStreakKeep(Context context, long endAt) {
        try {
            AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (manager == null) return;
            long at = System.currentTimeMillis() + STREAK_KEEP_MS;
            if (at >= endAt - 60000L) return;          // the day is almost over: nothing more to keep
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, streakKeepIntent(context, PendingIntent.FLAG_UPDATE_CURRENT));
        } catch (Throwable ignored) {
            // best effort
        }
    }

    private static void cancelStreakKeep(Context context) {
        try {
            AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            PendingIntent pi = streakKeepIntent(context, PendingIntent.FLAG_NO_CREATE);
            if (manager != null && pi != null) {
                manager.cancel(pi);
                pi.cancel();
            }
        } catch (Throwable ignored) {
            // nothing to cancel
        }
    }

    /**
     * "Save your streak": a red countdown to the end of the day that the phone itself ticks every second (H:MM:SS), a red line under it and the
     * angry flame on the right, blinking (a ViewFlipper, see res/layout/notif_streak.xml). It appears when the chosen time is left in the day (4, 3 or 2 hours, set in
     * the app) and stays
     * until the streak is saved: it cannot be swiped away (Android 13 and older), and where it can be, it is put back every 30 minutes, quietly.
     * The app removes it the moment you study ({@link #streakSaved}); at midnight it removes itself.
     */
    public static void showStreakRisk(Context context, int id, long endAt, String sub, String mood) {
        postStreakRisk(context, endAt, sub, false, false);
    }

    /** Same, with the choice of a quiet post (used when the app itself is open, and for the 30-minute re-posts). */
    public static void showStreakRisk(Context context, int id, long endAt, String sub, String mood, boolean quiet) {
        postStreakRisk(context, endAt, sub, quiet, false);
    }

    /** The last-hour alerts (1 hour and 15 minutes left): the same notification again, with a new line and a sound. */
    public static void streakAlert(Context context, long endAt, String sub) {
        postStreakRisk(context, endAt, sub, false, true);
    }

    private static void postStreakRisk(Context context, long endAt, String sub, boolean quiet, boolean alert) {
        try {
            long now = System.currentTimeMillis();
            if (endAt <= now) return;
            SharedPreferences p = srPrefs(context);
            if (p.getLong(KEY_SR_DONE, 0L) == endAt || p.getLong(KEY_SR_DONE2, 0L) == endAt) return;          // this deadline is already beaten
            String line = sub == null || sub.isEmpty() ? "Save your streak before midnight! \u23F0" : sub;
            if (quiet) ensureQuietChannel(context); else ensureChannel(context);

            android.widget.RemoteViews rv = new android.widget.RemoteViews(context.getPackageName(), R.layout.notif_streak);
            long base = android.os.SystemClock.elapsedRealtime() + (endAt - now);
            rv.setChronometer(R.id.nf_timer, base, null, true);
            if (Build.VERSION.SDK_INT >= 24) rv.setChronometerCountDown(R.id.nf_timer, true);
            rv.setTextViewText(R.id.nf_sub, line);

            Intent open = new Intent(context, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent contentIntent = PendingIntent.getActivity(
                context, 2, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, quiet ? QUIET_CHANNEL : CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_studyos)
                .setColor(0xFFFF4B3E)
                .setContentTitle("Save your streak")
                .setContentText(line)
                .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
                .setCustomContentView(rv)
                .setCustomBigContentView(rv)
                .setShowWhen(false)
                .setOngoing(true)
                .setOnlyAlertOnce(!alert)          // a last-hour alert may make its sound again, even if the countdown is already showing
                .setAutoCancel(false)
                .setPriority(quiet ? NotificationCompat.PRIORITY_DEFAULT : NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(contentIntent)
                .setTimeoutAfter(Math.max(1000L, endAt - now));
            if (!quiet) builder.setSound(soundUri(context));              // Android 7 and older; newer versions use the channel
            NotificationManagerCompat.from(context).notify(STREAK_RISK_ID, builder.build());
            p.edit().putLong(KEY_SR_END, endAt).putString(KEY_SR_LINE, line).apply();
            scheduleStreakKeep(context, endAt);
        } catch (SecurityException ignored) {
            // notification permission not granted
        } catch (Throwable t) {
            android.util.Log.e("StudyOS", "streak risk notification failed", t);
        }
    }

    /** Every 30 minutes while the streak is unsaved: if the notification was swiped away, put it back, quietly. */
    public static void streakKeep(Context context) {
        try {
            SharedPreferences p = srPrefs(context);
            long end = p.getLong(KEY_SR_END, 0L);
            if (end <= System.currentTimeMillis() || p.getLong(KEY_SR_DONE, 0L) == end || p.getLong(KEY_SR_DONE2, 0L) == end) return;   // the deadline is over, or the streak is saved
            if (streakShowing(context)) scheduleStreakKeep(context, end);
            else postStreakRisk(context, end, p.getString(KEY_SR_LINE, ""), true, false);
        } catch (Throwable ignored) {
            // best effort
        }
    }

    /** The student saved the streak (studied today): take the countdown away and stop bringing it back for the rest of the day. */
    public static void streakSaved(Context context) {
        try {
            SharedPreferences.Editor ed = srPrefs(context).edit().putLong(KEY_SR_DONE, endOfLocalDay(System.currentTimeMillis()));
            long shown = srPrefs(context).getLong(KEY_SR_END, 0L);
            if (shown > System.currentTimeMillis()) ed.putLong(KEY_SR_DONE2, shown);
            ed.apply();
            cancelStreakKeep(context);
            NotificationManagerCompat.from(context).cancel(STREAK_RISK_ID);
        } catch (Throwable ignored) {
            // nothing to remove
        }
    }

    /**
     * The app says which 24-hour deadline is the current one (0 = none). If a countdown for a DIFFERENT deadline is on screen or waiting to be
     * brought back (the student studied since, so the 24 hours start again), it is removed and never shown again. The same deadline changes nothing.
     */
    public static void streakDeadline(Context context, long endAt) {
        try {
            SharedPreferences p = srPrefs(context);
            long shown = p.getLong(KEY_SR_END, 0L);
            if (shown <= System.currentTimeMillis() || shown == endAt) return;
            p.edit().putLong(KEY_SR_DONE2, shown).remove(KEY_SR_END).remove(KEY_SR_LINE).apply();
            cancelStreakKeep(context);
            NotificationManagerCompat.from(context).cancel(STREAK_RISK_ID);
        } catch (Throwable ignored) {
            // best effort
        }
    }

    /** The countdown was switched off in the settings: take it away and stop bringing it back, but do NOT mark the day as saved (switching it on again shows it again). */
    public static void streakHide(Context context) {
        try {
            srPrefs(context).edit().remove(KEY_SR_END).remove(KEY_SR_LINE).apply();
            cancelStreakKeep(context);
            NotificationManagerCompat.from(context).cancel(STREAK_RISK_ID);
        } catch (Throwable ignored) {
            // nothing to remove
        }
    }

    /** After a phone restart: if the countdown was on screen and the streak is not saved, it comes back. */
    private static void resumeStreakRisk(Context context) {
        try {
            SharedPreferences p = srPrefs(context);
            long end = p.getLong(KEY_SR_END, 0L), now = System.currentTimeMillis();
            // KEY_SR_END is only written when the countdown has been shown, so this brings back a countdown that was on screen before the restart
            if (end <= now || p.getLong(KEY_SR_DONE, 0L) == end || p.getLong(KEY_SR_DONE2, 0L) == end) return;
            postStreakRisk(context, end, p.getString(KEY_SR_LINE, ""), true, false);
        } catch (Throwable ignored) {
            // best effort
        }
    }

    public static void cancelOne(Context context, int id) {
        if (id == STREAK_RISK_ID) {
            streakSaved(context);
            return;
        }
        try {
            NotificationManagerCompat.from(context).cancel(id);
        } catch (Throwable ignored) {
            // nothing to cancel
        }
    }

    public static void focusClear(Context context) {
        try {
            NotificationManagerCompat.from(context).cancel(FOCUS_ID);
        } catch (Exception ignored) {
            // nothing to clear
        }
    }
}
