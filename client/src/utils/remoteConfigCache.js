/**
 * Centralized Remote Configuration Cache & Target Resolver
 * Stores only non-sensitive public branding, theme, maintenance, feature flags, and release metadata
 * so offline/network-unavailable launches preserve working branding.
 */
import { APP_TARGET } from '../config/appTarget';

const REMOTE_CONFIG_STORAGE_KEY = 'raj_public_remote_config_v1';
let _memoryRemoteConfig = null;

export const readCachedRemoteConfig = () => {
  if (_memoryRemoteConfig) return _memoryRemoteConfig;
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(REMOTE_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      _memoryRemoteConfig = parsed;
      return parsed;
    }
  } catch {
    // Ignore corrupted storage
  }
  return null;
};

export const writeCachedRemoteConfig = (config) => {
  if (!config || typeof config !== 'object') return;
  _memoryRemoteConfig = config;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(REMOTE_CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore quota errors
    }
  }
};

/**
 * Append ?v=<configVersion> to image URLs so cached logos update immediately when a new version is published.
 */
export const withVersionCacheBust = (url, configVersion) => {
  if (!url || typeof url !== 'string') return '';
  if (!configVersion || url.startsWith('data:') || url.startsWith('blob:')) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}cv=${encodeURIComponent(configVersion)}`;
};

/**
 * Resolve branding for the active target ('web' | 'customer' | 'provider')
 * with common defaults + target-specific overrides + light/dark logo selection.
 */
export const resolveBrandingForTarget = (remoteConfig, target = APP_TARGET, isDark = false) => {
  const cfg = remoteConfig || {};
  const brandingKey = `${target}Branding`;
  const targetBranding = cfg[brandingKey] || {};
  const v = cfg.configVersion || 1;

  // 3-tier resolution: 1) target override -> 2) global master asset -> 3) bundled fallback
  const companyName = cfg.companyName || 'Raj Electrical Services';
  const defaultAppName =
    target === 'provider'
      ? `${companyName} Partner`
      : target === 'admin'
        ? `${companyName} Admin`
        : companyName;
  const resolvedAppName = targetBranding.appName || defaultAppName;
  const deriveShortName = (full) => {
    if (target === 'provider') return 'Raj Partner';
    if (target === 'admin') return 'Raj Admin';
    const words = String(full || '').trim().split(/\s+/);
    if (words.length >= 2 && `${words[0]} ${words[1]}`.length <= 14) {
      return `${words[0]} ${words[1]}`;
    }
    return String(full || 'Raj Services').slice(0, 12);
  };

  const masterLogo = cfg.logo || '/icon-192.png';
  const masterIcon = cfg.derivedIcons?.icon512 || cfg.appIcon || cfg.logo || '/icon-192.png';
  const masterFavicon = cfg.derivedIcons?.favicon || cfg.favicon || cfg.appIcon || cfg.logo || '/favicon.ico';

  const baseLogo = targetBranding.logo || masterLogo;
  const lightLogo = targetBranding.lightLogo || baseLogo;
  const darkLogo = targetBranding.darkLogo || lightLogo;
  const activeModeLogo = isDark ? darkLogo : lightLogo;

  return {
    target,
    configVersion: v,
    appName: resolvedAppName,
    shortName: targetBranding.shortName || deriveShortName(resolvedAppName),
    tagline: targetBranding.tagline || cfg.tagline || '',
    logo: withVersionCacheBust(activeModeLogo, v),
    headerLogo: withVersionCacheBust(targetBranding.headerLogo || activeModeLogo, v),
    authLogo: withVersionCacheBust(targetBranding.authLogo || activeModeLogo, v),
    lightLogo: withVersionCacheBust(lightLogo, v),
    darkLogo: withVersionCacheBust(darkLogo, v),
    loadingLogo: withVersionCacheBust(targetBranding.loadingLogo || targetBranding.splashScreen || activeModeLogo, v),
    icon: withVersionCacheBust(targetBranding.icon || masterIcon, v),
    favicon: withVersionCacheBust(targetBranding.favicon || masterFavicon, v),
    browserTitle: targetBranding.browserTitle || targetBranding.appName || cfg.companyName || 'Raj Electrical Services',
    description: targetBranding.description || cfg.tagline || '',
    supportPhone: targetBranding.supportPhone || cfg.supportPhone || cfg.phone || '',
    supportEmail: targetBranding.supportEmail || cfg.supportEmail || cfg.email || '',
    whatsappNumber: targetBranding.whatsappNumber || cfg.whatsappNumber || '',
    address: targetBranding.address || cfg.address || '',
    announcement: targetBranding.announcement || (cfg.announcement?.enabled ? cfg.announcement.message : ''),
  };
};
