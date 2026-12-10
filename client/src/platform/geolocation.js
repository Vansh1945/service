import { Geolocation } from '@capacitor/geolocation';
import { isNativePlatform } from '../config/appTarget';

/**
 * Platform-aware foreground geolocation helper.
 * Uses @capacitor/geolocation on native Android/iOS and navigator.geolocation on web.
 */
export const getCurrentPositionSafe = async (options = { enableHighAccuracy: true, timeout: 10000 }) => {
  if (isNativePlatform()) {
    const perms = await Geolocation.checkPermissions();
    if (perms.location !== 'granted' && perms.coarseLocation !== 'granted') {
      await Geolocation.requestPermissions();
    }
    return await Geolocation.getCurrentPosition(options);
  }

  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation not supported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
};
