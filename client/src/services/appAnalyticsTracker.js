import { App as CapApp } from '@capacitor/app';
import { APP_TARGET, isNativePlatform } from '../config/appTarget';
import { OtaUpdater } from './otaUpdateService';
import {
  registerInstallation,
  sendSessionHeartbeat,
  sendAnalyticsEvents,
} from './AppAnalyticsService';

const INSTALL_KEY = `raj_install_id_${APP_TARGET}`;
const SESSION_KEY = `raj_session_id_${APP_TARGET}`;

const generateId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
};

export const getInstallationId = () => {
  try {
    let id = localStorage.getItem(INSTALL_KEY);
    if (!id || id.length < 8) {
      id = generateId();
      localStorage.setItem(INSTALL_KEY, id);
    }
    return id;
  } catch {
    return generateId();
  }
};

export const getSessionId = () => {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = generateId();
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return generateId();
  }
};

export const detectAnalyticsPlatform = () => {
  if (isNativePlatform()) return 'android_apk';
  if (typeof window !== 'undefined') {
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.navigator?.standalone === true;
    if (isStandalone) return 'pwa';
  }
  return 'website';
};

const getNotificationPermissionState = async () => {
  try {
    if (isNativePlatform()) {
      const { PushNotifications } = await import('@capacitor/push-notifications');
      const status = await PushNotifications.checkPermissions();
      if (status?.receive === 'granted') return 'granted';
      if (status?.receive === 'denied') return 'denied';
      return 'default';
    }
    if (typeof Notification !== 'undefined') {
      return Notification.permission || 'default';
    }
  } catch {
    // Ignore permission read errors
  }
  return 'unknown';
};

const getRuntimeVersionInfo = async () => {
  if (!isNativePlatform()) {
    return { apkVersionName: '', apkVersionCode: null, otaBundleVersion: null, osVersion: navigator?.platform || '' };
  }
  let apkVersionName = '';
  let apkVersionCode = null;
  let otaBundleVersion = null;
  try {
    const info = await CapApp.getInfo();
    apkVersionName = info?.version || '';
    const parsed = parseInt(String(info?.build || ''), 10);
    if (!Number.isNaN(parsed)) apkVersionCode = parsed;
  } catch {
    // Ignore
  }
  try {
    const ota = await OtaUpdater.getState();
    if (ota?.currentBundleVersion) {
      otaBundleVersion = Number(ota.currentBundleVersion);
    }
  } catch {
    // Ignore
  }
  const uaMatch = navigator?.userAgent?.match(/Android\s([\d.]+)/i);
  const osVersion = uaMatch ? `Android ${uaMatch[1]}` : 'Android';
  return { apkVersionName, apkVersionCode, otaBundleVersion, osVersion };
};

export const syncInstallation = async () => {
  try {
    const installationId = getInstallationId();
    const platform = detectAnalyticsPlatform();
    const [versionInfo, notificationPermission] = await Promise.all([
      getRuntimeVersionInfo(),
      getNotificationPermissionState(),
    ]);

    await registerInstallation({
      installationId,
      appTarget: APP_TARGET,
      platform,
      osVersion: versionInfo.osVersion,
      apkVersionName: versionInfo.apkVersionName,
      apkVersionCode: versionInfo.apkVersionCode,
      otaBundleVersion: versionInfo.otaBundleVersion,
      notificationPermission,
      pwaInstalled: platform === 'pwa',
    });
  } catch {
    // Non-blocking
  }
};

export const trackAnalyticsEvent = (eventType, data = {}) => {
  try {
    const installationId = getInstallationId();
    const platform = detectAnalyticsPlatform();
    sendAnalyticsEvents([
      {
        eventType,
        appTarget: APP_TARGET,
        platform,
        installationId,
        ...data,
      },
    ]).catch(() => {});
  } catch {
    // Non-blocking
  }
};

export const sendHeartbeat = (action = 'heartbeat', screen = '') => {
  try {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    sendSessionHeartbeat({
      sessionId: getSessionId(),
      installationId: getInstallationId(),
      appTarget: APP_TARGET,
      platform: detectAnalyticsPlatform(),
      action,
      screen: screen || (typeof window !== 'undefined' ? window.location.pathname : ''),
    }).catch(() => {});
  } catch {
    // Non-blocking
  }
};
