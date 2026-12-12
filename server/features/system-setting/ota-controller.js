const crypto = require('crypto');
const fs = require('fs');
const mongoose = require('mongoose');
const { SystemConfig } = require('./system-setting-model');
const { getCachedConfig, clearSystemConfigCache } = require('./system-setting-controller');
const { emitConfigUpdated } = require('../../shared/socket/realtime-events');
const { ALLOWED_APP_IDS, isSafeUrl, recordConfigAudit } = require('./remote-config-service');
const {
  uploadApkToGridFS,
  openGridFSDownloadStream,
  checkApkAvailability,
} = require('../../shared/services/apk-storage-service');

const VALID_OTA_TARGETS = ['customer', 'provider'];

const buildCanonicalManifestString = ({ target, bundleVersion, minNativeVersionCode, sha256 }) =>
  `${target}:${Number(bundleVersion)}:${Number(minNativeVersionCode)}:${String(sha256).toLowerCase()}`;

/**
 * Sign canonical OTA manifest string with private key (Ed25519 or RSA-SHA256 PEM).
 */
const signOtaManifest = (payload, privateKeyPem) => {
  if (!privateKeyPem) {
    throw new Error('OTA_SIGNING_PRIVATE_KEY is not configured on the server.');
  }
  const normalizedPem = privateKeyPem.replace(/\\n/g, '\n');
  const message = Buffer.from(buildCanonicalManifestString(payload), 'utf8');
  const keyObj = crypto.createPrivateKey(normalizedPem);
  if (keyObj.asymmetricKeyType === 'ed25519') {
    return crypto.sign(null, message, keyObj).toString('base64');
  }
  return crypto.sign('sha256', message, keyObj).toString('base64');
};

const verifyOtaSignature = (payload, signatureB64, publicKeyPem) => {
  if (!publicKeyPem || !signatureB64) return false;
  const normalizedPem = publicKeyPem.replace(/\\n/g, '\n');
  const message = Buffer.from(buildCanonicalManifestString(payload), 'utf8');
  const sigBuf = Buffer.from(signatureB64, 'base64');
  const keyObj = crypto.createPublicKey(normalizedPem);
  if (keyObj.asymmetricKeyType === 'ed25519') {
    return crypto.verify(null, message, keyObj, sigBuf);
  }
  return crypto.verify('sha256', message, keyObj, sigBuf);
};

/**
 * Public OTA Manifest Check Endpoint
 * GET /api/system-setting/ota/manifest?target=customer|provider&nativeVersionCode=1&currentBundleVersion=1
 */
const getOtaManifest = async (req, res, next) => {
  try {
    const target = String(req.query.target || '').trim().toLowerCase();
    if (!VALID_OTA_TARGETS.includes(target)) {
      return res.status(400).json({ success: false, message: 'Invalid OTA target. Expected customer or provider.' });
    }

    const nativeVersionCode = parseInt(String(req.query.nativeVersionCode || '1'), 10) || 1;
    const currentBundleVersion = parseInt(String(req.query.currentBundleVersion || '1'), 10) || 1;

    const config = await getCachedConfig();
    const channel = config?.otaUpdates?.[target];

    if (
      !channel ||
      channel.status !== 'published' ||
      !channel.bundleUrl ||
      !channel.sha256 ||
      !channel.signature
    ) {
      return res.status(200).json({ success: true, updateAvailable: false });
    }

    const latestVersion = Number(channel.latestBundleVersion || 1);
    const minNative = Number(channel.minNativeVersionCode || 1);

    if (latestVersion <= currentBundleVersion) {
      return res.status(200).json({
        success: true,
        updateAvailable: false,
        latestBundleVersion: latestVersion,
      });
    }

    if (nativeVersionCode < minNative) {
      return res.status(200).json({
        success: true,
        updateAvailable: false,
        requiresNativeUpdate: true,
        minNativeVersionCode: minNative,
      });
    }

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.status(200).json({
      success: true,
      updateAvailable: true,
      manifest: {
        target,
        appId: ALLOWED_APP_IDS[target],
        bundleVersion: latestVersion,
        minNativeVersionCode: minNative,
        bundleUrl: channel.bundleUrl,
        sha256: channel.sha256,
        signature: channel.signature,
        bundleSize: Number(channel.bundleSize || 0),
        releaseNotes: channel.releaseNotes || '',
        publishedAt: channel.publishedAt,
      },
    });
  } catch (error) {
    global.logger.error(`[OtaController.getOtaManifest] ${error.message}`, error);
    next(error);
  }
};

