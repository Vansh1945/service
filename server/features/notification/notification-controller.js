const mongoose = require('mongoose');
const Notification = require('./notification-model');
const User = require('../user/user-model');
const Provider = require('../provider/provider-model');
const Admin = require('../admin/admin-model');
const {
    sendBroadcastNotification,
    scheduleNotification,
    estimateAudience,
    sendTestBroadcast,
    validateCampaignVariables,
    sanitizeCampaignUrl
} = require('./notification-service');
const jwt = require('jsonwebtoken');

/**
 * Helper to fetch zone and all its ancestors recursively
 */
const getZoneAncestorsAndSelf = async (zoneId) => {
    if (!zoneId) return [];
    const zones = [];
    let currentId = zoneId;
    for (let i = 0; i < 10; i++) {
        const zone = await mongoose.model('Zone').findById(currentId).lean();
        if (!zone) break;
        zones.push(zone._id.toString());
        if (zone.parentZone) {
            currentId = zone.parentZone;
        } else {
            break;
        }
    }
    return zones;
};


/**
 * Emit real-time broadcast stats update to all admins via Socket.io
 */
const emitStatsUpdate = async (broadcastId) => {
    try {
        const { getIO } = require('../../shared/socket/socket-server');
        let io;
        try {
            io = getIO();
        } catch {
            return;
        }

        if (!io) return;

        const stats = await Notification.aggregate([
            { $match: { broadcast_id: new mongoose.Types.ObjectId(broadcastId) } },
            {
                $group: {
                    _id: null,
                    totalSent: { $sum: 1 },
                    deliveredCount: {
                        $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, 1, 0] }
                    },
                    readCount: {
                        $sum: { $cond: [{ $eq: ['$isRead', true] }, 1, 0] }
                    },
                    clickedCount: {
                        $sum: { $cond: [{ $ne: [{ $ifNull: ['$clicked_at', null] }, null] }, 1, 0] }
                    }
                }
            }
        ]);

        const result = stats[0] || { totalSent: 0, deliveredCount: 0, readCount: 0, clickedCount: 0 };

        io.to('role_admin').emit('broadcast_stats_updated', {
            broadcastId: broadcastId.toString(),
            totalSent: result.totalSent,
            deliveredCount: result.deliveredCount,
            readCount: result.readCount,
            clickedCount: result.clickedCount
        });
    } catch (err) {
        global.logger.error('Error emitting stats update: ' + err.message, err);
    }
};

/**
 * GET /api/notifications
 * Get notifications for logged-in user with unread count
 */
const getNotifications = async (req, res, next) => {
    try {
        const userId = req.userID || req.query.userId;
        const page = parseInt(req.query.page) || 1;
        const limit = Math.min(Math.max(1, parseInt(req.query.limit) || 20), 100);
        const skip = (page - 1) * limit;

        const query = { userId };
        if (req.role) {
            query.role = req.role;
        }

        // Fetch user/provider currentZone
        let recipient;
        if (req.role === 'provider') {
            recipient = await Provider.findById(userId).select('currentZone');
        } else if (req.role === 'customer') {
            recipient = await User.findById(userId).select('currentZone');
        }

        if (recipient) {
            const ancestorZoneIds = await getZoneAncestorsAndSelf(recipient.currentZone);
            query.$or = [
                { targetZones: { $exists: false } },
                { targetZones: null },
                { targetZones: { $size: 0 } },
                { targetZones: { $in: ancestorZoneIds } }
            ];
        }

        const unreadQuery = { ...query, isRead: false };
        const listQuery = req.query.unreadOnly === 'true' ? unreadQuery : query;

        const [notifications, total, unreadCount] = await Promise.all([
            Notification.find(listQuery)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            Notification.countDocuments(listQuery),
            Notification.countDocuments(unreadQuery)
        ]);

        const formattedNotifications = await Promise.all(notifications.map(async (notif) => {
            let message = notif.message || '';
            let title = notif.title || '';
            if (message.includes('{{') || title.includes('{{')) {
                let providerName = 'Provider';
                if (notif.referenceId) {
                    try {
                        const BookingModel = mongoose.model('Booking');
                        const booking = await BookingModel.findById(notif.referenceId).populate('provider', 'name').lean();
                        if (booking?.provider?.name) {
                            providerName = booking.provider.name;
                        }
                    } catch (e) { }
                }
                message = message.replace(/\{\{\s*providerName\s*\}\}/g, providerName)
                    .replace(/\{\{\s*customerName\s*\}\}/g, 'Customer')
                    .replace(/\{\{\s*serviceName\s*\}\}/g, 'service');
                title = title.replace(/\{\{\s*providerName\s*\}\}/g, providerName)
                    .replace(/\{\{\s*customerName\s*\}\}/g, 'Customer')
                    .replace(/\{\{\s*serviceName\s*\}\}/g, 'service');
            }
            return { ...notif, title, message };
        }));

        const totalPages = Math.ceil(total / limit) || 1;
        return res.status(200).json({
            success: true,
            message: "Notifications retrieved successfully",
            data: formattedNotifications,
            unreadCount,
            pagination: {
                total,
                page: parseInt(page),
                limit: parseInt(limit),
                totalPages,
                pages: totalPages,
                hasNextPage: parseInt(page) < totalPages,
                hasPreviousPage: parseInt(page) > 1
            }
        });
    } catch (error) {
        global.logger.error(`[NotificationController.getNotifications] Route: ${req.originalUrl || req.url} - Error: ${error.message}`, error);
        next(error);
    }
};

