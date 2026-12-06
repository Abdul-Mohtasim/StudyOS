package com.studyos.app;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static String pendingTarget;

    static synchronized String takePendingTarget() {
        String t = pendingTarget;
        pendingTarget = null;
        return t == null ? "" : t;
    }

    private static synchronized void remember(Intent i) {
        if (i == null) return;
        String t = i.getStringExtra(WidgetUpdater.EXTRA_OPEN);
        if (t != null && !t.isEmpty()) {
            pendingTarget = t;
            i.removeExtra(WidgetUpdater.EXTRA_OPEN);
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(StudyHapticsPlugin.class);
        registerPlugin(StudyNotifyPlugin.class);
        registerPlugin(StudyWidgetPlugin.class);
        registerPlugin(StudyIconPlugin.class);
        super.onCreate(savedInstanceState);
        remember(getIntent());
        installBackHandler();
    }

    // The back swipe and the back button. On Android 13+ (and always on Android 16 with target SDK 36) they only reach the app through
    // this dispatcher, so the app listens here and asks the page what to do: close a sheet, go one page back, or (on Home) show the
    // "swipe back again to close the app" hint. Only when the page cannot answer does the app go to the background.
    private void installBackHandler() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge() != null ? getBridge().getWebView() : null;
                if (web == null) {
                    moveTaskToBack(true);
                    return;
                }
                web.evaluateJavascript(
                    "(function(){try{return window.__studyosBack?(window.__studyosBack()?'1':'0'):'0'}catch(e){return '0'}})()",
                    new ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String value) {
                            if (value == null || !value.contains("1")) moveTaskToBack(true);
                        }
                    });
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        remember(intent);
        // App already running: tell the page straight away.
        String t = pendingTarget;
        if (t != null && getBridge() != null) {
            pendingTarget = null;
            getBridge().triggerWindowJSEvent("studyos-widget-open", "{\"target\":\"" + t.replaceAll("[^a-z_]", "") + "\"}");
        }
    }
}
