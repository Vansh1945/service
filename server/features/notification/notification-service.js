const admin = require('../../shared/config/firebase-admin');
const User = require('../user/user-model');
const Provider = require('../provider/provider-model');
const Admin = require('../admin/admin-model');
const Notification = require('./notification-model'); // Ensure Notification model is imported
const cron = require('node-cron');

/**
 * Send a push notification to a list of registration tokens
 */
const sendPushNotification = async (tokens, payload) => {
    if (!tokens || tokens.length === 0) return;

    // Filter out empty or null tokens
    const validTokens = tokens.filter(token => token && token.trim() !== '');
    if (validTokens.length === 0) {
        console.log('[NotificationService] No valid FCM tokens to send to');
        return;
    }

    try {
        const { SystemConfig } = require('../system-setting/system-setting-model');
        const config = await SystemConfig.findOne();
        if (config && config.notificationSettings && config.notificationSettings.pushEnabled === false) {
            console.log('[NotificationService] Push notifications are globally disabled in settings. Skipping FCM dispatch.');
            return;
        }
    } catch (e) {
        console.error('[NotificationService] Error loading system settings in sendPushNotification:', e);
    }

    try {
        // FCM requires ALL data values to be strings
        const dataPayload = {};
        if (payload.data) {
            Object.entries(payload.data).forEach(([key, value]) => {
                dataPayload[key] = value !== null && value !== undefined ? String(value) : '';
            });
        }

        // Add standard fields to dataPayload for data-only notifications
        dataPayload.title = payload.title || '';
        dataPayload.body = payload.body || '';

        // Include deep-link url in data payload for SW click handler
        if (payload.url) {
            dataPayload.url = String(payload.url);
        }
        if (payload.route) {
            dataPayload.route = String(payload.route);
        }
        if (payload.role) {
            dataPayload.role = String(payload.role);
        }

        // Add deep linking parameters if they are not already set
        if (!dataPayload.targetUrl) dataPayload.targetUrl = payload.url || payload.route || '';
        if (!dataPayload.role) dataPayload.role = payload.role || '';
        if (!dataPayload.notificationType) dataPayload.notificationType = payload.data?.type || payload.data?.eventId || '';
        if (!dataPayload.entityId) dataPayload.entityId = payload.data?.bookingId || payload.data?.chatId || payload.data?.entityId || '';

        // Resolve logo/branding dynamically from SystemConfig
        try {
            const { SystemConfig } = require('../system-setting/system-setting-model');
            const config = await SystemConfig.findOne();
            if (config) {
                let logoUrl = config.logo || '';
                const userRole = payload.role || dataPayload.role;
                if (userRole === 'provider' && config.providerBranding?.logo) {
                    logoUrl = config.providerBranding.logo;
                } else if (userRole === 'admin' && config.adminBranding?.logo) {
                    logoUrl = config.adminBranding.logo;
                } else if (userRole === 'customer' && config.customerBranding?.logo) {
                    logoUrl = config.customerBranding.logo;
                }
                if (logoUrl) {
                    dataPayload.logo = logoUrl;
                    dataPayload.icon = logoUrl;
                    dataPayload.badge = logoUrl;
                }
            }
        } catch (e) {
            console.error('[NotificationService] Error loading branding logo in sendPushNotification:', e);
        }

        const richImageUrl = payload.imageUrl || payload.image || dataPayload.imageUrl || dataPayload.image || '';
        const safeRichImageUrl = typeof richImageUrl === 'string' && richImageUrl.startsWith('https://') ? richImageUrl : '';
        if (safeRichImageUrl) {
            dataPayload.imageUrl = safeRichImageUrl;
            dataPayload.image = safeRichImageUrl;
        }
        if (payload.ctaText) {
            dataPayload.ctaText = String(payload.ctaText);
        }

        // Build message payload with notification fields to ensure background delivery
        const isBookingAlert = dataPayload.isBookingAlert === 'true';
        const notifTypeLower = String(dataPayload.notificationType || dataPayload.type || '').toLowerCase();
        let androidChannelId = 'raj_general';
        if (isBookingAlert || notifTypeLower.includes('booking')) {
            androidChannelId = 'raj_bookings';
        } else if (/payment|wallet|payout|withdraw|refund|commission|invoice/.test(notifTypeLower)) {
            androidChannelId = 'raj_payments';
        } else if (/maintenance|app_update|ota_update|update/.test(notifTypeLower)) {
            androidChannelId = 'raj_updates';
        } else if (/account|approval|verify|kyc|security|password|suspend|block/.test(notifTypeLower)) {
            androidChannelId = 'raj_account';
        } else if (/offer|promo|referral|discount/.test(notifTypeLower)) {
            androidChannelId = 'raj_offers';
        }
        const priorityRaw = String(payload.priority || '').toLowerCase();
        const isHighPrio = isBookingAlert || priorityRaw === 'high' || priorityRaw === 'critical';
        const ctaLabel = payload.ctaText ? String(payload.ctaText).slice(0, 32) : 'Open App';

        const message = {
            notification: {
                title: payload.title || '',
                body: payload.body || '',
                ...(safeRichImageUrl ? { imageUrl: safeRichImageUrl } : {})
            },
            data: dataPayload,
            tokens: validTokens,
            // Android specific config for better delivery
            android: {
                priority: isHighPrio ? 'high' : 'normal',
                notification: {
                    sound: 'default',
                    priority: isHighPrio ? 'high' : 'default',
                    channelId: androidChannelId,
                    ...(safeRichImageUrl ? { imageUrl: safeRichImageUrl } : {})
                }
            },
            // Web push config with notification options for background display
            webpush: {
                headers: {
                    urgency: isHighPrio ? 'high' : 'normal',
                    TTL: '86400' // 1 day TTL to prevent delivery delay  
                },
                notification: {
                    title: payload.title || '',
                    body: payload.body || '',
                    icon: dataPayload.icon || dataPayload.logo || '/icon-192.png',
                    badge: dataPayload.badge || dataPayload.icon || dataPayload.logo || '/icon-192.png',
                    ...(safeRichImageUrl ? { image: safeRichImageUrl } : {}),
                    tag: dataPayload.bookingId || dataPayload.chatId || dataPayload.type || 'general',
                    vibrate: isBookingAlert ? [500, 200, 500, 200, 500] : [200, 100, 200],
                    requireInteraction: isBookingAlert,
                    actions: [
                        {
                            action: 'open',
                            title: ctaLabel
                        }
                    ]
                }
            }
        };

        console.log(`[NotificationService] Sending FCM to ${validTokens.length} token(s) — "${payload.title}"`);
        const response = await admin.messaging().sendEachForMulticast(message);
        console.log(`[NotificationService] FCM Result: ${response.successCount} success, ${response.failureCount} failure`);

        if (response.failureCount > 0) {
            const failedTokens = [];

            response.responses.forEach((resp, idx) => {
                if (!resp.success) {
                    console.error(`[NotificationService] Token[${idx}] failed:`, resp.error?.code, resp.error?.message);
                    const errCode = resp.error?.code || '';
                    const errMsg = resp.error?.message || '';
                    if (
                        errCode === 'messaging/invalid-registration-token' ||
                        errCode === 'messaging/registration-token-not-registered' ||
                        errCode.includes('registration-token-not-registered') ||
                        errCode.includes('invalid-registration-token') ||
                        errMsg.includes('registration-token-not-registered') ||
                        errMsg.includes('invalid-registration-token')
                    ) {
                        failedTokens.push(validTokens[idx]);
                    }
                }
            });

            // Cleanup invalid tokens async from all collections
            if (failedTokens.length > 0) {
                console.log(`[NotificationService] Cleaning up ${failedTokens.length} invalid tokens...`);
                const { SystemConfig } = require('../system-setting/system-setting-model');
                Promise.all([
                    User.updateMany({}, { $pull: { fcmDevices: { token: { $in: failedTokens } } } }),
                    Provider.updateMany({}, { $pull: { fcmDevices: { token: { $in: failedTokens } } } }),
                    Admin.updateMany({}, { $pull: { fcmDevices: { token: { $in: failedTokens } } } }),
                    SystemConfig.updateOne({}, { $inc: { invalidTokenCleanupCount: failedTokens.length } })
                ]).catch(err => console.error('[NotificationService] Clean up error:', err));
            }
        }

        return response;
    } catch (error) {
        console.error('[NotificationService] Error sending FCM:', error);
    }
};