/**
 * PATCH /api/notifications/read/:id
 * Mark a single notification as read
 */
const markRead = async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.userID || req.body.userId;

        const existing = await Notification.findOne({ _id: id, userId });
        if (!existing) {
            return res.status(404).json({ success: false, message: 'Notification not found' });
        }

        let updated = false;
        if (!existing.isRead) {
            existing.isRead = true;
            existing.read_at = new Date();
            await existing.save();
            updated = true;
        }

        if (updated && existing.type === 'broadcast' && existing.broadcast_id) {
            await Notification.updateOne(
                { _id: existing.broadcast_id },
                { $inc: { readCount: 1 } }
            );
            emitStatsUpdate(existing.broadcast_id);
        }

        return res.status(200).json({ success: true, data: existing });
    } catch (error) {
        global.logger.error(`[NotificationController.markRead] Route: ${req.originalUrl || req.url} - Error: ${error.message}`, error);
        next(error);
    }
};

/**
 * PATCH /api/notifications/read-all
 * Mark all notifications as read for the current user
 */
const markAllRead = async (req, res, next) => {
    try {
        const userId = req.userID || req.body.userId;

        const query = { userId, isRead: false };

        let recipient;
        if (req.role === 'provider') {
            recipient = await Provider.findById(userId).select('currentZone');
        } else {
            recipient = await User.findById(userId).select('currentZone');
        }

        if (recipient) {
            const ancestorZoneIds = await getZoneAncestorsAndSelf(recipient.currentZone);
            query.$or = [
                { targetZones: { $exists: false } },
                { targetZones: { $size: 0 } },
                { targetZones: { $in: ancestorZoneIds } }
            ];
        }

        const unreadNotifications = await Notification.find(query);
        if (unreadNotifications.length > 0) {
            const ids = unreadNotifications.map(n => n._id);
            await Notification.updateMany(
                { _id: { $in: ids } },
                { $set: { isRead: true, read_at: new Date() } }
            );

            // Group by broadcast_id to update counts and emit updates
            const broadcastIdsToUpdate = new Set();
            for (const notif of unreadNotifications) {
                if (notif.type === 'broadcast' && notif.broadcast_id) {
                    broadcastIdsToUpdate.add(notif.broadcast_id.toString());
                }
            }

            await Promise.all(
                Array.from(broadcastIdsToUpdate).map(async (bId) => {
                    const countReadForThisBroadcast = unreadNotifications.filter(n => n.broadcast_id && n.broadcast_id.toString() === bId).length;
                    await Notification.updateOne(
                        { _id: bId },
                        { $inc: { readCount: countReadForThisBroadcast } }
                    );
                    emitStatsUpdate(bId);
                })
            );
        }

        return res.status(200).json({ success: true, message: 'All notifications marked as read' });
    } catch (error) {
        global.logger.error(`[NotificationController.markAllRead] Route: ${req.originalUrl || req.url} - Error: ${error.message}`, error);
        next(error);
    }
};

/**
 * GET /api/notifications/unread-count
 * Get unread notification count
 */
const getUnreadCount = async (req, res, next) => {
    try {
        const userId = req.userID || req.query.userId;

        const query = { userId, isRead: false };

        let recipient;
        if (req.role === 'provider') {
            recipient = await Provider.findById(userId).select('currentZone');
        } else {
            recipient = await User.findById(userId).select('currentZone');
        }

        if (recipient) {
            const ancestorZoneIds = await getZoneAncestorsAndSelf(recipient.currentZone);
            query.$or = [
                { targetZones: { $exists: false } },
                { targetZones: { $size: 0 } },
                { targetZones: { $in: ancestorZoneIds } }
            ];
        }

        const count = await Notification.countDocuments(query);
        return res.status(200).json({ success: true, count });
    } catch (error) {
        global.logger.error(`[NotificationController.getUnreadCount] Route: ${req.originalUrl || req.url} - Error: ${error.message}`, error);
        next(error);
    }
};

/**
 * POST /api/notifications/save-token
 */
