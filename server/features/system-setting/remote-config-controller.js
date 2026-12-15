const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const sharp = require('sharp');
const cloudinary = require('../../shared/config/cloudinary');
const { validateMagicBytes } = require('../../shared/middlewares/upload');
const { SystemConfig } = require('./system-setting-model');
const { clearSystemConfigCache } = require('./system-setting-controller');
const { emitConfigUpdated } = require('../../shared/socket/realtime-events');

const normalizeSinglePublishedHistory = (history = []) => {
  if (!Array.isArray(history)) return false;
  const published = history.filter((e) => e && e.status === 'published');
  if (published.length <= 1) return false;
  const highest = published.reduce((best, cur) =>
    (Number(cur.versionCode || 0) >= Number(best.versionCode || 0) ? cur : best)
  );
  supersedeOtherPublishedApkReleases(history, highest.releaseId);
  return true;
};

const supersedeOtherPublishedApkReleases = (history = [], activeReleaseId) => {
  if (!Array.isArray(history)) return;
  history.forEach((entry) => {
    if (entry && entry.status === 'published' && entry.releaseId !== activeReleaseId) {
      entry.status = 'superseded';
    }
  });
};

const saveSystemConfigWithRetry = async (mutateFn, maxRetries = 3) => {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const freshConfig = await getOrCreateConfig();
    await mutateFn(freshConfig);
    try {
      await freshConfig.save();
      return freshConfig;
    } catch (err) {
      if (err?.name === 'VersionError' && attempt < maxRetries) {
        continue;
      }
      throw err;
    }
  }
};
const {
  isR2Configured,
  isCloudinaryConfigured,
  uploadApkToR2,
  uploadApkToCloudinary,
  getCloudinaryDownloadUrl,
  uploadApkToGridFS,
  openGridFSDownloadStream,
  checkApkAvailability,
  getR2SignedDownloadUrl,
} = require('../../shared/services/apk-storage-service');
const {
  VALID_TARGETS,
  ALLOWED_APP_IDS,
  MAINTENANCE_TARGETS,
  DEFAULT_PUBLIC_CONFIG,
  formatSettingDescription,
  applyDomainRollback,
  validateThemePayload,
  validateMaintenanceSchedule,
  isSafeUrl,
  recordConfigAudit,
  saveConfigSnapshot,
  verifyApkFile,
} = require('./remote-config-service');

const getOrCreateConfig = async () => {
  let config = await SystemConfig.findOne();
  if (!config) {
    config = new SystemConfig({ companyName: DEFAULT_PUBLIC_CONFIG.companyName });
    await config.save();
  }
  return config;
};

const getAdminRemoteConfig = async (req, res, next) => {
  try {
    const config = await getOrCreateConfig();
    let historyCleaned = false;
    for (const t of ['customer', 'provider']) {
      if (config.appReleases?.[t]?.history && normalizeSinglePublishedHistory(config.appReleases[t].history)) {
        historyCleaned = true;
      }
    }
    if (historyCleaned) {
      config.markModified('appReleases');
      await config.save().catch(() => {});
      clearSystemConfigCache();
    }
    res.status(200).json({
      success: true,
      data: {
        configVersion: config.remoteConfigVersion || 1,
        updatedAt: config.metadata?.updatedAt || config.updatedAt,
        updatedBy: config.metadata?.updatedBy || 'System',
        companyName: config.companyName,
        tagline: config.tagline || '',
        logo: config.logo || '',
        appIcon: config.appIcon || '',
        favicon: config.favicon || '',
        derivedIcons: config.derivedIcons || {},
        phone: config.phone || '',
        supportPhone: config.supportPhone || '',
        whatsappNumber: config.whatsappNumber || '',
        email: config.email || '',
        supportEmail: config.supportEmail || '',
        address: config.address || '',
        socialLinks: config.socialLinks || {},
        announcement: config.announcement || {},
        policies: config.policies || {},
        webBranding: config.webBranding || {},
        customerBranding: config.customerBranding || {},
        providerBranding: config.providerBranding || {},
        adminBranding: config.adminBranding || {},
        themeSettings: config.themeSettings || { light: {}, dark: {} },
        nativeBrandingPrep: config.nativeBrandingPrep || {},
        appReleases: config.appReleases || {},
        otaUpdates: config.otaUpdates || {},
        seoSettings: config.seoSettings || {},
        maintenanceMode: config.maintenanceMode || {},
        maintenanceSchedules: config.maintenanceSchedules || [],
        featureFlags: config.featureFlags || {},
        appVersions: config.appVersions || { customer: 1, provider: 1, admin: 1, web: 1 },
        lastPublished: config.lastPublished || {},
        configAuditLogs: (config.configAuditLogs || []).slice(0, 100),
        configSnapshots: (config.configSnapshots || []).map((s) => ({
          configVersion: s.configVersion,
          timestamp: s.timestamp,
          adminEmail: s.adminEmail,
          summary: s.summary,
          snapshot: s.snapshot || {},
        })),
      },
    });
  } catch (error) {
    global.logger.error(`[RemoteConfigController.getAdminRemoteConfig] ${error.message}`, error);
    next(error);
  }
};

const validateUrlsInObject = (obj, fields) => {
  if (!obj || typeof obj !== 'object') return null;
  for (const field of fields) {
    if (obj[field] !== undefined && obj[field] !== '' && !isSafeUrl(obj[field])) {
      return `Invalid or unsafe URL for "${field}". Only HTTPS or relative paths are allowed.`;
    }
  }
  return null;
};

const SENSITIVE_AUDIT_KEYS = /password|secret|token|privatekey|apikey|keystore/i;

const humanizeFieldKey = (key = '') =>
  String(key)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();

const collectLeafDiffs = (domain, prefix, prevObj = {}, nextObj = {}, out = [], depth = 0) => {
  const prev = prevObj && typeof prevObj === 'object' ? prevObj : {};
  const next = nextObj && typeof nextObj === 'object' ? nextObj : {};
  const keys = Array.from(new Set([...Object.keys(prev), ...Object.keys(next)]));
  for (const key of keys) {
    if (key === '_id' || key === 'updatedAt' || key === 'lastPreparedAt' || SENSITIVE_AUDIT_KEYS.test(key)) {
      continue;
    }
    const pVal = prev[key];
    const nVal = next[key];
    if (nVal === undefined) continue;
    const fullKey = prefix ? `${prefix}.${key}` : key;
    const isPlainObj = (v) => v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
    if (depth < 2 && (isPlainObj(pVal) || isPlainObj(nVal))) {
      collectLeafDiffs(domain, fullKey, isPlainObj(pVal) ? pVal : {}, isPlainObj(nVal) ? nVal : {}, out, depth + 1);
      continue;
    }
    const norm = (v) => (v instanceof Date ? v.toISOString() : v ?? '');
    if (JSON.stringify(norm(pVal)) !== JSON.stringify(norm(nVal))) {
      out.push({
        settingKey: fullKey,
        label: humanizeFieldKey(fullKey),
        domain,
        previousValue: norm(pVal),
        newValue: norm(nVal),
      });
    }
  }
};

