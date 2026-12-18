const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  validateThemePayload,
  validateMaintenanceSchedule,
  isTargetInMaintenance,
  isSafeUrl,
  buildPublicConfig,
  resolveTargetBranding,
  verifyApkFile,
  extractZipEntry,
  parseAndroidBinaryManifest,
  applyDomainRollback,
  recordConfigAudit,
  saveConfigSnapshot,
} = require('../features/system-setting/remote-config-service');
const sharp = require('sharp');
const {
  signOtaManifest,
  verifyOtaSignature,
} = require('../features/system-setting/ota-controller');
const {
  resolveMetadataForPath,
  generateOgImagePng,
  renderOgHtmlDocument,
} = require('../features/system-setting/seo-og-service');

describe('Centralized Remote Config & Security Service', () => {
  test('buildPublicConfig never exposes sensitive internal settings or drafts', () => {
    const mockDoc = {
      companyName: 'Raj Electrical Services',
      remoteConfigVersion: 5,
      securitySettings: { maxLoginAttempts: 5, otpExpiryMinutes: 10 },
      emailTemplates: { forgotPasswordOtp: { subject: 'Secret' } },
      commissionSettings: { defaultCommission: 12 },
      configAuditLogs: [{ adminEmail: 'admin@raj.com', changedSetting: 'theme' }],
      configSnapshots: [{ configVersion: 4, snapshot: {} }],
      customerBranding: { appName: 'Raj Customer', tagline: 'Fast Service' },
      appReleases: {
        customer: {
          latestVersionName: '1.0.0',
          latestVersionCode: 1,
          minSupportedVersionCode: 1,
          history: [
            { releaseId: 'r1', versionName: '1.0.0', versionCode: 1, status: 'published', verified: true, apkUrl: 'https://cdn.example.com/c1.apk' },
            { releaseId: 'r2', versionName: '2.0.0', versionCode: 2, status: 'draft', verified: true, apkUrl: 'https://cdn.example.com/c2-draft.apk' },
          ],
        },
        provider: {
          latestVersionName: '1.0.0',
          latestVersionCode: 1,
          minSupportedVersionCode: 1,
          history: [],
        },
      },
    };

    const pub = buildPublicConfig(mockDoc, 'customer');
    expect(pub.securitySettings).toBeUndefined();
    expect(pub.emailTemplates).toBeUndefined();
    expect(pub.commissionSettings).toBeUndefined();
    expect(pub.configAuditLogs).toBeUndefined();
    expect(pub.configSnapshots).toBeUndefined();
    expect(pub.resolvedBranding.appName).toBe('Raj Customer');
    // Must expose published v1.0.0, NEVER draft v2.0.0
    expect(pub.appReleases.customer.latestVersionCode).toBe(1);
    expect(pub.appReleases.customer.apkUrl).toBe('https://cdn.example.com/c1.apk');
  });

  test('validateThemePayload rejects invalid hex colors and low WCAG contrast', () => {
    const badHex = validateThemePayload({ light: { primary: 'not-a-color' }, dark: {} });
    expect(badHex.valid).toBe(false);

    const lowContrast = validateThemePayload({
      light: { primary: '#FFFFFF', primaryForeground: '#F9FAFB' },
      dark: {},
    });
    expect(lowContrast.valid).toBe(false);

    const good = validateThemePayload({
      light: { primary: '#0D9488', primaryForeground: '#FFFFFF' },
      dark: { background: '#0F172A' },
    });
    expect(good.valid).toBe(true);
    expect(good.themeSettings.light.primary).toBe('#0D9488');
  });

  test('isSafeUrl blocks javascript: and data: URLs while allowing HTTPS and relative paths', () => {
    expect(isSafeUrl('https://cdn.example.com/logo.png')).toBe(true);
    expect(isSafeUrl('/downloads/apk/app.apk')).toBe(true);
    expect(isSafeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeUrl('//evil.com/phish.apk')).toBe(false);
  });

  test('resolveTargetBranding merges common defaults with target-specific overrides', () => {
    const doc = {
      companyName: 'Raj Electrical Services',
      phone: '+91-9999999999',
      customerBranding: { appName: 'Raj Customer App' },
      providerBranding: { appName: 'Raj Partner App', supportPhone: '+91-8888888888' },
    };
    const cust = resolveTargetBranding(doc, 'customer');
    const prov = resolveTargetBranding(doc, 'provider');
    expect(cust.appName).toBe('Raj Customer App');
    expect(cust.supportPhone).toBe('+91-9999999999');
    expect(prov.appName).toBe('Raj Partner App');
    expect(prov.supportPhone).toBe('+91-8888888888');
  });

  test('verifyApkFile rejects non-ZIP/non-APK binary files', () => {
    const tmpFile = path.join(os.tmpdir(), `fake-${Date.now()}.apk`);
    fs.writeFileSync(tmpFile, Buffer.alloc(2048, 0x41)); // 'AAAA...' not PK\x03\x04
    try {
      expect(() => verifyApkFile(tmpFile, 'customer')).toThrow(/not a valid APK/i);
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  test('parseAndroidBinaryManifest extracts packageId, versionCode, and versionName from release APK without aapt2', () => {
    const customerApk = path.resolve(__dirname, '../../releases/customer/app-customer-release.apk');
    if (fs.existsSync(customerApk)) {
      const buf = fs.readFileSync(customerApk);
      const manifestBuf = extractZipEntry(buf, 'AndroidManifest.xml');
      const parsed = parseAndroidBinaryManifest(manifestBuf);
      expect(parsed).toEqual(
        expect.objectContaining({
          packageId: 'com.rajelectrical.customer',
          versionCode: expect.any(Number),
          versionName: expect.any(String),
          isDebuggable: false,
        })
      );
      expect(parsed.versionCode).toBeGreaterThanOrEqual(1);
    }
  });

  test('OTA manifest RSA-SHA256 signing verifies valid payload and rejects tampering/wrong channel', () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    const payload = {
      target: 'customer',
      bundleVersion: 2,
      minNativeVersionCode: 1,
      sha256: 'a'.repeat(64),
    };

    const sig = signOtaManifest(payload, privateKey);
    expect(verifyOtaSignature(payload, sig, publicKey)).toBe(true);

    // Tampered sha256 must fail
    expect(verifyOtaSignature({ ...payload, sha256: 'b'.repeat(64) }, sig, publicKey)).toBe(false);
    // Cross-channel replay (customer sig used for provider) must fail
    expect(verifyOtaSignature({ ...payload, target: 'provider' }, sig, publicKey)).toBe(false);
    // Downgrade bundleVersion tamper must fail
    expect(verifyOtaSignature({ ...payload, bundleVersion: 1 }, sig, publicKey)).toBe(false);
  });

  test('resolveMetadataForPath & renderOgHtmlDocument escape HTML and protect private routes', async () => {
    const mockConfig = {
      companyName: 'Raj <script>alert(1)</script> Services',
      remoteConfigVersion: 3,
      seoSettings: { siteUrl: 'https://rajelectricalservices.vercel.app' },
    };

    const custMeta = await resolveMetadataForPath({
      pathname: '/download/customer',
      config: mockConfig,
    });
    expect(custMeta.canonicalUrl).toBe('https://rajelectricalservices.vercel.app/download/customer');
    expect(custMeta.image).toContain('/api/system-setting/seo/og-image.png');
    expect(custMeta.robots).toBe('index, follow');

    const html = renderOgHtmlDocument(custMeta);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');

    const adminMeta = await resolveMetadataForPath({
      pathname: '/admin/dashboard',
      config: mockConfig,
    });
    expect(adminMeta.robots).toBe('noindex, nofollow');
  });

  test('generateOgImagePng renders a valid 1200x630 PNG buffer', async () => {
    const png = await generateOgImagePng({
      config: { companyName: 'Raj Electrical Services', remoteConfigVersion: 1 },
      type: 'customer_app',
    });
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe('png');
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);
  }, 30000);

  test('validateThemePayload supports targetOverrides and semantic tokens', () => {
    const res = validateThemePayload({
      light: { primary: '#0D9488', primaryForeground: '#FFFFFF', sidebarBackground: '#FFFFFF' },
      dark: { background: '#0F172A', card: '#1E293B' },
      targetOverrides: {
        customer: { light: { primary: '#2563EB', primaryForeground: '#FFFFFF' }, dark: {} },
        provider: { light: { primary: '#EA580C', primaryForeground: '#FFFFFF' }, dark: {} },
      },
    });
    expect(res.valid).toBe(true);
    expect(res.themeSettings.targetOverrides.customer.light.primary).toBe('#2563EB');
    expect(res.themeSettings.targetOverrides.provider.light.primary).toBe('#EA580C');
  });

  test('independent maintenance enforces channel isolation, schedule bounds, and auto-expiration', () => {
    const badSched = validateMaintenanceSchedule({
      customer: {
        enabled: true,
        scheduledStart: '2026-12-10T12:00:00Z',
        expectedEnd: '2026-12-10T11:00:00Z',
      },
    });
    expect(badSched.valid).toBe(false);

    const now = new Date('2026-12-10T12:00:00Z').getTime();
    const maint = {
      customer: { enabled: true },
      provider: { enabled: false },
      customerWeb: { enabled: false },
      web: { enabled: true, scheduledStart: '2026-12-10T13:00:00Z', expectedEnd: '2026-12-10T14:00:00Z' },
      providerWeb: { enabled: true, scheduledStart: '2026-12-10T10:00:00Z', expectedEnd: '2026-12-10T11:00:00Z', autoExpire: true },
    };

    expect(isTargetInMaintenance(maint, 'customer', now)).toBe(true);
    expect(isTargetInMaintenance(maint, 'provider', now)).toBe(false);
    expect(isTargetInMaintenance(maint, 'customerWeb', now)).toBe(false);
    expect(isTargetInMaintenance(maint, 'web', now)).toBe(false); // scheduled in future
    expect(isTargetInMaintenance(maint, 'providerWeb', now)).toBe(false); // auto-expired
  });

  test('applyDomainRollback restores Branding while preserving maintenance, featureFlags, wallet, commission, and security', () => {
    const doc = {
      logo: 'https://cdn.example.com/new-logo.png',
      webBranding: { appName: 'New Web Name' },
      maintenanceMode: { customer: { enabled: true, message: 'Scheduled upgrade' } },
      featureFlags: { walletEnabled: true, referralDisplay: false },
      walletSettings: { minWithdrawal: 500 },
      commissionSettings: { defaultRate: 15 },
      securitySettings: { jwtExpiry: '7d' },
      markModified: jest.fn(),
    };
    const snap = {
      logo: 'https://cdn.example.com/old-logo.png',
      webBranding: { appName: 'Old Web Name' },
      maintenanceMode: { customer: { enabled: false, message: '' } },
    };

    const applied = applyDomainRollback(doc, snap, ['Branding']);
    expect(applied.restoredFields.length).toBeGreaterThan(0);
    expect(applied.changes.length).toBeGreaterThan(0);
    expect(doc.logo).toBe('https://cdn.example.com/old-logo.png');
    expect(doc.webBranding.appName).toBe('Old Web Name');
    expect(doc.maintenanceMode.customer.enabled).toBe(true);
    expect(doc.featureFlags.walletEnabled).toBe(true);
    expect(doc.walletSettings.minWithdrawal).toBe(500);
    expect(doc.commissionSettings.defaultRate).toBe(15);
    expect(doc.securitySettings.jwtExpiry).toBe('7d');
  });

  test('recordConfigAudit groups multi-field changes into one versioned entry, preserves history, and strips secrets', () => {
    const doc = {
      remoteConfigVersion: 4,
      configAuditLogs: [
        { configVersion: 4, changedSetting: 'masterAssets', description: 'Prior entry' },
      ],
      configSnapshots: [],
      logo: 'https://cdn.example.com/logo.png',
      jwtSecret: 'do-not-leak',
      razorpaySecret: 'secret-key',
      markModified: jest.fn(),
    };

    saveConfigSnapshot(doc, { name: 'Admin', email: 'admin@test.com' }, 'Snapshot before update');
    expect(doc.configSnapshots.length).toBe(1);
    expect(doc.configSnapshots[0].snapshot.jwtSecret).toBeUndefined();
    expect(doc.configSnapshots[0].snapshot.razorpaySecret).toBeUndefined();

    recordConfigAudit(doc, {
      changedSetting: 'webBranding, themeSettings',
      description: 'Website & PWA Branding, Theme & Appearance Colors',
      changes: [
        {
          settingKey: 'webBranding.appName',
          label: 'Web Branding App Name',
          domain: 'Branding',
          previousValue: 'Raj Old',
          newValue: 'Raj New',
        },
        {
          settingKey: 'themeSettings.light.primary',
          label: 'Theme Settings Light Primary',
          domain: 'Appearance',
          previousValue: '#1d4ed8',
          newValue: '#0d9488',
        },
      ],
      target: 'web',
      admin: { name: 'Admin', email: 'admin@test.com' },
    });

    expect(doc.remoteConfigVersion).toBe(5);
    expect(doc.configAuditLogs.length).toBe(2);
    expect(doc.configAuditLogs[0].configVersion).toBe(5);
    expect(doc.configAuditLogs[0].description).toBe('Website & PWA Branding, Theme & Appearance Colors');
    expect(doc.configAuditLogs[0].changes.length).toBe(2);
    expect(doc.configAuditLogs[1].description).toBe('Prior entry');
  });

  test('verifyApkFile extracts real metadata from signed Customer/Provider APKs and rejects cross-target or mismatched certs', () => {
    const customerApk = path.resolve(__dirname, '../../client/android/app/customer/release/app-customer-release.apk');
    const providerApk = path.resolve(__dirname, '../../client/android/app/provider/release/app-provider-release.apk');

    if (fs.existsSync(customerApk) && fs.existsSync(providerApk)) {
      const custMeta = verifyApkFile(customerApk, 'customer');
      expect(custMeta.appId).toBe('com.rajelectrical.customer');
      expect(custMeta.versionCode).toBeGreaterThanOrEqual(1);
      expect(custMeta.versionName).toBeTruthy();
      expect(custMeta.apkSize).toBeGreaterThan(1000000);
      expect(custMeta.isSigned).toBe(true);
      expect(custMeta.sha256).toMatch(/^[a-f0-9]{64}$/);

      const provMeta = verifyApkFile(providerApk, 'provider');
      expect(provMeta.appId).toBe('com.rajelectrical.provider');
      expect(provMeta.versionCode).toBeGreaterThanOrEqual(1);
      expect(provMeta.isSigned).toBe(true);

      if (custMeta.verifiedWithTools) {
        expect(() => verifyApkFile(customerApk, 'provider')).toThrow(/Package ID mismatch/);
        expect(() => verifyApkFile(providerApk, 'customer')).toThrow(/Package ID mismatch/);
        expect(() => verifyApkFile(customerApk, 'customer', 'DEADBEEF')).toThrow(/Signing certificate mismatch/);
      }
    }
  });

  test('buildPublicConfig never exposes draft or archived APK releases', () => {
    const pub = buildPublicConfig({
      companyName: 'Raj Electrical Services',
      appReleases: {
        customer: {
          history: [
            {
              releaseId: 'rel_draft',
              target: 'customer',
              appId: 'com.rajelectrical.customer',
              versionName: '2.0.0',
              versionCode: 2,
              apkUrl: 'https://cdn.example.com/draft.apk',
              apkSize: 8000000,
              sha256: 'a'.repeat(64),
              status: 'draft',
              verified: true,
            },
          ],
        },
        provider: {
          history: [
            {
              releaseId: 'rel_pub',
              target: 'provider',
              appId: 'com.rajelectrical.provider',
              versionName: '1.0.0',
              versionCode: 1,
              apkUrl: 'https://cdn.example.com/provider.apk',
              apkSize: 8418455,
              sha256: 'b'.repeat(64),
              status: 'published',
              verified: true,
            },
          ],
        },
      },
    });

    expect(pub.appReleases.customer.hasPublishedRelease).toBe(false);
    expect(pub.appReleases.customer.apkUrl).toBe('');
    expect(pub.appReleases.provider.hasPublishedRelease).toBe(true);
    expect(pub.appReleases.provider.downloadEndpoint).toBe('/api/system-setting/releases/download/provider');
    expect(pub.appReleases.provider.apkSize).toBe(8418455);
  });
});