const saveToken = async (req, res, next) => {
    try {
        const { token, deviceId: bodyDeviceId, platform, appVersion } = req.body;
        const userId = req.userID;
        const role = req.role;

        // Input Sanitization and Token Format/Length Validation
        if (!token || typeof token !== 'string') {
            return res.status(400).json({ success: false, message: 'Invalid or missing FCM token' });
        }

        const cleanToken = token.trim();
        const fcmTokenRegex = /^[a-zA-Z0-9_\-:]+$/;
        if (cleanToken.length < 100 || cleanToken.length > 500 || !fcmTokenRegex.test(cleanToken)) {
            return res.status(400).json({ success: false, message: 'Malformed FCM token rejected' });
        }

        // Sanitize deviceId
        let rawDeviceId = bodyDeviceId || req.headers['x-device-id'] || req.headers['user-agent'] || 'unknown_device';
        if (typeof rawDeviceId !== 'string') {
            rawDeviceId = String(rawDeviceId);
        }
        const cleanDeviceId = rawDeviceId.replace(/[^\w\-\s.:()\[\]\/]/g, '').trim().slice(0, 300);

        if (!cleanDeviceId || cleanDeviceId.length < 5) {
            return res.status(400).json({ success: false, message: 'Invalid or malformed deviceId rejected' });
        }

        const deviceId = cleanDeviceId;

        let Model;
        if (role === 'admin') Model = Admin;
        else if (role === 'provider') Model = Provider;
        else Model = User;

        // Find the user document first
        const user = await Model.findById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        if (!user.fcmDevices) {
            user.fcmDevices = [];
        }

        const deviceIndex = user.fcmDevices.findIndex(d => d.deviceId === deviceId);
        let isTokenNewOrChanged = true;

        if (deviceIndex > -1) {
            const existing = user.fcmDevices[deviceIndex];
            if (existing.token === cleanToken) {
                // CASE 1: Same deviceId + same token
                existing.lastActive = new Date();
                existing.isActive = true;
                if (platform) existing.platform = platform;
                if (appVersion) existing.appVersion = appVersion;
                isTokenNewOrChanged = false; // Token is already registered on this device
            } else {
                // CASE 2: Same deviceId + different token
                existing.token = cleanToken;
                existing.lastActive = new Date();
                existing.isActive = true;
                if (platform) existing.platform = platform;
                if (appVersion) existing.appVersion = appVersion;
            }
        } else {
            // CASE 3: New device
            // Remove any other entry in user's list that has the same token to prevent duplicates
            const tokenIndex = user.fcmDevices.findIndex(d => d.token === cleanToken);
            if (tokenIndex > -1) {
                user.fcmDevices.splice(tokenIndex, 1);
                isTokenNewOrChanged = false; // Already belonged to this user, just on a different slot
            }

            user.fcmDevices.push({
                token: cleanToken,
                deviceId,
                platform: platform || 'Web',
                appVersion: appVersion || '1.0.0',
                lastActive: new Date(),
                isActive: true
            });
        }

        // Only clean up duplicates across other users of the SAME role if this token is new or changed
        // (never remove tokens from unrelated Customer <-> Provider accounts on shared devices/origins)
        if (isTokenNewOrChanged) {
            Model.updateMany({ _id: { $ne: userId } }, { $pull: { fcmDevices: { token: cleanToken } } })
                .catch(err => global.logger.error('[FCM Duplicate Cleanup Error]: ' + err.message, err));
        }

        // Cap array to last 10 entries (increased from 3 to support multi-device)
        if (user.fcmDevices.length > 10) {
            user.fcmDevices = user.fcmDevices.slice(-10);
        }

        await user.save();

        return res.status(200).json({ success: true, message: 'Token saved successfully' });
    } catch (error) {
        global.logger.error(`[NotificationController.saveToken] Route: ${req.originalUrl || req.url} - saveToken error: ${error.message}`, error);
        next(error);
    }
};

/**
 * POST /api/notifications/remove-token
 */
const removeToken = async (req, res, next) => {
    try {
        const { token } = req.body;
        const userId = req.userID;
        const role = req.role;

        let Model;
        if (role === 'admin') Model = Admin;
        else if (role === 'provider') Model = Provider;
        else Model = User;

        await Model.updateOne(
            { _id: userId },
            { $pull: { fcmDevices: { token } } }
        );

        return res.status(200).json({ success: true, message: 'Token removed' });
    } catch (error) {
        global.logger.error(`[NotificationController.removeToken] Route: ${req.originalUrl || req.url} - removeToken error: ${error.message}`, error);
        next(error);
    }
};



/**
 * POST /api/notifications/send-broadcast
 * Admin-only: Send FCM broadcast to selected audience
 */
