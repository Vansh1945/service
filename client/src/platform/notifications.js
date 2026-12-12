import { PushNotifications } from '@capacitor/push-notifications';
import { Capacitor } from '@capacitor/core';
import { isNativePlatform } from '../config/appTarget';

let listenersInitialized = false;
let latestCallbacks = {
  onToken: null,
  onForegroundNotification: null,
  onNotificationAction: null,
};

/**
 * Create Android notification channels (required on Android 8.0+).
 */
const ensureAndroidChannels = async () => {
  if (Capacitor.getPlatform() !== 'android') return;
  const channels = [
    {
      id: 'raj_bookings',
      name: 'Booking Requests & Alerts',
      description: 'Urgent booking requests and real-time booking alerts',
      importance: 5,
      visibility: 1,
      sound: 'default',
      vibration: true,
    },
    {
      id: 'raj_payments',
      name: 'Payments & Wallet',
      description: 'Payment confirmations, refunds, wallet, and payouts',
      importance: 4,
      visibility: 1,
      sound: 'default',
      vibration: true,
    },
    {
      id: 'raj_account',
      name: 'Account & Verification',
      description: 'Account approval, document verification, and security alerts',
      importance: 4,
      visibility: 1,
      sound: 'default',
      vibration: true,
    },
    {
      id: 'raj_updates',
      name: 'Maintenance & App Updates',
      description: 'Scheduled maintenance and verified app update alerts',
      importance: 3,
      visibility: 1,
    },
    {
      id: 'raj_offers',
      name: 'Offers & Promotions',
      description: 'Optional promotional offers and referral updates',
      importance: 2,
      visibility: 1,
    },
    {
      id: 'raj_general',
      name: 'General Notifications',
      description: 'Booking updates, announcements, and account notifications',
      importance: 4,
      visibility: 1,
      sound: 'default',
      vibration: true,
    },
  ];
  for (const ch of channels) {
    try {
      await PushNotifications.createChannel(ch);
    } catch {
      // Channel creation can fail on older Android APIs
    }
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
  latestCallbacks = { onToken, onForegroundNotification, onNotificationAction };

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
        if (token?.value && typeof latestCallbacks.onToken === 'function') {
          latestCallbacks.onToken(token.value);
        }
      });

      PushNotifications.addListener('registrationError', (err) => {
        console.warn('[NativePush] Registration error:', err?.error || err);
      });

      PushNotifications.addListener('pushNotificationReceived', (notification) => {
        if (typeof latestCallbacks.onForegroundNotification === 'function') {
          latestCallbacks.onForegroundNotification(notification);
        }
      });

      PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        if (typeof latestCallbacks.onNotificationAction === 'function') {
          latestCallbacks.onNotificationAction(action?.notification?.data || {});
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