const updateRemoteConfig = async (req, res, next) => {
  try {
    const {
      target = 'all',
      scope = 'all',
      publish = true,
      summary = 'Remote configuration updated',
      general,
      webBranding,
      customerBranding,
      providerBranding,
      themeSettings,
      nativeBrandingPrep,
      maintenanceMode,
      featureFlags,
      policies,
      announcement,
      socialLinks,
      seoSettings,
    } = req.body;

    if (target !== 'all' && !VALID_TARGETS.includes(target)) {
      return res.status(400).json({ success: false, message: 'Invalid application target.' });
    }

    const config = await getOrCreateConfig();
    saveConfigSnapshot(config, req.admin, `Before: ${summary}`);

    const changedSections = [];
    const groupedChanges = [];
    const affectedTargets = new Set();

    if (general && typeof general === 'object') {
      const urlErr = validateUrlsInObject(general, ['logo', 'appIcon', 'favicon']);
      if (urlErr) return res.status(400).json({ success: false, message: urlErr });

      const prev = {
        logo: config.logo,
        appIcon: config.appIcon,
        favicon: config.favicon,
      };
      const allowedGeneral = ['logo', 'appIcon', 'favicon', 'derivedIcons'];
      allowedGeneral.forEach((k) => {
        if (general[k] !== undefined) {
          config[k] = typeof general[k] === 'string' ? general[k].trim() : general[k];
        }
      });
      if (general.derivedIcons) config.markModified('derivedIcons');
      changedSections.push('masterAssets');
      affectedTargets.add(target);
      collectLeafDiffs('Branding', 'masterAssets', prev, {
        logo: config.logo,
        appIcon: config.appIcon,
        favicon: config.favicon,
      }, groupedChanges);
    }

    if (socialLinks && typeof socialLinks === 'object') {
      const urlErr = validateUrlsInObject(socialLinks, ['facebook', 'instagram', 'twitter', 'linkedin', 'youtube']);
      if (urlErr) return res.status(400).json({ success: false, message: urlErr });
      const prev = config.socialLinks?.toObject ? config.socialLinks.toObject() : config.socialLinks;
      config.socialLinks = { ...prev, ...socialLinks };
      config.markModified('socialLinks');
      changedSections.push('socialLinks');
      affectedTargets.add(target);
      collectLeafDiffs('Branding', 'socialLinks', prev, config.socialLinks, groupedChanges);
    }

    if (announcement && typeof announcement === 'object') {
      const urlErr = validateUrlsInObject(announcement, ['link']);
      if (urlErr) return res.status(400).json({ success: false, message: urlErr });
      const prev = config.announcement?.toObject ? config.announcement.toObject() : config.announcement;
      config.announcement = { ...prev, ...announcement };
      config.markModified('announcement');
      changedSections.push('announcement');
      affectedTargets.add(target);
      collectLeafDiffs('Branding', 'announcement', prev, config.announcement, groupedChanges);
    }

    if (policies && typeof policies === 'object') {
      const prev = config.policies?.toObject ? config.policies.toObject() : config.policies;
      config.policies = { ...prev, ...policies };
      config.markModified('policies');
      changedSections.push('policies');
      affectedTargets.add(target);
      collectLeafDiffs('Branding', 'policies', { updated: true }, { keys: Object.keys(policies) }, groupedChanges);
    }

    const brandingMap = {
      webBranding,
      customerBranding,
      providerBranding,
    };

    for (const [bKey, bPayload] of Object.entries(brandingMap)) {
      if (!bPayload || typeof bPayload !== 'object') continue;
      const urlErr = validateUrlsInObject(bPayload, [
        'logo',
        'headerLogo',
        'authLogo',
        'lightLogo',
        'darkLogo',
        'loadingLogo',
        'icon',
        'splashScreen',
        'favicon',
      ]);
      if (urlErr) return res.status(400).json({ success: false, message: urlErr });

      const prev = config[bKey]?.toObject ? config[bKey].toObject() : config[bKey] || {};
      config[bKey] = { ...prev, ...bPayload };
      config.markModified(bKey);
      const tName = bKey.replace('Branding', '');
      if (config.appVersions) {
        config.appVersions[tName] = (config.appVersions[tName] || 1) + 1;
        config.markModified('appVersions');
      }
      if (config.lastPublished) {
        config.lastPublished[tName] = new Date();
        config.markModified('lastPublished');
      }
      changedSections.push(bKey);
      affectedTargets.add(tName);
      collectLeafDiffs('Branding', bKey, prev, config[bKey], groupedChanges);
    }

    if (themeSettings && typeof themeSettings === 'object') {
      const validation = validateThemePayload(themeSettings);
      if (!validation.valid) {
        return res.status(400).json({ success: false, message: validation.error });
      }
      const prev = config.themeSettings?.toObject ? config.themeSettings.toObject() : config.themeSettings;
      config.themeSettings = {
        light: { ...(prev?.light || {}), ...validation.themeSettings.light },
        dark: { ...(prev?.dark || {}), ...validation.themeSettings.dark },
        targetOverrides: {
          ...(prev?.targetOverrides || {}),
          ...(validation.themeSettings.targetOverrides || {}),
        },
      };
      config.markModified('themeSettings');
      changedSections.push('themeSettings');
      affectedTargets.add(target);
      collectLeafDiffs('Appearance', 'themeSettings', prev, config.themeSettings, groupedChanges);
    }

    if (nativeBrandingPrep && typeof nativeBrandingPrep === 'object') {
      const prev = config.nativeBrandingPrep?.toObject ? config.nativeBrandingPrep.toObject() : config.nativeBrandingPrep || {};
      for (const appTarget of ['customer', 'provider']) {
        if (!nativeBrandingPrep[appTarget]) continue;
        const urlErr = validateUrlsInObject(nativeBrandingPrep[appTarget], ['launcherIconUrl', 'notificationIconUrl', 'splashLogoUrl']);
        if (urlErr) return res.status(400).json({ success: false, message: urlErr });
        config.nativeBrandingPrep[appTarget] = {
          ...(prev[appTarget] || {}),
          ...nativeBrandingPrep[appTarget],
          appId: ALLOWED_APP_IDS[appTarget],
          lastPreparedAt: new Date(),
        };
      }
      config.markModified('nativeBrandingPrep');
      changedSections.push('nativeBrandingPrep');
      affectedTargets.add(target);
      collectLeafDiffs('App Releases', 'nativeBrandingPrep', prev, config.nativeBrandingPrep, groupedChanges);
    }

    if (maintenanceMode && typeof maintenanceMode === 'object') {
      const schedCheck = validateMaintenanceSchedule(maintenanceMode);
      if (!schedCheck.valid) {
        return res.status(400).json({ success: false, message: schedCheck.error });
      }
      const prev = config.maintenanceMode?.toObject ? config.maintenanceMode.toObject() : config.maintenanceMode || {};
      for (const mTarget of MAINTENANCE_TARGETS) {
        if (maintenanceMode[mTarget]) {
          config.maintenanceMode[mTarget] = {
            ...(prev[mTarget] || {}),
            ...maintenanceMode[mTarget],
          };
        }
      }
      if (maintenanceMode.globalMessage !== undefined) {
        config.maintenanceMode.globalMessage = maintenanceMode.globalMessage;
      }
      if (maintenanceMode.supportContact) {
        config.maintenanceMode.supportContact = {
          ...(prev.supportContact || {}),
          ...maintenanceMode.supportContact,
        };
      }
      config.markModified('maintenanceMode');
      changedSections.push('maintenanceMode');
      affectedTargets.add(target);
      collectLeafDiffs('Maintenance', 'maintenanceMode', prev, config.maintenanceMode, groupedChanges);
    }

    if (featureFlags && typeof featureFlags === 'object') {
      const prev = config.featureFlags?.toObject ? config.featureFlags.toObject() : config.featureFlags || {};
      const allowedFlags = [
        'walletEnabled',
        'referralDisplay',
        'subscriptionAvailable',
        'promotionalBanners',
        'serviceVisibility',
        'marketingFeatures',
      ];
      const nextFlags = { ...prev };
      allowedFlags.forEach((f) => {
        if (typeof featureFlags[f] === 'boolean') {
          nextFlags[f] = featureFlags[f];
        }
      });
      config.featureFlags = nextFlags;
      config.markModified('featureFlags');
      changedSections.push('featureFlags');
      affectedTargets.add(target);
      collectLeafDiffs('Features', 'featureFlags', prev, nextFlags, groupedChanges);
    }

    if (seoSettings && typeof seoSettings === 'object') {
      const urlErr = validateUrlsInObject(seoSettings, [
        'siteUrl',
        'defaultShareImage',
        'customerShareImage',
        'providerShareImage',
      ]);
      if (urlErr) return res.status(400).json({ success: false, message: urlErr });
      const prev = config.seoSettings?.toObject ? config.seoSettings.toObject() : config.seoSettings || {};
      config.seoSettings = { ...prev, ...seoSettings };
      config.markModified('seoSettings');
      changedSections.push('seoSettings');
      affectedTargets.add('all');
      collectLeafDiffs('Sharing & SEO', 'seoSettings', prev, config.seoSettings, groupedChanges);
    }

    if (changedSections.length > 0) {
      const resolvedTarget = affectedTargets.size === 1 ? Array.from(affectedTargets)[0] : target;
      const readableSummary =
        summary && summary !== 'Remote configuration updated'
          ? summary
          : changedSections.map((sec) => formatSettingDescription(sec)).join(', ');

      recordConfigAudit(config, {
        changedSetting: changedSections.join(', '),
        description: readableSummary,
        previousValue: { fieldsChanged: groupedChanges.length },
        newValue: { sections: changedSections, fieldsChanged: groupedChanges.length },
        changes: groupedChanges,
        target: resolvedTarget,
        admin: req.admin,
      });
    }

    await config.save();
    clearSystemConfigCache();

    if (publish) {
      emitConfigUpdated({
        target,
        scope: changedSections.includes('themeSettings') ? 'theme' : scope,
        configVersion: config.remoteConfigVersion,
        data: {
          changedSections,
          updatedAt: config.metadata?.updatedAt || config.updatedAt,
        },
      });
    }

    res.status(200).json({
      success: true,
      message: publish ? 'Configuration saved and published live.' : 'Configuration saved.',
      data: {
        configVersion: config.remoteConfigVersion,
        changedSections,
        updatedAt: config.metadata?.updatedAt || config.updatedAt,
      },
    });
  } catch (error) {
    global.logger.error(`[RemoteConfigController.updateRemoteConfig] ${error.message}`, error);
    next(error);
  }
};