/**
 * Send notification to a specific user by their ID and role
 */
const notifyUser = async (userId, role, payload) => {
    try {
        let user;
        if (role === 'provider') {
            user = await Provider.findById(userId);
        } else if (role === 'admin') {
            user = await Admin.findById(userId);
        } else {
            user = await User.findById(userId);
        }

        if (user && user.fcmDevices && user.fcmDevices.length > 0) {
            // Collect unique active tokens
            const tokens = [...new Set(user.fcmDevices.filter(d => d.isActive !== false && d.token).map(t => t.token))];
            console.log(`[NotificationService] Sending to ${tokens.length} active tokens for user ${userId} (${role})`);
            await sendPushNotification(tokens, payload);
        } else {
            console.log(`[NotificationService] User ${userId} (${role}) has NO active FCM tokens`);
        }
    } catch (error) {
        console.error(`Error notifying user ${userId}:`, error);
    }
};

/**
 * Send notification to all admins
 */
const notifyAllAdmins = async (payload) => {
    try {
        const admins = await Admin.find({ isActive: true });

        let allTokens = [];
        admins.forEach(a => {
            if (a.fcmDevices && a.fcmDevices.length > 0) {
                a.fcmDevices.forEach(t => {
                    if (t.isActive !== false && t.token) {
                        allTokens.push(t.token);
                    }
                });
            }
        });

        const uniqueTokens = [...new Set(allTokens)];

        if (uniqueTokens.length > 0) {
            await sendPushNotification(uniqueTokens, payload);
        }
    } catch (error) {
        console.error('Error notifying all admins:', error);
    }
};

