const mongoose = require('mongoose');

const ALLOWED_EVENT_TYPES = [
  'apk_download_click',
  'apk_download_request',
  'website_visit',
  'pwa_launch',
  'pwa_install_prompt_accepted',
  'update_detected',
  'update_banner_displayed',
  'update_notification_opened',
  'update_now_clicked',
  'update_postponed',
  'update_download_started',
  'update_download_completed',
  'update_download_failed',
  'android_installer_opened',
  'native_update_confirmed',
  'ota_verification_completed',
  'ota_activation_completed',
  'ota_activation_failed',
  'ota_rollback_completed',
  'app_error',
  'api_failure',
  'auth_failure',
  'fcm_registration_failure',
  'startup_failure',
];

const appAnalyticsEventSchema = new mongoose.Schema(
  {
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    eventType: {
      type: String,
      enum: ALLOWED_EVENT_TYPES,
      required: true,
      index: true,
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
      default: 'website',
      index: true,
    },
    installationId: {
      type: String,
      default: null,
      index: true,
      maxlength: 128,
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
    },
    releaseId: {
      type: String,
      default: null,
      index: true,
      maxlength: 128,
    },
    versionCode: {
      type: Number,
      default: null,
    },
    bundleVersion: {
      type: Number,
      default: null,
    },
    downloadSource: {
      type: String,
      default: null,
      maxlength: 64,
    },
    category: {
      type: String,
      default: null,
      maxlength: 64,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

appAnalyticsEventSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });
appAnalyticsEventSchema.index({ eventType: 1, appTarget: 1, createdAt: -1 });
appAnalyticsEventSchema.index({ releaseId: 1, eventType: 1 });
// Bounded retention: expire raw event logs after 90 days
appAnalyticsEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7776000 });

const AppAnalyticsEvent = mongoose.model('AppAnalyticsEvent', appAnalyticsEventSchema);
AppAnalyticsEvent.ALLOWED_EVENT_TYPES = ALLOWED_EVENT_TYPES;

module.exports = AppAnalyticsEvent;