const sendBroadcast = async (req, res, next) => {
    try {
        const {
            campaignName = null,
            channels = ['in_app', 'push'],
            audience = 'all',
            targetRole,
            selectedUserIds = [],
            title,
            body,
            message,
            emailSubject = null,
            ctaText = null,
            imageUrl = null,
            smsTemplateId = null,
            smsSenderId = null,
            url = '/',
            type = 'broadcast',
            scheduledFor,
            scheduledTime,
            sendNow = true,
            city,
            targetCity,
            providerCategory,
            targetProviderCategory,
            providerStatus = 'all',
            subscriptionStatus = 'all',
            minBookings = 0
        } = req.body;

        const finalAudience = targetRole || audience;
        const finalBody = message || body;
        const finalScheduledTime = scheduledFor || scheduledTime;
        const finalCity = city || targetCity;
        const finalCategory = providerCategory || targetProviderCategory;
        const safeUrl = sanitizeCampaignUrl(url);

        if (!title || !finalBody) {
            return res.status(400).json({ success: false, message: 'Title and message are required' });
        }

        const varCheckTitle = validateCampaignVariables(title);
        const varCheckBody = validateCampaignVariables(finalBody);
        if (!varCheckTitle.valid || !varCheckBody.valid) {
            const badVars = [...new Set([...varCheckTitle.unknownVariables, ...varCheckBody.unknownVariables])];
            return res.status(400).json({
                success: false,
                message: `Unsupported template variable(s): ${badVars.join(', ')}`
            });
        }

        const validAudiences = ['all', 'customer', 'provider', 'selected'];
        if (!validAudiences.includes(finalAudience)) {
            return res.status(400).json({ success: false, message: 'audience must be all, customer, provider, or selected' });
        }

        // Handle Scheduling
        if (sendNow === false || finalScheduledTime) {
            if (finalScheduledTime && new Date(finalScheduledTime) < new Date()) {
                return res.status(400).json({ success: false, message: 'Scheduled time must be in the future' });
            }

            const schedResult = await scheduleNotification({
                campaignName,
                channels,
                audience: finalAudience,
                selectedUserIds,
                title,
                body: finalBody,
                emailSubject,
                ctaText,
                imageUrl,
                smsTemplateId,
                smsSenderId,
                url: safeUrl,
                type,
                scheduledTime: finalScheduledTime,
                targetCity: finalCity,
                targetZones: req.body.targetZones || [],
                targetProviderCategory: finalCategory,
                targetProviderStatus: providerStatus,
                targetSubscriptionStatus: subscriptionStatus,
                minBookings
            });

            return res.status(schedResult.success ? 200 : 500).json({
                success: schedResult.success,
                message: schedResult.message,
                data: schedResult.notification
            });
        }

        // Create parent broadcast record
        const parentBroadcast = await Notification.create({
            campaignName,
            channels,
            title,
            message: finalBody,
            emailSubject,
            ctaText,
            imageUrl,
            smsTemplateId,
            smsSenderId,
            type: 'broadcast',
            audience: finalAudience,
            selectedUserIds,
            url: safeUrl,
            totalSent: 0,
            successCount: 0,
            deliveredCount: 0,
            failureCount: 0,
            targetCity: finalCity,
            targetZones: req.body.targetZones || [],
            targetProviderCategory: finalCategory,
            targetProviderStatus: providerStatus,
            targetSubscriptionStatus: subscriptionStatus,
            minBookings,
            status: 'sent',
            sentAt: new Date()
        });

        // Immediate Send
        const filters = {
            city: finalCity,
            targetZones: req.body.targetZones || [],
            category: finalCategory,
            minBookings,
            providerStatus,
            subscriptionStatus,
            selectedUserIds
        };

        const result = await sendBroadcastNotification(finalAudience, {
            channels,
            title,
            body: finalBody,
            emailSubject,
            ctaText,
            imageUrl,
            smsTemplateId,
            smsSenderId,
            url: safeUrl,
            data: { type, url: safeUrl }
        }, filters, parentBroadcast._id);

        if (!result.success && result.sent === 0 && result.total === 0) {
            await Notification.findByIdAndDelete(parentBroadcast._id);
            return res.status(200).json({
                success: false,
                message: result.message || 'No eligible consented recipients found for the selected audience',
                data: result
            });
        }

        // Update parent with the actual result counts
        parentBroadcast.totalSent = result.total || 0;
        parentBroadcast.successCount = result.sent || 0;
        parentBroadcast.deliveredCount = result.sent || 0;
        parentBroadcast.failureCount = result.failed || 0;
        parentBroadcast.targetedCount = result.targetedCount || result.total || 0;
        parentBroadcast.skippedCount = result.skippedCount || 0;
        parentBroadcast.unsubscribedCount = result.unsubscribedCount || 0;
        if (result.channelStats) parentBroadcast.channelStats = result.channelStats;
        await parentBroadcast.save();

        // Emit real-time stats update via socket
        emitStatsUpdate(parentBroadcast._id);

        return res.status(200).json({
            success: true,
            message: `Campaign processed: ${result.sent} delivered across selected channel(s) (${result.total} eligible recipients)`,
            data: { ...result, broadcastId: parentBroadcast._id }
        });
    } catch (error) {
        global.logger.error(`[NotificationController.sendBroadcast] Route: ${req.originalUrl || req.url} - sendBroadcast error: ${error.message}`, error);
        next(error);
    }
};

/**
 * GET /api/notifications/admin
 * Admin-only: Get notification history with filters
 */