/**
 * Send broadcast notification to all users of a specific audience
 * @param {string} audience - 'all' | 'customer' | 'provider'
 * @param {object} payload  - { title, body, url, data }
 * @param {object} filters  - { city, category, minBookings }
 * @returns {{ success, sent, failed, total }}
 */
const isInQuietHours = (pref) => {
    if (!pref || !pref.quietHours || !pref.quietHours.enabled) return false;
    try {
        const now = new Date();
        const currentHours = now.getHours();
        const currentMins = now.getMinutes();
        const currentTime = currentHours * 60 + currentMins;

        const [startH, startM] = pref.quietHours.start.split(':').map(Number);
        const [endH, endM] = pref.quietHours.end.split(':').map(Number);
        const startTime = startH * 60 + startM;
        const endTime = endH * 60 + endM;

        if (startTime < endTime) {
            return currentTime >= startTime && currentTime <= endTime;
        } else {
            return currentTime >= startTime || currentTime <= endTime;
        }
    } catch (e) {
        return false;
    }
};

/**
 * Helper to fetch zone and all its descendant zones recursively up to 2 levels
 */
const getZoneAndDescendants = async (targetZoneIds) => {
    if (!targetZoneIds || targetZoneIds.length === 0) return [];

    const mongoose = require('mongoose');
    const Zone = mongoose.model('Zone');

    let matchedZoneIds = new Set(targetZoneIds.map(id => id.toString()));

    // Level 1: Find children of targetZoneIds
    const level1Children = await Zone.find({
        parentZone: { $in: Array.from(matchedZoneIds) }
    }, '_id').lean();

    const level1Ids = level1Children.map(c => c._id.toString());
    level1Ids.forEach(id => matchedZoneIds.add(id));

    if (level1Ids.length > 0) {
        // Level 2: Find children of level 1 children
        const level2Children = await Zone.find({
            parentZone: { $in: level1Ids }
        }, '_id').lean();
        level2Children.map(c => c._id.toString()).forEach(id => matchedZoneIds.add(id));
    }

    return Array.from(matchedZoneIds).map(id => new mongoose.Types.ObjectId(id));
};


const jwt = require('jsonwebtoken');
const { sendMail } = require('../../shared/utils/sendmail');
const { sendSms } = require('../../shared/utils/sms');

const APPROVED_CAMPAIGN_VARS = ['name', 'customerName', 'providerName', 'city', 'companyName', 'ctaText', 'url', 'unsubscribeUrl'];

const sanitizeCampaignUrl = (rawUrl) => {
    if (!rawUrl || typeof rawUrl !== 'string') return '/';
    const trimmed = rawUrl.trim();
    if (!trimmed) return '/';
    if (trimmed.startsWith('//') || trimmed.includes('\\')) return '/';
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) return '/';
    if (trimmed.startsWith('/')) return trimmed;
    if (/^https?:\/\//i.test(trimmed)) {
        try {
            const parsed = new URL(trimmed);
            const allowedOrigins = [process.env.FRONTEND_URL, process.env.CLIENT_URL].filter(Boolean).map(u => new URL(u).origin);
            if (allowedOrigins.includes(parsed.origin)) {
                return parsed.pathname + parsed.search + parsed.hash;
            }
        } catch {
            return '/';
        }
        return '/';
    }
    return '/';
};

const validateCampaignVariables = (text = '') => {
    const matches = String(text).matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
    const unknown = [];
    for (const m of matches) {
        if (!APPROVED_CAMPAIGN_VARS.includes(m[1])) {
            unknown.push(m[1]);
        }
    }
    return { valid: unknown.length === 0, unknownVariables: [...new Set(unknown)] };
};

const interpolateCampaignText = (text = '', vars = {}) => {
    return String(text).replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
        if (!APPROVED_CAMPAIGN_VARS.includes(key)) return match;
        return vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : '';
    });
};

const createUnsubscribeToken = (userId, role, channel = 'email') => {
    const secret = process.env.JWT_SECRET;
    return jwt.sign({ userId: String(userId), role, channel, purpose: 'marketing_unsubscribe' }, secret, { expiresIn: '90d' });
};

