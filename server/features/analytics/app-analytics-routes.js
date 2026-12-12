const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const controller = require('./app-analytics-controller');
const adminAuthMiddleware = require('../../shared/middlewares/admin-middleware');
const { roleMiddleware } = require('../../shared/middlewares/role-middleware');

const requireAdmin = roleMiddleware(['admin']);

const telemetryLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many analytics requests.' },
});

// Lightweight non-blocking telemetry endpoints (public/optional-auth; JWT verified server-side)
router.post('/install/register', telemetryLimiter, controller.registerInstallation);
router.post('/session/heartbeat', telemetryLimiter, controller.recordSessionHeartbeat);
router.post('/events', telemetryLimiter, controller.ingestEvents);

// Admin-only analytics dashboard endpoints
router.get('/admin/overview', adminAuthMiddleware, requireAdmin, controller.getOverview);
router.get('/admin/users-devices', adminAuthMiddleware, requireAdmin, controller.getUsersAndDevices);
router.get('/admin/engagement', adminAuthMiddleware, requireAdmin, controller.getEngagement);
router.get('/admin/updates', adminAuthMiddleware, requireAdmin, controller.getUpdates);
router.get('/admin/notifications-health', adminAuthMiddleware, requireAdmin, controller.getNotificationsAndHealth);
router.get('/admin/export', adminAuthMiddleware, requireAdmin, controller.exportCsv);

module.exports = router;
