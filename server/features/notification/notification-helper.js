const Notification = require('./notification-model');
const notificationService = require('./notification-service');
const User = require('../user/user-model');
const Provider = require('../provider/provider-model');
const Admin = require('../admin/admin-model');

let _io = null;

const typeToPreferenceMap = {
    'booking': 'booking',
    'payment': 'payment',
    'complaint': 'complaint',
    'broadcast': 'promotional',
    'approved': 'providerUpdates',
    'rejected': 'providerUpdates',
    'payout': 'wallet',
    'withdrawal': 'wallet',
    'system': 'adminAlerts',
    'reminder': 'reminder'
};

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
            // Quiet hours cross midnight (e.g. 22:00 to 08:00)
            return currentTime >= startTime || currentTime <= endTime;
        }
    } catch (e) {
        console.error('Error calculating quiet hours:', e);
        return false;
    }
};

/**
 * Set the Socket.io instance (called from socketServer after init)
 */
const setIO = (io) => {
    _io = io;
};

/**
 * Generate smart routing links for automatic system notifications
 */
const titleToEventIdMap = {
    'New Booking Request: {{serviceName}}': 'booking_created',
    'New Booking Request': 'booking_created',
    'booking_created': 'booking_created',
    'Provider Assigned': 'provider_assigned',
    'provider_assigned': 'provider_assigned',
    'Booking Accepted': 'provider_accepted',
    'provider_accepted': 'provider_accepted',
    'Provider Arrived': 'provider_reached',
    'provider_reached': 'provider_reached',
    'provider_arrived': 'provider_reached',
    'Job Started': 'work_started',
    'work_started': 'work_started',
    'Payment Successful': 'payment_success',
    'Payment Received': 'payment_success',
    'Payment Verified': 'payment_success',
    'payment_success': 'payment_success',
    'Booking Completed': 'booking_completed',
    'booking_completed': 'booking_completed',
    'New Dispute Registered': 'dispute_created',
    'dispute_created': 'dispute_created',
    'Dispute Created': 'dispute_created',
    'Dispute Updated': 'complaint_updated',
    'Complaint Response Update': 'complaint_updated',
    'complaint_updated': 'complaint_updated',
    'Dispute Resolved': 'complaint_resolved',
    'complaint_resolved': 'complaint_resolved',
    'Dispute Rejected': 'complaint_rejected',
    'complaint_rejected': 'complaint_rejected',
    'Refund Processed': 'refund_completed',
    'refund_completed': 'refund_completed',
    'Refund Requested': 'refund_requested',
    'refund_requested': 'refund_requested',
    'Refund Approved': 'refund_approved',
    'refund_approved': 'refund_approved',
    'Withdrawal Approved': 'withdraw_approved',
    'Withdrawal Request Approved': 'withdraw_approved',
    'withdraw_approved': 'withdraw_approved',
    'Withdrawal Rejected': 'withdraw_rejected',
    'Withdrawal Request Rejected': 'withdraw_rejected',
    'withdraw_rejected': 'withdraw_rejected',
    'Withdrawal Requested': 'withdrawal_requested',
    'withdrawal_requested': 'withdrawal_requested',
    'Payout Processed': 'payout_success',
    'payout_success': 'payout_success',
    'Earnings Released': 'payment_released',
    'Payment Released': 'payment_released',
    'payment_released': 'payment_released',
    'Referral Reward Released': 'referral_reward',
    'Referral Reward': 'referral_reward',
    'referral_reward': 'referral_reward',
    'referralreward': 'referral_reward',
    'Milestone Reward Released': 'milestone_released',
    'milestone_released': 'milestone_released',
    'Account Approved': 'provider_verification_approved',
    'Account Active!': 'provider_verification_approved',
    'Verification Approved': 'provider_verification_approved',
    'provider_verification_approved': 'provider_verification_approved',
    'Account Rejected ❌': 'provider_verification_rejected',
    'Verification Rejected': 'provider_verification_rejected',
    'provider_verification_rejected': 'provider_verification_rejected',
    'Emergency Booking': 'emergency_booking',
    'emergency_booking': 'emergency_booking',
    'chat_message': 'chat_message',
    'New Message': 'chat_message',
    'Booking Cancelled By Support Team': 'admin_cancellation',
    'Assigned Booking Cancelled': 'admin_cancellation',
    'admin_cancellation': 'admin_cancellation'
};

