const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const VALID_TARGETS = ['web', 'customer', 'provider'];

const ALLOWED_APP_IDS = {
  customer: 'com.rajelectrical.customer',
  provider: 'com.rajelectrical.provider',
};

const HEX_COLOR_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

const THEME_TOKEN_KEYS = [
  'primary',
  'primaryDark',
  'primaryHover',
  'primaryForeground',
  'secondary',
  'secondaryForeground',
  'accent',
  'accentDark',
  'accentForeground',
  'background',
  'surface',
  'surfaceMuted',
  'card',
  'text',
  'textSecondary',
  'textMuted',
  'mutedText',
  'border',
  'borderStrong',
  'input',
  'focusRing',
  'hover',
  'active',
  'selected',
  'sidebarBackground',
  'sidebarForeground',
  'navbarBackground',
  'success',
  'warning',
  'error',
  'info',
];

const THEME_TARGETS = ['admin', 'web', 'customer', 'provider'];
const MAINTENANCE_TARGETS = ['web', 'customerWeb', 'providerWeb', 'customer', 'provider'];

const DEFAULT_PUBLIC_CONFIG = {
  configVersion: 1,
  updatedAt: null,
  companyName: 'Raj Electrical Services',
  tagline: 'Certified Electricians at Your Doorstep',
  logo: '',
  favicon: '',
  phone: '',
  whatsappNumber: '',
  email: '',
  address: '',
  defaultCurrency: 'INR',
  timezone: 'Asia/Kolkata',
  timeFormat: '12h',
  socialLinks: {
    facebook: '',
    instagram: '',
    twitter: '',
    linkedin: '',
    youtube: '',
  },
  announcement: {
    enabled: false,
    title: '',
    message: '',
    link: '',
  },
  policies: {
    privacyPolicy: '',
    termsAndConditions: '',
    refundAndCancellationPolicy: '',
  },
  featureFlags: {
    walletEnabled: true,
    referralDisplay: true,
    subscriptionAvailable: true,
    promotionalBanners: true,
    serviceVisibility: true,
    marketingFeatures: true,
  },
  maintenanceMode: {
    web: { enabled: false, message: 'Website is under maintenance. Please try again later.', scheduledStart: null, expectedEnd: null },
    customer: { enabled: false, message: 'System is under maintenance. Please try again later.', scheduledStart: null, expectedEnd: null },
    provider: { enabled: false, message: 'System is under maintenance. Please try again later.', scheduledStart: null, expectedEnd: null },
    globalMessage: 'System is under maintenance. Please try again later.',
    supportContact: { phone: '', email: '', whatsapp: '' },
  },
  themeSettings: {
    light: {},
    dark: {},
  },
  appReleases: {
    customer: {
      appId: 'com.rajelectrical.customer',
      latestVersionName: '1.0.0',
      latestVersionCode: 1,
      minSupportedVersionCode: 1,
      releaseDate: null,
      releaseNotes: '',
      apkUrl: '',
      playStoreUrl: '',
      apkSize: 0,
      sha256: '',
      signingCertFingerprint: '',
      updateType: 'optional',
    },
    provider: {
      appId: 'com.rajelectrical.provider',
      latestVersionName: '1.0.0',
      latestVersionCode: 1,
      minSupportedVersionCode: 1,
      releaseDate: null,
      releaseNotes: '',
      apkUrl: '',
      playStoreUrl: '',
      apkSize: 0,
      sha256: '',
      signingCertFingerprint: '',
      updateType: 'optional',
    },
  },
};