/**
 * Public OTA Telemetry Endpoint (records downloads, activations, and auto-rollback failure reports)
 */
const recordOtaTelemetry = async (req, res, next) => {
  try {
    const { target, event, bundleVersion, nativeVersionCode, reason } = req.body || {};
    if (!VALID_OTA_TARGETS.includes(target) || !['download', 'activation', 'failure'].includes(event)) {
      return res.status(400).json({ success: false, message: 'Invalid telemetry payload.' });
    }

    await saveSystemConfigWithRetry((config) => {
      if (!config.otaUpdates) config.otaUpdates = {};
      if (!config.otaUpdates[target]) config.otaUpdates[target] = { adoptionStats: {}, failedReports: [] };
      const ch = config.otaUpdates[target];
      if (!ch.adoptionStats) ch.adoptionStats = { downloads: 0, activations: 0, failures: 0 };

      if (event === 'download') ch.adoptionStats.downloads = (ch.adoptionStats.downloads || 0) + 1;
      if (event === 'activation') ch.adoptionStats.activations = (ch.adoptionStats.activations || 0) + 1;
      if (event === 'failure') {
        ch.adoptionStats.failures = (ch.adoptionStats.failures || 0) + 1;
        if (!Array.isArray(ch.failedReports)) ch.failedReports = [];
        ch.failedReports.unshift({
          bundleVersion: Number(bundleVersion) || 0,
          nativeVersionCode: Number(nativeVersionCode) || 0,
          reason: String(reason || 'Activation failed / rolled back').slice(0, 300),
          timestamp: new Date(),
        });
        if (ch.failedReports.length > 50) {
          ch.failedReports = ch.failedReports.slice(0, 50);
        }
      }

      config.markModified('otaUpdates');
    });
    clearSystemConfigCache();

    res.status(200).json({ success: true });
  } catch (error) {
    global.logger?.error(`[OtaController.recordOtaTelemetry] ${error.message}`, error);
    next(error);
  }
};

/**
 * Persist SystemConfig mutations with optimistic-concurrency retry on Mongoose VersionError
 * (prevents VersionError when long-running GridFS uploads overlap with concurrent SystemConfig updates).
 */
const saveSystemConfigWithRetry = async (mutateFn, maxRetries = 3) => {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    let latestConfig = await SystemConfig.findOne();
    if (!latestConfig) {
      latestConfig = new SystemConfig({ companyName: 'Raj Electrical Services' });
    }
    await mutateFn(latestConfig);
    try {
      await latestConfig.save();
      return latestConfig;
    } catch (err) {
      if (err?.name === 'VersionError' && attempt < maxRetries) {
        continue;
      }
      throw err;
    }
  }
};

/**
 * Publish an OTA Frontend Bundle (Admin or CI/CD deploy token)
 * Supports uploading a .zip bundle OR registering an HTTPS bundleUrl + sha256 + signature.
 */
