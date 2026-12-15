const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const systemSettingController = require('./system-setting-controller');
const remoteConfigController = require('./remote-config-controller');
const otaController = require('./ota-controller');
const seoOgController = require('./seo-og-controller');
const adminAuthMiddleware = require('../../shared/middlewares/admin-middleware');
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('../../shared/config/cloudinary');
const { handleUploadErrors, fileFilterHelper } = require('../../shared/middlewares/upload');

// Sub-routers
const categoryRoutes = require('../catalog/category-routes');
const bannerRoutes = require('../zone/banner-routes');
const brandingRoutes = require('../admin/branding-routes');
const emailTemplateRoutes = require('../template/email-template-routes');

// Combined upload for system settings (logo, favicon and ringtone)
const uploadSystemSettings = multer({
  storage: new CloudinaryStorage({
    cloudinary: cloudinary,
    params: (req, file) => {
      let folder = 'systemLogo';
      let allowedFormats = ['jpg', 'jpeg', 'png', 'gif'];
      let resourceType = 'image';

      if (file.fieldname === 'favicon') {
        folder = 'systemFavicon';
        allowedFormats = ['jpg', 'jpeg', 'png', 'ico'];
      } else if (file.fieldname === 'providerBookingRingtone') {
        folder = 'systemRingtone';
        allowedFormats = ['mp3', 'wav', 'ogg', 'aac', 'm4a', 'mp4'];
        resourceType = 'video';
      }

      return {
        folder: folder,
        resource_type: resourceType,
        allowed_formats: allowedFormats,
        public_id: `${folder}_${Date.now()}_${file.originalname.split('.')[0].replace(/\s/g, '-')}`,
      };
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: fileFilterHelper(
    ['image/jpeg', 'image/png', 'image/jpg', 'image/gif', 'image/x-icon', 'image/vnd.microsoft.icon', 'audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/aac', 'audio/m4a', 'video/mp4'],
    ['jpg', 'jpeg', 'png', 'gif', 'ico', 'mp3', 'wav', 'ogg', 'aac', 'm4a', 'mp4']
  )
}).fields([
  { name: 'logo', maxCount: 1 },
  { name: 'favicon', maxCount: 1 },
  { name: 'providerBookingRingtone', maxCount: 1 },
  { name: 'digitalSignature', maxCount: 1 },
  { name: 'companySeal', maxCount: 1 }
]);

// Mount sub-routers on the same router
router.use('/', categoryRoutes);
router.use('/', bannerRoutes);
router.use('/', brandingRoutes);
router.use('/', emailTemplateRoutes);

const { adminActionLimiter } = require('../../shared/middlewares/rate-limit');

const tempUploadDir = path.join(__dirname, '../../shared/assets/temp');
if (!fs.existsSync(tempUploadDir)) {
  fs.mkdirSync(tempUploadDir, { recursive: true });
}

const tempDiskStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, tempUploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.tmp';
    cb(null, `${file.fieldname}_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`);
  },
});

const uploadRemoteAsset = multer({
  storage: tempDiskStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max for branding images
  fileFilter: fileFilterHelper(
    ['image/jpeg', 'image/png', 'image/jpg', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon'],
    ['jpg', 'jpeg', 'png', 'webp', 'ico']
  ),
}).single('asset');

const uploadApkFile = multer({
  storage: tempDiskStorage,
  limits: { fileSize: 150 * 1024 * 1024 }, // 150MB max for signed APK
  fileFilter: fileFilterHelper(
    ['application/vnd.android.package-archive', 'application/octet-stream', 'application/zip', 'application/x-zip-compressed'],
    ['apk']
  ),
}).single('apk');

const uploadOtaBundle = multer({
  storage: tempDiskStorage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB max for OTA zip bundle
  fileFilter: fileFilterHelper(
    ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
    ['zip']
  ),
}).single('bundle');

const adminOrOtaDeployAuth = (req, res, next) => {
  const deployToken = req.headers['x-ota-deploy-token'];
  const expectedToken = process.env.OTA_DEPLOY_TOKEN;
  if (deployToken && expectedToken && typeof deployToken === 'string') {
    const a = Buffer.from(deployToken);
    const b = Buffer.from(expectedToken);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      req.admin = { email: 'github-actions@ci', name: 'CI/CD Pipeline' };
      req.isCiDeployToken = true;
      return next();
    }
    return res.status(401).json({ success: false, message: 'Invalid OTA deploy token.' });
  }
  return adminAuthMiddleware(req, res, next);
};

