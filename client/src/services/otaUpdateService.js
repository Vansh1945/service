import { registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import axiosInstance from '../api/axiosInstance';
import { APP_TARGET, isNativePlatform } from '../config/appTarget';
import { trackAnalyticsEvent } from './appAnalyticsTracker';

export const OtaUpdater = registerPlugin('OtaUpdater');

const OTA_PUBLIC_KEY_PEM = (import.meta.env.VITE_OTA_PUBLIC_KEY || '').replace(/\\n/g, '\n').trim();

const resolveHttpsBundleUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('/')) {
    const apiBase = import.meta.env.VITE_BACKEND_URL || window.location.origin;
    const origin = apiBase.replace(/\/api\/?$/, '');
    return `${origin}${trimmed}`;
  }
  return '';
};

/**
 * Returns true ONLY when it is safe to swap the WebView bundle without interrupting
 * payments, booking creation, financial transactions, unsaved forms, or live GPS tracking.
 */
export const isSafeActivationBoundary = (pathname = '') => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const lower = (pathname || window.location.pathname || '').toLowerCase();

  const criticalRoutes = [
    '/payment',
    '/checkout',
    '/booking-confirmation',
    '/book',
    '/tracking',
    '/live-tracking',
    '/payout',
    '/wallet',
  ];
  if (criticalRoutes.some((r) => lower.includes(r))) {
    return false;
  }

  // Active Razorpay checkout overlay
  if (document.querySelector('.razorpay-container, iframe[src*="razorpay"]')) {
    return false;
  }

  // Open modal / dialog or unsaved form marker
  if (document.querySelector('[role="dialog"], [aria-modal="true"], [data-unsaved-form="true"]')) {
    return false;
  }

  // Active typing inside a form field
  const activeTag = document.activeElement?.tagName?.toLowerCase();
  if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') {
    return false;
  }

  return true;
};

const sendOtaTelemetry = async (payload) => {
  try {
    await axiosInstance.post('/system-setting/ota/telemetry', payload);
  } catch {
    // Non-blocking telemetry
  }
};

let _inFlight = false;