/**
 * Generate smart routing links for automatic system notifications
 */
const computeNotificationUrl = (role, type, title, message, eventId = null, referenceId = null) => {
    const cleanEventId = eventId || titleToEventIdMap[title] || title || '';
    const refIdStr = referenceId ? encodeURIComponent(referenceId.toString()) : '';

    if (role === 'customer') {
        if (cleanEventId === 'payment_success' || cleanEventId === 'refund_completed') return `/customer/profile`;
        if (['complaint_updated', 'complaint_resolved', 'complaint_rejected'].includes(cleanEventId)) return `/customer/complaints`;
        if (['referral_reward', 'milestone_released'].includes(cleanEventId)) return `/customer/refer-earn`;
        if (['chat_message', 'booking_created', 'provider_assigned', 'provider_accepted', 'provider_reached', 'work_started', 'booking_completed', 'warranty_expiry', 'admin_cancellation'].includes(cleanEventId)) {
            return refIdStr ? `/customer/bookings?entityId=${refIdStr}` : `/customer/bookings`;
        }
    }

    if (role === 'provider') {
        if (['chat_message', 'booking_created', 'provider_assigned', 'booking_completed', 'admin_cancellation', 'emergency_booking'].includes(cleanEventId)) {
            return refIdStr ? `/provider/booking-requests?bookingId=${refIdStr}` : `/provider/booking-requests`;
        }
        if (['payment_released', 'payout_success', 'withdraw_approved', 'withdraw_rejected'].includes(cleanEventId)) return `/provider/earnings`;
        if (['provider_verification_approved', 'provider_verification_rejected'].includes(cleanEventId)) return `/provider/profile`;
        if (['referral_reward', 'milestone_released'].includes(cleanEventId)) return `/provider/refer-providers`;
        if (['complaint_updated', 'complaint_resolved', 'complaint_rejected'].includes(cleanEventId)) return `/provider/support`;
    }

    if (role === 'admin') {
        if (['booking_created', 'emergency_booking', 'admin_cancellation'].includes(cleanEventId)) {
            return refIdStr ? `/admin/bookings?search=${refIdStr}&openDetail=true` : `/admin/bookings`;
        }
        if (['provider_registered', 'provider_verification_approved', 'provider_verification_rejected'].includes(cleanEventId)) return `/admin/providers`;
        if (['dispute_created', 'complaint_updated', 'complaint_resolved', 'complaint_rejected'].includes(cleanEventId)) return `/admin/complaints`;
        if (['refund_requested', 'refund_approved', 'refund_completed'].includes(cleanEventId)) return `/admin/refunds`;
        if (['withdrawal_requested', 'withdraw_approved', 'withdraw_rejected', 'payout_success'].includes(cleanEventId)) return `/admin/payout`;
        if (cleanEventId === 'fraud_alert') return `/admin/fraud`;
        if (cleanEventId === 'chat_monitor' || cleanEventId === 'chat_message') return `/admin/chat-monitor`;
    }

    const textContext = `${title} ${message}`.toLowerCase();

    if (role === 'admin') {
        if (type === 'booking') return '/admin/bookings';
        if (textContext.includes('payout') || textContext.includes('withdraw') || type === 'withdrawal') return '/admin/payout';
        if (textContext.includes('provider') || textContext.includes('approved')) return '/admin/approve-providers';
        if (textContext.includes('complaint') || textContext.includes('dispute')) return '/admin/complaints';
        return '/admin/dashboard';
    }

    if (role === 'provider') {
        if (textContext.includes('payout') || textContext.includes('withdraw') || type === 'withdrawal') return '/provider/earnings';
        if (textContext.includes('review') || textContext.includes('feedback')) return '/provider/feedbacks';
        if (type === 'booking' || textContext.includes('booking')) return '/provider/booking-requests';
        return '/provider/dashboard';
    }

    if (role === 'customer') {
        if (type === 'booking' || textContext.includes('booking')) return '/customer/bookings';
        if (type === 'payment') return '/customer/bookings';
        if (type === 'complaint') return '/customer/complaints';
        return '/customer/services';
    }

    return '/';
};

