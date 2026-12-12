const mongoose = require('mongoose');

const appSessionSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 128,
    },
    installationId: {
      type: String,
      required: true,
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
      required: true,
      index: true,
    },
    startedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    endedAt: {
      type: Date,
      default: null,
    },
    durationSec: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    screensVisited: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true }
);

appSessionSchema.index({ appTarget: 1, startedAt: -1 });
appSessionSchema.index({ userId: 1, startedAt: -1 });
// Bounded retention: expire raw session records after 180 days
appSessionSchema.index({ createdAt: 1 }, { expireAfterSeconds: 15552000 });

module.exports = mongoose.model('AppSession', appSessionSchema);
