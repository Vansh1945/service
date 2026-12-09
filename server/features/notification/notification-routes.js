const express = require('express');
const router = express.Router();
const notificationController = require('./notification-controller');
const jwt = require('jsonwebtoken');

// Flexible auth that works for customer, provider, and admin
const flexAuth = (req, res, next) => {
    const token = req.header('Authorization');
    if (!token || !token.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    try {
        const decoded = jwt.verify(token.replace('Bearer ', '').trim(), process.env.JWT_SECRET);
        req.userID = decoded.id;
        req.role = decoded.role || 'customer';
        next();
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return res.status(401).json({
                success: false,
                tokenExpired: true,
                message: 'Access token expired. Please refresh your session.'
            });
        }
        return res.status(401).json({ success: false, message: 'Invalid token' });
    }
};

// Admin-only guard (must come after flexAuth)
const adminOnly = (req, res, next) => {
    if (req.role !== 'admin' && !req.isAdmin) {
        return res.status(403).json({ success: false, message: 'Admin access required' });
    }
    next();
};

// GET /api/notifications — get all with unread count
router.get('/', flexAuth, notificationController.getNotifications);

// GET /api/notifications/unread-count
router.get('/unread-count', flexAuth, notificationController.getUnreadCount);



const {
  validateBody,
  validateParams,
  idParamSchema,
  saveTokenSchema,
  removeTokenSchema,
  sendBroadcastSchema,
  testBroadcastSchema,
  marketingUnsubscribeSchema,
  updateNotificationSchema,
  createTemplateSchema,
  updateTemplateSchema,
  anyBodySchema
} = require('../../shared/validation/common-validation');
const { adminActionLimiter } = require('../../shared/middlewares/rate-limit');

// PATCH /api/notifications/read-all — mark all as read
router.patch('/read-all', flexAuth, validateBody(anyBodySchema), notificationController.markAllRead);

// PATCH /api/notifications/read/:id — mark one as read
router.patch('/read/:id', flexAuth, validateParams(idParamSchema), validateBody(anyBodySchema), notificationController.markRead);

// PATCH /api/notifications/clicked/:id — track click
router.patch('/clicked/:id', flexAuth, validateParams(idParamSchema), validateBody(anyBodySchema), notificationController.markClicked);

// POST /api/notifications/save-token
router.post('/save-token', flexAuth, validateBody(saveTokenSchema), notificationController.saveToken);

// POST /api/notifications/remove-token
router.post('/remove-token', flexAuth, validateBody(removeTokenSchema), notificationController.removeToken);

const { uploadBannerImage, handleUploadErrors } = require('../../shared/middlewares/upload');

// POST /api/notifications/upload-image — Admin only
router.post('/upload-image', flexAuth, adminOnly, uploadBannerImage.fields([{ name: 'image', maxCount: 1 }]), handleUploadErrors, notificationController.uploadNotificationImage);

// POST /api/notifications/send-broadcast — Admin only
router.post('/send-broadcast', flexAuth, adminOnly, adminActionLimiter, validateBody(sendBroadcastSchema), notificationController.sendBroadcast);

// POST /api/notifications/estimate-audience — Admin only
router.post('/estimate-audience', flexAuth, adminOnly, validateBody(anyBodySchema), notificationController.estimateBroadcastAudience);

// POST /api/notifications/test-broadcast — Admin only
router.post('/test-broadcast', flexAuth, adminOnly, adminActionLimiter, validateBody(testBroadcastSchema), notificationController.sendTestCampaign);

// GET & POST /api/notifications/unsubscribe — Public (signed token) or Authenticated opt-out
router.get('/unsubscribe', notificationController.unsubscribeMarketing);
router.post('/unsubscribe', flexAuth, validateBody(marketingUnsubscribeSchema), notificationController.unsubscribeMarketing);

// GET /api/notifications/history — Admin only
router.get('/history', flexAuth, adminOnly, notificationController.getBroadcastHistory);

// GET /api/notifications/admin/dashboard-stats — Admin only dashboard stats
router.get('/admin/dashboard-stats', flexAuth, adminOnly, notificationController.getAdminDashboardStats);

// PATCH /api/notifications/admin/:id — Edit (Admin only)
router.patch('/admin/:id', flexAuth, adminOnly, adminActionLimiter, validateParams(idParamSchema), validateBody(updateNotificationSchema), notificationController.updateNotification);

// DELETE /api/notifications/admin/:id — Delete/Cancel (Admin only)
router.delete('/admin/:id', flexAuth, adminOnly, adminActionLimiter, validateParams(idParamSchema), notificationController.deleteNotification);

// PATCH /api/notifications/admin/cancel/:id — Cancel specifically (Admin only)
router.patch('/admin/cancel/:id', flexAuth, adminOnly, adminActionLimiter, validateParams(idParamSchema), validateBody(anyBodySchema), notificationController.cancelNotification);

// POST /api/notifications/admin/resend/:id — Resend (Admin only)
router.post('/admin/resend/:id', flexAuth, adminOnly, adminActionLimiter, validateParams(idParamSchema), validateBody(anyBodySchema), notificationController.resendNotification);

// GET /api/notifications/admin/analytics/:id — Analytics (Admin only)
router.get('/admin/analytics/:id', flexAuth, adminOnly, validateParams(idParamSchema), notificationController.getAdminAnalytics);

// Template CRUD routes (Admin only)
router.get('/templates', flexAuth, adminOnly, notificationController.getTemplates);
router.post('/templates', flexAuth, adminOnly, adminActionLimiter, validateBody(createTemplateSchema), notificationController.createTemplate);
router.put('/templates/:id', flexAuth, adminOnly, adminActionLimiter, validateParams(idParamSchema), validateBody(updateTemplateSchema), notificationController.updateTemplate);
router.delete('/templates/:id', flexAuth, adminOnly, adminActionLimiter, validateParams(idParamSchema), notificationController.deleteTemplate);
router.get('/active-events', flexAuth, adminOnly, notificationController.getActiveEvents);

module.exports = router;

