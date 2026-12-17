package com.rajelectrical.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;
import com.google.firebase.FirebaseApp;
import com.google.firebase.appcheck.FirebaseAppCheck;
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory;
import com.google.firebase.crashlytics.FirebaseCrashlytics;

import java.io.File;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OtaUpdaterPlugin.class);
        super.onCreate(savedInstanceState);

        // Initialize free Firebase Crashlytics & App Check (monitoring mode — never blocks sideloaded APKs)
        try {
            FirebaseApp.initializeApp(this);
            FirebaseCrashlytics.getInstance().setCustomKey("package_id", getPackageName());
            FirebaseAppCheck.getInstance().installAppCheckProviderFactory(
                PlayIntegrityAppCheckProviderFactory.getInstance()
            );
        } catch (Exception ignored) {}

        // Ensure edge-to-edge on Android 15+ (API 35) respects status bar, cutouts, gesture nav, and IME keyboard
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        View rootView = findViewById(android.R.id.content);
        if (rootView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomInset = Math.max(bars.bottom, ime.bottom);
                v.setPadding(bars.left, bars.top, bars.right, bottomInset);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        SharedPreferences prefs = getSharedPreferences(OtaUpdaterPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        boolean pendingConfirm = prefs.getBoolean(OtaUpdaterPlugin.KEY_PENDING_CONFIRM, false);
        int attempts = prefs.getInt(OtaUpdaterPlugin.KEY_BOOT_ATTEMPTS, 0);

        if (pendingConfirm) {
            if (attempts >= 2) {
                // Automatic rollback to last known working bundle or built-in APK assets
                int failedVer = prefs.getInt(OtaUpdaterPlugin.KEY_ACTIVE_VERSION, 0);
                String lastGoodPath = prefs.getString(OtaUpdaterPlugin.KEY_LAST_GOOD_PATH, "");
                int lastGoodVer = prefs.getInt(OtaUpdaterPlugin.KEY_LAST_GOOD_VERSION, 1);

                SharedPreferences.Editor ed = prefs.edit();
                if (!lastGoodPath.isEmpty() && new File(lastGoodPath, "index.html").exists()) {
                    ed.putString(OtaUpdaterPlugin.KEY_ACTIVE_PATH, lastGoodPath);
                    ed.putInt(OtaUpdaterPlugin.KEY_ACTIVE_VERSION, lastGoodVer);
                } else {
                    ed.remove(OtaUpdaterPlugin.KEY_ACTIVE_PATH);
                    ed.putInt(OtaUpdaterPlugin.KEY_ACTIVE_VERSION, 1);
                }
                ed.putBoolean(OtaUpdaterPlugin.KEY_PENDING_CONFIRM, false);
                ed.putInt(OtaUpdaterPlugin.KEY_BOOT_ATTEMPTS, 0);
                ed.putString(OtaUpdaterPlugin.KEY_LAST_FAILURE, "Auto-rolled back failed OTA bundle v" + failedVer);
                ed.apply();
            } else {
                prefs.edit().putInt(OtaUpdaterPlugin.KEY_BOOT_ATTEMPTS, attempts + 1).apply();
            }
        }

        String activePath = prefs.getString(OtaUpdaterPlugin.KEY_ACTIVE_PATH, "");
        int minNative = prefs.getInt(OtaUpdaterPlugin.KEY_ACTIVE_MIN_NATIVE, 1);
        long installedNative = OtaUpdaterPlugin.getInstalledVersionCode(this);

        if (this.bridge != null && !activePath.isEmpty() && installedNative >= minNative && new File(activePath, "index.html").exists()) {
            try {
                this.bridge.setServerBasePath(activePath);
            } catch (Exception e) {
                prefs.edit()
                    .remove(OtaUpdaterPlugin.KEY_ACTIVE_PATH)
                    .putInt(OtaUpdaterPlugin.KEY_ACTIVE_VERSION, 1)
                    .putString(OtaUpdaterPlugin.KEY_LAST_FAILURE, "Failed to load OTA bundle: " + e.getMessage())
                    .apply();
            }
        }
    }
}
