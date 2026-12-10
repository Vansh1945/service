# Raj Electrical Services — Android & Multi-Target Build Guide

## 1. Architecture Overview
This repository maintains **one shared React frontend** (`client/`) and **one shared Express/MongoDB backend** (`server/`), producing three targets via `VITE_APP_TARGET`:

| Target | `VITE_APP_TARGET` | Output Dir | Package ID / App Name |
| --- | --- | --- | --- |
| **Web + Admin + PWA** | `web` | `dist/` | Web & PWA (includes Admin Panel & `/download-app`) |
| **Customer Android App** | `customer` | `dist-customer/` | `com.rajelectrical.customer` — *Raj Electrical Services* |
| **Provider Android App** | `provider` | `dist-provider/` | `com.rajelectrical.provider` — *Raj Electrical Partner* |

Both Android applications are built from a single Capacitor 6 Android project (`client/android/`) using Gradle product flavors (`customer` and `provider`).

## 2. Reproducible Build Scripts
Run from `client/`:

```bash
# Web + PWA + Admin
npm run build:web

# Customer Android
npm run android:customer:sync     # Builds dist-customer + syncs Capacitor
npm run android:customer:debug    # Outputs app-customer-debug.apk
npm run android:customer:release  # Outputs signed/unsigned app-customer-release.apk
npm run android:customer:bundle   # Outputs app-customer-release.aab

# Provider Android
npm run android:provider:sync     # Builds dist-provider + syncs Capacitor
npm run android:provider:debug    # Outputs app-provider-debug.apk
npm run android:provider:release  # Outputs signed/unsigned app-provider-release.apk
npm run android:provider:bundle   # Outputs app-provider-release.aab
```

## 3. Firebase Android Setup (FCM Push Notifications)
1. In Firebase Console (`raj-electrical`), register two Android apps:
   - `com.rajelectrical.customer`
   - `com.rajelectrical.provider`
2. Download each `google-services.json` and place them at:
   - `client/android/app/src/customer/google-services.json`
   - `client/android/app/src/provider/google-services.json`
3. Both files are git-ignored. Never bundle Firebase Admin service-account credentials in the client.

## 4. Deep Linking & Digital Asset Links
- Customer App Link prefix: `https://rajelectricalservices.vercel.app/app/customer` and scheme `com.rajelectrical.customer://`
- Provider App Link prefix: `https://rajelectricalservices.vercel.app/app/provider` and scheme `com.rajelectrical.provider://`
- Update `client/public/.well-known/assetlinks.json` with the release signing certificate SHA-256 fingerprints before deploying to production.

## 5. Release Signing & Keystore Security
1. Generate a release keystore (outside Git, e.g. `client/android/keystores/raj-release.jks`):
   ```bash
   keytool -genkeypair -v -keystore raj-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias raj-release
   ```
2. Copy `client/android/keystore.properties.example` to `client/android/keystore.properties` and fill in your credentials, or export `RAJ_KEYSTORE_FILE`, `RAJ_KEYSTORE_PASSWORD`, `RAJ_KEY_ALIAS`, `RAJ_KEY_PASSWORD`.
3. Back up the `.jks` file and passwords in an encrypted password manager/vault. Losing the upload/signing key prevents future updates under the same application ID.
4. For Google Play App Signing, upload the `.aab` signed with your upload key and let Google Play manage the app signing key; for direct APK distribution, distribute the signed release `.apk` (`raj-customer-release.apk` / `raj-provider-release.apk`) and publish its SHA-256 checksum in `client/src/config/appReleases.js`.

## 6. Google Play Store Publishing Checklist
- [x] `targetSdkVersion = 35` (Android 15) and `minSdkVersion = 24`
- [x] Role-isolated Customer and Provider application IDs
- [x] HTTPS-only network security config (`cleartextTrafficPermitted="false"`, `allowBackup="false"`)
- [x] Foreground-only location permissions (no `ACCESS_BACKGROUND_LOCATION`)
- [ ] Upload `google-services.json` for `customer` and `provider` flavors
- [ ] Configure release keystore and update `assetlinks.json` SHA-256 fingerprints
- [ ] Complete Play Console Data Safety form, Privacy Policy URL, Account Deletion URL, and physical-service Razorpay payment declaration
- [ ] Upload store listing assets (screenshots, feature graphic, 512x512 icon) and complete closed testing track