const getAdminNotifications = async (req, res, next) => {
    try {
        const { type, audience, status, startDate, endDate, page = 1, limit = 20 } = req.query;
        const query = { isDeletedByAdmin: false, userId: null };

        if (type) query.type = type;
        if (audience) query.audience = audience;
        if (status) query.status = status;

        if (startDate || endDate) {
            query.createdAt = {};
            if (startDate) query.createdAt.$gte = new Date(startDate);
            if (endDate) query.createdAt.$lte = new Date(endDate);
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const [total, notifications] = await Promise.all([
            Notification.countDocuments(query),
            Notification.aggregate([
                { $match: query },
                { $sort: { createdAt: -1 } },
                { $skip: skip },
                { $limit: parseInt(limit) },
                {
                    $lookup: {
                        from: 'notifications',
                        localField: '_id',
                        foreignField: 'broadcast_id',
                        as: 'children'
                    }
                },
                {
                    $project: {
                        _id: 1,
                        title: 1,
                        campaignName: 1,
                        channels: 1,
                        ctaText: 1,
                        imageUrl: 1,
                        message: 1,
                        type: 1,
                        audience: 1,
                        url: 1,
                        status: 1,
                        sentAt: 1,
                        scheduledFor: 1,
                        isScheduled: 1,
                        targetCity: 1,
                        targetZones: 1,
                        targetProviderCategory: 1,
                        minBookings: 1,
                        targetedCount: 1,
                        skippedCount: 1,
                        unsubscribedCount: 1,
                        channelStats: 1,
                        failureCount: 1,
                        isDeletedByAdmin: 1,
                        createdAt: 1,
                        updatedAt: 1,
                        totalSent: { $size: '$children' },
                        deliveredCount: {
                            $size: {
                                $filter: {
                                    input: '$children',
                                    as: 'c',
                                    cond: { $eq: ['$$c.status', 'delivered'] }
                                }
                            }
                        },
                        readCount: {
                            $size: {
                                $filter: {
                                    input: '$children',
                                    as: 'c',
                                    cond: { $eq: ['$$c.isRead', true] }
                                }
                            }
                        },
                        clickedCount: {
                            $size: {
                                $filter: {
                                    input: '$children',
                                    as: 'c',
                                    cond: { $ne: [{ $ifNull: ['$$c.clicked_at', null] }, null] }
                                }
                            }
                        }
                    }
                }
            ])
        ]);

        await Notification.populate(notifications, {
            path: 'targetZones',
            populate: {
                path: 'parentZone',
                populate: {
                    path: 'parentZone'
                }
            }
        });

        const pageNum = parseInt(page);
        const limitNum = parseInt(limit);
        const totalPages = Math.ceil(total / limitNum) || 1;
        return res.status(200).json({
            success: true,
            message: "Admin notifications retrieved successfully",
            data: notifications,
            pagination: {
                total,
                page: pageNum,
                limit: limitNum,
                totalPages,
                pages: totalPages,
                hasNextPage: pageNum < totalPages,
                hasPreviousPage: pageNum > 1
            }
        });
    } catch (error) {
        global.logger.error(`[NotificationController.getAdminNotifications] Route: ${req.originalUrl || req.url} - getAdminNotifications error: ${error.message}`, error);
        next(error);
    }
};

/**
 * PATCH /api/notifications/admin/:id
 * Admin-only: Edit notification
 */
const updateNotification = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { title, message, url, scheduledTime, targetZones } = req.body;

        const notification = await Notification.findById(id);
        if (!notification) {
            return res.status(404).json({ success: false, message: 'Notification not found' });
        }

        if (notification.status === 'sent') {
            notification.title = title || notification.title;
            notification.message = message || notification.message;
            if (targetZones !== undefined) notification.targetZones = targetZones;
        } else if (notification.status === 'pending') {
            notification.title = title || notification.title;
            notification.message = message || notification.message;
            notification.url = url || notification.url;
            if (targetZones !== undefined) notification.targetZones = targetZones;
            if (scheduledTime) {
                notification.scheduledFor = new Date(scheduledTime);
            }
        } else {
            return res.status(400).json({ success: false, message: 'Cannot edit notification in current status' });
        }

        await notification.save();
        return res.status(200).json({ success: true, data: notification });
    } catch (error) {
        global.logger.error(`[NotificationController.updateNotification] Route: ${req.originalUrl || req.url} - updateNotification error: ${error.message}`, error);
        next(error);
    }
};

/**
 * DELETE /api/notifications/admin/:id
 * Admin-only: Delete notification (soft delete for history, cancel if pending)
 */
const deleteNotification = async (req, res, next) => {
    try {
        const { id } = req.params;
        const notification = await Notification.findById(id);

        if (!notification) {
            return res.status(404).json({ success: false, message: 'Notification not found' });
        }

        if (notification.status === 'pending') {
            notification.status = 'cancelled';
        }

        notification.isDeletedByAdmin = true;
        await notification.save();

        return res.status(200).json({ success: true, message: 'Notification deleted/cancelled' });
    } catch (error) {
        global.logger.error(`[NotificationController.deleteNotification] Route: ${req.originalUrl || req.url} - deleteNotification error: ${error.message}`, error);
        next(error);
    }
};

/**
 * PATCH /api/notifications/admin/cancel/:id
 * Admin-only: Cancel scheduled notification
 */
const cancelNotification = async (req, res, next) => {
    try {
        const { id } = req.params;
        const notification = await Notification.findOneAndUpdate(
            { _id: id, status: 'pending' },
            { $set: { status: 'cancelled' } },
            { new: true }
        );

        if (!notification) {
            return res.status(404).json({ success: false, message: 'Notification not found or already sent' });
        }

        return res.status(200).json({ success: true, message: 'Notification cancelled', data: notification });
    } catch (error) {
        global.logger.error(`[NotificationController.cancelNotification] Route: ${req.originalUrl || req.url} - cancelNotification error: ${error.message}`, error);
        next(error);
    }
};

/**
 * POST /api/notifications/admin/resend/:id
 * Admin-only: Resend a broadcast notification
 */
const resendNotification = async (req, res, next) => {
    try {
        const { id } = req.params;
        const notification = await Notification.findById(id);

        if (!notification) {
            return res.status(404).json({ success: false, message: 'Notification not found' });
        }

        const newParent = await Notification.create({
            title: notification.title,
            message: notification.message,
            type: 'broadcast',
            audience: notification.audience,
            url: notification.url,
            totalSent: 0,
            successCount: 0,
            deliveredCount: 0,
            failureCount: 0,
            targetZones: notification.targetZones || [],
            status: 'sent',
            sentAt: new Date()
        });

        const result = await sendBroadcastNotification(notification.audience || 'all', {
            title: notification.title,
            body: notification.message,
            url: notification.url,
            data: { type: notification.type, url: notification.url }
        }, {
            targetZones: notification.targetZones || []
        }, newParent._id);

        newParent.totalSent = result.total || 0;
        newParent.successCount = result.sent || 0;
        newParent.deliveredCount = result.sent || 0;
        newParent.failureCount = result.failed || 0;
        await newParent.save();

        emitStatsUpdate(newParent._id);

        return res.status(200).json({
            success: true,
            message: `Resent successfully to ${result.sent} devices`,
            data: result
        });
    } catch (error) {
        global.logger.error(`[NotificationController.resendNotification] Route: ${req.originalUrl || req.url} - resendNotification error: ${error.message}`, error);
        next(error);
    }
};

