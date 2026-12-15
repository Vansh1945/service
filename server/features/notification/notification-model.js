const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        required: function () { return this.type !== 'broadcast'; }
    },
    role: {
        type: String,
        enum: ['customer', 'provider', 'admin'],
        required: function () { return this.type !== 'broadcast'; }
    },
    title: {
        type: String,
        required: true,
        trim: true
    },
    message: {
        type: String,
        required: true,
        trim: true
    },
    type: {
        type: String,
        enum: [
            'booking', 'payment', 'withdrawal', 'system', 'broadcast',
            'approved', 'rejected', 'payout', 'payouthold', 'payout_held',
            'complaint', 'earningreleased', 'refund', 'chat_message',
            'dispute_raised', 'wallet', 'commission', 'app_update',
            'ota_update', 'maintenance', 'account'
        ],
        default: 'system'
    },
    referenceId: {
        type: mongoose.Schema.Types.ObjectId,
        default: null
    },
    isRead: {
        type: Boolean,
        default: false
    },
    // Tracking fields for broadcast notifications
    broadcast_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Notification',
        default: null
    },
    delivered_at: {
        type: Date,
        default: null
    },
    read_at: {
        type: Date,
        default: null
    },
    clicked_at: {
        type: Date,
        default: null
    },
    audience: {
        type: String,
        enum: ['all', 'customer', 'provider', 'selected']
    },
    url: {
        type: String
    },
    sentAt: {
        type: Date,
        default: Date.now
    },
    totalSent: {
        type: Number,
        default: 0
    },
    successCount: {
        type: Number,
        default: 0
    },
    failureCount: {
        type: Number,
        default: 0
    },
    // Tracking fields for Scheduled Notifications
    scheduledFor: {
        type: Date,
        default: null
    },
    isScheduled: {
        type: Boolean,
        default: false
    },
    // Target Audience Filters
    targetCity: {
        type: String,
        default: null
    },
    targetZones: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Zone',
        default: []
    }],
    targetProviderCategory: {
        type: String,
        default: null
    },
    minBookings: {
        type: Number,
        default: 0
    },
    // Analytics tracking
    deliveredCount: {
        type: Number,
        default: 0
    },
    readCount: {
        type: Number,
        default: 0
    },
    clickedCount: {
        type: Number,
        default: 0
    },
    targetedCount: {
        type: Number,
        default: 0
    },
    skippedCount: {
        type: Number,
        default: 0
    },
    unsubscribedCount: {
        type: Number,
        default: 0
    },
    // Centralized Marketing Campaign Fields
    campaignName: {
        type: String,
        trim: true,
        default: null
    },
    channels: {
        type: [String],
        enum: ['in_app', 'push', 'email', 'sms'],
        default: ['in_app', 'push']
    },
    ctaText: {
        type: String,
        trim: true,
        default: null
    },
    imageUrl: {
        type: String,
        trim: true,
        default: null
    },
    emailSubject: {
        type: String,
        trim: true,
        default: null
    },
    smsTemplateId: {
        type: String,
        trim: true,
        default: null
    },
    smsSenderId: {
        type: String,
        trim: true,
        default: null
    },
    targetProviderStatus: {
        type: String,
        default: 'all'
    },
    targetSubscriptionStatus: {
        type: String,
        default: 'all'
    },
    selectedUserIds: [{
        type: mongoose.Schema.Types.ObjectId
    }],
    channelStats: {
        in_app: { sent: { type: Number, default: 0 }, failed: { type: Number, default: 0 } },
        push: { sent: { type: Number, default: 0 }, failed: { type: Number, default: 0 } },
        email: { sent: { type: Number, default: 0 }, failed: { type: Number, default: 0 } },
        sms: { sent: { type: Number, default: 0 }, failed: { type: Number, default: 0 } }
    },
    status: {
        type: String,
        enum: ['pending', 'processing', 'sent', 'failed', 'cancelled'],
        default: 'sent'
    },
    retries: {
        type: Number,
        default: 0
    },
    isDeletedByAdmin: {
        type: Boolean,
        default: false
    },
    idempotencyKey: {
        type: String,
        default: null
    },
    expiresAt: {
        type: Date,
        default: function () {
            // Master broadcast records or pending scheduled notifications should not auto-expire
            if (this.type === 'broadcast' || this.status === 'pending' || this.isScheduled) {
                return null;
            }
            // Auto-expire individual user notifications after 5 days
            return new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
        }
    }
}, { timestamps: true });

notificationSchema.index({ userId: 1, isRead: 1 });
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ type: 1, createdAt: -1 }); // Fast query for broadcast history
notificationSchema.index({ status: 1, scheduledFor: 1 }); // Fast query for CRON scheduler
notificationSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true }); // Database-level idempotency
notificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB TTL index for automatic cleanup

const notificationTemplateSchema = new mongoose.Schema({
    eventId: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    title: {
        type: String,
        required: true,
        trim: true
    },
    message: {
        type: String,
        required: true,
        trim: true
    },
    icon: {
        type: String,
        default: null
    },
    ctaText: {
        type: String,
        default: null
    },
    ctaUrl: {
        type: String,
        default: null
    },
    priority: {
        type: String,
        enum: ['low', 'medium', 'high'],
        default: 'medium'
    },
    targetAudience: {
        role: {
            type: String,
            enum: ['all', 'customer', 'provider', 'admin'],
            default: 'all'
        },
        providerStatus: {
            type: String,
            default: null
        },
        serviceCategory: {
            type: String,
            default: null
        },
        bookingStatus: {
            type: String,
            default: null
        },
        ratingGte: {
            type: Number,
            default: null
        },
        subscriptionPlan: {
            type: String,
            default: null
        }
    },
    isActive: {
        type: Boolean,
        default: true
    },
    isDeleted: {
        type: Boolean,
        default: false
    },
    deletedAt: {
        type: Date,
        default: null
    },
    deletedBy: {
        type: mongoose.Schema.Types.ObjectId,
        default: null
    }
}, { timestamps: true });

notificationTemplateSchema.index({ isActive: 1 });
notificationTemplateSchema.index({ isDeleted: 1 });

mongoose.model('NotificationTemplate', notificationTemplateSchema);

module.exports = mongoose.model('Notification', notificationSchema);