const resetRemoteConfig = async (req, res, next) => {
  try {
    const { section = 'theme', target = 'all' } = req.body;
    const config = await getOrCreateConfig();
    saveConfigSnapshot(config, req.admin, `Before reset (${section}:${target})`);

    if (section === 'theme') {
      const prev = config.themeSettings?.toObject ? config.themeSettings.toObject() : config.themeSettings;
      config.themeSettings = { light: {}, dark: {} };
      config.markModified('themeSettings');
      recordConfigAudit(config, {
        changedSetting: 'themeSettings.reset',
        previousValue: prev,
        newValue: { light: {}, dark: {} },
        target: 'all',
        admin: req.admin,
      });
    } else if (section === 'branding') {
      if (target === 'web' || target === 'all') {
        const prev = config.webBranding;
        config.webBranding = { appName: 'Raj Electrical Services', shortName: 'Raj Services' };
        config.markModified('webBranding');
        recordConfigAudit(config, { changedSetting: 'webBranding.reset', previousValue: prev, newValue: config.webBranding, target: 'web', admin: req.admin });
      }
      if (target === 'customer' || target === 'all') {
        const prev = config.customerBranding;
        config.customerBranding = { appName: 'Raj Electrical Service', shortName: 'Raj Service' };
        config.markModified('customerBranding');
        recordConfigAudit(config, { changedSetting: 'customerBranding.reset', previousValue: prev, newValue: config.customerBranding, target: 'customer', admin: req.admin });
      }
      if (target === 'provider' || target === 'all') {
        const prev = config.providerBranding;
        config.providerBranding = { appName: 'Raj Provider', shortName: 'Raj Partner' };
        config.markModified('providerBranding');
        recordConfigAudit(config, { changedSetting: 'providerBranding.reset', previousValue: prev, newValue: config.providerBranding, target: 'provider', admin: req.admin });
      }
    } else {
      return res.status(400).json({ success: false, message: 'Invalid reset section. Expected "theme" or "branding".' });
    }

    await config.save();
    clearSystemConfigCache();

    emitConfigUpdated({
      target,
      scope: section,
      configVersion: config.remoteConfigVersion,
      data: { reset: true, section },
    });

    res.status(200).json({
      success: true,
      message: `${section} reset to safe defaults and published.`,
      data: { configVersion: config.remoteConfigVersion },
    });
  } catch (error) {
    global.logger.error(`[RemoteConfigController.resetRemoteConfig] ${error.message}`, error);
    next(error);
  }
};

const rollbackRemoteConfig = async (req, res, next) => {
  try {
    const targetVersion = Number(req.body.configVersion);
    const domains = req.body.domains || 'all';
    if (!targetVersion) {
      return res.status(400).json({ success: false, message: 'configVersion is required for rollback.' });
    }

    const config = await getOrCreateConfig();
    const snapEntry = (config.configSnapshots || []).find((s) => Number(s.configVersion) === targetVersion);
    if (!snapEntry || !snapEntry.snapshot) {
      return res.status(404).json({ success: false, message: `Snapshot for version v${targetVersion} not found.` });
    }

    const domainLabel = Array.isArray(domains) && domains.length > 0 ? domains.join(', ') : 'All App Settings';
    saveConfigSnapshot(config, req.admin, `Before restoring v${targetVersion} (${domainLabel})`);

    const { selectedDomains, restoredFields, changes } = applyDomainRollback(config, snapEntry.snapshot, domains);
    if (restoredFields.length === 0) {
      return res.status(400).json({ success: false, message: 'No matching safe settings found in the selected snapshot.' });
    }

    const primaryDomain = selectedDomains.length === 1 ? selectedDomains[0] : 'Branding';
    recordConfigAudit(config, {
      domain: primaryDomain,
      changedSetting: 'config.rollback',
      description: `Restored ${domainLabel} from Snapshot v${targetVersion}`,
      previousValue: { configVersion: config.remoteConfigVersion },
      newValue: { restoredFromVersion: targetVersion, domains: selectedDomains, restoredFields },
      changes,
      target: 'all',
      admin: req.admin,
    });

    await config.save();
    clearSystemConfigCache();

    emitConfigUpdated({
      target: 'all',
      scope: 'all',
      configVersion: config.remoteConfigVersion,
      data: { rollbackTo: targetVersion, domains: selectedDomains },
    });

    res.status(200).json({
      success: true,
      message: `Restored ${domainLabel} from snapshot v${targetVersion} (now v${config.remoteConfigVersion}).`,
      data: {
        configVersion: config.remoteConfigVersion,
        restoredDomains: selectedDomains,
        restoredFields,
      },
    });
  } catch (error) {
    global.logger.error(`[RemoteConfigController.rollbackRemoteConfig] ${error.message}`, error);
    next(error);
  }
};

/**
 * Secure image upload for branding/theme/native prep assets.
 * Buffers to temp -> validates magic bytes & blocks unsafe SVG/scripts -> validates dimensions with Sharp -> uploads to Cloudinary.
 */