const publishOtaBundle = async (req, res, next) => {
  const tempPath = req.file?.path;
  try {
    const target = String(req.body.target || '').trim().toLowerCase();
    if (!VALID_OTA_TARGETS.includes(target)) {
      return res.status(400).json({ success: false, message: 'Target must be "customer" or "provider".' });
    }

    let config = await SystemConfig.findOne();
    if (!config) {
      config = new SystemConfig({ companyName: 'Raj Electrical Services' });
    }
    if (!config.otaUpdates) config.otaUpdates = {};
    if (!config.otaUpdates[target]) config.otaUpdates[target] = { latestBundleVersion: 1, history: [] };

    const channel = config.otaUpdates[target];
    const currentLatest = Number(channel.latestBundleVersion || 1);
    const requestedVersion = req.body.bundleVersion ? Number(req.body.bundleVersion) : currentLatest + 1;
    const minNativeVersionCode = Number(req.body.minNativeVersionCode || 1);
    const releaseNotes = String(req.body.releaseNotes || '').trim();

    if (!Number.isInteger(requestedVersion) || requestedVersion <= currentLatest) {
      return res.status(400).json({
        success: false,
        message: `Downgrade/replay rejected: bundleVersion (${requestedVersion}) must be greater than current (${currentLatest}).`,
      });
    }

    let bundleUrl = String(req.body.bundleUrl || '').trim();
    let sha256 = String(req.body.sha256 || '').trim().toLowerCase();
    let bundleSize = Number(req.body.bundleSize || 0);
    let signature = String(req.body.signature || '').trim();

    if (req.file) {
      const buf = fs.readFileSync(tempPath);
      if (buf.length < 256 || buf.subarray(0, 4).toString('hex').toLowerCase() !== '504b0304') {
        return res.status(400).json({ success: false, message: 'Security Alert: Uploaded OTA bundle is not a valid ZIP archive.' });
      }
      sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      bundleSize = buf.length;

      if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({
          success: false,
          message: 'Persistent OTA storage (MongoDB GridFS) is currently unavailable.',
        });
      }
      const gridResult = await uploadApkToGridFS(
        tempPath,
        target,
        requestedVersion,
        { sha256, appId: ALLOWED_APP_IDS[target] },
        'otas'
      );
      bundleUrl = `/api/system-setting/ota/download/${target}/${gridResult.storageKey}`;
    } else {
      if (!bundleUrl || !isSafeUrl(bundleUrl)) {
        return res.status(400).json({ success: false, message: 'Valid HTTPS bundleUrl is required.' });
      }
      if (!/^[a-f0-9]{64}$/.test(sha256)) {
        return res.status(400).json({ success: false, message: 'Valid 64-char SHA-256 hex digest is required.' });
      }
      const extCheck = await checkApkAvailability({ apkUrl: bundleUrl });
      if (!extCheck.available) {
        return res.status(400).json({
          success: false,
          message: `External OTA bundleUrl could not be verified (${extCheck.reason || 'Unreachable'}).`,
        });
      }
      if (!bundleSize && extCheck.size > 0) {
        bundleSize = extCheck.size;
      }
    }

    if (!signature) {
      const privateKey = process.env.OTA_SIGNING_PRIVATE_KEY;
      if (!privateKey) {
        return res.status(400).json({
          success: false,
          message: 'Signature missing and OTA_SIGNING_PRIVATE_KEY is not configured on the server.',
        });
      }
      signature = signOtaManifest(
        { target, bundleVersion: requestedVersion, minNativeVersionCode, sha256 },
        privateKey
      );
    } else if (process.env.OTA_SIGNING_PUBLIC_KEY) {
      const ok = verifyOtaSignature(
        { target, bundleVersion: requestedVersion, minNativeVersionCode, sha256 },
        signature,
        process.env.OTA_SIGNING_PUBLIC_KEY
      );
      if (!ok) {
        return res.status(400).json({ success: false, message: 'Security Alert: Provided OTA signature failed public-key verification.' });
      }
    }

    const entry = {
      bundleVersion: requestedVersion,
      minNativeVersionCode,
      bundleUrl,
      sha256,
      signature,
      bundleSize,
      releaseNotes,
      publishedAt: new Date(),
      publishedBy: req.admin?.email || 'CI/CD Pipeline',
      status: 'published',
    };

    const savedConfig = await saveSystemConfigWithRetry((freshConfig) => {
      if (!freshConfig.otaUpdates) freshConfig.otaUpdates = {};
      if (!freshConfig.otaUpdates[target]) freshConfig.otaUpdates[target] = { latestBundleVersion: 1, history: [] };
      const freshChannel = freshConfig.otaUpdates[target];
      const freshLatest = Number(freshChannel.latestBundleVersion || 1);

      if (requestedVersion <= freshLatest) {
        const err = new Error(`Downgrade/replay rejected: bundleVersion (${requestedVersion}) must be greater than current (${freshLatest}).`);
        err.status = 400;
        throw err;
      }

      if (Array.isArray(freshChannel.history)) {
        freshChannel.history.forEach((h) => {
          if (h.status === 'published') h.status = 'superseded';
        });
      } else {
        freshChannel.history = [];
      }

      freshChannel.history.unshift(entry);
      if (freshChannel.history.length > 30) {
        freshChannel.history = freshChannel.history.slice(0, 30);
      }

      Object.assign(freshChannel, {
        latestBundleVersion: requestedVersion,
        minNativeVersionCode,
        bundleUrl,
        sha256,
        signature,
        bundleSize,
        releaseNotes,
        publishedAt: entry.publishedAt,
        status: 'published',
      });

      freshConfig.markModified('otaUpdates');
      recordConfigAudit(freshConfig, {
        changedSetting: `otaUpdates.${target}.publish`,
        previousValue: { bundleVersion: freshLatest },
        newValue: { bundleVersion: requestedVersion, sha256, minNativeVersionCode },
        target,
        admin: req.admin || { email: 'CI/CD Pipeline' },
      });
    });

    clearSystemConfigCache();

    emitConfigUpdated({
      eventType: 'ota.published',
      target,
      scope: 'ota',
      configVersion: savedConfig.remoteConfigVersion,
      data: { target, bundleVersion: requestedVersion, minNativeVersionCode },
    });
    const sendNotif = req.body.sendNotification !== false && req.body.sendNotification !== 'false';
    require('../notification/notification-service')
      .dispatchReleaseUpdatePush({ target, kind: 'ota', versionCode: requestedVersion, releaseNotes, sendNotification: sendNotif })
      .catch(() => {});

    res.status(201).json({
      success: true,
      message: `${target} OTA bundle v${requestedVersion} signed and published.`,
      data: entry,
    });
  } catch (error) {
    global.logger.error(`[OtaController.publishOtaBundle] ${error.message}`, error);
    next(error);
  } finally {
    if (tempPath && fs.existsSync(tempPath)) {
      fs.unlink(tempPath, () => {});
    }
  }
};