const renderTemplateString = (str, context = {}) => {
    if (!str) return '';
    return str.replace(/\{\{([^}]+)\}\}/g, (match, key) => {
        const trimmedKey = key.trim();
        const value = trimmedKey.split('.').reduce((acc, curr) => {
            if (acc && acc[curr] !== undefined) return acc[curr];
            return undefined;
        }, context);
        if (value !== undefined && value !== null && value !== '') {
            return value;
        }
        if (trimmedKey === 'providerName') return context.providerName || 'Provider';
        if (trimmedKey === 'customerName') return context.customerName || 'Customer';
        if (trimmedKey === 'serviceName') return context.serviceName || 'service';
        return match;
    });
};
const { calculateDistance } = require('../../shared/utils/geo-utils');

const enrichNotificationContext = async (context = {}) => {
    if (!context) return context;
    const mongoose = require('mongoose');
    let booking = context.booking || context.referenceId || context.bookingId;

    if (typeof booking === 'string' || (booking && booking instanceof mongoose.Types.ObjectId)) {
        try {
            const BookingModel = mongoose.model('Booking');
            booking = await BookingModel.findById(booking).lean();
        } catch (e) { }
    }

    if (booking && typeof booking === 'object') {
        context.booking = booking;
        // Ensure customerName is available
        if (!context.customerName && booking.customer) {
            if (typeof booking.customer === 'object' && booking.customer.name) {
                context.customerName = booking.customer.name;
            } else {
                try {
                    const User = mongoose.model('User');
                    const customer = await User.findById(booking.customer).select('name').lean();
                    if (customer) {
                        context.customerName = customer.name;
                    }
                } catch (e) { }
            }
        }

        // Ensure providerName is available
        if (!context.providerName && booking.provider) {
            if (typeof booking.provider === 'object' && booking.provider.name) {
                context.providerName = booking.provider.name;
            } else {
                try {
                    const Provider = mongoose.model('Provider');
                    const provider = await Provider.findById(booking.provider).select('name').lean();
                    if (provider) {
                        context.providerName = provider.name;
                    }
                } catch (e) { }
            }
        }

        // Ensure bookingId is available
        if (!context.bookingId) {
            context.bookingId = booking.bookingId || booking._id?.toString() || '';
        }

        // Ensure serviceName is available
        if (!context.serviceName) {
            const firstService = booking.services?.[0];
            let sTitle = firstService?.serviceDetails?.title || firstService?.service?.title;
            if ((!sTitle || sTitle === 'service') && firstService?.service) {
                try {
                    const ServiceModel = mongoose.model('Service');
                    const sRef = await ServiceModel.findById(firstService.service).select('title').lean();
                    if (sRef) sTitle = sRef.title;
                } catch (e) { }
            }
            context.serviceName = sTitle || 'service';
        }

        // Ensure street is available
        if (!context.street) {
            context.street = booking.address?.street || booking.address?.formattedAddress || 'your area';
        }

        // Ensure amount is available
        if (context.amount === undefined || context.amount === null) {
            context.amount = booking.totalAmount || booking.pricing?.total || 0;
        }
    }

    return context;
};