// CORE PUBLIC ROUTES
router.get('/system-data', systemSettingController.getPublicSystemData);
router.get('/public-config', systemSettingController.getPublicRemoteConfig);
router.get('/releases/download/:target', remoteConfigController.downloadPublishedApk);
router.get('/ota/manifest', otaController.getOtaManifest);
router.get('/ota/download/:target/:fileId', otaController.downloadOtaBundle);
router.post('/ota/telemetry', otaController.recordOtaTelemetry);
router.get('/seo/meta', seoOgController.getSeoMetadata);
router.get('/seo/render', seoOgController.renderSeoHtml);
router.get('/seo/og-image.png', seoOgController.getDynamicOgImage);
router.get('/seo/sitemap.xml', seoOgController.getDynamicSitemap);
router.get('/validate-ifsc/:code', systemSettingController.validateIfsc);

// CORE ADMIN ROUTES
router.get('/admin/system-setting', adminAuthMiddleware, systemSettingController.getSystemSetting);
router.put('/admin/system-setting', adminAuthMiddleware, adminActionLimiter, uploadSystemSettings, handleUploadErrors, systemSettingController.updateSystemSetting);

// CENTRALIZED REMOTE CONFIG & RELEASE MANAGEMENT ROUTES (ADMIN ONLY)
router.get('/admin/remote-config', adminAuthMiddleware, remoteConfigController.getAdminRemoteConfig);
router.put('/admin/remote-config', adminAuthMiddleware, adminActionLimiter, remoteConfigController.updateRemoteConfig);
router.post('/admin/remote-config/reset', adminAuthMiddleware, adminActionLimiter, remoteConfigController.resetRemoteConfig);
router.post('/admin/remote-config/rollback', adminAuthMiddleware, adminActionLimiter, remoteConfigController.rollbackRemoteConfig);
router.post('/admin/remote-config/upload-asset', adminAuthMiddleware, adminActionLimiter, uploadRemoteAsset, handleUploadErrors, remoteConfigController.uploadRemoteConfigAsset);
router.post('/admin/releases/inspect-apk', adminAuthMiddleware, adminActionLimiter, uploadApkFile, handleUploadErrors, remoteConfigController.inspectApkRelease);
router.post('/admin/releases/upload-apk', adminAuthMiddleware, adminActionLimiter, uploadApkFile, handleUploadErrors, remoteConfigController.uploadApkRelease);
router.post('/admin/releases/register', adminOrOtaDeployAuth, adminActionLimiter, remoteConfigController.registerApkRelease);
router.post('/admin/releases/:target/verify-storage', adminAuthMiddleware, adminActionLimiter, remoteConfigController.verifyReleaseStorage);
router.patch('/admin/releases/:target/:releaseId/status', adminAuthMiddleware, adminActionLimiter, remoteConfigController.updateReleaseStatus);

// MAINTENANCE LIFECYCLE ROUTES (ADMIN ONLY)
router.post('/admin/maintenance/schedule', adminAuthMiddleware, adminActionLimiter, remoteConfigController.createMaintenanceSchedule);
router.patch('/admin/maintenance/:scheduleId', adminAuthMiddleware, adminActionLimiter, remoteConfigController.updateMaintenanceSchedule);
router.post('/admin/maintenance/:scheduleId/cancel', adminAuthMiddleware, adminActionLimiter, remoteConfigController.cancelMaintenanceSchedule);
router.post('/admin/maintenance/:scheduleId/complete', adminAuthMiddleware, adminActionLimiter, remoteConfigController.completeMaintenanceSchedule);

// OTA LIVE UPDATE MANAGEMENT ROUTES
router.post('/admin/ota/publish', adminOrOtaDeployAuth, adminActionLimiter, uploadOtaBundle, handleUploadErrors, otaController.publishOtaBundle);
router.post('/admin/ota/rollback', adminAuthMiddleware, adminActionLimiter, otaController.rollbackOtaBundle);

module.exports = router;
