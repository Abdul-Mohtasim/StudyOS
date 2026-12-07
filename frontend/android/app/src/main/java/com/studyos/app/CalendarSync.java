package com.studyos.app;

import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.TimeZone;

/**
 * Writes StudyOS events (study time, exams, due tasks) into the phone's calendar. When the phone has a Google account,
 * its calendar syncs to Google Calendar, so Google Calendar reminds the student on every device they use.
 * The ids of the events StudyOS made are remembered, so a sync replaces them and nothing else in the calendar is touched.
 */
final class CalendarSync {
    private static final String PREFS = "studyos_calendar";
    private static final String KEY_IDS = "ids";
    private static final String KEY_NAME = "name";
    private static final int MAX_EVENTS = 80;

    private CalendarSync() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The calendar to write to: the owner's own Google calendar, else any calendar the student can edit. -1 if none. */
    static long pickCalendar(Context c, String[] nameOut) {
        String[] proj = {
            CalendarContract.Calendars._ID,
            CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.ACCOUNT_NAME,
            CalendarContract.Calendars.ACCOUNT_TYPE,
            CalendarContract.Calendars.OWNER_ACCOUNT,
            CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL,
            CalendarContract.Calendars.VISIBLE,
        };
        long best = -1;
        int bestScore = -1;
        Cursor cur = null;
        try {
            cur = c.getContentResolver().query(CalendarContract.Calendars.CONTENT_URI, proj, null, null, null);
            while (cur != null && cur.moveToNext()) {
                long id = cur.getLong(0);
                String display = cur.getString(1), account = cur.getString(2), type = cur.getString(3), owner = cur.getString(4);
                int level = cur.getInt(5), visible = cur.getInt(6);
                if (level < CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR || visible == 0) continue;
                int score = 1;
                if ("com.google".equals(type)) score += 4;
                if (account != null && account.equals(owner)) score += 4;
                if (level >= CalendarContract.Calendars.CAL_ACCESS_OWNER) score += 2;
                if (score > bestScore) {
                    bestScore = score;
                    best = id;
                    if (nameOut != null) nameOut[0] = (display == null ? "Calendar" : display) + (account != null && !account.equals(display) ? " (" + account + ")" : "");
                }
            }
        } catch (Throwable ignored) {
            best = -1;
        } finally {
            if (cur != null) cur.close();
        }
        return best;
    }

    static String lastName(Context c) {
        return prefs(c).getString(KEY_NAME, "");
    }

    /** Deletes every event StudyOS added before. Returns how many were removed. */
    static int clear(Context c) {
        SharedPreferences p = prefs(c);
        String raw = p.getString(KEY_IDS, "");
        int removed = 0;
        if (raw != null && !raw.isEmpty()) {
            for (String part : raw.split(",")) {
                try {
                    long id = Long.parseLong(part.trim());
                    Uri u = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id);
                    removed += c.getContentResolver().delete(u, null, null);
                } catch (Throwable ignored) {
                    // already gone
                }
            }
        }
        p.edit().remove(KEY_IDS).apply();
        return removed;
    }

    /** Replaces our events with these. Each event: key, title, desc, start, end (ms), allDay, day (YYYY-MM-DD), remind [minutes]. */
    static JSONObject sync(Context c, JSONArray events) throws Exception {
        String[] name = {""};
        long cal = pickCalendar(c, name);
        JSONObject out = new JSONObject();
        if (cal < 0) {
            out.put("ok", false);
            out.put("message", "No calendar was found on this phone. Add a Google account in Android settings.");
            return out;
        }
        int removed = clear(c);
        List<Long> ids = new ArrayList<>();
        int n = Math.min(events.length(), MAX_EVENTS);
        for (int i = 0; i < n; i++) {
            JSONObject e = events.getJSONObject(i);
            boolean allDay = e.optBoolean("allDay", false);
            long start = (long) e.getDouble("start"), end = (long) e.getDouble("end");
            if (allDay) {
                // all-day events are stored as UTC midnight to UTC midnight
                String day = e.optString("day", "");
                long dayStart = utcMidnight(day);
                if (dayStart > 0) { start = dayStart; end = dayStart + 86400000L; }
            }
            if (end <= start) end = start + 30 * 60000L;
            ContentValues v = new ContentValues();
            v.put(CalendarContract.Events.CALENDAR_ID, cal);
            v.put(CalendarContract.Events.TITLE, e.optString("title", "StudyOS"));
            v.put(CalendarContract.Events.DESCRIPTION, e.optString("desc", ""));
            v.put(CalendarContract.Events.DTSTART, start);
            v.put(CalendarContract.Events.DTEND, end);
            v.put(CalendarContract.Events.EVENT_TIMEZONE, allDay ? "UTC" : TimeZone.getDefault().getID());
            v.put(CalendarContract.Events.ALL_DAY, allDay ? 1 : 0);
            v.put(CalendarContract.Events.HAS_ALARM, 1);
            v.put(CalendarContract.Events.AVAILABILITY, CalendarContract.Events.AVAILABILITY_FREE);
            Uri uri = c.getContentResolver().insert(CalendarContract.Events.CONTENT_URI, v);
            if (uri == null) continue;
            long id = ContentUris.parseId(uri);
            ids.add(id);
            JSONArray rem = e.optJSONArray("remind");
            if (rem != null) {
                for (int k = 0; k < rem.length() && k < 5; k++) {
                    int minutes = rem.optInt(k, 10);
                    if (minutes < 0) continue;
                    ContentValues r = new ContentValues();
                    r.put(CalendarContract.Reminders.EVENT_ID, id);
                    r.put(CalendarContract.Reminders.MINUTES, minutes);
                    r.put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT);
                    c.getContentResolver().insert(CalendarContract.Reminders.CONTENT_URI, r);
                }
            }
        }
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < ids.size(); i++) { if (i > 0) sb.append(','); sb.append(ids.get(i)); }
        prefs(c).edit().putString(KEY_IDS, sb.toString()).putString(KEY_NAME, name[0]).apply();
        out.put("ok", true);
        out.put("added", ids.size());
        out.put("removed", removed);
        out.put("calendar", name[0]);
        return out;
    }

    private static long utcMidnight(String day) {
        try {
            String[] p = day.split("-");
            java.util.Calendar cal = java.util.Calendar.getInstance(TimeZone.getTimeZone("UTC"));
            cal.clear();
            cal.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), 0, 0, 0);
            return cal.getTimeInMillis();
        } catch (Throwable t) {
            return -1;
        }
    }
}