const uploadRemoteConfigAsset = async (req, res, next) => {
  const tempPath = req.file?.path;
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No image file provided.' });
    }

    const ext = path.extname(req.file.originalname).replace('.', '').toLowerCase();
    // Block SVG uploads on remote config to prevent active script injection; allow raster PNG/JPG/WEBP/ICO
    if (ext === 'svg' || req.file.mimetype === 'image/svg+xml') {
      return res.status(400).json({
        success: false,
        message: 'SVG uploads are disabled for security. Please upload PNG, JPG, or WebP.',
      });
    }

    validateMagicBytes(tempPath, req.file.mimetype, ext, req.file.fieldname);

    // Validate image dimensions using Sharp (skip for .ico)
    let dimensions = null;
    if (ext !== 'ico') {
      const meta = await sharp(tempPath).metadata();
      if (!meta.width || !meta.height) {
        return res.status(400).json({ success: false, message: 'Corrupt or unreadable image dimensions.' });
      }
      if (meta.width > 4096 || meta.height > 4096) {
        return res.status(400).json({ success: false, message: 'Image dimensions exceed maximum allowed 4096x4096.' });
      }
      dimensions = { width: meta.width, height: meta.height };
    }

    const result = await cloudinary.uploader.upload(tempPath, {
      folder: 'brandingAssets',
      resource_type: 'image',
      public_id: `brand_${req.body.target || 'general'}_${req.body.assetKey || 'asset'}_${Date.now()}`,
      transformation: ext === 'ico' ? undefined : [{ quality: 'auto:good', fetch_format: 'auto' }],
    });

    // Automatically derive favicon, apple-touch-icon, PWA 192/512, maskable, and monochrome notification icon
    let derivedIcons = null;
    if ((req.body.assetKey === 'appIcon' || req.body.assetKey === 'logo') && ext !== 'ico') {
      derivedIcons = {
        favicon: cloudinary.url(result.public_id, { width: 64, height: 64, crop: 'pad', background: 'transparent', format: 'png', secure: true }),
        appleTouchIcon: cloudinary.url(result.public_id, { width: 180, height: 180, crop: 'pad', background: 'white', format: 'png', secure: true }),
        icon192: cloudinary.url(result.public_id, { width: 192, height: 192, crop: 'pad', background: 'transparent', format: 'png', secure: true }),
        icon512: cloudinary.url(result.public_id, { width: 512, height: 512, crop: 'pad', background: 'transparent', format: 'png', secure: true }),
        maskable192: cloudinary.url(result.public_id, { width: 192, height: 192, crop: 'lpad', background: 'white', format: 'png', secure: true }),
        maskable512: cloudinary.url(result.public_id, { width: 512, height: 512, crop: 'lpad', background: 'white', format: 'png', secure: true }),
        notificationIcon: cloudinary.url(result.public_id, {
          width: 96,
          height: 96,
          crop: 'fit',
          format: 'png',
          effect: 'grayscale',
          secure: true,
        }),
      };
    }

    res.status(200).json({
      success: true,
      message: 'Asset uploaded and verified.',
      data: {
        url: result.secure_url,
        derivedIcons,
        dimensions,
        bytes: result.bytes,
        format: result.format,
      },
    });
  } catch (error) {
    const status = error.message?.includes('Security Alert') ? 400 : 500;
    res.status(status).json({
      success: false,
      message: error.message || 'Asset upload failed.',
    });
  } finally {
    if (tempPath && fs.existsSync(tempPath)) {
      fs.unlink(tempPath, () => {});
    }
  }
};

/**
 * Inspect an uploaded APK file without publishing or storing it, returning auto-detected metadata.
 */
const inspectApkRelease = async (req, res) => {
  const tempPath = req.file?.path;
  try {
    const target = (req.body.target || '').trim().toLowerCase();
    if (!['customer', 'provider'].includes(target)) {
      return res.status(400).json({ success: false, message: 'Target must be "customer" or "provider".' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'APK file is required.' });
    }
    const config = await getOrCreateConfig();
    const existingCert = config.appReleases?.[target]?.signingCertFingerprint || '';
    const verification = verifyApkFile(tempPath, target, existingCert);

    return res.status(200).json({
      success: true,
      message: 'APK verified and metadata extracted.',
      data: {
        target,
        ...verification,
        r2Configured: isR2Configured(),
        cloudinaryConfigured: isCloudinaryConfigured(),
      },
    });
  } catch (error) {
    const status = /Security Alert|mismatch|Debuggable|unsigned|Invalid/i.test(error.message || '') ? 400 : 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'APK inspection failed.',
    });
  } finally {
    if (tempPath && fs.existsSync(tempPath)) {
      fs.unlink(tempPath, () => {});
    }
  }
};

/**
 * Upload a signed release APK file, verify package ID & signing cert, compute SHA-256,
 * store in persistent cloud storage (Cloudinary raw) or fallback local disk (dev), and create a release entry.
 */
