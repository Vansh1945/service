package com.rajelectrical.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@CapacitorPlugin(name = "OtaUpdater")
public class OtaUpdaterPlugin extends Plugin {

    public static final String PREFS_NAME = "raj_ota_prefs";
    public static final String KEY_ACTIVE_PATH = "active_bundle_path";
    public static final String KEY_ACTIVE_VERSION = "active_bundle_version";
    public static final String KEY_ACTIVE_MIN_NATIVE = "active_min_native_code";
    public static final String KEY_LAST_GOOD_PATH = "last_good_bundle_path";
    public static final String KEY_LAST_GOOD_VERSION = "last_good_bundle_version";
    public static final String KEY_STAGED_PATH = "staged_bundle_path";
    public static final String KEY_STAGED_VERSION = "staged_bundle_version";
    public static final String KEY_STAGED_MIN_NATIVE = "staged_min_native_code";
    public static final String KEY_PENDING_CONFIRM = "pending_confirm";
    public static final String KEY_BOOT_ATTEMPTS = "boot_attempts";
    public static final String KEY_LAST_FAILURE = "last_failure_reason";

    public static long getInstalledVersionCode(Context ctx) {
        try {
            PackageInfo pInfo = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return pInfo.getLongVersionCode();
            }
            return pInfo.versionCode;
        } catch (Exception e) {
            return 1L;
        }
    }

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void getState(PluginCall call) {
        SharedPreferences prefs = getPrefs();
        JSObject ret = new JSObject();
        ret.put("currentBundleVersion", prefs.getInt(KEY_ACTIVE_VERSION, 1));
        ret.put("stagedBundleVersion", prefs.getInt(KEY_STAGED_VERSION, 0));
        ret.put("lastGoodBundleVersion", prefs.getInt(KEY_LAST_GOOD_VERSION, 1));
        ret.put("nativeVersionCode", getInstalledVersionCode(getContext()));
        ret.put("activePath", prefs.getString(KEY_ACTIVE_PATH, ""));
        ret.put("lastFailureReason", prefs.getString(KEY_LAST_FAILURE, ""));
        ret.put("pendingConfirm", prefs.getBoolean(KEY_PENDING_CONFIRM, false));
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndStage(PluginCall call) {
        final String bundleUrl = call.getString("bundleUrl", "");
        final int bundleVersion = call.getInt("bundleVersion", 0);
        final int minNativeVersionCode = call.getInt("minNativeVersionCode", 1);
        final String expectedSha256 = call.getString("sha256", "").toLowerCase();
        final String signatureB64 = call.getString("signature", "");
        final String target = call.getString("target", "");
        final String publicKeyPem = call.getString("publicKeyPem", "");

        if (!bundleUrl.startsWith("https://")) {
            call.reject("Security Alert: OTA bundleUrl must use HTTPS.");
            return;
        }
        if (bundleVersion <= 0 || expectedSha256.length() != 64 || signatureB64.isEmpty()) {
            call.reject("Invalid OTA manifest parameters.");
            return;
        }

        SharedPreferences prefs = getPrefs();
        int currentVersion = prefs.getInt(KEY_ACTIVE_VERSION, 1);
        if (bundleVersion <= currentVersion) {
            call.reject("Downgrade/replay rejected: bundleVersion <= currentVersion.");
            return;
        }

        long installedNative = getInstalledVersionCode(getContext());
        if (installedNative < minNativeVersionCode) {
            call.reject("Native APK update required before this OTA bundle can be applied.");
            return;
        }

        // Verify cryptographic RSA-SHA256 signature before downloading
        String canonical = target + ":" + bundleVersion + ":" + minNativeVersionCode + ":" + expectedSha256;
        if (!verifyRsaSignature(canonical, signatureB64, publicKeyPem)) {
            call.reject("Security Alert: Manifest signature verification failed.");
            return;
        }

        new Thread(() -> {
            File tmpZip = null;
            try {
                File tmpDir = new File(getContext().getFilesDir(), "ota_tmp");
                if (!tmpDir.exists()) tmpDir.mkdirs();
                tmpZip = new File(tmpDir, "bundle_v" + bundleVersion + ".zip");

                URL url = new URL(bundleUrl);
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setInstanceFollowRedirects(true);
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    call.reject("Download failed with HTTP " + code);
                    return;
                }

                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(tmpZip)) {
                    byte[] buffer = new byte[8192];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        digest.update(buffer, 0, read);
                        out.write(buffer, 0, read);
                    }
                }

                String actualSha = bytesToHex(digest.digest());
                if (!actualSha.equalsIgnoreCase(expectedSha256)) {
                    call.reject("Security Alert: SHA-256 checksum mismatch.");
                    return;
                }

                File destDir = new File(getContext().getFilesDir(), "ota_bundles/v" + bundleVersion);
                if (destDir.exists()) deleteRecursive(destDir);
                destDir.mkdirs();

                unzipSafe(tmpZip, destDir);

                File indexHtml = new File(destDir, "index.html");
                if (!indexHtml.exists()) {
                    deleteRecursive(destDir);
                    call.reject("Invalid OTA bundle: missing index.html.");
                    return;
                }

                prefs.edit()
                    .putString(KEY_STAGED_PATH, destDir.getAbsolutePath())
                    .putInt(KEY_STAGED_VERSION, bundleVersion)
                    .putInt(KEY_STAGED_MIN_NATIVE, minNativeVersionCode)
                    .apply();

                JSObject ret = new JSObject();
                ret.put("staged", true);
                ret.put("bundleVersion", bundleVersion);
                ret.put("stagedPath", destDir.getAbsolutePath());
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("OTA download/stage failed: " + e.getMessage());
            } finally {
                if (tmpZip != null && tmpZip.exists()) tmpZip.delete();
            }
        }).start();
    }

    @PluginMethod
    public void activateStaged(PluginCall call) {
        SharedPreferences prefs = getPrefs();
        String stagedPath = prefs.getString(KEY_STAGED_PATH, "");
        int stagedVersion = prefs.getInt(KEY_STAGED_VERSION, 0);
        int stagedMinNative = prefs.getInt(KEY_STAGED_MIN_NATIVE, 1);

        if (stagedPath.isEmpty() || stagedVersion <= 0 || !new File(stagedPath, "index.html").exists()) {
            call.reject("No valid staged OTA bundle available.");
            return;
        }

        String prevActivePath = prefs.getString(KEY_ACTIVE_PATH, "");
        int prevActiveVersion = prefs.getInt(KEY_ACTIVE_VERSION, 1);

        SharedPreferences.Editor ed = prefs.edit();
        if (!prevActivePath.isEmpty() && new File(prevActivePath, "index.html").exists()) {
            ed.putString(KEY_LAST_GOOD_PATH, prevActivePath);
            ed.putInt(KEY_LAST_GOOD_VERSION, prevActiveVersion);
        }
        ed.putString(KEY_ACTIVE_PATH, stagedPath);
        ed.putInt(KEY_ACTIVE_VERSION, stagedVersion);
        ed.putInt(KEY_ACTIVE_MIN_NATIVE, stagedMinNative);
        ed.putBoolean(KEY_PENDING_CONFIRM, true);
        ed.putInt(KEY_BOOT_ATTEMPTS, 0);
        ed.remove(KEY_STAGED_PATH);
        ed.remove(KEY_STAGED_VERSION);
        ed.apply();

        getActivity().runOnUiThread(() -> {
            getBridge().setServerBasePath(stagedPath);
            JSObject ret = new JSObject();
            ret.put("activated", true);
            ret.put("bundleVersion", stagedVersion);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void confirmBoot(PluginCall call) {
        SharedPreferences prefs = getPrefs();
        String activePath = prefs.getString(KEY_ACTIVE_PATH, "");
        String lastGoodPath = prefs.getString(KEY_LAST_GOOD_PATH, "");

        prefs.edit()
            .putBoolean(KEY_PENDING_CONFIRM, false)
            .putInt(KEY_BOOT_ATTEMPTS, 0)
            .apply();

        // Clean up older bundle folders except activePath and lastGoodPath
        File bundlesRoot = new File(getContext().getFilesDir(), "ota_bundles");
        if (bundlesRoot.exists() && bundlesRoot.isDirectory()) {
            File[] children = bundlesRoot.listFiles();
            if (children != null) {
                for (File child : children) {
                    String p = child.getAbsolutePath();
                    if (!p.equals(activePath) && !p.equals(lastGoodPath)) {
                        deleteRecursive(child);
                    }
                }
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void clearFailureReason(PluginCall call) {
        getPrefs().edit().remove(KEY_LAST_FAILURE).apply();
        call.resolve();
    }

    private static boolean verifyRsaSignature(String canonical, String signatureB64, String publicKeyPem) {
        if (publicKeyPem == null || publicKeyPem.trim().isEmpty()) return false;
        try {
            String cleaned = publicKeyPem
                .replace("-----BEGIN PUBLIC KEY-----", "")
                .replace("-----END PUBLIC KEY-----", "")
                .replaceAll("\\s+", "");
            byte[] keyBytes = Base64.decode(cleaned, Base64.DEFAULT);
            X509EncodedKeySpec spec = new X509EncodedKeySpec(keyBytes);
            KeyFactory kf = KeyFactory.getInstance("RSA");
            PublicKey pubKey = kf.generatePublic(spec);

            Signature sig = Signature.getInstance("SHA256withRSA");
            sig.initVerify(pubKey);
            sig.update(canonical.getBytes(StandardCharsets.UTF_8));
            byte[] sigBytes = Base64.decode(signatureB64, Base64.DEFAULT);
            return sig.verify(sigBytes);
        } catch (Exception e) {
            return false;
        }
    }

    private static void unzipSafe(File zipFile, File targetDir) throws Exception {
        String destCanonical = targetDir.getCanonicalPath() + File.separator;
        try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
            ZipEntry entry;
            byte[] buf = new byte[8192];
            while ((entry = zis.getNextEntry()) != null) {
                File outFile = new File(targetDir, entry.getName());
                if (!outFile.getCanonicalPath().startsWith(destCanonical)) {
                    throw new SecurityException("Zip Slip attempt detected: " + entry.getName());
                }
                if (entry.isDirectory()) {
                    outFile.mkdirs();
                } else {
                    File parent = outFile.getParentFile();
                    if (parent != null && !parent.exists()) parent.mkdirs();
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        int count;
                        while ((count = zis.read(buf)) != -1) {
                            fos.write(buf, 0, count);
                        }
                    }
                }
                zis.closeEntry();
            }
        }
    }

    private static String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    private static void deleteRecursive(File f) {
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursive(c);
            }
        }
        f.delete();
    }
}
