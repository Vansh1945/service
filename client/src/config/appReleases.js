/**
 * Centralized Android Application Release Configuration.
 *
 * Only populate `apkUrl`, `apkSize`, and `sha256` with verified signed release
 * APK artifacts hosted on HTTPS (or served from /downloads/*.apk).
 * Leave `apkUrl` empty (`""`) until the signed release APK is uploaded so the UI
 * never displays broken or fake download links.
 */
export const ANDROID_RELEASES = {
  customer: {
    id: 'customer',
    appId: 'com.rajelectrical.customer',
    name: 'Raj Electrical Services',
    subtitle: 'Customer App',
    roleLabel: 'For Customers',
    description:
      'Book certified electricians, track live service arrival, pay securely via Razorpay or COD, and manage invoices & warranties.',
    icon: '/icon-192.png',
    version: '1.0.0',
    versionCode: 1,
    releaseDate: '2026-12-09',
    minAndroid: 'Android 7.0 (API 24)+',
    apkUrl: import.meta.env.VITE_CUSTOMER_APK_URL || '',
    apkFileName: 'app-customer-release.apk',
    apkSize: import.meta.env.VITE_CUSTOMER_APK_SIZE || '',
    sha256: import.meta.env.VITE_CUSTOMER_APK_SHA256 || '',
    playStoreUrl: import.meta.env.VITE_CUSTOMER_PLAYSTORE_URL || '',
    releaseNotes: [
      'Initial native Android release for Raj Electrical Services customers.',
      'Real-time booking status updates and live technician tracking.',
      'Razorpay, UPI, Wallet, and Cash on Delivery checkout support.',
      'Native push notifications and deep-link navigation.',
    ],
  },
  provider: {
    id: 'provider',
    appId: 'com.rajelectrical.provider',
    name: 'Raj Electrical Partner',
    subtitle: 'Provider App',
    roleLabel: 'For Electricians & Partners',
    description:
      'Accept nearby electrical jobs, manage availability, navigate to customer locations, and track earnings, commissions & payouts.',
    icon: '/icon-192.png',
    version: '1.0.0',
    versionCode: 1,
    releaseDate: '2026-12-09',
    minAndroid: 'Android 7.0 (API 24)+',
    apkUrl: import.meta.env.VITE_PROVIDER_APK_URL || '',
    apkFileName: 'app-provider-release.apk',
    apkSize: import.meta.env.VITE_PROVIDER_APK_SIZE || '',
    sha256: import.meta.env.VITE_PROVIDER_APK_SHA256 || '',
    playStoreUrl: import.meta.env.VITE_PROVIDER_PLAYSTORE_URL || '',
    releaseNotes: [
      'Initial native Android release for verified Raj Electrical Partner electricians.',
      'Instant booking request alerts with online/offline availability toggle.',
      'Live location sharing during active service bookings.',
      'Earnings, commission ledger, wallet, and withdrawal tracking.',
    ],
  },
};