const uploadApkRelease = async (req, res, next) => {
  const tempPath = req.file?.path;
  try {
    const target = (req.body.target || '').trim().toLowerCase();
    if (!['customer', 'provider'].includes(target)) {
      return res.status(400).json({ success: false, message: 'Target must be "customer" or "provider".' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'APK file is required.' });
    }

    const config = await getOrCreateConfig();
    const currentRelease = config.appReleases?.[target] || {};
    const existingCert = currentRelease.signingCertFingerprint || '';

    const verification = verifyApkFile(tempPath, target, existingCert);
    const versionCode = Number(req.body.versionCode || verification.versionCode);
    const versionName = (req.body.versionName || verification.versionName || '').trim();
    const minSupportedVersionCode = Number(req.body.minSupportedVersionCode || 1);
    const releaseType = req.body.releaseType === 'mandatory' ? 'mandatory' : 'optional';
    const releaseNotes = (req.body.releaseNotes || '').trim();
    const publishNow = req.body.publishNow === 'true' || req.body.publishNow === true;
    const playStoreUrl = (req.body.playStoreUrl || '').trim();

    if (!versionCode || isNaN(versionCode) || versionCode < 1) {
      return res.status(400).json({ success: false, message: 'Valid numeric versionCode (>= 1) could not be detected. Please provide versionCode.' });
    }
    if (!versionName) {
      return res.status(400).json({ success: false, message: 'versionName could not be detected. Please provide versionName.' });
    }
    if (playStoreUrl && !isSafeUrl(playStoreUrl)) {
      return res.status(400).json({ success: false, message: 'Play Store URL must use HTTPS.' });
    }

    const currentLatestCode = Number(currentRelease.latestVersionCode || 0);
    const repairReleaseId = (req.body.repairReleaseId || '').trim();
    if (publishNow && currentRelease.apkUrl && !repairReleaseId) {
      if (versionCode === currentLatestCode && currentRelease.sha256 && currentRelease.sha256 === verification.sha256) {
        return res.status(200).json({
          success: true,
          idempotent: true,
          message: `Release v${versionName} (Build ${versionCode}) is already published.`,
          data: currentRelease.history?.find((h) => h.status === 'published') || currentRelease,
        });
      }
      if (versionCode <= currentLatestCode) {
        return res.status(400).json({
          success: false,
          message: `Cannot publish versionCode (${versionCode}) <= current published versionCode (${currentLatestCode}). Increment versionCode in build.gradle.`,
        });
      }
    }

    const safeBaseName = `raj-${target}-v${versionName.replace(/[^a-zA-Z0-9._-]/g, '_')}-c${versionCode}-${Date.now()}`;
    if (!config.appReleases) config.appReleases = {};
    if (!config.appReleases[target]) {
      config.appReleases[target] = { appId: ALLOWED_APP_IDS[target], history: [] };
    }

    const existingRepairItem = repairReleaseId
      ? config.appReleases[target].history.find((r) => r.releaseId === repairReleaseId)
      : null;

    if (repairReleaseId && !existingRepairItem) {
      return res.status(404).json({ success: false, message: 'Release record to repair was not found.' });
    }
    if (existingRepairItem) {
      if (Number(existingRepairItem.versionCode) !== versionCode) {
        return res.status(400).json({
          success: false,
          message: `Replacement APK versionCode (${versionCode}) does not match original release (${existingRepairItem.versionCode}). Upload as a new release with a higher versionCode instead.`,
        });
      }
      if (existingRepairItem.sha256 && existingRepairItem.sha256.toLowerCase() !== verification.sha256.toLowerCase()) {
        return res.status(400).json({
          success: false,
          message: 'Replacement APK SHA-256 checksum differs from the original published binary. Publish a new release with a higher versionCode instead.',
        });
      }
    }

    let apkUrl = '';
    let storageProvider = '';
    let storageKey = '';
    const lastStorageVerifiedAt = new Date();

    const cloudinaryMaxRawBytes = Number(process.env.CLOUDINARY_MAX_RAW_BYTES || 10 * 1024 * 1024);
    const useCloudinary =
      isCloudinaryConfigured() &&
      (process.env.CLOUDINARY_ALLOW_LARGE_RAW === 'true' || verification.apkSize <= cloudinaryMaxRawBytes);

    if (isR2Configured()) {
      const r2Result = await uploadApkToR2(tempPath, target, versionCode, {
        sha256: verification.sha256,
      });
      storageProvider = r2Result.storageProvider;
      storageKey = r2Result.storageKey;
      apkUrl = `/api/system-setting/releases/download/${target}`;
    } else if (useCloudinary) {
      try {
        const cloudResult = await uploadApkToCloudinary(tempPath, target, versionCode, {
          sha256: verification.sha256,
        });
        storageProvider = cloudResult.storageProvider;
        storageKey = cloudResult.storageKey;
        apkUrl = `/api/system-setting/releases/download/${target}`;
      } catch (cloudErr) {
        const isPlanOrPolicyRestriction =
          /file size too large|maximum is|not allowed|413/i.test(cloudErr?.message || '') ||
          cloudErr?.http_code === 400 ||
          cloudErr?.http_code === 413;
        if (isPlanOrPolicyRestriction && require('mongoose').connection.readyState === 1) {
          global.logger?.warn?.(
            `[RemoteConfigController.uploadApkRelease] Cloudinary rejected APK (${cloudErr.message}); falling back to MongoDB GridFS.`
          );
          const gridResult = await uploadApkToGridFS(tempPath, target, versionCode, {
            sha256: verification.sha256,
            appId: ALLOWED_APP_IDS[target],
          });
          storageProvider = gridResult.storageProvider;
          storageKey = gridResult.storageKey;
          apkUrl = `/api/system-setting/releases/download/${target}`;
        } else {
          throw cloudErr;
        }
      }
    } else if (require('mongoose').connection.readyState === 1) {
      const gridResult = await uploadApkToGridFS(tempPath, target, versionCode, {
        sha256: verification.sha256,
        appId: ALLOWED_APP_IDS[target],
      });
      storageProvider = gridResult.storageProvider;
      storageKey = gridResult.storageKey;
      apkUrl = `/api/system-setting/releases/download/${target}`;
    } else {
      return res.status(503).json({
        success: false,
        message: 'No persistent APK storage (Cloudflare R2, Cloudinary, or MongoDB GridFS) is currently available.',
      });
    }

    let releaseEntry;
    const savedConfig = await saveSystemConfigWithRetry((freshConfig) => {
      if (!freshConfig.appReleases) freshConfig.appReleases = {};
      if (!freshConfig.appReleases[target]) {
        freshConfig.appReleases[target] = { appId: ALLOWED_APP_IDS[target], history: [] };
      }
      if (!Array.isArray(freshConfig.appReleases[target].history)) {
        freshConfig.appReleases[target].history = [];
      }

      const freshRepairItem = repairReleaseId
        ? freshConfig.appReleases[target].history.find((h) => h.releaseId === repairReleaseId)
        : null;

      if (freshRepairItem) {
        Object.assign(freshRepairItem, {
          appLabel: verification.appLabel || freshRepairItem.appLabel,
          versionName,
          versionCode,
          minSdkVersion: verification.minSdkVersion || 24,
          targetSdkVersion: verification.targetSdkVersion || 35,
          apkUrl,
          apkSize: verification.apkSize,
          sha256: verification.sha256,
          signingCertFingerprint: verification.signingCertFingerprint || freshRepairItem.signingCertFingerprint || '',
          storageProvider,
          storageKey,
          storageAvailable: true,
          lastStorageVerifiedAt,
          storageError: '',
          verified: Boolean(verification.isSigned),
        });
        releaseEntry = freshRepairItem;
        if (freshRepairItem.status === 'published') {
          Object.assign(freshConfig.appReleases[target], {
            apkUrl,
            apkSize: verification.apkSize,
            sha256: verification.sha256,
            signingCertFingerprint: freshRepairItem.signingCertFingerprint,
            storageProvider,
            storageKey,
            storageAvailable: true,
            lastStorageVerifiedAt,
            storageError: '',
          });
        }
      } else {
        const releaseId = `rel_${target}_${versionCode}_${crypto.randomBytes(4).toString('hex')}`;
        releaseEntry = {
          releaseId,
          target,
          appId: ALLOWED_APP_IDS[target],
          appLabel: verification.appLabel || (target === 'customer' ? 'Raj Electrical Services' : 'Raj Electrical Partner'),
          versionName,
          versionCode,
          minSupportedVersionCode,
          minSdkVersion: verification.minSdkVersion || 24,
          targetSdkVersion: verification.targetSdkVersion || 35,
          releaseNotes,
          releaseType,
          apkUrl,
          playStoreUrl,
          apkSize: verification.apkSize,
          sha256: verification.sha256,
          signingCertFingerprint: verification.signingCertFingerprint || req.body.signingCertFingerprint || '',
          storageProvider,
          storageKey,
          storageAvailable: true,
          lastStorageVerifiedAt,
          storageError: '',
          releaseDate: new Date(),
          status: publishNow ? 'published' : 'draft',
          verified: Boolean(verification.isSigned),
          uploadedBy: req.admin?.email || 'Admin',
          publishedAt: publishNow ? new Date() : null,
        };
        freshConfig.appReleases[target].history.unshift(releaseEntry);
      }

      const effectivePublish = publishNow || Boolean(freshRepairItem && freshRepairItem.status === 'published');
      if (effectivePublish) {
        supersedeOtherPublishedApkReleases(freshConfig.appReleases[target].history, releaseEntry.releaseId);
        Object.assign(freshConfig.appReleases[target], {
          appId: ALLOWED_APP_IDS[target],
          appLabel: releaseEntry.appLabel,
          latestVersionName: versionName,
          latestVersionCode: versionCode,
          minSupportedVersionCode: releaseEntry.minSupportedVersionCode || minSupportedVersionCode,
          minSdkVersion: releaseEntry.minSdkVersion,
          targetSdkVersion: releaseEntry.targetSdkVersion,
          releaseDate: releaseEntry.releaseDate,
          releaseNotes: releaseEntry.releaseNotes,
          apkUrl,
          playStoreUrl: releaseEntry.playStoreUrl,
          apkSize: verification.apkSize,
          sha256: verification.sha256,
          signingCertFingerprint: releaseEntry.signingCertFingerprint,
          storageProvider,
          storageKey,
          storageAvailable: true,
          lastStorageVerifiedAt,
          storageError: '',
          updateType: releaseEntry.releaseType || releaseType,
        });
      }

      freshConfig.markModified('appReleases');
      recordConfigAudit(freshConfig, {
        changedSetting: `appReleases.${target}.${publishNow ? 'publish' : 'draft'}`,
        description: `${target === 'customer' ? 'Customer' : 'Provider'} App v${versionName} (Build ${versionCode}) ${publishNow ? 'verified & published' : 'uploaded as draft'}`,
        previousValue: { versionCode: currentLatestCode },
        newValue: { releaseId: releaseEntry.releaseId, versionName, versionCode, apkSize: verification.apkSize, sha256: verification.sha256, status: releaseEntry.status },
        target,
        admin: req.admin,
      });
    });

    clearSystemConfigCache();

    if (publishNow) {
      emitConfigUpdated({
        eventType: 'release.published',
        target,
        scope: 'release',
        configVersion: savedConfig.remoteConfigVersion,
        data: { target, versionName, versionCode, updateType: releaseType },
      });
      const sendNotif = req.body.sendNotification !== false && req.body.sendNotification !== 'false';
      require('../notification/notification-service')
        .dispatchReleaseUpdatePush({ target, kind: 'apk', versionName, versionCode, releaseNotes, sendNotification: sendNotif })
        .catch(() => {});
    }

    res.status(201).json({
      success: true,
      message: publishNow ? `${target} APK v${versionName} verified & published.` : `${target} APK v${versionName} verified & saved as draft.`,
      data: releaseEntry,
    });
  } catch (error) {
    const status = /Security Alert|mismatch|Debuggable|unsigned|Invalid/i.test(error.message || '') ? 400 : 500;
    res.status(status).json({
      success: false,
      message: error.message || 'APK upload failed.',
    });
  } finally {
    if (tempPath && fs.existsSync(tempPath)) {
      fs.unlink(tempPath, () => {});
    }
  }
};