/**
 * Public OTA Bundle Download Endpoint (Persistent GridFS 'otas' bucket)
 * GET /api/system-setting/ota/download/:target/:fileId
 */
const downloadOtaBundle = async (req, res, next) => {
  try {
    const target = String(req.params.target || '').trim().toLowerCase();
    const fileId = String(req.params.fileId || '').trim();
    if (!VALID_OTA_TARGETS.includes(target) || !fileId) {
      return res.status(400).json({ success: false, message: 'Invalid OTA download parameters.' });
    }
    const grid = await openGridFSDownloadStream(fileId, 'otas');
    if (!grid) {
      return res.status(404).json({ success: false, message: 'OTA bundle file not found on storage.' });
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="ota-${target}.zip"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (grid.size > 0) {
      res.setHeader('Content-Length', String(grid.size));
    }
    req.on('close', () => {
      if (!res.writableEnded) grid.stream.destroy();
    });
    grid.stream.on('error', (err) => {
      if (!res.headersSent) {
        res.status(502).json({ success: false, message: `Failed to stream OTA bundle: ${err.message}` });
      }
    });
    return grid.stream.pipe(res);
  } catch (error) {
    global.logger.error(`[OtaController.downloadOtaBundle] ${error.message}`, error);
    next(error);
  }
};

/**
 * Rollback OTA bundle to a previous version in history.
 * Re-publishes the target bundle with a new monotonic bundleVersion so installed apps accept it safely.
 */
const rollbackOtaBundle = async (req, res, next) => {
  try {
    const { target, toBundleVersion } = req.body || {};
    if (!VALID_OTA_TARGETS.includes(target)) {
      return res.status(400).json({ success: false, message: 'Invalid OTA target.' });
    }

    const config = await SystemConfig.findOne();
    const channel = config?.otaUpdates?.[target];
    if (!channel || !Array.isArray(channel.history)) {
      return res.status(404).json({ success: false, message: 'No OTA history found.' });
    }

    const targetItem = channel.history.find((h) => Number(h.bundleVersion) === Number(toBundleVersion));
    if (!targetItem || !targetItem.bundleUrl || !targetItem.sha256) {
      return res.status(404).json({ success: false, message: `Bundle v${toBundleVersion} not found in history.` });
    }

    const currentLatest = Number(channel.latestBundleVersion || 1);
    const nextVersion = currentLatest + 1;
    const privateKey = process.env.OTA_SIGNING_PRIVATE_KEY;
    if (!privateKey) {
      return res.status(400).json({
        success: false,
        message: 'OTA_SIGNING_PRIVATE_KEY is required on the server to sign a rollback manifest.',
      });
    }

    const signature = signOtaManifest(
      {
        target,
        bundleVersion: nextVersion,
        minNativeVersionCode: targetItem.minNativeVersionCode || 1,
        sha256: targetItem.sha256,
      },
      privateKey
    );

    channel.history.forEach((h) => {
      if (h.status === 'published') h.status = 'rolled_back';
    });

    const rollbackEntry = {
      bundleVersion: nextVersion,
      minNativeVersionCode: targetItem.minNativeVersionCode || 1,
      bundleUrl: targetItem.bundleUrl,
      sha256: targetItem.sha256,
      signature,
      bundleSize: targetItem.bundleSize || 0,
      releaseNotes: `Rollback to v${toBundleVersion}: ${targetItem.releaseNotes || ''}`.trim(),
      publishedAt: new Date(),
      publishedBy: req.admin?.email || 'Admin',
      status: 'published',
    };

    channel.history.unshift(rollbackEntry);
    Object.assign(channel, {
      latestBundleVersion: nextVersion,
      minNativeVersionCode: rollbackEntry.minNativeVersionCode,
      bundleUrl: rollbackEntry.bundleUrl,
      sha256: rollbackEntry.sha256,
      signature,
      bundleSize: rollbackEntry.bundleSize,
      releaseNotes: rollbackEntry.releaseNotes,
      publishedAt: rollbackEntry.publishedAt,
      status: 'published',
    });

    config.markModified('otaUpdates');
    recordConfigAudit(config, {
      changedSetting: `otaUpdates.${target}.rollback`,
      previousValue: { bundleVersion: currentLatest },
      newValue: { bundleVersion: nextVersion, rolledBackTo: Number(toBundleVersion) },
      target,
      admin: req.admin,
    });

    await config.save();
    clearSystemConfigCache();

    emitConfigUpdated({
      eventType: 'ota.published',
      target,
      scope: 'ota',
      configVersion: config.remoteConfigVersion,
      data: { target, bundleVersion: nextVersion, rollback: true },
    });

    res.status(200).json({
      success: true,
      message: `Rolled back ${target} OTA to v${toBundleVersion} (published as v${nextVersion}).`,
      data: rollbackEntry,
    });
  } catch (error) {
    global.logger.error(`[OtaController.rollbackOtaBundle] ${error.message}`, error);
    next(error);
  }
};

module.exports = {
  buildCanonicalManifestString,
  signOtaManifest,
  verifyOtaSignature,
  getOtaManifest,
  downloadOtaBundle,
  recordOtaTelemetry,
  publishOtaBundle,
  rollbackOtaBundle,
};
