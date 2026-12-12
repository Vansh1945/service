package com.rajelectrical.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import java.io.File;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OtaUpdaterPlugin.class);
        super.onCreate(savedInstanceState);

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