/**
 * PATCH /api/notifications/clicked/:id
 * Track notification click
 */
const markClicked = async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.userID || req.body.userId;
        const { token, deviceId } = req.body;

        const notification = await Notification.findOne({ _id: id, userId });
        if (!notification) {
            return res.status(404).json({ success: false, message: 'Notification not found' });
        }

        let updated = false;
        if (!notification.clicked_at) {
            notification.clicked_at = new Date();
            await notification.save();
            updated = true;
        }

        if (updated && notification.type === 'broadcast' && notification.broadcast_id) {
            await Notification.updateOne(
                { _id: notification.broadcast_id },
                { $inc: { clickedCount: 1 } }
            );
            emitStatsUpdate(notification.broadcast_id);
        }

        // Update device activity tracking (lastActive) on notification interaction
        if (userId && req.role) {
            let Model;
            if (req.role === 'admin') Model = Admin;
            else if (req.role === 'provider') Model = Provider;
            else Model = User;

            if (token) {
                await Model.updateOne(
                    { _id: userId, 'fcmDevices.token': token },
                    { $set: { 'fcmDevices.$.lastActive': new Date() } }
                );
            } else if (deviceId) {
                await Model.updateOne(
                    { _id: userId, 'fcmDevices.deviceId': deviceId },
                    { $set: { 'fcmDevices.$.lastActive': new Date() } }
                );
            }
        }

        return res.status(200).json({ success: true, message: 'Click tracked' });
    } catch (error) {
        global.logger.error(`[NotificationController.markClicked] Route: ${req.originalUrl || req.url} - markClicked error: ${error.message}`, error);
        next(error);
    }
};

/**
 * GET /api/notifications/admin/dashboard-stats
 * Admin-only: Get comprehensive FCM notification statistics
 */
const getAdminDashboardStats = async (req, res, next) => {
    try {
        const User = require('../user/user-model');
        const Provider = require('../provider/provider-model');
        const Admin = require('../admin/admin-model');
        const { SystemConfig } = require('../system-setting/system-setting-model');

        // Query active devices count in fcmDevices (where isActive is true)
        const customerDevices = await User.aggregate([
            { $unwind: '$fcmDevices' },
            { $match: { 'fcmDevices.isActive': true } },
            { $count: 'count' }
        ]);

        const providerDevices = await Provider.aggregate([
            { $unwind: '$fcmDevices' },
            { $match: { 'fcmDevices.isActive': true } },
            { $count: 'count' }
        ]);

        const adminDevices = await Admin.aggregate([
            { $unwind: '$fcmDevices' },
            { $match: { 'fcmDevices.isActive': true } },
            { $count: 'count' }
        ]);

        const customerCount = customerDevices[0]?.count || 0;
        const providerCount = providerDevices[0]?.count || 0;
        const adminCount = adminDevices[0]?.count || 0;
        const totalCount = customerCount + providerCount + adminCount;

        // Cleanup Count from SystemConfig
        const config = await SystemConfig.findOne();
        const cleanupCount = config?.invalidTokenCleanupCount || 0;

        // Last Notification Delivery Success
        // Find the latest broadcast or notification that was sent (status: 'sent' or 'delivered')
        const latestNotif = await Notification.findOne({
            status: { $in: ['sent', 'delivered'] }
        }).sort({ createdAt: -1 });

        let lastDeliverySuccess = 'N/A';
        if (latestNotif) {
            const total = latestNotif.totalSent || 0;
            const success = latestNotif.successCount || latestNotif.deliveredCount || 0;
            if (total > 0) {
                lastDeliverySuccess = `${success}/${total} (${((success / total) * 100).toFixed(1)}%)`;
            } else {
                lastDeliverySuccess = latestNotif.status === 'delivered' ? 'Success' : 'Sent';
            }
        }

        return res.status(200).json({
            success: true,
            data: {
                totalActiveDevices: totalCount,
                customerDevices: customerCount,
                providerDevices: providerCount,
                adminDevices: adminCount,
                invalidTokenCleanupCount: cleanupCount,
                lastNotificationDeliverySuccess: lastDeliverySuccess
            }
        });
    } catch (error) {
        global.logger.error(`[NotificationController.getAdminDashboardStats] Route: ${req.originalUrl || req.url} - getAdminDashboardStats error: ${error.message}`, error);
        next(error);
    }
};

/**
 * GET /api/notifications/admin/analytics/:id
 * Admin-only: Get analytics for a broadcast notification
 */
const getAdminAnalytics = async (req, res, next) => {
    try {
        const { id } = req.params;
        const parent = await Notification.findById(id);

        if (!parent) {
            return res.status(404).json({ success: false, message: 'Notification not found' });
        }

        const stats = await Notification.aggregate([
            { $match: { broadcast_id: new mongoose.Types.ObjectId(id) } },
            {
                $group: {
                    _id: null,
                    totalSent: { $sum: 1 },
                    deliveredCount: {
                        $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, 1, 0] }
                    },
                    readCount: {
                        $sum: { $cond: [{ $eq: ['$isRead', true] }, 1, 0] }
                    },
                    clickedCount: {
                        $sum: { $cond: [{ $ne: [{ $ifNull: ['$clicked_at', null] }, null] }, 1, 0] }
                    }
                }
            }
        ]);

        const result = stats[0] || { totalSent: 0, deliveredCount: 0, readCount: 0, clickedCount: 0 };

        const totalSent = result.totalSent;
        const delivered = result.deliveredCount;
        const read = result.readCount;
        const clicked = result.clickedCount;

        const readRate = delivered > 0 ? ((read / delivered) * 100).toFixed(2) : 0;
        const clickRate = delivered > 0 ? ((clicked / delivered) * 100).toFixed(2) : 0;

        return res.status(200).json({
            success: true,
            data: {
                totalSent,
                delivered,
                read,
                clicked,
                readRate: parseFloat(readRate),
                clickRate: parseFloat(clickRate)
            }
        });
    } catch (error) {
        global.logger.error(`[NotificationController.getAdminAnalytics] Route: ${req.originalUrl || req.url} - getAdminAnalytics error: ${error.message}`, error);
        next(error);
    }
};