const triggerEventNotification = async (eventId, context = {}, overrideTargetUserId = null) => {
    try {
        const mongoose = require('mongoose');
        const NotificationTemplate = mongoose.model('NotificationTemplate');

        const template = await NotificationTemplate.findOne({ eventId, isActive: true });
        if (!template) {
            console.warn(`[NotificationHelper] Active template not found for event: ${eventId}`);
            return null;
        }

        await enrichNotificationContext(context);

        const title = renderTemplateString(template.title, context);
        const message = renderTemplateString(template.message, context);
        const type = template.priority === 'high' ? 'system' : 'booking';
        const url = template.ctaUrl || '/';

        const targetAudience = template.targetAudience || {};
        const role = targetAudience.role || 'customer';

        let targetUserIds = [];
        if (overrideTargetUserId) {
            targetUserIds = [overrideTargetUserId];
        } else {
            if (role === 'admin') {
                const Admin = mongoose.model('Admin');
                const admins = await Admin.find({ isActive: true }).select('_id');
                targetUserIds = admins.map(a => a._id);
            } else if (role === 'provider') {
                const Provider = mongoose.model('Provider');
                const providerQuery = { isActive: true, approved: true, isSuspended: { $ne: true } };

                if (targetAudience.providerStatus) {
                    if (targetAudience.providerStatus === 'online') {
                        providerQuery.isOnline = true;
                    } else if (targetAudience.providerStatus === 'available') {
                        providerQuery.isOnline = true;
                        providerQuery.activeBooking = null;
                    }
                }

                if (targetAudience.serviceCategory) {
                    providerQuery.services = targetAudience.serviceCategory;
                }

                if (targetAudience.ratingGte) {
                    providerQuery['performanceScore.rating'] = { $gte: targetAudience.ratingGte };
                }

                if (eventId === 'booking_created' && context.booking) {
                    const booking = context.booking;
                    const bookingServicesCategories = booking.services?.map(item => {
                        const cat = item.service?.category || item.serviceDetails?.category;
                        return cat?._id ? cat._id.toString() : cat?.toString();
                    }).filter(Boolean) || [];

                    if (bookingServicesCategories.length > 0) {
                        providerQuery.services = { $in: bookingServicesCategories };
                    }

                    const lat = parseFloat(booking.address?.lat);
                    const lng = parseFloat(booking.address?.lng);
                    const { SystemConfig } = require('../system-setting/system-setting-model');
                    const settings = await SystemConfig.findOne();
                    const maxDistanceKm = settings?.bookingSettings?.autoAssignRadius || 15;
                    const maxDistanceMeters = maxDistanceKm * 1000;

                    const eligibleProviders = await Provider.find(providerQuery);

                    const providersWithinRadius = eligibleProviders.filter(p => {
                        const pLng = p.currentLocation?.coordinates?.[0];
                        const pLat = p.currentLocation?.coordinates?.[1];
                        if (typeof pLat === 'number' && typeof pLng === 'number' && (pLat !== 0 || pLng !== 0) && !isNaN(lat) && !isNaN(lng)) {
                            const dist = calculateDistance(lat, lng, pLat, pLng);
                            return dist <= maxDistanceMeters;
                        }
                        return false;
                    });
                    targetUserIds = providersWithinRadius.map(p => p._id);
                } else {
                    const matchedProviders = await Provider.find(providerQuery).select('_id');
                    targetUserIds = matchedProviders.map(p => p._id);
                }
            } else if (role === 'customer') {
                const User = mongoose.model('User');
                const userQuery = { role: 'customer' };
                if (targetAudience.subscriptionPlan) {
                    userQuery.subscriptionPlan = targetAudience.subscriptionPlan;
                }
                const matchedCustomers = await User.find(userQuery).select('_id');
                targetUserIds = matchedCustomers.map(u => u._id);
            }
        }

        console.log(`[NotificationEngine] Triggered "${eventId}": matched ${targetUserIds.length} target users of role "${role}"`);

        const results = [];
        for (const userId of targetUserIds) {
            const notif = await sendNotification(
                userId,
                role,
                title,
                message,
                type,
                context.booking?._id || context.bookingId || null,
                url,
                eventId
            );
            if (notif) results.push(notif);
        }

        return results;
    } catch (e) {
        console.error(`[NotificationHelper] Error triggering event "${eventId}":`, e);
        return null;
    }
};

