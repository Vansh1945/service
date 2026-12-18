import React, { useEffect, useState, useCallback } from 'react';
import { App as CapApp } from '@capacitor/app';
import { useLocation } from 'react-router-dom';
import { Download, RefreshCw, ShieldAlert, X, ExternalLink } from 'lucide-react';
import { APP_TARGET, isNativePlatform } from '../config/appTarget';
import { useAuth } from '../context/auth';
import { resolveBrandingForTarget } from '../utils/remoteConfigCache';
import { trackAnalyticsEvent } from '../services/appAnalyticsTracker';
import { OtaUpdater } from '../services/otaUpdateService';

const DISMISSED_VERSION_KEY = 'raj_dismissed_update_version';
const DISMISSED_OTA_KEY = 'raj_dismissed_ota_version';

const isCriticalPaymentActive = (pathname = '') => {
  const lower = pathname.toLowerCase();
  if (lower.includes('checkout') || lower.includes('payment') || lower.includes('razorpay')) {
    return true;
  }
  if (typeof document !== 'undefined' && document.querySelector('.razorpay-container, iframe[src*="razorpay"]')) {
    return true;
  }
  return false;
};

/**
 * Reusable Android App Update Notification Component.
 * Reads installed native versionCode via Capacitor App plugin and compares numerically
 * against published Customer / Provider release metadata.
 */