const fs = require('fs');
const path = require('path');

let cachedActiveEvents = null;

const getActiveEventsList = () => {
    if (cachedActiveEvents) return cachedActiveEvents;

    const activeEvents = new Set();
    const serverDir = path.join(__dirname, '../../');

    const scanDir = (dir) => {
        try {
            const files = fs.readdirSync(dir);
            for (const file of files) {
                const fullPath = path.join(dir, file);
                const stat = fs.statSync(fullPath);
                if (stat.isDirectory()) {
                    if (file !== 'node_modules' && file !== '.git') {
                        scanDir(fullPath);
                    }
                } else if (stat.isFile() && file.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    const regex = /triggerEventNotification\s*\(\s*['"`]([a-zA-Z0-9_-]+)['"`]/g;
                    let match;
                    while ((match = regex.exec(content)) !== null) {
                        activeEvents.add(match[1]);
                    }
                }
            }
        } catch (_) { }
    };

    try {
        scanDir(serverDir);
        cachedActiveEvents = Array.from(activeEvents);
    } catch (e) {
        global.logger.error('Error scanning active events: ' + e.message, e);
        cachedActiveEvents = [
            'booking_created',
            'provider_assigned',
            'provider_accepted',
            'work_started',
            'booking_completed',
            'provider_verification_approved',
            'provider_verification_rejected',
            'payment_success',
            'provider_incomplete_reminder',
            'provider_missing_bank_reminder'
        ];
    }
    return cachedActiveEvents;
};

const getActiveEvents = async (req, res, next) => {
    try {
        const activeEvents = getActiveEventsList();
        return res.status(200).json({ success: true, data: activeEvents });
    } catch (error) {
        global.logger.error(`[NotificationController.getActiveEvents] Route: ${req.originalUrl || req.url} - getActiveEvents error: ${error.message}`, error);
        next(error);
    }
};

const getTemplates = async (req, res, next) => {
    try {
        const NotificationTemplate = mongoose.model('NotificationTemplate');
        const templates = await NotificationTemplate.find({ isDeleted: { $ne: true } }).sort({ eventId: 1 });
        return res.status(200).json({ success: true, data: templates });
    } catch (error) {
        global.logger.error(`[NotificationController.getTemplates] Route: ${req.originalUrl || req.url} - getTemplates error: ${error.message}`, error);
        next(error);
    }
};

const createTemplate = async (req, res, next) => {
    try {
        const NotificationTemplate = mongoose.model('NotificationTemplate');
        const eventId = (req.body.eventId || '').trim();
        if (!eventId) {
            return res.status(400).json({ success: false, message: 'Event ID is required' });
        }

        const existing = await NotificationTemplate.findOne({ eventId });
        if (existing) {
            // If template exists (active or inactive or soft-deleted), update it seamlessly
            Object.assign(existing, req.body, {
                eventId,
                isDeleted: false,
                deletedAt: null,
                deletedBy: null,
                isActive: req.body.isActive !== undefined ? req.body.isActive : true
            });
            await existing.save();
            return res.status(200).json({ success: true, message: 'Template saved successfully', data: existing });
        }

        const template = await NotificationTemplate.create({
            ...req.body,
            eventId,
            isDeleted: false
        });
        return res.status(201).json({ success: true, message: 'Template created successfully', data: template });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({
                success: false,
                message: `A notification template for event '${req.body.eventId}' already exists.`
            });
        }
        global.logger.error(`[NotificationController.createTemplate] Route: ${req.originalUrl || req.url} - createTemplate error: ${error.message}`, error);
        next(error);
    }
};

const updateTemplate = async (req, res, next) => {
    try {
        const { id } = req.params;
        const NotificationTemplate = mongoose.model('NotificationTemplate');
        const template = await NotificationTemplate.findByIdAndUpdate(id, req.body, { new: true });
        if (!template) {
            return res.status(404).json({ success: false, message: 'Template not found' });
        }
        return res.status(200).json({ success: true, data: template });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({
                success: false,
                message: `Another notification template for event '${req.body.eventId}' already exists.`
            });
        }
        global.logger.error(`[NotificationController.updateTemplate] Route: ${req.originalUrl || req.url} - updateTemplate error: ${error.message}`, error);
        next(error);
    }
};

const deleteTemplate = async (req, res, next) => {
    try {
        const { id } = req.params;
        const NotificationTemplate = mongoose.model('NotificationTemplate');
        const template = await NotificationTemplate.findByIdAndDelete(id);
        if (!template) {
            return res.status(404).json({ success: false, message: 'Template not found' });
        }
        return res.status(200).json({ success: true, message: 'Template deleted successfully' });
    } catch (error) {
        global.logger.error(`[NotificationController.deleteTemplate] Route: ${req.originalUrl || req.url} - deleteTemplate error: ${error.message}`, error);
        next(error);
    }
};