/**
 * Create a notification in DB and emit it via Socket.io and FCM
 */
const sendNotification = async (userIdOrOpts, role, title, message, type = 'system', referenceId = null, url = '/', eventId = null, idempotencyKey = null) => {
    try {
        let uId = userIdOrOpts;
        let uRole = role;
        let uTitle = title;
        let uMessage = message;
        let uType = type;
        let uRefId = referenceId;
        let uUrl = url;
        let uEventId = eventId;
        let uIdempotencyKey = idempotencyKey;

        if (typeof userIdOrOpts === 'object' && userIdOrOpts !== null && !userIdOrOpts._bsontype && !userIdOrOpts.toHexString && typeof userIdOrOpts.then !== 'function') {
            const opts = userIdOrOpts;
            uId = opts.userId || opts.user;
            uRole = opts.role || 'customer';
            uTitle = opts.title || '';
            uMessage = opts.message || '';
            uType = opts.type || 'system';
            uRefId = opts.referenceId || opts.metadata?.bookingId || opts.metadata?.refundId || null;
            uUrl = opts.url || '/';
            uEventId = opts.eventId || opts.eventKey || null;
            uIdempotencyKey = opts.idempotencyKey || null;
        }

        const mongoose = require('mongoose');
        const NotificationTemplate = mongoose.model('NotificationTemplate');

        let finalTitle = uTitle;
        let finalMessage = uMessage;
        let finalUrl = uUrl;

        const lookupKey = uEventId || titleToEventIdMap[uTitle] || uTitle;
        if (lookupKey) {
            const template = await NotificationTemplate.findOne({ eventId: lookupKey, isActive: true });
            if (template) {
                let context = typeof uMessage === 'object' && uMessage !== null
                    ? { ...uMessage, referenceId: uRefId }
                    : { title: uTitle, message: uMessage, role: uRole, type: uType, referenceId: uRefId, url: uUrl };
                await enrichNotificationContext(context);
                finalTitle = renderTemplateString(template.title, context);
                finalMessage = renderTemplateString(template.message, context);
                if (template.ctaUrl) finalUrl = template.ctaUrl;
            } else if (typeof uMessage === 'object' && uMessage !== null) {
                finalMessage = JSON.stringify(uMessage);
            }
        }

        // Fast DB query check if idempotencyKey is supplied
        if (uIdempotencyKey) {
            const NotificationModel = mongoose.model('Notification');
            const existingNotif = await NotificationModel.findOne({ idempotencyKey: uIdempotencyKey });
            if (existingNotif) {
                console.log(`[NotificationHelper] Idempotent duplicate suppressed via key: ${uIdempotencyKey}`);
                return existingNotif;
            }
        }

        const { SystemConfig } = require('../system-setting/system-setting-model');
        const config = await SystemConfig.findOne();
        if (config && config.notificationSettings) {
            if (uRole === 'provider' && config.notificationSettings.providerAlerts === false) {
                console.log(`[NotificationHelper] Suppressing notification for provider: providerAlerts is globally disabled.`);
                return null;
            }
            if (uRole === 'customer' && config.notificationSettings.customerAlerts === false) {
                console.log(`[NotificationHelper] Suppressing notification for customer: customerAlerts is globally disabled.`);
                return null;
            }
        }

        const resolvedEventId = uEventId || titleToEventIdMap[uTitle] || uTitle || null;
        const generatedUrl = finalUrl !== '/' ? finalUrl : computeNotificationUrl(uRole, uType, finalTitle, finalMessage, resolvedEventId, uRefId);

        const ALLOWED_TYPES = new Set([
            'booking', 'payment', 'withdrawal', 'system', 'broadcast',
            'approved', 'rejected', 'payout', 'payouthold', 'payout_held',
            'complaint', 'earningreleased', 'refund', 'chat_message',
            'dispute_raised', 'wallet', 'commission', 'app_update',
            'ota_update', 'maintenance', 'account'
        ]);
        const safeType = ALLOWED_TYPES.has(uType) ? uType : 'system';

        if (uId) {
            let Model;
            if (uRole === 'admin') Model = Admin;
            else if (uRole === 'provider') Model = Provider;
            else Model = User;

            const recipient = await Model.findById(uId).select('notificationPreferences fcmDevices');
            if (!recipient) {
                console.warn(`[Security Alert] Suppressed notification dispatch: User ${uId} is not a valid ${uRole}`);
                return null;
            }

            const prefKey = typeToPreferenceMap[uType];
            if (recipient.notificationPreferences && prefKey) {
                if (recipient.notificationPreferences[prefKey] === false) {
                    console.log(`[NotificationHelper] Suppressing notification: User ${uId} has disabled ${prefKey} notifications`);
                    return null;
                }
            }

            try {
                notification = await Notification.create({
                    userId: uId,
                    role: uRole,
                    title: finalTitle,
                    message: finalMessage,
                    type: safeType,
                    referenceId: uRefId,
                    url: generatedUrl,
                    idempotencyKey: uIdempotencyKey || null
                });
            } catch (createErr) {
                if ((createErr.code === 11000 || createErr.message?.includes('E11000')) && uIdempotencyKey) {
                    console.log(`[NotificationHelper] Database-level idempotency caught duplicate key: ${uIdempotencyKey}`);
                    const existing = await Notification.findOne({ idempotencyKey: uIdempotencyKey });
                    if (existing) return existing;
                }
                throw createErr;
            }

            // Resolve emergency booking check
            let isEmergency = false;
            if (referenceId) {
                try {
                    const BookingModel = mongoose.model('Booking');
                    const bookingObj = await BookingModel.findById(referenceId).populate('services.service');
                    if (bookingObj) {
                        isEmergency = bookingObj.services?.some(s => s.service?.serviceType === 'emergency' || s.serviceDetails?.serviceType === 'emergency') || false;
                    }
                } catch (e) {
                    console.error('Error resolving emergency booking:', e);
                }
            }

            const isBookingAlert = uRole === 'provider' && (resolvedEventId === 'booking_created' || resolvedEventId === 'provider_assigned' || resolvedEventId === 'emergency_booking');

            // Resolve correct sound URL
            let soundUrl = '/assets/sounds/notification.mp3';
            if (isBookingAlert) {
                if (isEmergency || resolvedEventId === 'emergency_booking') {
                    soundUrl = 'https://assets.mixkit.co/active_storage/sfx/2190/2190-84.wav'; // Alarm sound
                } else {
                    soundUrl = config ? config.providerBookingRingtone : '';
                    if (!soundUrl) {
                        soundUrl = 'https://assets.mixkit.co/active_storage/sfx/2568/2568-84.wav'; // Normal booking chime
                    }
                }
            } else if (resolvedEventId === 'chat_message') {
                soundUrl = 'https://assets.mixkit.co/active_storage/sfx/2633/2633-84.wav';
            } else if (resolvedEventId === 'payment_success') {
                soundUrl = 'https://assets.mixkit.co/active_storage/sfx/2017/2017-84.wav';
            }

            if (_io && uId) {
                const room = uId.toString();
                const socketsInRoom = await _io.in(room).fetchSockets();
                console.log(`[Socket] Emitting to room "${room}" — ${socketsInRoom.length} socket(s) connected`);

                // Construct standard message data
                const socketPayload = {
                    _id: notification._id,
                    title: finalTitle,
                    message: finalMessage,
                    type,
                    referenceId,
                    url: generatedUrl,
                    isRead: false,
                    createdAt: notification.createdAt,
                    soundUrl
                };

                if (isBookingAlert) {
                    socketPayload.isBookingAlert = true;
                    socketPayload.bookingAlertTone = true;
                    socketPayload.bookingVibration = true;
                    socketPayload.bookingAlertDuration = 60;
                    socketPayload.bookingRepeatAlert = true;
                }

                _io.to(room).emit('new_notification', socketPayload);

                const unreadCount = await Notification.countDocuments({ userId: uId, isRead: false });
                _io.to(room).emit('unread_count_updated', { unreadCount });
            } else {
                console.warn('[Socket] _io not set — socket notification skipped');
            }

            let isPushAllowed = true;
            if (recipient.notificationPreferences) {
                if (recipient.notificationPreferences.pushEnabled === false) {
                    isPushAllowed = false;
                } else if (isInQuietHours(recipient.notificationPreferences)) {
                    isPushAllowed = false;
                    console.log(`[NotificationHelper] Silence push due to Quiet Hours for User ${uId}`);
                }
            }


            if (isPushAllowed) {
                try {
                    console.log(`[NotificationHelper] Calling notifyUser for: ${uId}, role: ${role}`);
                    const bookingAlertTone = true;
                    const bookingVibration = true;
                    const bookingAlertDuration = 60;
                    const bookingRepeatAlert = true;

                    await notificationService.notifyUser(uId, role, {
                        title: finalTitle,
                        body: finalMessage,
                        url: generatedUrl,
                        role: role,
                        sound: isBookingAlert && bookingAlertTone ? soundUrl : undefined,
                        data: {
                            bookingId: referenceId ? referenceId.toString() : '',
                            userId: uId.toString(),
                            type: type,
                            url: generatedUrl,
                            role: role,
                            soundUrl: soundUrl || '',
                            isHighPriority: 'true',
                            ...(isBookingAlert ? {
                                isBookingAlert: 'true',
                                bookingAlertTone: bookingAlertTone ? 'true' : 'false',
                                bookingVibration: bookingVibration ? 'true' : 'false',
                                bookingAlertDuration: String(bookingAlertDuration),
                                bookingRepeatAlert: bookingRepeatAlert ? 'true' : 'false'
                            } : {})
                        }
                    });
                } catch (fcmError) {
                    console.error(`[NotificationHelper] FCM Error:`, fcmError);
                }
            } else {
                console.log(`[NotificationHelper] FCM Push skipped/silenced for user ${uId}`);
            }

        } else if (role && _io) {
            _io.to(`role_${role}`).emit('new_notification', {
                title: finalTitle,
                message: finalMessage,
                type,
                referenceId,
                url: generatedUrl,
                isRead: false,
                createdAt: new Date()
            });

            if (role === 'admin') {
                try {
                    await notificationService.notifyAllAdmins({
                        title: finalTitle,
                        body: finalMessage,
                        url: generatedUrl,
                        role: 'admin',
                        data: {
                            referenceId: referenceId ? referenceId.toString() : '',
                            type: type,
                            url: generatedUrl,
                            role: 'admin'
                        }
                    });
                } catch (fcmError) {
                    console.error('FCM Admin Error in notificationHelper:', fcmError);
                }
            }
        }

        return notification;
    } catch (error) {
        console.error('Error sending notification:', error);
        return null;
    }
};

/**
 * Broadcast notification DB entries to all admins
 */
const notifyAdmins = async (title, message, type = 'system', referenceId = null, url = '/') => {
    try {
        const Admin = require('../admin/admin-model');
        const admins = await Admin.find({ isActive: true });

        for (const admin of admins) {
            let generatedUrl = url !== '/' ? url : computeNotificationUrl('admin', type, title, message);
            await sendNotification(admin._id, 'admin', title, message, type, referenceId, generatedUrl);
        }
    } catch (error) {
        console.error('Error notifying admins:', error);
    }
};

module.exports = {
    sendNotification,
    notifyAdmins,
    setIO,
    renderTemplateString,
    triggerEventNotification,
    computeNotificationUrl
};