const normalizeHexColor = (val) => {
  if (!val || typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (!HEX_COLOR_RE.test(trimmed)) return null;
  if (trimmed.length === 4) {
    return (
      '#' +
      trimmed[1] + trimmed[1] +
      trimmed[2] + trimmed[2] +
      trimmed[3] + trimmed[3]
    ).toUpperCase();
  }
  return trimmed.toUpperCase();
};

const hexToRgb = (hex) => {
  const norm = normalizeHexColor(hex);
  if (!norm) return null;
  const num = parseInt(norm.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
};

const relativeLuminance = ({ r, g, b }) => {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
};

const getContrastRatio = (hexA, hexB) => {
  const rgbA = hexToRgb(hexA);
  const rgbB = hexToRgb(hexB);
  if (!rgbA || !rgbB) return null;
  const lumA = relativeLuminance(rgbA);
  const lumB = relativeLuminance(rgbB);
  const brightest = Math.max(lumA, lumB);
  const darkest = Math.min(lumA, lumB);
  return Number(((brightest + 0.05) / (darkest + 0.05)).toFixed(2));
};

const validateThemeModeObj = (modeObj = {}, mode = 'light', label = 'global') => {
  const cleanedMode = {};
  for (const key of THEME_TOKEN_KEYS) {
    if (modeObj[key] === undefined) continue;
    const raw = String(modeObj[key] || '').trim();
    if (!raw) {
      cleanedMode[key] = '';
      continue;
    }
    const norm = normalizeHexColor(raw);
    if (!norm) {
      return {
        valid: false,
        error: `Invalid hex color for ${label}.${mode}.${key}: "${raw}". Expected #RGB or #RRGGBB.`,
      };
    }
    cleanedMode[key] = norm;
  }

  const primary = cleanedMode.primary;
  const primaryFg = cleanedMode.primaryForeground || '#FFFFFF';
  if (primary) {
    const primaryFgRatio = getContrastRatio(primary, primaryFg);
    if (primaryFgRatio !== null && primaryFgRatio < 3.0) {
      return {
        valid: false,
        error: `Accessibility contrast too low in ${label}.${mode} between primary (${primary}) and primaryForeground (${primaryFg}): ${primaryFgRatio}:1 (minimum 3.0:1).`,
      };
    }
  }
  return { valid: true, cleanedMode };
};

const validateThemePayload = (themeSettings = {}) => {
  const cleaned = { light: {}, dark: {}, targetOverrides: {} };
  const warnings = [];

  for (const mode of ['light', 'dark']) {
    const res = validateThemeModeObj(themeSettings[mode] || {}, mode, 'global');
    if (!res.valid) return res;
    cleaned[mode] = res.cleanedMode;

    const bg = cleaned[mode].background || (mode === 'light' ? '#FFFFFF' : '#0F172A');
    const secondary = cleaned[mode].text || cleaned[mode].secondary || (mode === 'light' ? '#374151' : '#E5E7EB');
    const textBgRatio = getContrastRatio(secondary, bg);
    if (textBgRatio !== null && textBgRatio < 3.0) {
      warnings.push(`Low contrast in ${mode} mode between text (${secondary}) and background (${bg}): ${textBgRatio}:1.`);
    }
  }

  if (themeSettings.targetOverrides && typeof themeSettings.targetOverrides === 'object') {
    for (const t of THEME_TARGETS) {
      const tObj = themeSettings.targetOverrides[t];
      if (!tObj || typeof tObj !== 'object') continue;
      cleaned.targetOverrides[t] = { light: {}, dark: {} };
      for (const mode of ['light', 'dark']) {
        const res = validateThemeModeObj(tObj[mode] || {}, mode, t);
        if (!res.valid) return res;
        cleaned.targetOverrides[t][mode] = res.cleanedMode;
      }
    }
  }

  return { valid: true, themeSettings: cleaned, warnings };
};

const validateMaintenanceSchedule = (maintenanceMode = {}) => {
  for (const t of MAINTENANCE_TARGETS) {
    const item = maintenanceMode[t];
    if (!item || typeof item !== 'object') continue;
    if (item.scheduledStart && item.expectedEnd) {
      const start = new Date(item.scheduledStart).getTime();
      const end = new Date(item.expectedEnd).getTime();
      if (!Number.isNaN(start) && !Number.isNaN(end) && end <= start) {
        return {
          valid: false,
          error: `Maintenance schedule for "${t}": Expected end time must be after scheduled start time.`,
        };
      }
    }
  }
  return { valid: true };
};

/**
 * Authoritative server-time evaluation of whether a target is currently under maintenance.
 */
const isTargetInMaintenance = (maintenanceMode = {}, target = 'web', nowMs = Date.now()) => {
  const m = maintenanceMode?.[target];
  if (!m || !m.enabled) return false;
  if (m.scheduledStart) {
    const startMs = new Date(m.scheduledStart).getTime();
    if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  }
  if (m.autoExpire !== false && m.expectedEnd) {
    const endMs = new Date(m.expectedEnd).getTime();
    if (!Number.isNaN(endMs) && nowMs >= endMs) return false;
  }
  return true;
};

const isSafeUrl = (value) => {
  if (!value || typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || (process.env.NODE_ENV !== 'production' && parsed.protocol === 'http:');
  } catch {
    return false;
  }
};

/**
 * Resolve merged branding for a target ('web' | 'customer' | 'provider')
 * combining common defaults with target-specific overrides.
 */
const resolveTargetBranding = (doc, target = 'web') => {
  const safeTarget = VALID_TARGETS.includes(target) ? target : 'web';
  const brandingKey = `${safeTarget}Branding`;
  const targetObj = doc?.[brandingKey] || {};

  return {
    target: safeTarget,
    appName: targetObj.appName || doc?.companyName || DEFAULT_PUBLIC_CONFIG.companyName,
    shortName: targetObj.shortName || doc?.companyName || 'Raj Services',
    tagline: targetObj.tagline || doc?.tagline || DEFAULT_PUBLIC_CONFIG.tagline,
    logo: targetObj.logo || doc?.logo || '',
    headerLogo: targetObj.headerLogo || targetObj.logo || doc?.logo || '',
    authLogo: targetObj.authLogo || targetObj.logo || doc?.logo || '',
    lightLogo: targetObj.lightLogo || targetObj.logo || doc?.logo || '',
    darkLogo: targetObj.darkLogo || targetObj.lightLogo || targetObj.logo || doc?.logo || '',
    loadingLogo: targetObj.loadingLogo || targetObj.splashScreen || targetObj.icon || targetObj.logo || doc?.logo || '',
    icon: targetObj.icon || doc?.derivedIcons?.icon512 || doc?.appIcon || doc?.logo || '',
    appIcon: doc?.appIcon || targetObj.icon || doc?.logo || '',
    splashScreen: targetObj.splashScreen || '',
    favicon: targetObj.favicon || doc?.derivedIcons?.favicon || doc?.favicon || doc?.appIcon || doc?.logo || '',
    browserTitle: targetObj.browserTitle || targetObj.appName || doc?.companyName || DEFAULT_PUBLIC_CONFIG.companyName,
    description: targetObj.description || doc?.tagline || '',
    supportPhone: targetObj.supportPhone || doc?.supportPhone || doc?.phone || '',
    supportEmail: targetObj.supportEmail || doc?.supportEmail || doc?.email || '',
    whatsappNumber: targetObj.whatsappNumber || doc?.whatsappNumber || '',
    address: targetObj.address || doc?.address || '',
    announcement: targetObj.announcement || doc?.announcement?.message || '',
  };
};

/**
 * Strip sensitive/internal fields and return ONLY approved non-sensitive public config.
 * Never exposes securitySettings, emailTemplates, commissionSettings, payoutSettings,
 * refundSettings, referralSettings internal secrets, audit logs, or snapshots.
 */
const buildPublicConfig = (doc, target = 'web') => {
  if (!doc) {
    return {
      ...DEFAULT_PUBLIC_CONFIG,
      resolvedBranding: resolveTargetBranding(DEFAULT_PUBLIC_CONFIG, target),
    };
  }

  const safeTarget = VALID_TARGETS.includes(target) ? target : 'web';

  const sanitizeRelease = (rel, appTarget) => {
    const r = rel || {};
    const publishedHistory = Array.isArray(r.history)
      ? r.history.filter((item) => item.status === 'published' && item.verified !== false)
      : [];
    const latestPublished = publishedHistory.sort((a, b) => (b.versionCode || 0) - (a.versionCode || 0))[0] || null;
    const resolvedApkUrl = latestPublished?.apkUrl || r.apkUrl || '';
    const resolvedStorageAvailable =
      latestPublished ? latestPublished.storageAvailable !== false : r.storageAvailable !== false;

    return {
      appId: ALLOWED_APP_IDS[appTarget],
      hasPublishedRelease: Boolean((latestPublished || resolvedApkUrl.trim()) && resolvedStorageAvailable),
      storageAvailable: resolvedStorageAvailable,
      storageProvider: latestPublished?.storageProvider || r.storageProvider || '',
      lastStorageVerifiedAt: latestPublished?.lastStorageVerifiedAt || r.lastStorageVerifiedAt || null,
      storageError: latestPublished?.storageError || r.storageError || '',
      appLabel: latestPublished?.appLabel || r.appLabel || '',
      latestVersionName: latestPublished?.versionName || r.latestVersionName || '',
      latestVersionCode: Number(latestPublished?.versionCode || r.latestVersionCode || 0),
      minSupportedVersionCode: Number(r.minSupportedVersionCode || 1),
      minSdkVersion: Number(latestPublished?.minSdkVersion || r.minSdkVersion || 24),
      targetSdkVersion: Number(latestPublished?.targetSdkVersion || r.targetSdkVersion || 35),
      releaseDate: latestPublished?.releaseDate || r.releaseDate || null,
      releaseNotes: latestPublished?.releaseNotes || r.releaseNotes || '',
      apkUrl: resolvedApkUrl,
      downloadEndpoint: resolvedApkUrl && resolvedStorageAvailable ? `/api/system-setting/releases/download/${appTarget}` : '',
      playStoreUrl: latestPublished?.playStoreUrl || r.playStoreUrl || '',
      apkSize: Number(latestPublished?.apkSize || r.apkSize || 0),
      sha256: latestPublished?.sha256 || r.sha256 || '',
      signingCertFingerprint: latestPublished?.signingCertFingerprint || r.signingCertFingerprint || '',
      updateType: latestPublished?.releaseType || r.updateType || 'optional',
      verified: latestPublished ? latestPublished.verified !== false : Boolean(resolvedApkUrl.trim()),
    };
  };

  return {
    configVersion: Number(doc.remoteConfigVersion || 1),
    updatedAt: doc.metadata?.updatedAt || doc.updatedAt || null,
    companyName: doc.companyName || DEFAULT_PUBLIC_CONFIG.companyName,
    tagline: doc.tagline || DEFAULT_PUBLIC_CONFIG.tagline,
    logo: doc.logo || '',
    appIcon: doc.appIcon || doc.favicon || doc.logo || '',
    favicon: doc.derivedIcons?.favicon || doc.favicon || doc.appIcon || '',
    derivedIcons: doc.derivedIcons || {},
    phone: doc.phone || '',
    supportPhone: doc.supportPhone || doc.phone || '',
    whatsappNumber: doc.whatsappNumber || '',
    email: doc.email || '',
    supportEmail: doc.supportEmail || doc.email || '',
    address: doc.address || '',
    defaultCurrency: doc.defaultCurrency || 'INR',
    timezone: doc.timezone || 'Asia/Kolkata',
    timeFormat: doc.timeFormat || '12h',
    socialLinks: doc.socialLinks || DEFAULT_PUBLIC_CONFIG.socialLinks,
    announcement: doc.announcement || DEFAULT_PUBLIC_CONFIG.announcement,
    policies: doc.policies || DEFAULT_PUBLIC_CONFIG.policies,
    featureFlags: {
      walletEnabled: doc.featureFlags?.walletEnabled ?? true,
      referralDisplay: doc.featureFlags?.referralDisplay ?? true,
      subscriptionAvailable: doc.featureFlags?.subscriptionAvailable ?? true,
      promotionalBanners: doc.featureFlags?.promotionalBanners ?? true,
      serviceVisibility: doc.featureFlags?.serviceVisibility ?? true,
      marketingFeatures: doc.featureFlags?.marketingFeatures ?? true,
    },
    maintenanceMode: {
      web: doc.maintenanceMode?.web || DEFAULT_PUBLIC_CONFIG.maintenanceMode.web,
      customerWeb: doc.maintenanceMode?.customerWeb || { enabled: false, message: 'Customer portal is under maintenance. Please try again later.' },
      providerWeb: doc.maintenanceMode?.providerWeb || { enabled: false, message: 'Provider portal is under maintenance. Please try again later.' },
      customer: doc.maintenanceMode?.customer || DEFAULT_PUBLIC_CONFIG.maintenanceMode.customer,
      provider: doc.maintenanceMode?.provider || DEFAULT_PUBLIC_CONFIG.maintenanceMode.provider,
      globalMessage: doc.maintenanceMode?.globalMessage || DEFAULT_PUBLIC_CONFIG.maintenanceMode.globalMessage,
      supportContact: {
        phone: doc.supportPhone || doc.phone || '',
        email: doc.supportEmail || doc.email || '',
        whatsapp: doc.whatsappNumber || '',
      },
    },
    maintenanceSchedules: (Array.isArray(doc.maintenanceSchedules) ? doc.maintenanceSchedules : [])
      .filter((s) => ['scheduled', 'active'].includes(s.status))
      .map((s) => ({
        scheduleId: s.scheduleId,
        targets: s.targets || [],
        mode: s.mode,
        status: s.status,
        message: s.message,
        scheduledStart: s.scheduledStart,
        expectedEnd: s.expectedEnd,
      })),
    serverTime: new Date().toISOString(),
    themeSettings: {
      light: doc.themeSettings?.light || {},
      dark: doc.themeSettings?.dark || {},
      targetOverrides: doc.themeSettings?.targetOverrides || {},
    },
    seoSettings: doc.seoSettings || {},
    webBranding: doc.webBranding || {},
    customerBranding: doc.customerBranding || {},
    providerBranding: doc.providerBranding || {},
    appVersions: doc.appVersions || { customer: 1, provider: 1, admin: 1, web: 1 },
    lastPublished: doc.lastPublished || {},
    appReleases: {
      customer: sanitizeRelease(doc.appReleases?.customer, 'customer'),
      provider: sanitizeRelease(doc.appReleases?.provider, 'provider'),
    },
    // Non-sensitive public booking constraints needed by booking UI
    bookingSettings: doc.bookingSettings
      ? {
          allowCOD: doc.bookingSettings.allowCOD ?? true,
          bookingMode: doc.bookingSettings.bookingMode || 'hybrid',
          instantBooking: doc.bookingSettings.instantBooking ?? true,
          emergencyAssignment: doc.bookingSettings.emergencyAssignment ?? true,
          startTime: doc.bookingSettings.startTime || '09:00',
          endTime: doc.bookingSettings.endTime || '21:00',
          slotInterval: doc.bookingSettings.slotInterval || 30,
          maxBookingDays: doc.bookingSettings.maxBookingDays || 3,
          trackingEnabled: doc.bookingSettings.trackingEnabled ?? true,
        }
      : undefined,
    resolvedBranding: resolveTargetBranding(doc, safeTarget),
  };
};

const REDACTED_KEYS = ['password', 'secret', 'token', 'key', 'credential', 'private'];

const sanitizeAuditValue = (val) => {
  if (val === null || val === undefined) return val;
  if (typeof val === 'string') {
    return val.length > 500 ? `${val.slice(0, 500)}...` : val;
  }
  if (typeof val === 'object') {
    try {
      const clone = JSON.parse(JSON.stringify(val));
      const scrub = (obj) => {
        if (!obj || typeof obj !== 'object') return;
        for (const k of Object.keys(obj)) {
          if (REDACTED_KEYS.some((rk) => k.toLowerCase().includes(rk))) {
            obj[k] = '[REDACTED]';
          } else if (typeof obj[k] === 'object') {
            scrub(obj[k]);
          }
        }
      };
      scrub(clone);
      return clone;
    } catch {
      return '[Object]';
    }
  }
  return val;
};

const SETTING_DESCRIPTIONS = {
  masterAssets: 'Updated Master Brand Assets (Logo / App Icon)',
  webBranding: 'Updated Website Display Branding',
  customerBranding: 'Updated Customer App Branding',
  providerBranding: 'Updated Provider App Branding',
  themeSettings: 'Updated Appearance Theme Colors',
  seoSettings: 'Updated Social Sharing & SEO Metadata',
  maintenanceMode: 'Updated Independent Maintenance Settings',
  nativeBrandingPrep: 'Updated Native APK Build Preparation',
  'themeSettings.reset': 'Reset Appearance Theme to Defaults',
  'webBranding.reset': 'Reset Website Branding to Global Defaults',
  'customerBranding.reset': 'Reset Customer App Branding to Global Defaults',
  'providerBranding.reset': 'Reset Provider App Branding to Global Defaults',
  'config.rollback': 'Restored Configuration Snapshot',
};

const formatSettingDescription = (changedSetting = '') => {
  if (SETTING_DESCRIPTIONS[changedSetting]) return SETTING_DESCRIPTIONS[changedSetting];
  if (changedSetting.startsWith('appReleases.')) return 'Updated Android APK Release';
  if (changedSetting.startsWith('otaUpdates.')) return 'Published / Rolled Back OTA Live Update';
  return changedSetting;
};

const ROLLBACK_DOMAIN_FIELDS = {
  Branding: ['logo', 'appIcon', 'favicon', 'derivedIcons', 'webBranding', 'customerBranding', 'providerBranding'],
  Appearance: ['themeSettings'],
  'Sharing & SEO': ['seoSettings'],
  Maintenance: ['maintenanceMode'],
};

const applyDomainRollback = (doc, snap, domains = 'all') => {
  const selectedDomains =
    domains === 'all' || !Array.isArray(domains) || domains.length === 0
      ? Object.keys(ROLLBACK_DOMAIN_FIELDS)
      : domains.filter((d) => ROLLBACK_DOMAIN_FIELDS[d]);

  const restoredFields = [];
  const changes = [];

  for (const domainName of selectedDomains) {
    for (const field of ROLLBACK_DOMAIN_FIELDS[domainName]) {
      if (snap[field] !== undefined) {
        const prevVal = doc[field]?.toObject ? doc[field].toObject() : doc[field];
        doc[field] = snap[field];
        doc.markModified(field);
        restoredFields.push(field);
        changes.push({
          settingKey: field,
          label: formatSettingDescription(field),
          domain: domainName,
          previousValue: sanitizeAuditValue(prevVal),
          newValue: sanitizeAuditValue(snap[field]),
        });
      }
    }
  }

  return { selectedDomains, restoredFields, changes };
};

const inferAuditDomain = (changedSetting = '') => {
  const s = String(changedSetting).toLowerCase();
  if (s.includes('theme')) return 'Appearance';
  if (s.includes('seo')) return 'Sharing & SEO';
  if (s.includes('release') || s.includes('ota') || s.includes('native')) return 'App Releases';
  if (s.includes('maintenance')) return 'Maintenance';
  if (s.includes('feature')) return 'System';
  return 'Branding';
};

const recordConfigAudit = (doc, { domain, changedSetting, description, previousValue, newValue, changes, target = 'all', admin }) => {
  doc.remoteConfigVersion = (doc.remoteConfigVersion || 1) + 1;
  doc.metadata = {
    updatedBy: admin?.email || admin?.name || 'Admin',
    updatedAt: new Date(),
  };

  if (!Array.isArray(doc.configAuditLogs)) {
    doc.configAuditLogs = [];
  }

  const resolvedDomain = domain || inferAuditDomain(changedSetting);
  const resolvedDesc = description || formatSettingDescription(changedSetting);

  doc.configAuditLogs.unshift({
    domain: resolvedDomain,
    changedSetting,
    description: resolvedDesc,
    previousValue: sanitizeAuditValue(previousValue),
    newValue: sanitizeAuditValue(newValue),
    changes: Array.isArray(changes)
      ? changes.map((c) => ({
          settingKey: c.settingKey,
          label: c.label || formatSettingDescription(c.settingKey),
          domain: c.domain || resolvedDomain,
          previousValue: sanitizeAuditValue(c.previousValue),
          newValue: sanitizeAuditValue(c.newValue),
        }))
      : [],
    target,
    adminId: admin?._id || null,
    adminEmail: admin?.email || 'Admin',
    timestamp: new Date(),
    configVersion: doc.remoteConfigVersion,
  });

  if (doc.configAuditLogs.length > 100) {
    doc.configAuditLogs = doc.configAuditLogs.slice(0, 100);
  }
};

const saveConfigSnapshot = (doc, admin, summary = 'Configuration snapshot') => {
  if (!Array.isArray(doc.configSnapshots)) {
    doc.configSnapshots = [];
  }

  const snapshot = {
    logo: doc.logo,
    appIcon: doc.appIcon,
    favicon: doc.favicon,
    derivedIcons: doc.derivedIcons?.toObject ? doc.derivedIcons.toObject() : doc.derivedIcons,
    webBranding: doc.webBranding?.toObject ? doc.webBranding.toObject() : doc.webBranding,
    customerBranding: doc.customerBranding?.toObject ? doc.customerBranding.toObject() : doc.customerBranding,
    providerBranding: doc.providerBranding?.toObject ? doc.providerBranding.toObject() : doc.providerBranding,
    themeSettings: doc.themeSettings?.toObject ? doc.themeSettings.toObject() : doc.themeSettings,
    seoSettings: doc.seoSettings?.toObject ? doc.seoSettings.toObject() : doc.seoSettings,
    maintenanceMode: doc.maintenanceMode?.toObject ? doc.maintenanceMode.toObject() : doc.maintenanceMode,
  };

  doc.configSnapshots.unshift({
    configVersion: doc.remoteConfigVersion || 1,
    timestamp: new Date(),
    adminEmail: admin?.email || 'Admin',
    summary,
    snapshot,
  });

  if (doc.configSnapshots.length > 15) {
    doc.configSnapshots = doc.configSnapshots.slice(0, 15);
  }
};

/**
 * Extract a single entry from a ZIP buffer using the Central Directory.
 * Works in pure Node.js without external dependencies or Android SDK tools.
 */
const extractZipEntry = (zipBuffer, targetEntryName) => {
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= minOffset; i -= 1) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return null;

  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const cdSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  let pos = cdOffset;
  const cdEnd = Math.min(zipBuffer.length, cdOffset + cdSize);

  while (pos + 46 <= cdEnd) {
    if (zipBuffer.readUInt32LE(pos) !== 0x02014b50) break;
    const compressionMethod = zipBuffer.readUInt16LE(pos + 10);
    const compressedSize = zipBuffer.readUInt32LE(pos + 20);
    const fileNameLen = zipBuffer.readUInt16LE(pos + 28);
    const extraLen = zipBuffer.readUInt16LE(pos + 30);
    const commentLen = zipBuffer.readUInt16LE(pos + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(pos + 42);
    const entryName = zipBuffer.toString('utf8', pos + 46, pos + 46 + fileNameLen);

    if (entryName === targetEntryName) {
      if (localHeaderOffset + 30 > zipBuffer.length || zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
        return null;
      }
      const lfhNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
      const lfhExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
      const compressedData = zipBuffer.subarray(dataStart, dataStart + compressedSize);
      if (compressionMethod === 0) return compressedData;
      if (compressionMethod === 8) return zlib.inflateRawSync(compressedData);
      return null;
    }

    pos += 46 + fileNameLen + extraLen + commentLen;
  }
  return null;
};

const readUtf8Length = (buf, offset) => {
  const first = buf[offset];
  if ((first & 0x80) !== 0) {
    const second = buf[offset + 1];
    return { length: ((first & 0x7f) << 8) | second, bytesRead: 2 };
  }
  return { length: first, bytesRead: 1 };
};

const readUtf16Length = (buf, offset) => {
  const first = buf.readUInt16LE(offset);
  if ((first & 0x8000) !== 0) {
    const second = buf.readUInt16LE(offset + 2);
    return { length: ((first & 0x7fff) << 16) | second, bytesRead: 4 };
  }
  return { length: first, bytesRead: 2 };
};

/**
 * Parse Android Binary XML (AXML) AndroidManifest.xml in pure Node.js
 * to extract packageId, versionCode, versionName, minSdkVersion, targetSdkVersion, and debuggable flag.
 */
const parseAndroidBinaryManifest = (xmlBuf) => {
  if (!xmlBuf || xmlBuf.length < 8) return null;
  const fileType = xmlBuf.readUInt16LE(0);
  if (fileType !== 0x0003) return null; // RES_XML_TYPE

  const fileHeaderSize = xmlBuf.readUInt16LE(2);
  let pos = fileHeaderSize;
  const strings = [];
  const result = {
    packageId: null,
    versionCode: null,
    versionName: null,
    minSdkVersion: null,
    targetSdkVersion: null,
    isDebuggable: false,
  };

  while (pos + 8 <= xmlBuf.length) {
    const chunkType = xmlBuf.readUInt16LE(pos);
    const chunkHeaderSize = xmlBuf.readUInt16LE(pos + 2);
    const chunkSize = xmlBuf.readUInt32LE(pos + 4);
    if (chunkSize < 8 || pos + chunkSize > xmlBuf.length) break;

    if (chunkType === 0x0001 && pos + 28 <= xmlBuf.length) {
      const stringCount = xmlBuf.readUInt32LE(pos + 8);
      const flags = xmlBuf.readUInt32LE(pos + 16);
      const stringsStart = xmlBuf.readUInt32LE(pos + 20);
      const isUtf8 = (flags & (1 << 8)) !== 0;
      const offsetsBase = pos + chunkHeaderSize;
      const dataBase = pos + stringsStart;

      for (let i = 0; i < stringCount; i += 1) {
        const strOffset = dataBase + xmlBuf.readUInt32LE(offsetsBase + i * 4);
        if (strOffset >= pos + chunkSize) {
          strings.push('');
          continue;
        }
        if (isUtf8) {
          const charLen = readUtf8Length(xmlBuf, strOffset);
          const byteLen = readUtf8Length(xmlBuf, strOffset + charLen.bytesRead);
          const textStart = strOffset + charLen.bytesRead + byteLen.bytesRead;
          strings.push(xmlBuf.toString('utf8', textStart, Math.min(xmlBuf.length, textStart + byteLen.length)));
        } else {
          const charLen = readUtf16Length(xmlBuf, strOffset);
          const textStart = strOffset + charLen.bytesRead;
          strings.push(xmlBuf.toString('utf16le', textStart, Math.min(xmlBuf.length, textStart + charLen.length * 2)));
        }
      }
    } else if (chunkType === 0x0102 && pos + 36 <= xmlBuf.length) {
      const elemNameIdx = xmlBuf.readUInt32LE(pos + 20);
      const elemName = elemNameIdx < strings.length ? strings[elemNameIdx] : '';
      const attrStart = xmlBuf.readUInt16LE(pos + 24);
      const attrSize = xmlBuf.readUInt16LE(pos + 26);
      const attrCount = xmlBuf.readUInt16LE(pos + 28);
      const attrsBase = pos + 16 + attrStart;

      for (let i = 0; i < attrCount; i += 1) {
        const aPos = attrsBase + i * attrSize;
        if (aPos + 20 > pos + chunkSize) break;
        const attrNameIdx = xmlBuf.readUInt32LE(aPos + 4);
        const attrName = attrNameIdx < strings.length ? strings[attrNameIdx] : '';
        const rawValueIdx = xmlBuf.readUInt32LE(aPos + 8);
        const dataType = xmlBuf.readUInt8(aPos + 15);
        const data = xmlBuf.readUInt32LE(aPos + 16);

        const strVal =
          dataType === 0x03 && data < strings.length
            ? strings[data]
            : rawValueIdx !== 0xffffffff && rawValueIdx < strings.length
              ? strings[rawValueIdx]
              : null;
        const intVal = dataType === 0x10 || dataType === 0x11 ? xmlBuf.readInt32LE(aPos + 16) : null;

        if (elemName === 'manifest') {
          if (attrName === 'package' && strVal) result.packageId = strVal;
          if (attrName === 'versionCode' && intVal !== null) result.versionCode = intVal;
          if (attrName === 'versionName' && strVal) result.versionName = strVal;
        } else if (elemName === 'uses-sdk') {
          if (attrName === 'minSdkVersion' && intVal !== null) result.minSdkVersion = intVal;
          if (attrName === 'targetSdkVersion' && intVal !== null) result.targetSdkVersion = intVal;
        } else if (elemName === 'application') {
          if (attrName === 'debuggable' && dataType === 0x12) {
            result.isDebuggable = data !== 0;
          }
        }
      }
    }

    pos += chunkSize;
  }

  return result;
};

/**
 * Inspect an uploaded APK file using magic bytes, SHA-256, and Android SDK tools (aapt2 / apksigner) if available.
 */
const verifyApkFile = (filePath, expectedTarget, expectedCertFingerprint = '') => {
  const expectedAppId = ALLOWED_APP_IDS[expectedTarget];
  if (!expectedAppId) {
    throw new Error(`Invalid APK target: ${expectedTarget}`);
  }
  if (!fs.existsSync(filePath)) {
    throw new Error('Uploaded APK file not found on disk.');
  }

  const buffer = fs.readFileSync(filePath);
  if (buffer.length < 1024) {
    throw new Error('Invalid APK: file is too small or empty.');
  }

  // APK is a ZIP container: PK\x03\x04
  const magic = buffer.subarray(0, 4).toString('hex').toLowerCase();
  if (magic !== '504b0304') {
    throw new Error('Security Alert: Uploaded file is not a valid APK/ZIP archive.');
  }

  // Structural APK checks (AndroidManifest.xml + APK Signing Block or META-INF cert)
  if (!buffer.includes('AndroidManifest.xml')) {
    throw new Error('Security Alert: Archive is missing AndroidManifest.xml and is not a valid Android APK.');
  }
  const hasSigningBlock = buffer.includes('APK Sig Block 42');
  const hasV1Sig = buffer.includes('.RSA') || buffer.includes('.DSA') || buffer.includes('.EC');

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const fileSize = buffer.length;

  let detectedPackageId = null;
  let detectedAppLabel = '';
  let detectedVersionCode = null;
  let detectedVersionName = null;
  let minSdkVersion = null;
  let targetSdkVersion = null;
  let signingCertFingerprint = '';
  let isSigned = false;
  let isDebuggable = false;
  let verifiedWithTools = false;

  const fallbackWinSdk = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : '';
  const androidHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || (fallbackWinSdk && fs.existsSync(fallbackWinSdk) ? fallbackWinSdk : '');
  if (androidHome) {
    const buildToolsDir = path.join(androidHome, 'build-tools');
    if (fs.existsSync(buildToolsDir)) {
      const versions = fs.readdirSync(buildToolsDir).sort();
      const latest = versions[versions.length - 1];
      if (latest) {
        const aapt2 = path.join(buildToolsDir, latest, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
        if (fs.existsSync(aapt2)) {
          try {
            const badging = execFileSync(aapt2, ['dump', 'badging', filePath], { encoding: 'utf-8', timeout: 15000 });
            const pkgMatch = badging.match(/package:\s+name='([^']+)'\s+versionCode='(\d+)'\s+versionName='([^']+)'/);
            if (pkgMatch) {
              detectedPackageId = pkgMatch[1];
              detectedVersionCode = parseInt(pkgMatch[2], 10);
              detectedVersionName = pkgMatch[3];
            }
            const labelMatch = badging.match(/application-label:'([^']+)'/);
            if (labelMatch) detectedAppLabel = labelMatch[1];
            const minSdkMatch = badging.match(/sdkVersion:'(\d+)'/);
            if (minSdkMatch) minSdkVersion = parseInt(minSdkMatch[1], 10);
            const targetSdkMatch = badging.match(/targetSdkVersion:'(\d+)'/);
            if (targetSdkMatch) targetSdkVersion = parseInt(targetSdkMatch[1], 10);
            if (/application-debuggable/.test(badging)) {
              isDebuggable = true;
            }
            verifiedWithTools = true;
          } catch (err) {
            throw new Error(`APK badging inspection failed: ${err.message}`);
          }
        }

        const apksignerJar = path.join(buildToolsDir, latest, 'lib', 'apksigner.jar');
        const apksigner = path.join(buildToolsDir, latest, process.platform === 'win32' ? 'apksigner.bat' : 'apksigner');
        if (fs.existsSync(apksignerJar) || fs.existsSync(apksigner)) {
          try {
            const verifyOut = fs.existsSync(apksignerJar)
              ? execFileSync('java', ['-jar', apksignerJar, 'verify', '--print-certs', '-v', filePath], {
                  encoding: 'utf-8',
                  timeout: 45000,
                  stdio: ['ignore', 'pipe', 'pipe'],
                })
              : execFileSync(apksigner, ['verify', '--print-certs', '-v', filePath], {
                  encoding: 'utf-8',
                  timeout: 45000,
                  stdio: ['ignore', 'pipe', 'pipe'],
                  shell: process.platform === 'win32',
                });
            const shaMatch =
              verifyOut.match(/V\d+(?:\.\d+)?\s+Signer:\s+certificate SHA-256 digest:\s*([0-9a-fA-F:]+)/i) ||
              verifyOut.match(/Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F:]+)/i);
            if (shaMatch) {
              signingCertFingerprint = shaMatch[1].replace(/:/g, '').toUpperCase();
              isSigned = true;
            }
          } catch (err) {
            if (err?.code === 'ENOENT') {
              throw new Error('APK verification tool (java/apksigner) is unavailable on this server.');
            }
            const stderrText = err?.stderr ? String(err.stderr).trim() : '';
            const detail = stderrText ? stderrText.split(/\r?\n/)[0] : err?.message;
            if (/not found|is not recognized|cannot find/i.test(detail || '')) {
              throw new Error(`APK verification tool unavailable: ${detail}`);
            }
            throw new Error(`APK signature verification failed: ${detail || 'unsigned or tampered APK.'}`);
          }
        }
      }
    }
  }

  if (!verifiedWithTools) {
    try {
      const manifestBuf = extractZipEntry(buffer, 'AndroidManifest.xml');
      const parsed = parseAndroidBinaryManifest(manifestBuf);
      if (parsed) {
        if (!detectedPackageId && parsed.packageId) detectedPackageId = parsed.packageId;
        if (detectedVersionCode === null && parsed.versionCode !== null) detectedVersionCode = parsed.versionCode;
        if (!detectedVersionName && parsed.versionName) detectedVersionName = parsed.versionName;
        if (minSdkVersion === null && parsed.minSdkVersion !== null) minSdkVersion = parsed.minSdkVersion;
        if (targetSdkVersion === null && parsed.targetSdkVersion !== null) targetSdkVersion = parsed.targetSdkVersion;
        if (parsed.isDebuggable) isDebuggable = true;
      }
    } catch {
      // Fall back gracefully if manifest binary parsing fails
    }
  }

  if (isDebuggable) {
    throw new Error('Rejected: Debuggable APKs cannot be published as production releases.');
  }
  if (detectedPackageId && detectedPackageId !== expectedAppId) {
    throw new Error(`Package ID mismatch: expected "${expectedAppId}" for ${expectedTarget}, but APK has "${detectedPackageId}".`);
  }

  if (verifiedWithTools) {
    if (!isSigned) {
      throw new Error('Rejected: APK is unsigned and cannot be published.');
    }
    if (expectedCertFingerprint) {
      const normExpected = expectedCertFingerprint.replace(/:/g, '').toUpperCase();
      if (normExpected && signingCertFingerprint && normExpected !== signingCertFingerprint) {
        throw new Error('Signing certificate mismatch: uploaded APK was not signed with the approved release key.');
      }
    }
  } else if (!hasSigningBlock && !hasV1Sig) {
    throw new Error('Rejected: APK appears unsigned (no APK Signing Block or META-INF signature found).');
  } else {
    isSigned = true;
  }

  return {
    appId: detectedPackageId || expectedAppId,
    appLabel: detectedAppLabel,
    versionCode: detectedVersionCode,
    versionName: detectedVersionName,
    minSdkVersion: minSdkVersion || 24,
    targetSdkVersion: targetSdkVersion || 35,
    apkSize: fileSize,
    sha256,
    signingCertFingerprint,
    isSigned,
    verifiedWithTools,
  };
};

module.exports = {
  VALID_TARGETS,
  ALLOWED_APP_IDS,
  THEME_TOKEN_KEYS,
  THEME_TARGETS,
  MAINTENANCE_TARGETS,
  ROLLBACK_DOMAIN_FIELDS,
  DEFAULT_PUBLIC_CONFIG,
  formatSettingDescription,
  applyDomainRollback,
  normalizeHexColor,
  getContrastRatio,
  validateThemePayload,
  validateMaintenanceSchedule,
  isTargetInMaintenance,
  isSafeUrl,
  resolveTargetBranding,
  buildPublicConfig,
  recordConfigAudit,
  saveConfigSnapshot,
  verifyApkFile,
  extractZipEntry,
  parseAndroidBinaryManifest,
};
