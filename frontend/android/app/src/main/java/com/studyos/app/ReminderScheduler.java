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

    /**
     * "Your streak is about to end": a red countdown to the end of the day that the phone itself ticks every second
     * (it reads H:MM:SS, then MM:SS in the last hour), a short line under it and the worried mascot on the right.
     * It removes itself at midnight, and the app removes it as soon as you study.
     */
    public static void showStreakRisk(Context context, int id, long endAt, String sub, String mood) {
        try {
            if (endAt <= System.currentTimeMillis()) return;
            ensureChannel(context);
            String line = sub == null || sub.isEmpty() ? "1 focus session = safe streak!" : sub;
            Bitmap face = mascot(context, mood == null || mood.isEmpty() ? "worried" : mood, 256);
            android.widget.RemoteViews rv = new android.widget.RemoteViews(context.getPackageName(), R.layout.notif_streak);
            long base = android.os.SystemClock.elapsedRealtime() + (endAt - System.currentTimeMillis());
            rv.setChronometer(R.id.nf_timer, base, null, true);
            if (Build.VERSION.SDK_INT >= 24) rv.setChronometerCountDown(R.id.nf_timer, true);
            rv.setTextViewText(R.id.nf_sub, line);
            if (face != null) rv.setImageViewBitmap(R.id.nf_icon, face);
            else rv.setImageViewResource(R.id.nf_icon, R.mipmap.ic_flame_default);
            Intent open = new Intent(context, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent contentIntent = PendingIntent.getActivity(
                context, 2, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_studyos)
                .setColor(0xFFFF4B3E)
                .setContentTitle("Your streak is at risk")
                .setContentText(line)
                .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
                .setCustomContentView(rv)
                .setCustomBigContentView(rv)
                .setShowWhen(false)
                .setOnlyAlertOnce(true)
                .setAutoCancel(false)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setSound(soundUri(context))
                .setContentIntent(contentIntent)
                .setTimeoutAfter(Math.max(1000L, endAt - System.currentTimeMillis()));
            NotificationManagerCompat.from(context).notify(id, builder.build());
        } catch (SecurityException ignored) {
            // notification permission not granted
        } catch (Throwable t) {
            android.util.Log.e("StudyOS", "streak risk notification failed", t);
        }
    }

    public static void cancelOne(Context context, int id) {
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