const buildMarketingEmailHtml = ({ title, body, ctaText, ctaUrl, imageUrl, unsubscribeUrl, companyName }) => {
    const safeTitle = String(title || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeBody = String(body || '').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>');
    const safeBrand = String(companyName || process.env.COMPANY_NAME || 'Service Platform').replace(/</g, '&lt;');
    return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
        <div style="background: #0d9488; color: #ffffff; padding: 20px 24px;">
            <h2 style="margin: 0; font-size: 20px;">${safeTitle}</h2>
        </div>
        ${imageUrl ? `<img src="${imageUrl}" alt="" style="width: 100%; max-height: 240px; object-fit: cover; display: block;" />` : ''}
        <div style="padding: 24px; color: #374151; font-size: 15px; line-height: 1.6;">
            <p style="margin-top: 0;">${safeBody}</p>
            ${ctaUrl ? `<p style="margin: 24px 0;"><a href="${ctaUrl}" style="background: #0d9488; color: #ffffff; padding: 12px 22px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">${ctaText || 'View Details'}</a></p>` : ''}
        </div>
        <div style="background: #f9fafb; padding: 16px 24px; font-size: 12px; color: #6b7280; border-top: 1px solid #e5e7eb;">
            <p style="margin: 0;">Sent by ${safeBrand}. You are receiving this promotional message because you opted in.</p>
            ${unsubscribeUrl ? `<p style="margin: 8px 0 0;"><a href="${unsubscribeUrl}" style="color: #0d9488; text-decoration: underline;">Unsubscribe from marketing emails</a></p>` : ''}
        </div>
    </div>`;
};

const resolveAudienceRecipients = async (audience, filters = {}) => {
    const { SystemConfig } = require('../system-setting/system-setting-model');
    const config = await SystemConfig.findOne();
    const {
        city,
        targetZones = [],
        category,
        minBookings = 0,
        providerStatus,
        subscriptionStatus,
        selectedUserIds = []
    } = filters;

    let eligibleZoneIds = [];
    if (targetZones && targetZones.length > 0) {
        eligibleZoneIds = await getZoneAndDescendants(targetZones);
    }

    const recipients = [];
    const seenIds = new Set();
    let totalMatched = 0;
    let unsubscribedCount = 0;

    const isCustomerAlertsEnabled = !config || !config.notificationSettings || config.notificationSettings.customerAlerts !== false;
    if ((audience === 'all' || audience === 'customer' || audience === 'selected') && isCustomerAlertsEnabled) {
        const userQuery = { role: 'customer', isDeleted: { $ne: true }, isSuspended: { $ne: true } };
        if (audience === 'selected') {
            if (!selectedUserIds || selectedUserIds.length === 0) {
                userQuery._id = { $in: [] };
            } else {
                userQuery._id = { $in: selectedUserIds };
            }
        }
        if (city) userQuery['address.city'] = new RegExp(city, 'i');
        if (minBookings > 0) userQuery.totalBookings = { $gte: minBookings };
        if (eligibleZoneIds.length > 0) userQuery.currentZone = { $in: eligibleZoneIds };
        if (subscriptionStatus && subscriptionStatus !== 'all') {
            userQuery['subscription.status'] = subscriptionStatus;
        }

        const users = await User.find(userQuery, '_id name email phone address fcmDevices notificationPreferences').lean();
        for (const u of users) {
            const idStr = u._id.toString();
            if (seenIds.has(idStr)) continue;
            seenIds.add(idStr);
            totalMatched++;
            if (u.notificationPreferences && u.notificationPreferences.promotional === false) {
                unsubscribedCount++;
                continue;
            }
            recipients.push({ ...u, role: 'customer' });
        }
    }

    const isProviderAlertsEnabled = !config || !config.notificationSettings || config.notificationSettings.providerAlerts !== false;
    if ((audience === 'all' || audience === 'provider' || audience === 'selected') && isProviderAlertsEnabled) {
        const providerQuery = { isDeleted: false };
        if (audience === 'selected') {
            if (!selectedUserIds || selectedUserIds.length === 0) {
                providerQuery._id = { $in: [] };
            } else {
                providerQuery._id = { $in: selectedUserIds };
            }
        }
        if (city) providerQuery['address.city'] = new RegExp(city, 'i');
        if (category) providerQuery.services = category;
        if (minBookings > 0) providerQuery.completedBookings = { $gte: minBookings };
        if (providerStatus === 'approved') providerQuery.approved = true;
        else if (providerStatus === 'pending') providerQuery.approved = false;
        if (eligibleZoneIds.length > 0) providerQuery.currentZone = { $in: eligibleZoneIds };

        const providers = await Provider.find(providerQuery, '_id name email phone address fcmDevices notificationPreferences').lean();
        for (const p of providers) {
            const idStr = p._id.toString();
            if (seenIds.has(idStr)) continue;
            seenIds.add(idStr);
            totalMatched++;
            if (p.notificationPreferences && p.notificationPreferences.promotional === false) {
                unsubscribedCount++;
                continue;
            }
            recipients.push({ ...p, role: 'provider' });
        }
    }

    const channelEligibleCounts = {
        in_app: recipients.length,
        push: recipients.filter(r => r.notificationPreferences?.pushEnabled !== false && !isInQuietHours(r.notificationPreferences) && r.fcmDevices?.some(d => d.isActive !== false && d.token)).length,
        email: recipients.filter(r => r.email && r.notificationPreferences?.emailMarketing !== false).length,
        sms: recipients.filter(r => r.phone && r.notificationPreferences?.smsMarketing === true).length
    };

    return {
        config,
        recipients,
        totalMatched,
        unsubscribedCount,
        channelEligibleCounts
    };
};

const estimateAudience = async (audience, filters = {}) => {
    const { totalMatched, recipients, unsubscribedCount, channelEligibleCounts } = await resolveAudienceRecipients(audience, filters);
    return {
        totalMatched,
        eligibleCount: recipients.length,
        unsubscribedCount,
        channelEligibleCounts
    };
};

const sendBroadcastNotification = async (audience, payload, filters = {}, broadcastId = null) => {
    try {
        const channels = Array.isArray(payload.channels) && payload.channels.length > 0
            ? payload.channels
            : ['in_app', 'push'];
        const safeUrl = sanitizeCampaignUrl(payload.url || '/');
        const { config, recipients, totalMatched, unsubscribedCount } = await resolveAudienceRecipients(audience, filters);
        const companyName = config?.companyName || process.env.COMPANY_NAME || 'Service Platform';
        const targetZones = filters.targetZones || [];

        const channelStats = {
            in_app: { sent: 0, failed: 0 },
            push: { sent: 0, failed: 0 },
            email: { sent: 0, failed: 0 },
            sms: { sent: 0, failed: 0 }
        };

        let notificationsToSave = [];
        let allTokens = [];
        const tokenOwnerMap = new Map();

        recipients.forEach(r => {
            const vars = {
                name: r.name || 'Valued User',
                customerName: r.role === 'customer' ? (r.name || 'Customer') : 'Customer',
                providerName: r.role === 'provider' ? (r.name || 'Provider') : 'Provider',
                city: r.address?.city || '',
                companyName,
                ctaText: payload.ctaText || 'View Details',
                url: safeUrl
            };
            const renderedTitle = interpolateCampaignText(payload.title, vars);
            const renderedBody = interpolateCampaignText(payload.body, vars);

            if (channels.includes('in_app') || channels.includes('push')) {
                notificationsToSave.push({
                    userId: r._id,
                    role: r.role,
                    title: renderedTitle,
                    message: renderedBody,
                    type: payload.data?.type || 'broadcast',
                    referenceId: payload.data?.referenceId || null,
                    url: safeUrl,
                    ctaText: payload.ctaText || null,
                    imageUrl: payload.imageUrl || null,
                    isRead: false,
                    isScheduled: payload.isScheduled || false,
                    broadcast_id: broadcastId,
                    targetZones,
                    sentAt: new Date()
                });
            }

            if (channels.includes('push')) {
                const pushAllowed = r.notificationPreferences?.pushEnabled !== false && !isInQuietHours(r.notificationPreferences);
                if (pushAllowed && Array.isArray(r.fcmDevices) && r.fcmDevices.length > 0) {
                    r.fcmDevices.forEach(t => {
                        if (t.isActive !== false && t.token) {
                            allTokens.push(t.token);
                            tokenOwnerMap.set(t.token, r._id.toString());
                        }
                    });
                }
            }
        });

        let savedNotifs = [];
        if (notificationsToSave.length > 0) {
            savedNotifs = await Notification.insertMany(notificationsToSave);
            if (channels.includes('in_app')) {
                channelStats.in_app.sent = savedNotifs.length;
            }
        }

        const userNotifMap = new Map();
        savedNotifs.forEach(n => {
            if (n.userId) userNotifMap.set(n.userId.toString(), n);
        });

        let totalDelivered = channels.includes('in_app') ? savedNotifs.length : 0;
        let totalFailed = 0;

        // 1. Push Channel (FCM batch 500)
        if (channels.includes('push')) {
            const uniqueTokens = [...new Set(allTokens.filter(t => t && t.trim()))];
            const deliveredNotifIds = new Set();
            const failedNotifIds = new Set();
            const BATCH_SIZE = 500;

            for (let i = 0; i < uniqueTokens.length; i += BATCH_SIZE) {
                const batch = uniqueTokens.slice(i, i + BATCH_SIZE);
                const response = await sendPushNotification(batch, { ...payload, url: safeUrl });
                if (response && response.responses) {
                    channelStats.push.sent += response.successCount || 0;
                    channelStats.push.failed += response.failureCount || 0;

                    response.responses.forEach((resp, idx) => {
                        const ownerId = tokenOwnerMap.get(batch[idx]);
                        const notif = ownerId ? userNotifMap.get(ownerId) : null;
                        if (notif) {
                            if (resp.success) deliveredNotifIds.add(notif._id.toString());
                            else failedNotifIds.add(notif._id.toString());
                        }
                    });
                }
            }

            if (deliveredNotifIds.size > 0) {
                await Notification.updateMany(
                    { _id: { $in: Array.from(deliveredNotifIds) } },
                    { $set: { status: 'delivered', delivered_at: new Date() } }
                );
            }
            const onlyFailed = Array.from(failedNotifIds).filter(id => !deliveredNotifIds.has(id));
            if (onlyFailed.length > 0 && !channels.includes('in_app')) {
                await Notification.updateMany(
                    { _id: { $in: onlyFailed } },
                    { $set: { status: 'failed' } }
                );
            }
            if (!channels.includes('in_app')) {
                totalDelivered += deliveredNotifIds.size;
                totalFailed += onlyFailed.length;
            }
        }

        // 2. Email Channel (controlled batching, excludes opted-out emailMarketing === false)
        const seenEmails = new Set();
        let skippedEmail = 0;
        if (channels.includes('email')) {
            const emailRecipients = recipients.filter(r => {
                if (!r.email || r.notificationPreferences?.emailMarketing === false) {
                    skippedEmail++;
                    return false;
                }
                const norm = r.email.trim().toLowerCase();
                if (seenEmails.has(norm)) return false;
                seenEmails.add(norm);
                return true;
            });

            const backendBase = process.env.BACKEND_URL || process.env.API_URL || '';
            const frontendBase = process.env.FRONTEND_URL || process.env.CLIENT_URL || '';
            const EMAIL_BATCH = 10;

            for (let i = 0; i < emailRecipients.length; i += EMAIL_BATCH) {
                const batch = emailRecipients.slice(i, i + EMAIL_BATCH);
                await Promise.all(batch.map(async (r) => {
                    const unsubToken = createUnsubscribeToken(r._id, r.role, 'email');
                    const unsubscribeUrl = backendBase
                        ? `${backendBase}/api/notifications/unsubscribe?token=${encodeURIComponent(unsubToken)}`
                        : (frontendBase ? `${frontendBase}/unsubscribe?token=${encodeURIComponent(unsubToken)}` : '');
                    const vars = {
                        name: r.name || 'Valued User',
                        customerName: r.role === 'customer' ? (r.name || 'Customer') : 'Customer',
                        providerName: r.role === 'provider' ? (r.name || 'Provider') : 'Provider',
                        city: r.address?.city || '',
                        companyName,
                        ctaText: payload.ctaText || 'View Details',
                        url: safeUrl,
                        unsubscribeUrl
                    };
                    const subject = interpolateCampaignText(payload.emailSubject || payload.title, vars);
                    const body = interpolateCampaignText(payload.body, vars);
                    const fullCtaUrl = frontendBase ? `${frontendBase}${safeUrl}` : '';
                    const html = buildMarketingEmailHtml({
                        title: subject,
                        body,
                        ctaText: payload.ctaText,
                        ctaUrl: fullCtaUrl,
                        imageUrl: payload.imageUrl,
                        unsubscribeUrl,
                        companyName
                    });

                    const res = await sendMail({
                        to: r.email,
                        subject,
                        htmlContent: html,
                        textContent: `${body}${unsubscribeUrl ? `\n\nUnsubscribe: ${unsubscribeUrl}` : ''}`
                    });
                    if (res?.success) channelStats.email.sent += 1;
                    else channelStats.email.failed += 1;
                }));
            }
            totalDelivered += channelStats.email.sent;
            totalFailed += channelStats.email.failed;
        }

        // 3. SMS Channel (strict opt-in smsMarketing === true + TRAI/DLT metadata)
        const seenPhones = new Set();
        let skippedSms = 0;
        if (channels.includes('sms')) {
            const smsRecipients = recipients.filter(r => {
                if (!r.phone || r.notificationPreferences?.smsMarketing !== true) {
                    skippedSms++;
                    return false;
                }
                const norm = String(r.phone).trim();
                if (seenPhones.has(norm)) return false;
                seenPhones.add(norm);
                return true;
            });

            const SMS_BATCH = 10;
            for (let i = 0; i < smsRecipients.length; i += SMS_BATCH) {
                const batch = smsRecipients.slice(i, i + SMS_BATCH);
                await Promise.all(batch.map(async (r) => {
                    const vars = {
                        name: r.name || 'Valued User',
                        customerName: r.role === 'customer' ? (r.name || 'Customer') : 'Customer',
                        providerName: r.role === 'provider' ? (r.name || 'Provider') : 'Provider',
                        city: r.address?.city || '',
                        companyName
                    };
                    const text = interpolateCampaignText(payload.body, vars);
                    const res = await sendSms({
                        to: r.phone,
                        message: text,
                        category: 'promotional',
                        hasPromotionalConsent: true,
                        templateId: payload.smsTemplateId || null,
                        senderId: payload.smsSenderId || null
                    });
                    if (res?.success) channelStats.sms.sent += 1;
                    else channelStats.sms.failed += 1;
                }));
            }
            totalDelivered += channelStats.sms.sent;
            totalFailed += channelStats.sms.failed;
        }

        const totalTargeted = totalMatched;
        const skippedCount = Math.max(0, skippedEmail, skippedSms);

        return {
            success: totalDelivered > 0 || recipients.length > 0,
            sent: totalDelivered,
            failed: totalFailed,
            total: recipients.length,
            targetedCount: totalTargeted,
            unsubscribedCount,
            skippedCount,
            channelStats
        };
    } catch (error) {
        console.error('[NotificationService] Broadcast error:', error);
        throw error;
    }
};

const sendTestBroadcast = async ({ channels = ['in_app'], title, body, emailSubject, ctaText, imageUrl, url = '/', testEmail, testPhone, smsTemplateId, smsSenderId, adminId }) => {
    const safeUrl = sanitizeCampaignUrl(url);
    const results = {};
    const vars = { name: 'Test User', customerName: 'Test Customer', providerName: 'Test Provider', city: 'Test City', companyName: process.env.COMPANY_NAME || 'Service Platform', ctaText: ctaText || 'View Details', url: safeUrl };
    const renderedTitle = interpolateCampaignText(title, vars);
    const renderedBody = interpolateCampaignText(body, vars);

    if (channels.includes('email')) {
        if (!testEmail) {
            results.email = { success: false, status: 'skipped', message: 'No testEmail provided' };
        } else {
            const html = buildMarketingEmailHtml({
                title: interpolateCampaignText(emailSubject || title, vars),
                body: renderedBody,
                ctaText,
                ctaUrl: '',
                imageUrl,
                unsubscribeUrl: '',
                companyName: vars.companyName
            });
            results.email = await sendMail({
                to: testEmail,
                subject: `[TEST] ${interpolateCampaignText(emailSubject || title, vars)}`,
                htmlContent: html,
                textContent: renderedBody
            });
        }
    }

    if (channels.includes('sms')) {
        if (!testPhone) {
            results.sms = { success: false, status: 'skipped', message: 'No testPhone provided' };
        } else {
            results.sms = await sendSms({
                to: testPhone,
                message: `[TEST] ${renderedBody}`,
                category: 'promotional',
                hasPromotionalConsent: true,
                templateId: smsTemplateId || null,
                senderId: smsSenderId || null
            });
        }
    }

    if (channels.includes('push') && adminId) {
        const admin = await Admin.findById(adminId).select('fcmDevices');
        const tokens = admin?.fcmDevices?.filter(d => d.isActive !== false && d.token).map(d => d.token) || [];
        if (tokens.length > 0) {
            const pushRes = await sendPushNotification(tokens, { title: `[TEST] ${renderedTitle}`, body: renderedBody, url: safeUrl });
            results.push = { success: Boolean(pushRes?.successCount), sent: pushRes?.successCount || 0, failed: pushRes?.failureCount || 0 };
        } else {
            results.push = { success: false, status: 'skipped', message: 'No active admin FCM device tokens' };
        }
    }

    if (channels.includes('in_app') && adminId) {
        await Notification.create({
            userId: adminId,
            role: 'admin',
            title: `[TEST] ${renderedTitle}`,
            message: renderedBody,
            type: 'system',
            url: safeUrl
        });
        results.in_app = { success: true };
    }

    return results;
};

/**
 * Schedule a notification for a specific user, role, or broadcast audience
 * @param {object} payload - { userId, role, audience, title, body, url, type, scheduledTime }
 */
const scheduleNotification = async (payload) => {
    try {
        const { userId, role, audience, title, body, url = '/', type = 'system', scheduledTime } = payload;

        if (!scheduledTime) {
            throw new Error('scheduledTime is required to schedule a notification');
        }

        // Store in DB as 'pending'
        const safeUrl = sanitizeCampaignUrl(url);
        const newNotif = await Notification.create({
            userId: userId || null,
            role: role || null,
            audience: audience || null,
            campaignName: payload.campaignName || null,
            channels: Array.isArray(payload.channels) && payload.channels.length > 0 ? payload.channels : ['in_app', 'push'],
            title,
            message: body,
            emailSubject: payload.emailSubject || null,
            ctaText: payload.ctaText || null,
            imageUrl: payload.imageUrl || null,
            smsTemplateId: payload.smsTemplateId || null,
            smsSenderId: payload.smsSenderId || null,
            url: safeUrl,
            type: audience ? 'broadcast' : type,
            scheduledFor: new Date(scheduledTime),
            isScheduled: true,
            targetCity: payload.targetCity || null,
            targetZones: payload.targetZones || [],
            targetProviderCategory: payload.targetProviderCategory || null,
            targetProviderStatus: payload.targetProviderStatus || 'all',
            targetSubscriptionStatus: payload.targetSubscriptionStatus || 'all',
            selectedUserIds: payload.selectedUserIds || [],
            minBookings: payload.minBookings || 0,
            status: 'pending',
            totalSent: 0,
            successCount: 0,
            failureCount: 0,
            deliveredCount: 0,
            readCount: 0,
            clickedCount: 0,
            retries: 0
        });

        console.log(`[NotificationService] Notification scheduled for ${newNotif.scheduledFor} (ID: ${newNotif._id})`);
        return { success: true, message: 'Notification scheduled successfully', notification: newNotif };
    } catch (error) {
        console.error('[NotificationService] Error scheduling notification:', error);
        return { success: false, message: 'Failed to schedule notification', error: error.message };
    }
};

/**
 * Dispatch an automatic Android push notification when a verified APK or OTA update is published.
 * Targets ONLY native Android devices registered for the matching role ('customer' or 'provider').
 */
const dispatchReleaseUpdatePush = async ({
    target,
    kind = 'apk',
    versionName = '',
    versionCode = 1,
    releaseNotes = '',
    sendNotification = true,
}) => {
    if (!sendNotification || !['customer', 'provider'].includes(target)) {
        return { skipped: true };
    }
    try {
        const Model = target === 'provider' ? Provider : User;
        const docs = await Model.find({
            'fcmDevices.0': { $exists: true },
        })
            .select('fcmDevices')
            .lean();

        const tokenSet = new Set();
        const platformRegex = new RegExp(`^Android\\s*\\(${target}\\)|^Android$`, 'i');
        for (const doc of docs) {
            for (const dev of doc.fcmDevices || []) {
                if (dev?.isActive !== false && dev?.token && platformRegex.test(dev.platform || '')) {
                    tokenSet.add(dev.token);
                }
            }
        }

        const tokens = Array.from(tokenSet);
        if (tokens.length === 0) {
            return { sent: 0, totalTokens: 0 };
        }

        const isOta = kind === 'ota';
        const title = isOta ? 'App Update Ready' : 'New App Update Available';
        const verLabel = versionName ? `v${versionName}` : `Build ${versionCode}`;
        const body = isOta
            ? `A new update (${verLabel}) is available. Open the app to apply the latest improvements.`
            : `Version ${verLabel} is now available. Update your app to enjoy the latest features and improvements.`;

        const idempotencyKey = `release_push:${target}:${kind}:${versionCode}`;
        const route = target === 'provider' ? '/provider/dashboard' : '/customer/services';

        let accepted = 0;
        let failed = 0;
        for (let i = 0; i < tokens.length; i += 500) {
            const batch = tokens.slice(i, i + 500);
            const resp = await sendPushNotification(batch, {
                title,
                body,
                role: target,
                route,
                url: route,
                data: {
                    type: isOta ? 'ota_update' : 'app_update',
                    target,
                    kind,
                    versionName: String(versionName || ''),
                    versionCode: String(versionCode),
                    releaseNotes: String(releaseNotes || '').slice(0, 300),
                    idempotencyKey,
                },
            });
            if (resp) {
                accepted += resp.successCount || 0;
                failed += resp.failureCount || 0;
            }
        }

        return { totalTokens: tokens.length, accepted, failed, idempotencyKey };
    } catch (error) {
        console.error('[NotificationService.dispatchReleaseUpdatePush] Error:', error);
        return { error: error.message };
    }
};

module.exports = {
    APPROVED_CAMPAIGN_VARS,
    sanitizeCampaignUrl,
    validateCampaignVariables,
    interpolateCampaignText,
    createUnsubscribeToken,
    resolveAudienceRecipients,
    estimateAudience,
    sendPushNotification,
    notifyUser,
    notifyAllAdmins,
    sendBroadcastNotification,
    sendTestBroadcast,
    scheduleNotification,
    dispatchReleaseUpdatePush
};

