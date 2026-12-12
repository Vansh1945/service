const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const mongoose = require('mongoose');
const cloudinary = require('../config/cloudinary');

let S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand, getSignedUrl;
try {
  ({ S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3'));
  ({ getSignedUrl } = require('@aws-sdk/s3-request-presigner'));
} catch {
  // Handled gracefully if SDK is not installed yet
}

const getR2Config = () => {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = (process.env.R2_BUCKET_NAME || '').trim();
  const endpoint = (process.env.R2_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '')).trim();

  return { accountId, accessKeyId, secretAccessKey, bucketName, endpoint };
};

const isR2Configured = () => {
  const cfg = getR2Config();
  return Boolean(S3Client && cfg.accessKeyId && cfg.secretAccessKey && cfg.bucketName && cfg.endpoint);
};

let _s3Client = null;
const getR2Client = () => {
  if (!isR2Configured()) {
    throw new Error(
      'Cloudflare R2 persistent APK storage is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, and R2_ENDPOINT on the backend.'
    );
  }
  if (!_s3Client) {
    const cfg = getR2Config();
    _s3Client = new S3Client({
      region: 'auto',
      endpoint: cfg.endpoint,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
  }
  return _s3Client;
};

const buildApkStorageKey = (target, versionCode) => {
  const cleanTarget = target === 'provider' ? 'provider' : 'customer';
  const cleanCode = Number(versionCode) || 1;
  return `apps/${cleanTarget}/${cleanCode}/app-${cleanTarget}-release.apk`;
};

const uploadApkToR2 = async (localFilePath, target, versionCode, metadata = {}) => {
  const client = getR2Client();
  const { bucketName } = getR2Config();
  const storageKey = buildApkStorageKey(target, versionCode);
  const expectedSize = fs.statSync(localFilePath).size;

  const bodyStream = fs.createReadStream(localFilePath);
  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: storageKey,
      Body: bodyStream,
      ContentType: 'application/vnd.android.package-archive',
      ContentLength: expectedSize,
      Metadata: {
        target: String(target),
        versioncode: String(versionCode),
        sha256: String(metadata.sha256 || ''),
      },
    })
  );

  // Immediately verify uploaded object exists and matches exact byte size
  const head = await client.send(
    new HeadObjectCommand({
      Bucket: bucketName,
      Key: storageKey,
    })
  );

  if (!head || Number(head.ContentLength) !== expectedSize) {
    throw new Error(
      `R2 upload verification failed: expected ${expectedSize} bytes, got ${head?.ContentLength || 0} bytes.`
    );
  }

  return {
    storageProvider: 'r2',
    storageKey,
    bucket: bucketName,
    size: Number(head.ContentLength),
    etag: head.ETag || '',
    verifiedAt: new Date(),
  };
};

const isPrivateOrLocalHost = (hostname = '') => {
  const h = hostname.toLowerCase();
  if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local')) return true;
  if (/^10\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
};

const headExternalUrl = (urlStr, redirectsLeft = 5) =>
  new Promise((resolve) => {
    try {
      const parsed = new URL(urlStr);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return resolve({ available: false, size: 0, reason: 'Unsupported URL protocol' });
      }
      if (isPrivateOrLocalHost(parsed.hostname)) {
        return resolve({ available: false, size: 0, reason: 'Private or local network host is not allowed' });
      }
      const client = parsed.protocol === 'https:' ? https : http;
      const req = client.request(
        urlStr,
        {
          method: 'HEAD',
          timeout: 10000,
          headers: { 'User-Agent': 'RajElectrical-ReleaseVerifier/1.0' },
        },
        (res) => {
          res.resume();
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
            const nextUrl = new URL(res.headers.location, urlStr).toString();
            return resolve(headExternalUrl(nextUrl, redirectsLeft - 1));
          }
          const ok = res.statusCode >= 200 && res.statusCode < 300;
          resolve({
            available: ok,
            size: Number(res.headers['content-length'] || 0),
            reason: ok ? 'Verified' : `HTTP ${res.statusCode}`,
          });
        }
      );
      req.on('timeout', () => {
        req.destroy();
        resolve({ available: false, size: 0, reason: 'Request timed out' });
      });
      req.on('error', (err) => {
        resolve({ available: false, size: 0, reason: err.message });
      });
      req.end();
    } catch (err) {
      resolve({ available: false, size: 0, reason: err.message });
    }
  });

const isCloudinaryConfigured = () =>
  Boolean(
    (process.env.CLOUDINARY_CLOUD_NAME || '').trim() &&
    (process.env.CLOUDINARY_API_KEY || '').trim() &&
    (process.env.CLOUDINARY_API_SECRET || '').trim()
  );

