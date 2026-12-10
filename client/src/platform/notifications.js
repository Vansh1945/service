import { PushNotifications } from '@capacitor/push-notifications';
import { Capacitor } from '@capacitor/core';
import { isNativePlatform } from '../config/appTarget';

let listenersInitialized = false;

/**
 * Create Android notification channels (required on Android 8.0+).
 */
const ensureAndroidChannels = async () => {
  if (Capacitor.getPlatform() !== 'android') return;
  try {
    await PushNotifications.createChannel({
      id: 'raj_bookings',
      name: 'Booking Updates',
      description: 'Real-time booking requests, status changes, and alerts',
      importance: 5,
      visibility: 1,
      sound: 'default',
      vibration: true,
    });
    await PushNotifications.createChannel({
      id: 'raj_payments',
      name: 'Payments & Wallet',
      description: 'Payment confirmations, refunds, and payouts',
      importance: 4,
      visibility: 1,
      sound: 'default',
      vibration: true,
    });
    await PushNotifications.createChannel({
      id: 'raj_general',
      name: 'General Notifications',
      description: 'Announcements and account updates',
      importance: 3,
      visibility: 1,
    });
  } catch {
    // Channel creation can fail on older Android APIs
  }
};

/**
 * Initialize native Capacitor Push Notifications (FCM).
 * Never repeatedly prompts if the user explicitly denied permission.
 */
export const initNativePushNotifications = async ({
  onToken,
  onForegroundNotification,
  onNotificationAction,
}) => {
  if (!isNativePlatform()) return null;

  try {
    await ensureAndroidChannels();

    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === 'prompt') {
      permStatus = await PushNotifications.requestPermissions();
    }

    if (permStatus.receive !== 'granted') {
      return { granted: false };
    }

    if (!listenersInitialized) {
      listenersInitialized = true;

      PushNotifications.addListener('registration', (token) => {
        if (token?.value && typeof onToken === 'function') {
          onToken(token.value);
        }
      });

      PushNotifications.addListener('registrationError', (err) => {
        console.warn('[NativePush] Registration error:', err?.error || err);
      });

      PushNotifications.addListener('pushNotificationReceived', (notification) => {
        if (typeof onForegroundNotification === 'function') {
          onForegroundNotification(notification);
        }
      });

      PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        if (typeof onNotificationAction === 'function') {
          onNotificationAction(action?.notification?.data || {});
        }
      });
    }

    await PushNotifications.register();
    return { granted: true };
  } catch (err) {
    console.warn('[NativePush] Init failed:', err?.message || err);
    return { granted: false };
  }
};