/**
 * Register an externally hosted HTTPS signed APK release (e.g. CDN / GitHub Releases / S3)
 */
const registerApkRelease = async (req, res, next) => {
  try {
    const {
      target,
      appId,
      versionName,
      versionCode,
      minSupportedVersionCode = 1,
      releaseNotes = '',
      releaseType = 'optional',
      apkUrl = '',
      playStoreUrl = '',
      apkSize = 0,
      sha256 = '',
      signingCertFingerprint = '',
      publishNow: rawPublishNow = false,
    } = req.body;

    // CI/CD deploy tokens may only create draft releases; production publication requires Admin approval
    const publishNow = req.isCiDeployToken ? false : Boolean(rawPublishNow);

    if (!['customer', 'provider'].includes(target)) {
      return res.status(400).json({ success: false, message: 'Target must be "customer" or "provider".' });
    }
    if (appId && appId !== ALLOWED_APP_IDS[target]) {
      return res.status(400).json({
        success: false,
        message: `Package ID mismatch: expected "${ALLOWED_APP_IDS[target]}" for ${target}.`,
      });
    }
    const vCode = Number(versionCode);
    if (!vCode || isNaN(vCode) || vCode < 1 || !versionName?.trim()) {
      return res.status(400).json({ success: false, message: 'Valid versionName and numeric versionCode are required.' });
    }
    if (!apkUrl && !playStoreUrl) {
      return res.status(400).json({ success: false, message: 'Provide an HTTPS APK download URL or Play Store URL.' });
    }
    if ((apkUrl && !isSafeUrl(apkUrl)) || (playStoreUrl && !isSafeUrl(playStoreUrl))) {
      return res.status(400).json({ success: false, message: 'Release URLs must use HTTPS.' });
    }
    if (apkUrl && (!sha256 || !/^[a-fA-F0-9]{64}$/.test(sha256.trim()))) {
      return res.status(400).json({ success: false, message: 'Valid 64-character SHA-256 hex checksum is required for APK URLs.' });
    }

    const config = await getOrCreateConfig();
    const currentRelease = config.appReleases?.[target] || {};
    const currentLatestCode = Number(currentRelease.latestVersionCode || 0);

    if (publishNow && currentRelease.apkUrl) {
      if (vCode === currentLatestCode && currentRelease.sha256 && currentRelease.sha256 === sha256.trim().toLowerCase()) {
        return res.status(200).json({
          success: true,
          idempotent: true,
          message: `Release v${versionName} (Build ${vCode}) is already published.`,
          data: currentRelease.history?.find((h) => h.status === 'published') || currentRelease,
        });
      }
      if (vCode <= currentLatestCode) {
        return res.status(400).json({
          success: false,
          message: `Cannot publish versionCode (${vCode}) <= current published versionCode (${currentLatestCode}).`,
        });
      }
    }

    let resolvedExternalSize = Number(apkSize) || 0;
    let verifiedAt = null;
    if (apkUrl) {
      const extCheck = await checkApkAvailability({ apkUrl: apkUrl.trim() });
      if (!extCheck.available) {
        return res.status(400).json({
          success: false,
          message: `External APK URL could not be verified (${extCheck.reason || 'Unreachable'}). Confirm the GitHub Release asset is public and accessible.`,
        });
      }
      if (!resolvedExternalSize && extCheck.size > 0) {
        resolvedExternalSize = extCheck.size;
      }
      verifiedAt = extCheck.checkedAt || new Date();
    }

    const releaseId = `rel_${target}_${vCode}_${crypto.randomBytes(4).toString('hex')}`;
    const releaseEntry = {
      releaseId,
      target,
      appId: ALLOWED_APP_IDS[target],
      versionName: versionName.trim(),
      versionCode: vCode,
      minSupportedVersionCode: Number(minSupportedVersionCode) || 1,
      releaseNotes: releaseNotes.trim(),
      releaseType: releaseType === 'mandatory' ? 'mandatory' : 'optional',
      apkUrl: apkUrl.trim(),
      playStoreUrl: playStoreUrl.trim(),
      apkSize: resolvedExternalSize,
      sha256: sha256.trim().toLowerCase(),
      signingCertFingerprint: signingCertFingerprint.trim().toUpperCase(),
      storageProvider: apkUrl ? 'external' : '',
      storageKey: apkUrl ? apkUrl.trim() : '',
      storageAvailable: true,
      lastStorageVerifiedAt: verifiedAt || new Date(),
      storageError: '',
      releaseDate: new Date(),
      status: publishNow ? 'published' : 'draft',
      verified: true,
      uploadedBy: req.admin?.email || 'Admin',
      publishedAt: publishNow ? new Date() : null,
    };

    if (!config.appReleases) config.appReleases = {};
    if (!config.appReleases[target]) {
      config.appReleases[target] = { appId: ALLOWED_APP_IDS[target], history: [] };
    }
    config.appReleases[target].history.unshift(releaseEntry);

    if (publishNow) {
      supersedeOtherPublishedApkReleases(config.appReleases[target].history, releaseId);
      Object.assign(config.appReleases[target], {
        appId: ALLOWED_APP_IDS[target],
        latestVersionName: releaseEntry.versionName,
        latestVersionCode: releaseEntry.versionCode,
        minSupportedVersionCode: releaseEntry.minSupportedVersionCode,
        releaseDate: releaseEntry.releaseDate,
        releaseNotes: releaseEntry.releaseNotes,
        apkUrl: releaseEntry.apkUrl,
        playStoreUrl: releaseEntry.playStoreUrl,
        apkSize: releaseEntry.apkSize,
        sha256: releaseEntry.sha256,
        signingCertFingerprint: releaseEntry.signingCertFingerprint,
        updateType: releaseEntry.releaseType,
      });
    }

    config.markModified('appReleases');
    recordConfigAudit(config, {
      changedSetting: `appReleases.${target}.register`,
      previousValue: { versionCode: currentLatestCode },
      newValue: { releaseId, versionName: releaseEntry.versionName, versionCode: vCode, status: releaseEntry.status },
      target,
      admin: req.admin,
    });

    await config.save();
    clearSystemConfigCache();

    if (publishNow) {
      emitConfigUpdated({
        eventType: 'release.published',
        target,
        scope: 'release',
        configVersion: config.remoteConfigVersion,
        data: { target, versionName: releaseEntry.versionName, versionCode: vCode, updateType: releaseEntry.releaseType },
      });
      const sendNotif = req.body.sendNotification !== false && req.body.sendNotification !== 'false';
      require('../notification/notification-service')
        .dispatchReleaseUpdatePush({ target, kind: 'apk', versionName: releaseEntry.versionName, versionCode: vCode, releaseNotes: releaseEntry.releaseNotes, sendNotification: sendNotif })
        .catch(() => {});
    }

    res.status(201).json({
      success: true,
      message: publishNow ? `${target} release v${releaseEntry.versionName} published.` : `${target} release saved as draft.`,
      data: releaseEntry,
    });
  } catch (error) {
    global.logger.error(`[RemoteConfigController.registerApkRelease] ${error.message}`, error);
    next(error);
  }
};