const uploadNotificationImage = async (req, res, next) => {
    try {
        const imageFile = req.files?.image?.[0] || req.file;
        if (!imageFile) {
            return res.status(400).json({ success: false, message: 'Please select an image file' });
        }
        const url = imageFile.path || imageFile.secure_url || imageFile.location;
        return res.status(200).json({ success: true, url });
    } catch (error) {
        global.logger.error(`[NotificationController.uploadNotificationImage] Upload error: ${error.message}`, error);
        next(error);
    }
};

/**
 * POST /api/notifications/estimate-audience
 * Admin-only: Estimate eligible consented recipients per channel
 */
const estimateBroadcastAudience = async (req, res, next) => {
    try {
        const {
            audience = 'all',
            city,
            targetCity,
            targetZones = [],
            providerCategory,
            targetProviderCategory,
            providerStatus = 'all',
            subscriptionStatus = 'all',
            minBookings = 0,
            selectedUserIds = []
        } = req.body || {};

        const data = await estimateAudience(audience, {
            city: city || targetCity,
            targetZones,
            category: providerCategory || targetProviderCategory,
            providerStatus,
            subscriptionStatus,
            minBookings,
            selectedUserIds
        });

        return res.status(200).json({ success: true, data });
    } catch (error) {
        global.logger.error(`[NotificationController.estimateBroadcastAudience] Error: ${error.message}`, error);
        next(error);
    }
};

/**
 * POST /api/notifications/test-broadcast
 * Admin-only: Send a safe test message to explicitly provided test recipient(s)
 */
const sendTestCampaign = async (req, res, next) => {
    try {
        const varCheckTitle = validateCampaignVariables(req.body.title || '');
        const varCheckBody = validateCampaignVariables(req.body.body || '');
        if (!varCheckTitle.valid || !varCheckBody.valid) {
            const badVars = [...new Set([...varCheckTitle.unknownVariables, ...varCheckBody.unknownVariables])];
            return res.status(400).json({
                success: false,
                message: `Unsupported template variable(s): ${badVars.join(', ')}`
            });
        }

        const results = await sendTestBroadcast({
            ...req.body,
            adminId: req.userID
        });
        return res.status(200).json({ success: true, message: 'Test delivery processed', data: results });
    } catch (error) {
        global.logger.error(`[NotificationController.sendTestCampaign] Error: ${error.message}`, error);
        next(error);
    }
};

/**
 * GET or POST /api/notifications/unsubscribe
 * Public (with signed token) or authenticated user marketing opt-out
 */
const unsubscribeMarketing = async (req, res, next) => {
    try {
        const token = req.query.token || req.body?.token;
        let userId = req.userID;
        let role = req.role;
        let channel = req.body?.channel || req.query?.channel || 'email';

        if (token) {
            try {
                const secret = process.env.JWT_SECRET;
                const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
                if (decoded.purpose !== 'marketing_unsubscribe') {
                    return res.status(400).json({ success: false, message: 'Invalid unsubscribe token' });
                }
                userId = decoded.userId;
                role = decoded.role;
                channel = decoded.channel || channel;
            } catch {
                return res.status(400).json({ success: false, message: 'Expired or invalid unsubscribe token' });
            }
        }

        if (!userId) {
            return res.status(401).json({ success: false, message: 'Authentication or valid unsubscribe token required' });
        }

        const Model = role === 'provider' ? Provider : User;
        const update = { 'notificationPreferences.unsubscribedAt': new Date() };
        if (channel === 'all' || channel === 'promotional') {
            update['notificationPreferences.promotional'] = false;
            update['notificationPreferences.emailMarketing'] = false;
            update['notificationPreferences.smsMarketing'] = false;
        } else if (channel === 'email') {
            update['notificationPreferences.emailMarketing'] = false;
        } else if (channel === 'sms') {
            update['notificationPreferences.smsMarketing'] = false;
        } else if (channel === 'push') {
            update['notificationPreferences.pushEnabled'] = false;
        }

        await Model.updateOne({ _id: userId }, { $set: update });

        if (req.method === 'GET' && req.accepts('html') && !req.xhr) {
            return res.status(200).send(
                '<html><body style="font-family:Arial,sans-serif;text-align:center;padding:48px;">' +
                '<h2>You have been unsubscribed</h2>' +
                '<p>Your marketing communication preferences have been updated.</p>' +
                '</body></html>'
            );
        }

        return res.status(200).json({
            success: true,
            message: `Unsubscribed from ${channel} marketing communications.`
        });
    } catch (error) {
        global.logger.error(`[NotificationController.unsubscribeMarketing] Error: ${error.message}`, error);
        next(error);
    }
};

module.exports = {
    getNotifications,
    markRead,
    markAllRead,
    getUnreadCount,
    saveToken,
    removeToken,
    sendBroadcast,
    estimateBroadcastAudience,
    sendTestCampaign,
    unsubscribeMarketing,
    getBroadcastHistory: getAdminNotifications,
    updateNotification,
    deleteNotification,
    cancelNotification,
    resendNotification,
    markClicked,
    getAdminAnalytics,
    emitStatsUpdate,
    getAdminDashboardStats,
    getTemplates,
    createTemplate,
    updateTemplate,
    deleteTemplate,
    getActiveEvents,
    uploadNotificationImage
};