const uploadApkToCloudinary = async (localFilePath, target, versionCode, metadata = {}) => {
  if (!isCloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured on the backend.');
  }
  const cleanTarget = target === 'provider' ? 'provider' : 'customer';
  const cleanCode = Number(versionCode) || 1;
  const expectedSize = fs.statSync(localFilePath).size;
  const publicId = `app-${cleanTarget}-v${cleanCode}-${Date.now()}.apk`;
  const folder = `raj-electrical/apks/${cleanTarget}`;

  const result = await cloudinary.uploader.upload(localFilePath, {
    resource_type: 'raw',
    type: 'upload',
    folder,
    public_id: publicId,
    overwrite: false,
    use_filename: false,
  });

  if (!result || !result.public_id) {
    throw new Error('Cloudinary upload failed: missing public_id in response.');
  }

  // Verify stored object exists and matches exact byte size
  const resource = await cloudinary.api.resource(result.public_id, {
    resource_type: 'raw',
    type: 'upload',
  });
  const actualBytes = Number(resource?.bytes || result.bytes || 0);
  if (actualBytes !== expectedSize) {
    throw new Error(`Cloudinary upload verification failed: expected ${expectedSize} bytes, got ${actualBytes} bytes.`);
  }

  return {
    storageProvider: 'cloudinary',
    storageKey: result.public_id,
    secureUrl: result.secure_url || '',
    size: actualBytes,
    verifiedAt: new Date(),
  };
};

const getCloudinaryDownloadUrl = (publicId) =>
  cloudinary.utils.private_download_url(publicId, '', {
    resource_type: 'raw',
    type: 'upload',
    expires_at: Math.floor(Date.now() / 1000) + 300,
  });

const checkApkAvailability = async (releaseItem = {}) => {
  const checkedAt = new Date();

  if (releaseItem.storageProvider === 'cloudinary' && releaseItem.storageKey) {
    if (!isCloudinaryConfigured()) {
      return {
        available: false,
        storageProvider: 'cloudinary',
        checkedAt,
        reason: 'Cloudinary credentials are not configured on this server.',
      };
    }
    try {
      const resource = await cloudinary.api.resource(releaseItem.storageKey, {
        resource_type: 'raw',
        type: 'upload',
      });
      return {
        available: true,
        storageProvider: 'cloudinary',
        size: Number(resource?.bytes || 0),
        checkedAt,
        reason: 'Verified in Cloudinary',
      };
    } catch (err) {
      return {
        available: false,
        storageProvider: 'cloudinary',
        checkedAt,
        reason: `Cloudinary APK missing (${err?.error?.message || err.message})`,
      };
    }
  }

  if (releaseItem.storageProvider === 'gridfs' && releaseItem.storageKey) {
    try {
      const fileDoc = await findGridFSFile(releaseItem.storageKey);
      if (fileDoc && Number(fileDoc.length) > 0) {
        return {
          available: true,
          storageProvider: 'gridfs',
          size: Number(fileDoc.length),
          checkedAt,
          reason: 'Verified in MongoDB GridFS',
        };
      }
      return {
        available: false,
        storageProvider: 'gridfs',
        checkedAt,
        reason: 'GridFS APK object not found',
      };
    } catch (err) {
      return {
        available: false,
        storageProvider: 'gridfs',
        checkedAt,
        reason: `GridFS check failed (${err.message})`,
      };
    }
  }

  if (releaseItem.storageProvider === 'r2' && releaseItem.storageKey) {
    if (!isR2Configured()) {
      return {
        available: false,
        storageProvider: 'r2',
        checkedAt,
        reason: 'R2 storage credentials are not configured on this server.',
      };
    }
    try {
      const client = getR2Client();
      const { bucketName } = getR2Config();
      const head = await client.send(
        new HeadObjectCommand({
          Bucket: bucketName,
          Key: releaseItem.storageKey,
        })
      );
      return {
        available: true,
        storageProvider: 'r2',
        size: Number(head.ContentLength || 0),
        checkedAt,
        reason: 'Verified in Cloudflare R2',
      };
    } catch (err) {
      return {
        available: false,
        storageProvider: 'r2',
        checkedAt,
        reason: `R2 object missing (${err.name || err.message})`,
      };
    }
  }

  const apkUrl = (releaseItem.apkUrl || '').trim();
  if (!apkUrl) {
    return { available: false, storageProvider: 'none', checkedAt, reason: 'No APK URL or storage key recorded' };
  }

  if (apkUrl.startsWith('https://') || apkUrl.startsWith('http://')) {
    const res = await headExternalUrl(apkUrl);
    return {
      available: res.available,
      storageProvider: /cloudinary\.com/i.test(apkUrl) ? 'cloudinary' : 'external',
      size: res.size,
      checkedAt,
      reason: res.reason,
    };
  }

  // Local ephemeral disk fallback (dev only)
  const safeBase = path.basename(apkUrl);
  const localPath = path.join(__dirname, '../../uploads/apk', safeBase);
  if (fs.existsSync(localPath)) {
    const stat = fs.statSync(localPath);
    return {
      available: true,
      storageProvider: 'local',
      size: stat.size,
      checkedAt,
      reason: 'Present on local filesystem (ephemeral)',
    };
  }

  return {
    available: false,
    storageProvider: 'local',
    checkedAt,
    reason: 'APK binary file not found on ephemeral server filesystem',
  };
};