const updateReleaseStatus = async (req, res, next) => {
  try {
    const { target, releaseId } = req.params;
    const { status, minSupportedVersionCode, releaseType } = req.body;

    if (!['customer', 'provider'].includes(target)) {
      return res.status(400).json({ success: false, message: 'Invalid target.' });
    }
    if (!['draft', 'published', 'archived'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status. Must be draft, published, or archived.' });
    }

    const config = await getOrCreateConfig();
    const targetRel = config.appReleases?.[target];
    if (!targetRel || !Array.isArray(targetRel.history)) {
      return res.status(404).json({ success: false, message: 'No releases found for target.' });
    }

    const item = targetRel.history.find((r) => r.releaseId === releaseId);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Release not found.' });
    }

    if (status === 'published') {
      if (item.appId !== ALLOWED_APP_IDS[target]) {
        return res.status(400).json({ success: false, message: 'Package ID mismatch. Cannot publish.' });
      }
      if (item.verified === false) {
        return res.status(400).json({ success: false, message: 'Unverified APK cannot be published.' });
      }
      const storageCheck = await checkApkAvailability(item);
      item.storageAvailable = storageCheck.available;
      item.lastStorageVerifiedAt = storageCheck.checkedAt;
      item.storageError = storageCheck.available ? '' : storageCheck.reason;
      if (!storageCheck.available) {
        config.markModified('appReleases');
        await config.save();
        return res.status(400).json({
          success: false,
          message: `Cannot publish release: ${storageCheck.reason}. Please repair or re-upload the signed APK.`,
        });
      }
      const currentLatest = Number(targetRel.latestVersionCode || 0);
      if (targetRel.apkUrl && item.versionCode <= currentLatest && item.status !== 'published') {
        return res.status(400).json({
          success: false,
          message: `Cannot publish versionCode (${item.versionCode}) <= current published versionCode (${currentLatest}).`,
        });
      }

      supersedeOtherPublishedApkReleases(targetRel.history, item.releaseId);
      item.status = 'published';
      item.publishedAt = new Date();
      if (releaseType) item.releaseType = releaseType === 'mandatory' ? 'mandatory' : 'optional';
      if (minSupportedVersionCode !== undefined) {
        item.minSupportedVersionCode = Number(minSupportedVersionCode) || 1;
      }

      Object.assign(targetRel, {
        appId: ALLOWED_APP_IDS[target],
        latestVersionName: item.versionName,
        latestVersionCode: item.versionCode,
        minSupportedVersionCode: item.minSupportedVersionCode || targetRel.minSupportedVersionCode || 1,
        releaseDate: item.releaseDate,
        releaseNotes: item.releaseNotes,
        apkUrl: item.apkUrl,
        playStoreUrl: item.playStoreUrl,
        apkSize: item.apkSize,
        sha256: item.sha256,
        signingCertFingerprint: item.signingCertFingerprint,
        updateType: item.releaseType || 'optional',
      });
    } else {
      item.status = status;
      const nextPublished = targetRel.history
        .filter((r) => r.status === 'published' && r.verified !== false)
        .sort((a, b) => (b.versionCode || 0) - (a.versionCode || 0))[0];

      if (nextPublished) {
        Object.assign(targetRel, {
          appId: ALLOWED_APP_IDS[target],
          appLabel: nextPublished.appLabel || '',
          latestVersionName: nextPublished.versionName,
          latestVersionCode: nextPublished.versionCode,
          minSupportedVersionCode: nextPublished.minSupportedVersionCode || 1,
          minSdkVersion: nextPublished.minSdkVersion || 24,
          targetSdkVersion: nextPublished.targetSdkVersion || 35,
          releaseDate: nextPublished.releaseDate,
          releaseNotes: nextPublished.releaseNotes,
          apkUrl: nextPublished.apkUrl,
          playStoreUrl: nextPublished.playStoreUrl,
          apkSize: nextPublished.apkSize,
          sha256: nextPublished.sha256,
          signingCertFingerprint: nextPublished.signingCertFingerprint,
          updateType: nextPublished.releaseType || 'optional',
        });
      } else {
        Object.assign(targetRel, {
          latestVersionName: '',
          latestVersionCode: 0,
          releaseDate: null,
          releaseNotes: '',
          apkUrl: '',
          playStoreUrl: '',
          apkSize: 0,
          sha256: '',
          signingCertFingerprint: '',
        });
      }
    }

    config.markModified('appReleases');
    recordConfigAudit(config, {
      changedSetting: `appReleases.${target}.status`,
      description: `${target === 'customer' ? 'Customer' : 'Provider'} App v${item.versionName} marked as ${status}`,
      previousValue: { releaseId },
      newValue: { releaseId, status, versionCode: item.versionCode },
      target,
      admin: req.admin,
    });

    await config.save();
    clearSystemConfigCache();

    emitConfigUpdated({
      eventType: status === 'published' ? 'release.published' : 'release.updated',
      target,
      scope: 'release',
      configVersion: config.remoteConfigVersion,
      data: { target, versionName: item.versionName, versionCode: item.versionCode, updateType: item.releaseType, status },
    });
    if (status === 'published') {
      const sendNotif = req.body.sendNotification !== false && req.body.sendNotification !== 'false';
      require('../notification/notification-service')
        .dispatchReleaseUpdatePush({ target, kind: 'apk', versionName: item.versionName, versionCode: item.versionCode, releaseNotes: item.releaseNotes, sendNotification: sendNotif })
        .catch(() => {});
    }

    res.status(200).json({
      success: true,
      message: `Release ${item.versionName} marked as ${status}.`,
      data: item,
    });
  } catch (error) {
    global.logger.error(`[RemoteConfigController.updateReleaseStatus] ${error.message}`, error);
    next(error);
  }
};

/**
 * Audit storage availability for all release records of a target (customer or provider)
 * and update storageAvailable / lastStorageVerifiedAt / storageError in MongoDB.
 */
const verifyReleaseStorage = async (req, res, next) => {
  try {
    const target = (req.params.target || '').trim().toLowerCase();
    if (!['customer', 'provider'].includes(target)) {
      return res.status(400).json({ success: false, message: 'Invalid application target.' });
    }

    const config = await getOrCreateConfig();
    const targetRel = config.appReleases?.[target];
    if (!targetRel) {
      return res.status(404).json({ success: false, message: 'No releases found for target.' });
    }

    const history = Array.isArray(targetRel.history) ? targetRel.history : [];
    const results = [];
    for (const item of history) {
      const check = await checkApkAvailability(item);
      item.storageProvider = item.storageProvider || check.storageProvider;
      item.storageAvailable = check.available;
      item.lastStorageVerifiedAt = check.checkedAt;
      item.storageError = check.available ? '' : check.reason;
      results.push({
        releaseId: item.releaseId,
        versionName: item.versionName,
        versionCode: item.versionCode,
        status: item.status,
        available: check.available,
        storageProvider: check.storageProvider,
        reason: check.reason,
      });
    }

    const activeCheck = await checkApkAvailability(targetRel);
    targetRel.storageProvider = targetRel.storageProvider || activeCheck.storageProvider;
    targetRel.storageAvailable = activeCheck.available;
    targetRel.lastStorageVerifiedAt = activeCheck.checkedAt;
    targetRel.storageError = activeCheck.available ? '' : activeCheck.reason;

    config.markModified('appReleases');
    await config.save();
    clearSystemConfigCache();

    return res.status(200).json({
      success: true,
      data: {
        target,
        r2Configured: isR2Configured(),
        activeAvailable: activeCheck.available,
        activeReason: activeCheck.reason,
        results,
      },
    });
  } catch (error) {
    global.logger.error(`[RemoteConfigController.verifyReleaseStorage] ${error.message}`, error);
    next(error);
  }
};

/**
 * Stable public HTTPS endpoint to download the latest verified & published APK for customer or provider.
 */
