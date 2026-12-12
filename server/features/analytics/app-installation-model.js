const mongoose = require('mongoose');

const appInstallationSchema = new mongoose.Schema(
  {
    installationId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
    },
    appTarget: {
      type: String,
      enum: ['customer', 'provider', 'web'],
      required: true,
      index: true,
    },
    platform: {
      type: String,
      enum: ['android_apk', 'pwa', 'website'],
      required: true,
      index: true,
    },
    osVersion: {
      type: String,
      default: '',
      maxlength: 64,
    },
    apkVersionName: {
      type: String,
      default: '',
      maxlength: 32,
    },
    apkVersionCode: {
      type: Number,
      default: null,
      index: true,
    },
    otaBundleVersion: {
      type: Number,
      default: null,
      index: true,
    },
    notificationPermission: {
      type: String,
      enum: ['granted', 'denied', 'default', 'unknown'],
      default: 'unknown',
    },
    fcmTokenStatus: {
      type: String,
      enum: ['active', 'invalid', 'unknown'],
      default: 'unknown',
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      index: true,
    },
    userRole: {
      type: String,
      enum: ['customer', 'provider', 'admin', null],
      default: null,
      index: true,
    },
    hasAuthenticatedHistory: {
      type: Boolean,
      default: false,
      index: true,
    },
    pwaInstalled: {
      type: Boolean,
      default: false,
    },
    firstSeenAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    lastHeartbeatAt: {
      type: Date,
      default: null,
      index: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    activeDaysLast7: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true }
);

appInstallationSchema.index({ installationId: 1, appTarget: 1 }, { unique: true });
appInstallationSchema.index({ appTarget: 1, platform: 1, lastSeenAt: -1 });
appInstallationSchema.index({ userId: 1, userRole: 1 });

module.exports = mongoose.model('AppInstallation', appInstallationSchema);