const getGridFSBucket = (bucketName = 'apks') => {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new Error('MongoDB connection is not ready for GridFS storage.');
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName });
};

const findGridFSFile = async (storageKey, bucketName = 'apks') => {
  const bucket = getGridFSBucket(bucketName);
  if (mongoose.Types.ObjectId.isValid(storageKey)) {
    const byId = await bucket.find({ _id: new mongoose.Types.ObjectId(storageKey) }).limit(1).toArray();
    if (byId.length > 0) return byId[0];
  }
  const byName = await bucket.find({ filename: storageKey }).sort({ uploadDate: -1 }).limit(1).toArray();
  return byName[0] || null;
};

const uploadApkToGridFS = async (localFilePath, target, versionCode, metadata = {}, bucketName = 'apks') => {
  const bucket = getGridFSBucket(bucketName);
  const ext = bucketName === 'otas' ? 'zip' : 'apk';
  const storageKey =
    bucketName === 'otas'
      ? `otas/${target}/${Number(versionCode) || 1}/ota-${target}-v${Number(versionCode) || 1}.zip#${Date.now()}`
      : `${buildApkStorageKey(target, versionCode)}#${Date.now()}`;
  const expectedSize = fs.statSync(localFilePath).size;

  const fileId = await new Promise((resolve, reject) => {
    const readStream = fs.createReadStream(localFilePath);
    const uploadStream = bucket.openUploadStream(storageKey, {
      contentType: ext === 'zip' ? 'application/zip' : 'application/vnd.android.package-archive',
      metadata: {
        target: String(target),
        versionCode: Number(versionCode),
        sha256: String(metadata.sha256 || ''),
        appId: String(metadata.appId || ''),
      },
    });
    readStream.on('error', reject);
    uploadStream.on('error', reject);
    uploadStream.on('finish', () => resolve(uploadStream.id));
    readStream.pipe(uploadStream);
  });

  // Verify stored file is readable, matches exact byte size, and matches SHA-256
  const fileDoc = await findGridFSFile(String(fileId), bucketName);
  if (!fileDoc || Number(fileDoc.length) !== expectedSize) {
    throw new Error(`GridFS verification failed: expected ${expectedSize} bytes, got ${fileDoc?.length || 0} bytes.`);
  }

  if (metadata.sha256) {
    const actualSha = await new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const dlStream = bucket.openDownloadStream(fileDoc._id);
      dlStream.on('data', (chunk) => hash.update(chunk));
      dlStream.on('error', reject);
      dlStream.on('end', () => resolve(hash.digest('hex')));
    });
    if (actualSha.toLowerCase() !== String(metadata.sha256).toLowerCase()) {
      await bucket.delete(fileDoc._id).catch(() => {});
      throw new Error('GridFS integrity verification failed: stored SHA-256 does not match uploaded file.');
    }
  }

  return {
    storageProvider: 'gridfs',
    storageKey: String(fileDoc._id),
    filename: storageKey,
    size: Number(fileDoc.length),
    verifiedAt: new Date(),
  };
};

const openGridFSDownloadStream = async (storageKey, bucketName = 'apks') => {
  const fileDoc = await findGridFSFile(storageKey, bucketName);
  if (!fileDoc) return null;
  const bucket = getGridFSBucket(bucketName);
  return {
    stream: bucket.openDownloadStream(fileDoc._id),
    size: Number(fileDoc.length),
    filename: fileDoc.filename,
  };
};

const getR2SignedDownloadUrl = async (storageKey, downloadFilename, expiresInSeconds = 300) => {
  const client = getR2Client();
  const { bucketName } = getR2Config();
  const cmd = new GetObjectCommand({
    Bucket: bucketName,
    Key: storageKey,
    ResponseContentType: 'application/vnd.android.package-archive',
    ResponseContentDisposition: `attachment; filename="${downloadFilename}"`,
  });
  return getSignedUrl(client, cmd, { expiresIn: expiresInSeconds });
};

const getR2ObjectStream = async (storageKey) => {
  const client = getR2Client();
  const { bucketName } = getR2Config();
  return client.send(
    new GetObjectCommand({
      Bucket: bucketName,
      Key: storageKey,
    })
  );
};

module.exports = {
  getR2Config,
  isR2Configured,
  isCloudinaryConfigured,
  buildApkStorageKey,
  uploadApkToR2,
  uploadApkToCloudinary,
  getCloudinaryDownloadUrl,
  uploadApkToGridFS,
  openGridFSDownloadStream,
  checkApkAvailability,
  getR2SignedDownloadUrl,
  getR2ObjectStream,
};