const downloadPublishedApk = async (req, res, next) => {
  try {
    const target = (req.params.target || '').trim().toLowerCase();
    if (!['customer', 'provider'].includes(target)) {
      return res.status(400).json({ success: false, message: 'Invalid application target.' });
    }

    const config = await SystemConfig.findOne().lean();
    const rel = config?.appReleases?.[target];
    const publishedList = Array.isArray(rel?.history)
      ? rel.history.filter((item) => item.status === 'published' && item.verified !== false && (item.apkUrl || item.storageKey))
      : [];
    const latestPublished = publishedList.sort((a, b) => (b.versionCode || 0) - (a.versionCode || 0))[0];

    const activeRecord = latestPublished || rel || {};
    const apkUrl = activeRecord.apkUrl || '';
    const storageProvider = activeRecord.storageProvider || '';
    const storageKey = activeRecord.storageKey || '';
    const apkSize = Number(activeRecord.apkSize || 0);

    if (!apkUrl && !storageKey) {
      return res.status(404).json({
        success: false,
        message: `No published APK release is currently available for ${target}.`,
      });
    }

    // Non-blocking APK download request tracking
    try {
      const AppAnalyticsEvent = require('../analytics/app-analytics-event-model');
      AppAnalyticsEvent.create({
        eventType: 'apk_download_request',
        appTarget: target,
        platform: 'website',
        releaseId: activeRecord._id ? String(activeRecord._id) : null,
        versionCode: activeRecord.versionCode ? Number(activeRecord.versionCode) : null,
        downloadSource: String(req.query.source || req.headers.referer || 'direct').slice(0, 64),
      }).catch(() => {});
    } catch (_) { /* non-blocking */ }

    const brandName =
      activeRecord.appLabel ||
      config?.[`${target}Branding`]?.appName ||
      (target === 'customer' ? 'Raj Electrical Service' : 'Raj Provider');
    const cleanBrand = String(brandName)
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const cleanVer = String(activeRecord.versionName || '')
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '');
    const downloadName = cleanBrand
      ? (cleanVer ? `${cleanBrand}-v${cleanVer}.apk` : `${cleanBrand}.apk`)
      : `app-${target}-release.apk`;
    const sendApkHeaders = (contentLength) => {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      if (contentLength && Number(contentLength) > 0) {
        res.setHeader('Content-Length', String(contentLength));
      }
    };

    if (storageProvider === 'gridfs' && storageKey) {
      const grid = await openGridFSDownloadStream(storageKey);
      if (!grid) {
        return res.status(404).json({
          success: false,
          message: 'APK binary file not found on storage.',
        });
      }
      sendApkHeaders(grid.size || apkSize);
      req.on('close', () => {
        if (!res.writableEnded) grid.stream.destroy();
      });
      grid.stream.on('error', (err) => {
        if (!res.headersSent) {
          res.status(502).json({ success: false, message: `Failed to stream APK: ${err.message}` });
        }
      });
      return grid.stream.pipe(res);
    }

    if (storageProvider === 'r2' && storageKey) {
      const check = await checkApkAvailability({ storageProvider: 'r2', storageKey });
      if (!check.available) {
        return res.status(404).json({
          success: false,
          message: `APK binary file not found on storage (${check.reason}).`,
        });
      }
      const signedUrl = await getR2SignedDownloadUrl(storageKey, downloadName, 300);
      return res.redirect(302, signedUrl);
    }

    let fetchUrl = apkUrl;
    if (storageProvider === 'cloudinary' && storageKey && isCloudinaryConfigured()) {
      const check = await checkApkAvailability({ storageProvider: 'cloudinary', storageKey });
      if (!check.available) {
        return res.status(404).json({
          success: false,
          message: `APK binary file not found on storage (${check.reason}).`,
        });
      }
      fetchUrl = getCloudinaryDownloadUrl(storageKey);
    } else if (isCloudinaryConfigured() && /res\.cloudinary\.com\/[^/]+\/raw\/upload\//i.test(apkUrl)) {
      const match = apkUrl.match(/\/raw\/upload\/(?:v\d+\/)?(.+)$/i);
      if (match && match[1]) {
        const publicId = decodeURIComponent(match[1]);
        fetchUrl = cloudinary.utils.private_download_url(publicId, '', {
          resource_type: 'raw',
          type: 'upload',
          expires_at: Math.floor(Date.now() / 1000) + 300,
        });
      }
    }

    if (fetchUrl.startsWith('https://') && !isCloudinaryConfigured()) {
      return res.redirect(302, fetchUrl);
    }
    if (fetchUrl.startsWith('https://') && !/res\.cloudinary\.com\/[^/]+\/raw\/upload\//i.test(fetchUrl)) {
      return res.redirect(302, fetchUrl);
    }
    if (fetchUrl.startsWith('https://') || fetchUrl.startsWith('http://')) {
      const client = fetchUrl.startsWith('https://') ? https : http;
      const upstreamReq = client.get(fetchUrl, (upstreamRes) => {
        if (upstreamRes.statusCode >= 300 && upstreamRes.statusCode < 400 && upstreamRes.headers.location) {
          upstreamRes.resume();
          return res.redirect(302, upstreamRes.headers.location);
        }
        if (upstreamRes.statusCode !== 200) {
          upstreamRes.resume();
          return res.status(502).json({
            success: false,
            message: `Upstream APK storage returned HTTP ${upstreamRes.statusCode}.`,
          });
        }
        sendApkHeaders(upstreamRes.headers['content-length'] || apkSize);
        upstreamRes.pipe(res);
      });
      upstreamReq.on('error', (err) => {
        if (!res.headersSent) {
          res.status(502).json({ success: false, message: `Failed to stream APK: ${err.message}` });
        }
      });
      return;
    }

    const safeBase = path.basename(apkUrl);
    const localPath = path.join(__dirname, '../../uploads/apk', safeBase);
    if (!fs.existsSync(localPath)) {
      return res.status(404).json({
        success: false,
        message: 'APK binary file not found on storage.',
      });
    }
    const stat = fs.statSync(localPath);
    sendApkHeaders(stat.size || apkSize);
    return fs.createReadStream(localPath).pipe(res);
  } catch (error) {
    global.logger.error(`[RemoteConfigController.downloadPublishedApk] ${error.message}`, error);
    next(error);
  }
};

const {
  reconcileMaintenanceLifecycle,
  createScheduleEntry,
  updateScheduleEntry,
  transitionScheduleStatus,
} = require('./maintenance-service');

const createMaintenanceSchedule = async (req, res) => {
  try {
    const entry = await createScheduleEntry(req.body || {}, req.admin);
    return res.status(201).json({ success: true, message: 'Maintenance schedule saved.', data: entry });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Invalid maintenance schedule.' });
  }
};

const updateMaintenanceSchedule = async (req, res) => {
  try {
    const entry = await updateScheduleEntry(req.params.scheduleId, req.body || {}, req.admin);
    return res.status(200).json({ success: true, message: 'Maintenance schedule updated.', data: entry });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Failed to update schedule.' });
  }
};

const cancelMaintenanceSchedule = async (req, res) => {
  try {
    const entry = await transitionScheduleStatus(req.params.scheduleId, 'cancelled', req.admin);
    return res.status(200).json({ success: true, message: 'Scheduled maintenance cancelled.', data: entry });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Failed to cancel schedule.' });
  }
};

const completeMaintenanceSchedule = async (req, res) => {
  try {
    const entry = await transitionScheduleStatus(req.params.scheduleId, 'completed', req.admin);
    return res.status(200).json({ success: true, message: 'Maintenance ended and services restored.', data: entry });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Failed to complete maintenance.' });
  }
};

module.exports = {
  getAdminRemoteConfig,
  updateRemoteConfig,
  resetRemoteConfig,
  rollbackRemoteConfig,
  uploadRemoteConfigAsset,
  inspectApkRelease,
  uploadApkRelease,
  registerApkRelease,
  updateReleaseStatus,
  verifyReleaseStorage,
  downloadPublishedApk,
  createMaintenanceSchedule,
  updateMaintenanceSchedule,
  cancelMaintenanceSchedule,
  completeMaintenanceSchedule,
  reconcileMaintenanceLifecycle,
};
