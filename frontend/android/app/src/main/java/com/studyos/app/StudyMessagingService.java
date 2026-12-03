package com.studyos.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;

/**
 * Receives push messages. A message made by the StudyOS server for a phone with this code (data "sx" = "1") is drawn here:
 * the sender's name in the header line, what they did as the text, and their round picture on the right.
 * Every other message goes to the normal push plugin exactly as before. If anything fails, a plain notification is shown.
 */
public class StudyMessagingService extends MessagingService {

    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> d = null;
        try {
            d = message.getData();
        } catch (Throwable t) {
            d = null;
        }
        if (d == null || !"1".equals(d.get("sx"))) {
            super.onMessageReceived(message);
            return;
        }
        try {
            show(d, true);
        } catch (Throwable first) {
            try {
                show(d, false);
            } catch (Throwable ignored) {
                // nothing more we can do
            }
        }
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private void show(Map<String, String> d, boolean withPicture) throws Exception {
        Context c = getApplicationContext();
        String title = nz(d.get("t"));
        String body = nz(d.get("b"));
        String icon = nz(d.get("ic"));
        String tag = nz(d.get("tag"));
        String type = nz(d.get("type"));
        String ch = nz(d.get("ch"));
        if (ch.isEmpty()) ch = "studyos-friends";
        if (title.isEmpty() && body.isEmpty()) return;

        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        if (!nm.areNotificationsEnabled()) return;
        ensureChannel(c, ch);

        int id = 3000000 + Math.abs((tag.isEmpty() ? (title + body) : tag).hashCode() % 800000);

        Intent open = new Intent(c, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if ("like".equals(type) || "comment".equals(type) || "streak".equals(type)) {
            open.putExtra(WidgetUpdater.EXTRA_OPEN, "feed");
        }
        PendingIntent pi = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder b = new NotificationCompat.Builder(c, ch)
                .setSmallIcon(smallIcon(c))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_SOCIAL)
                .setContentIntent(pi);
        if (!body.isEmpty()) {
            // the name sits in the header line next to the app name, the text below it
            b.setSubText(title).setContentText(body).setStyle(new NotificationCompat.BigTextStyle().bigText(body));
        } else {
            b.setContentTitle(title);
        }
        if (withPicture && !icon.isEmpty()) {
            Bitmap pic = fetchRound(icon);
            if (pic != null) b.setLargeIcon(pic);
        }
        nm.notify(tag.isEmpty() ? null : tag, id, b.build());
    }

    private static int smallIcon(Context c) {
        int r = c.getResources().getIdentifier("ic_stat_studyos", "drawable", c.getPackageName());
        return r != 0 ? r : c.getApplicationInfo().icon;
    }

    private static void ensureChannel(Context c, String id) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(id) != null) return;
        String name = "studyos-feed".equals(id) ? "Likes and comments" : "Friend requests";
        NotificationChannel ch = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH);
        Uri sound = Uri.parse("android.resource://" + c.getPackageName() + "/raw/studyos_notify");
        ch.setSound(sound, new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
        ch.enableVibration(true);
        nm.createNotificationChannel(ch);
    }

    /** Downloads a picture (https only, at most 600 KB, short time limits) and cuts it to a circle. Returns null on any problem. */
    private static Bitmap fetchRound(String url) {
        if (url == null || !url.startsWith("https://")) return null;
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(url).openConnection();
            h.setConnectTimeout(5000);
            h.setReadTimeout(6000);
            h.setInstanceFollowRedirects(true);
            h.setRequestProperty("Accept", "image/*");
            if (h.getResponseCode() != 200) return null;
            InputStream in = h.getInputStream();
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            int total = 0;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > 600000) return null;
                bo.write(buf, 0, n);
            }
            byte[] bytes = bo.toByteArray();
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, o);
            if (o.outWidth <= 0 || o.outHeight <= 0) return null;
            int s = 1;
            while (o.outWidth / (s * 2) >= 256 && o.outHeight / (s * 2) >= 256) s *= 2;
            BitmapFactory.Options o2 = new BitmapFactory.Options();
            o2.inSampleSize = s;
            Bitmap src = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, o2);
            return src == null ? null : circle(src, 192);
        } catch (Throwable t) {
            return null;
        } finally {
            if (h != null) {
                try {
                    h.disconnect();
                } catch (Throwable ignored) {
                    // ignore
                }
            }
        }
    }

    private static Bitmap circle(Bitmap src, int size) {
        int w = src.getWidth();
        int hgt = src.getHeight();
        int side = Math.min(w, hgt);
        Bitmap sq = Bitmap.createBitmap(src, (w - side) / 2, (hgt - side) / 2, side, side);
        Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(out);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        cv.drawARGB(0, 0, 0, 0);
        cv.drawCircle(size / 2f, size / 2f, size / 2f, p);
        p.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
        cv.drawBitmap(sq, new Rect(0, 0, side, side), new Rect(0, 0, size, size), p);
        return out;
    }
}