const AppUpdatePrompt = () => {
  const { remoteConfig, refreshRemoteConfig, isAuthenticated } = useAuth();
  const location = useLocation();
  const [installedInfo, setInstalledInfo] = useState(null);
  const [stagedOta, setStagedOta] = useState(null);
  const [dismissedOtaVersion, setDismissedOtaVersion] = useState(() => {
    try {
      return Number(sessionStorage.getItem(DISMISSED_OTA_KEY) || 0);
    } catch {
      return 0;
    }
  });
  const [dismissedVersion, setDismissedVersion] = useState(() => {
    try {
      return Number(sessionStorage.getItem(DISMISSED_VERSION_KEY) || 0);
    } catch {
      return 0;
    }
  });

  const isTargetNativeApp = isNativePlatform() && (APP_TARGET === 'customer' || APP_TARGET === 'provider');

  const readInstalledVersion = useCallback(async () => {
    if (!isTargetNativeApp) return;
    try {
      const info = await CapApp.getInfo();
      const versionCode = parseInt(String(info.build || '1'), 10);
      setInstalledInfo({
        appId: info.id,
        versionName: info.version || '1.0.0',
        versionCode: Number.isNaN(versionCode) ? 1 : versionCode,
      });
    } catch {
      // Ignore if plugin unavailable
    }
  }, [isTargetNativeApp]);

  useEffect(() => {
    if (!isTargetNativeApp) return;
    readInstalledVersion();
    if (isAuthenticated) {
      refreshRemoteConfig?.(APP_TARGET);
    }

    const stateHandle = CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        readInstalledVersion();
        refreshRemoteConfig?.(APP_TARGET);
      }
    });

    const onOtaStaged = (e) => {
      const detail = e?.detail;
      if (detail?.bundleVersion) {
        setStagedOta(detail);
      }
    };
    const onOnline = () => {
      readInstalledVersion();
      refreshRemoteConfig?.(APP_TARGET);
    };
    const onAppUpdateEvent = () => {
      readInstalledVersion();
      refreshRemoteConfig?.(APP_TARGET);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('appUpdateReceived', onAppUpdateEvent);
    window.addEventListener('raj:ota-staged', onOtaStaged);

    return () => {
      stateHandle.then((h) => h.remove()).catch(() => {});
      window.removeEventListener('online', onOnline);
      window.removeEventListener('appUpdateReceived', onAppUpdateEvent);
      window.removeEventListener('raj:ota-staged', onOtaStaged);
    };
  }, [isTargetNativeApp, isAuthenticated, readInstalledVersion, refreshRemoteConfig]);

  const release = remoteConfig?.appReleases?.[APP_TARGET];
  const installedCode = Number(installedInfo?.versionCode || 1);
  const latestCode = Number(release?.latestVersionCode || 1);
  const minSupportedCode = Number(release?.minSupportedVersionCode || 1);
  const hasDownloadLink = Boolean((release?.apkUrl && release?.storageAvailable !== false) || release?.playStoreUrl);
  const isMandatory = Boolean(release && (installedCode < minSupportedCode || (release.updateType === 'mandatory' && installedCode < latestCode)));
  const isOptional = Boolean(release && !isMandatory && installedCode < latestCode);
  const shouldShowBanner = Boolean(
    isTargetNativeApp &&
      installedInfo &&
      release &&
      hasDownloadLink &&
      !isCriticalPaymentActive(location.pathname) &&
      (isMandatory || (isOptional && dismissedVersion < latestCode))
  );

  useEffect(() => {
    if (!shouldShowBanner) return;
    const sessionDay = new Date().toISOString().slice(0, 10);
    trackAnalyticsEvent('update_detected', {
      versionCode: latestCode,
      idempotencyKey: `upd_det_${APP_TARGET}_${latestCode}_${sessionDay}`,
    });
    trackAnalyticsEvent('update_banner_displayed', {
      versionCode: latestCode,
      idempotencyKey: `upd_ban_${APP_TARGET}_${latestCode}_${sessionDay}`,
    });
  }, [shouldShowBanner, latestCode]);

  const showOtaPrompt = Boolean(
    isTargetNativeApp &&
      !shouldShowBanner &&
      stagedOta &&
      Number(stagedOta.bundleVersion || 0) > dismissedOtaVersion &&
      !isCriticalPaymentActive(location.pathname)
  );

  if (!shouldShowBanner && !showOtaPrompt) {
    return null;
  }

  if (showOtaPrompt) {
    const otaBrand = resolveBrandingForTarget(remoteConfig, APP_TARGET);
    const otaVer = Number(stagedOta.bundleVersion);
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Live Update Ready"
        className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
      >
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-2xl space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              {otaBrand.logo || otaBrand.icon ? (
                <img
                  src={otaBrand.logo || otaBrand.icon}
                  alt={otaBrand.appName}
                  className="w-10 h-10 rounded-xl border border-border bg-white object-contain p-1 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-primary/10 text-primary shrink-0">
                  <RefreshCw className="w-5 h-5" />
                </div>
              )}
              <div>
                <h3 className="text-base font-bold text-neutral-900 font-poppins">
                  App Update Ready (v{otaVer})
                </h3>
                <p className="text-xs text-text-muted">
                  A verified update has been downloaded and is ready to apply.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDismissedOtaVersion(otaVer);
                try { sessionStorage.setItem(DISMISSED_OTA_KEY, String(otaVer)); } catch {}
              }}
              aria-label="Close"
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {stagedOta.releaseNotes && (
            <div className="rounded-xl bg-neutral-50 border border-border p-3 text-xs text-neutral-700 whitespace-pre-line max-h-28 overflow-y-auto">
              {stagedOta.releaseNotes}
            </div>
          )}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setDismissedOtaVersion(otaVer);
                try { sessionStorage.setItem(DISMISSED_OTA_KEY, String(otaVer)); } catch {}
              }}
              className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              Later
            </button>
            <button
              type="button"
              onClick={() => OtaUpdater.activateStaged().catch(() => {})}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover shadow-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Restart &amp; Apply
            </button>
          </div>
        </div>
      </div>
    );
  }

  const resolvedBrand = resolveBrandingForTarget(remoteConfig, APP_TARGET);
  const formattedSize = release.apkSize ? `${(Number(release.apkSize) / (1024 * 1024)).toFixed(2)} MB` : '';

  const downloadUrl = release.playStoreUrl || (
    release.apkUrl?.startsWith('http')
      ? release.apkUrl
      : `${(import.meta.env.VITE_BACKEND_URL || window.location.origin).replace(/\/api\/?$/, '')}${release.apkUrl}`
  );

  const handleDismiss = () => {
    if (isMandatory) return;
    trackAnalyticsEvent('update_postponed', { versionCode: latestCode });
    setDismissedVersion(latestCode);
    try {
      sessionStorage.setItem(DISMISSED_VERSION_KEY, String(latestCode));
    } catch {
      // Ignore storage error
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isMandatory ? 'Required App Update' : 'App Update Available'}
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {resolvedBrand.logo || resolvedBrand.icon ? (
              <img
                src={resolvedBrand.logo || resolvedBrand.icon}
                alt={resolvedBrand.appName}
                className="w-11 h-11 rounded-xl border border-border bg-white object-contain p-1 shrink-0"
              />
            ) : (
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${isMandatory ? 'bg-danger-light text-danger' : 'bg-primary/10 text-primary'}`}>
                {isMandatory ? <ShieldAlert className="w-6 h-6" /> : <RefreshCw className="w-6 h-6" />}
              </div>
            )}
            <div>
              <h3 className="text-lg font-bold text-neutral-900 font-poppins">
                {isMandatory ? 'Update Required' : 'New Update Available'}
              </h3>
              <p className="text-xs text-text-muted">
                Installed: v{installedInfo.versionName} (Build {installedCode}) → Latest: v{release.latestVersionName} (Build {latestCode}){formattedSize ? ` • ${formattedSize}` : ''}
              </p>
            </div>
          </div>
          {!isMandatory && (
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close"
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {isMandatory && (
          <div className="rounded-xl bg-danger-light/60 border border-danger/20 px-3.5 py-2.5 text-xs text-danger font-medium">
            Your current version (Build {installedCode}) is no longer supported (minimum required: Build {minSupportedCode}). Please update to continue.
          </div>
        )}

        {release.releaseNotes && (
          <div className="rounded-xl bg-neutral-50 border border-border p-3 text-xs text-neutral-700 whitespace-pre-line max-h-36 overflow-y-auto">
            <div className="font-semibold text-neutral-900 mb-1">What&apos;s New:</div>
            {release.releaseNotes}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          {!isMandatory && (
            <button
              type="button"
              onClick={handleDismiss}
              className="px-4 py-2.5 rounded-xl border border-border text-sm font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              Later
            </button>
          )}
          <a
            href={downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              trackAnalyticsEvent('update_now_clicked', { versionCode: latestCode });
              trackAnalyticsEvent('apk_download_started', { versionCode: latestCode });
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary-hover shadow-sm"
          >
            {release.playStoreUrl ? <ExternalLink className="w-4 h-4" /> : <Download className="w-4 h-4" />}
            Update Now
          </a>
        </div>
      </div>
    </div>
  );
};

export default AppUpdatePrompt;