export const checkAndProcessOtaUpdate = async (reason = 'startup') => {
  if (!isNativePlatform() || (APP_TARGET !== 'customer' && APP_TARGET !== 'provider')) {
    return { skipped: true, reason: 'not-native-role-target' };
  }
  if (!OTA_PUBLIC_KEY_PEM) {
    return { skipped: true, reason: 'missing-public-key' };
  }
  if (_inFlight) return { skipped: true, reason: 'in-flight' };

  let fetchedManifest = null;
  let nativeVersionCode = 1;
  _inFlight = true;
  try {
    // 1. Read pre-boot state, confirm current boot succeeded, and report confirmed activation or prior rollback
    const preState = await OtaUpdater.getState();
    await OtaUpdater.confirmBoot().catch(() => {});
    const state = preState || (await OtaUpdater.getState());
    nativeVersionCode = state?.nativeVersionCode || 1;

    if (state?.pendingConfirm && state?.currentBundleVersion > 1) {
      await sendOtaTelemetry({
        target: APP_TARGET,
        event: 'activation',
        bundleVersion: state.currentBundleVersion,
        nativeVersionCode: state.nativeVersionCode || 1,
      });
      trackAnalyticsEvent('ota_activation_completed', {
        bundleVersion: Number(state.currentBundleVersion),
        versionCode: Number(state.nativeVersionCode || 1),
        idempotencyKey: `ota_act_${APP_TARGET}_${state.currentBundleVersion}`,
      });
    }

    if (state?.lastFailureReason) {
      await sendOtaTelemetry({
        target: APP_TARGET,
        event: 'failure',
        bundleVersion: state.currentBundleVersion,
        nativeVersionCode: state.nativeVersionCode,
        reason: state.lastFailureReason,
      });
      trackAnalyticsEvent(
        /rollback/i.test(state.lastFailureReason) ? 'ota_rollback_completed' : 'ota_activation_failed',
        {
          bundleVersion: state.currentBundleVersion,
          versionCode: state.nativeVersionCode,
          metadata: { reason: String(state.lastFailureReason).slice(0, 120) },
        }
      );
      await OtaUpdater.clearFailureReason().catch(() => {});
    }

    // 2. If a bundle is already staged and we are at a safe boundary, activate it
    if (state?.stagedBundleVersion > 0 && isSafeActivationBoundary()) {
      await sendOtaTelemetry({
        target: APP_TARGET,
        event: 'activation',
        bundleVersion: state.stagedBundleVersion,
        nativeVersionCode: state.nativeVersionCode,
      });
      await OtaUpdater.activateStaged();
      return { activated: true, bundleVersion: state.stagedBundleVersion };
    }

    // 3. Check signed manifest from backend over HTTPS
    const res = await axiosInstance.get('/system-setting/ota/manifest', {
      params: {
        target: APP_TARGET,
        nativeVersionCode: state?.nativeVersionCode || 1,
        currentBundleVersion: state?.currentBundleVersion || 1,
        reason,
      },
    });

    if (!res.data?.success || !res.data?.updateAvailable || !res.data?.manifest) {
      return { updateAvailable: false };
    }

    const manifest = res.data.manifest;
    fetchedManifest = manifest;
    const bundleUrl = resolveHttpsBundleUrl(manifest.bundleUrl);
    if (!bundleUrl.startsWith('https://')) {
      return { skipped: true, reason: 'non-https-bundle-url' };
    }

    // 4. Download, verify RSA-SHA256 signature & SHA-256 checksum, and stage atomically
    await OtaUpdater.downloadAndStage({
      bundleUrl,
      bundleVersion: Number(manifest.bundleVersion),
      minNativeVersionCode: Number(manifest.minNativeVersionCode || 1),
      sha256: manifest.sha256,
      signature: manifest.signature,
      target: APP_TARGET,
      publicKeyPem: OTA_PUBLIC_KEY_PEM,
    });

    await sendOtaTelemetry({
      target: APP_TARGET,
      event: 'download',
      bundleVersion: manifest.bundleVersion,
      nativeVersionCode: state?.nativeVersionCode || 1,
    });
    trackAnalyticsEvent('ota_verification_completed', {
      bundleVersion: Number(manifest.bundleVersion),
      versionCode: Number(state?.nativeVersionCode || 1),
      idempotencyKey: `ota_ver_${APP_TARGET}_${manifest.bundleVersion}`,
    });

    // 5. Activate immediately only if at a safe lifecycle boundary; otherwise stays staged for next safe resume/restart
    // Note: 'activation' telemetry is emitted AFTER reboot/confirmBoot() succeeds so unconfirmed bundles are never counted as active.
    if (isSafeActivationBoundary()) {
      await OtaUpdater.activateStaged();
      return { activated: true, bundleVersion: manifest.bundleVersion };
    }

    window.dispatchEvent(new CustomEvent('raj:ota-staged', { detail: manifest }));
    return { staged: true, bundleVersion: manifest.bundleVersion };
  } catch (err) {
    if (fetchedManifest) {
      await sendOtaTelemetry({
        target: APP_TARGET,
        event: 'failure',
        bundleVersion: fetchedManifest.bundleVersion,
        nativeVersionCode,
        reason: err?.message || 'OTA download/stage failed',
      });
    }
    return { error: err?.message || 'OTA check failed' };
  } finally {
    _inFlight = false;
  }
};

export const initOtaLifecycleListeners = () => {
  if (!isNativePlatform() || (APP_TARGET !== 'customer' && APP_TARGET !== 'provider')) {
    return () => {};
  }

  checkAndProcessOtaUpdate('startup');

  const stateListener = CapApp.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      checkAndProcessOtaUpdate('resume');
    }
  });

  const onOnline = () => {
    checkAndProcessOtaUpdate('online');
  };
  const onAppUpdateReceived = () => {
    checkAndProcessOtaUpdate('push_or_socket');
  };
  window.addEventListener('online', onOnline);
  window.addEventListener('appUpdateReceived', onAppUpdateReceived);

  return () => {
    stateListener.then((h) => h.remove()).catch(() => {});
    window.removeEventListener('online', onOnline);
    window.removeEventListener('appUpdateReceived', onAppUpdateReceived);
  };
};
