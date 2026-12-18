const mongoose = require("mongoose");

/* ===============================
   System Configuration Schema
================================ */

const bannerSchema = new mongoose.Schema(
  {
    image: {
      type: String,
      required: true,
    },
    title: {
      type: String,
      trim: true,
    },
    subtitle: {
      type: String,
      trim: true,
    },
    link: {
      type: String,
      trim: true,
      default: "",
    },
    startDate: Date,
    endDate: Date,
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null, index: true },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null }
  },
  { timestamps: true }
);

const emailTemplateSchema = new mongoose.Schema(
  {
    subject: { type: String, required: true },
    body: { type: String, required: true },
    isActive: { type: Boolean, default: true },
    allowedVariables: [{ type: String }],
    updatedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const systemConfigSchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: true,
      trim: true,
    },
    tagline: {
      type: String,
      trim: true,
    },
    logo: {
      type: String, // master company logo url
    },
    appIcon: {
      type: String, // master app icon url
      default: "",
    },
    favicon: {
      type: String, // derived or custom favicon url
    },
    derivedIcons: {
      favicon: { type: String, default: "" },
      icon192: { type: String, default: "" },
      icon512: { type: String, default: "" },
      notificationIcon: { type: String, default: "" },
    },
    providerBookingRingtone: {
      type: String,
      default: "",
    },
    address: {
      type: String,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    supportPhone: {
      type: String,
      trim: true,
      default: "",
    },
    whatsappNumber: {
      type: String,
      trim: true,
      default: "",
    },
    email: {
      type: String,
      trim: true,
    },
    supportEmail: {
      type: String,
      trim: true,
      default: "",
    },
    announcement: {
      enabled: { type: Boolean, default: false },
      title: { type: String, trim: true, default: "" },
      message: { type: String, trim: true, default: "" },
      link: { type: String, trim: true, default: "" },
    },
    policies: {
      privacyPolicy: { type: String, default: "" },
      termsAndConditions: { type: String, default: "" },
      refundAndCancellationPolicy: { type: String, default: "" },
    },
    digitalSignature: {
      type: String,
      default: ""
    },
    companySeal: {
      type: String,
      default: ""
    },

    defaultCurrency: {

      type: String,
      default: "INR"
    },
    timezone: {
      type: String,
      default: "Asia/Kolkata"
    },
    timeFormat: {
      type: String,
      enum: ["12h", "24h"],
      default: "12h"
    },
    socialLinks: {
      facebook: {
        type: String,
        trim: true,
      },
      instagram: {
        type: String,
        trim: true,
      },
      twitter: {
        type: String,
        trim: true,
      },
      linkedin: {
        type: String,
        trim: true,
      },
      youtube: {
        type: String,
        trim: true,
      },
    },
    bookingSettings: {
      autoAssignProvider: {
        type: Boolean,
        default: false
      },
      cancellationWindowMinutes: {
        type: Number,
        default: 60
      },
      rescheduleWindowHours: {
        type: Number,
        default: 6
      },
      refundReviewHours: {
        type: Number,
        default: 48
      },
      providerResponseSlaHours: {
        type: Number,
        default: 24
      },
      refundProcessingSlaHours: {
        type: Number,
        default: 72
      },
      maxBookingsPerProvider: {
        type: Number,
        default: 10
      },
      allowCOD: {
        type: Boolean,
        default: true
      },
      bookingBufferTime: {
        type: Number,
        default: 30
      },
      trackingEnabled: {
        type: Boolean,
        default: true
      },
      trackingInterval: {
        type: Number,
        default: 5
      },
      autoAssignRadius: {
        type: Number,
        default: 15
      },
      maxBookingDays: {
        type: Number,
        default: 3
      },
      slotInterval: {
        type: Number,
        default: 30
      },
      startTime: {
        type: String,
        default: "09:00"
      },
      endTime: {
        type: String,
        default: "21:00"
      },
      enableProviderAcceptTimeout: {
        type: Boolean,
        default: true
      },
      providerAcceptTimeoutMinutes: {
        type: Number,
        default: 5
      },
      bookingMode: {
        type: String,
        enum: ['flexible', 'slot-based', 'hybrid'],
        default: 'hybrid'
      },
      emergencyAssignment: {
        type: Boolean,
        default: true
      },
      instantBooking: {
        type: Boolean,
        default: true
      },

      manualAssignment: {
        type: Boolean,
        default: true
      },
      offerQueue: {
        type: Boolean,
        default: true
      },
      autoAssignScheduled: {
        type: Boolean,
        default: true
      },
      autoAssignInstant: {
        type: Boolean,
        default: true
      },
      autoAssignEmergency: {
        type: Boolean,
        default: true
      },
      emergencyResponseTime: {
        type: Number,
        default: 60
      },
      adminResponseTime: {
        type: Number,
        default: 30
      },

      emergencySurgeCharge: {
        type: Number,
        default: 0
      },
      chargeVisitingOnEmergency: {
        type: Boolean,
        default: false
      },
      minCompletedImages: {
        type: Number,
        default: 1
      },
      trustedProviderRules: {
        minRating: {
          type: Number,
          default: 4.0
        },
        minCompletedJobs: {
          type: Number,
          default: 5
        },
        maxCancellationRate: {
          type: Number,
          default: 15
        },
        providerResponseTimeMinutes: {
          type: Number,
          default: 5
        }
      },
      slaThresholds: {
        scheduled: {
          atRiskMinutes: { type: Number, default: 10 },
          delayedMinutes: { type: Number, default: 15 },
          criticalMinutes: { type: Number, default: 30 }
        },
        instant: {
          atRiskMinutes: { type: Number, default: 15 },
          delayedMinutes: { type: Number, default: 45 },
          criticalMinutes: { type: Number, default: 60 }
        },
        emergency: {
          atRiskMinutes: { type: Number, default: 5 },
          delayedMinutes: { type: Number, default: 15 },
          criticalMinutes: { type: Number, default: 20 }
        }
      },
      complaintWindowDays: {
        type: Number,
        default: 7
      },
      qrExpiryMinutes: {
        type: Number,
        enum: [5, 10, 15, 30],
        default: 10
      }
    },
    walletSettings: {
      minWithdrawal: {
        type: Number,
        default: 500
      },
      refundToWalletOnly: {
        type: Boolean,
        default: true
      }
    },
    payoutSettings: {
      mode: {
        type: String,
        enum: ['manual', 'razorpayx', 'hybrid'],
        default: 'manual'
      },
      autoWithdrawalEnabled: {
        type: Boolean,
        default: false
      },
      autoWithdrawalFrequency: {
        type: String,
        enum: ['realtime', 'daily', 'weekly', 'biweekly', 'monthly'],
        default: 'daily'
      },
      instantWithdrawalLimit: {
        type: Number,
        default: 5000
      },
      approvalRequiredAboveAmount: {
        type: Number,
        default: 10000
      },
      minWithdrawalAmount: {
        type: Number,
        default: 500
      },
      maxWithdrawalAmount: {
        type: Number,
        default: 100000
      },
      workingDays: {
        type: [{ type: String, enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] }],
        default: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
      },
      settlementTime: {
        type: String,
        default: '17:00'
      },
      retryFailedPayout: {
        type: Boolean,
        default: true
      },
      safetyCooldownEnabled: {
        type: Boolean,
        default: true
      },
      safetyCooldownHours: {
        type: Number,
        default: 24
      },
      retryCount: {
        type: Number,
        default: 3
      },
      defaultPayoutMode: {
        type: String,
        enum: ['IMPS', 'NEFT', 'RTGS', 'UPI'],
        default: 'IMPS'
      }
    },
    refundSettings: {
      autoRefundEnabled: {
        type: Boolean,
        default: true
      },
      manualApprovalEnabled: {
        type: Boolean,
        default: true
      },
      maxAutoRefundAmount: {
        type: Number,
        default: 5000
      },
      defaultDestination: {
        type: String,
        enum: ['original_payment', 'wallet', 'customer_choice', 'hybrid'],
        default: 'customer_choice'
      },
      allowWalletRefund: {
        type: Boolean,
        default: true
      },
      allowOriginalPaymentRefund: {
        type: Boolean,
        default: true
      },
      allowedDestinations: {
        type: String,
        enum: ['both', 'wallet_only', 'gateway_only'],
        default: 'both'
      },
      allowWalletFallback: {
        type: Boolean,
        default: true
      },
      allowHybridRefund: {
        type: Boolean,
        default: true
      },
      refundSlaHours: {
        type: Number,
        default: 72
      }
    },
    commissionSettings: {
      defaultCommission: {
        type: Number,
        default: 10
      },
      payoutHoldHours: {
        type: Number,
        default: 48
      }
    },
    surgeSplitSettings: {
      visiting: {
        type: Number,
        default: 60
      },
      rain: {
        type: Number,
        default: 70
      },
      traffic: {
        type: Number,
        default: 70
      },
      night: {
        type: Number,
        default: 70
      },
      demand: {
        type: Number,
        default: 50
      },
      festival: {
        type: Number,
        default: 70
      },
      custom: {
        type: Number,
        default: 70
      },
      platform: {
        type: Number,
        default: 0
      },
      emergency: {
        type: Number,
        default: 85
      }
    },
    notificationSettings: {
      pushEnabled: {
        type: Boolean,
        default: true
      },
      emailEnabled: {
        type: Boolean,
        default: true
      },
      providerAlerts: {
        type: Boolean,
        default: true
      },
      customerAlerts: {
        type: Boolean,
        default: true
      }
    },
    maintenanceMode: {
      web: {
        enabled: { type: Boolean, default: false },
        title: { type: String, default: "Website Maintenance" },
        message: { type: String, default: "Website is under maintenance. Please try again later." },
        scheduledStart: { type: Date, default: null },
        expectedEnd: { type: Date, default: null },
        autoExpire: { type: Boolean, default: true },
        supportContact: { phone: String, email: String, whatsapp: String }
      },
      customerWeb: {
        enabled: { type: Boolean, default: false },
        title: { type: String, default: "Customer Portal Maintenance" },
        message: { type: String, default: "Customer portal is under maintenance. Please try again later." },
        scheduledStart: { type: Date, default: null },
        expectedEnd: { type: Date, default: null },
        autoExpire: { type: Boolean, default: true },
        supportContact: { phone: String, email: String, whatsapp: String }
      },
      providerWeb: {
        enabled: { type: Boolean, default: false },
        title: { type: String, default: "Provider Portal Maintenance" },
        message: { type: String, default: "Provider portal is under maintenance. Please try again later." },
        scheduledStart: { type: Date, default: null },
        expectedEnd: { type: Date, default: null },
        autoExpire: { type: Boolean, default: true },
        supportContact: { phone: String, email: String, whatsapp: String }
      },
      customer: {
        enabled: { type: Boolean, default: false },
        title: { type: String, default: "Customer App Maintenance" },
        message: { type: String, default: "System is under maintenance. Please try again later." },
        scheduledStart: { type: Date, default: null },
        expectedEnd: { type: Date, default: null },
        autoExpire: { type: Boolean, default: true },
        supportContact: { phone: String, email: String, whatsapp: String }
      },
      provider: {
        enabled: { type: Boolean, default: false },
        title: { type: String, default: "Provider App Maintenance" },
        message: { type: String, default: "System is under maintenance. Please try again later." },
        scheduledStart: { type: Date, default: null },
        expectedEnd: { type: Date, default: null },
        autoExpire: { type: Boolean, default: true },
        supportContact: { phone: String, email: String, whatsapp: String }
      },
      globalMessage: {
        type: String,
        default: "System is under maintenance. Please try again later."
      },
      supportContact: {
        phone: { type: String, trim: true, default: "" },
        email: { type: String, trim: true, default: "" },
        whatsapp: { type: String, trim: true, default: "" }
      }
    },
    maintenanceSchedules: [{
      scheduleId: { type: String, required: true },
      targets: [{ type: String, enum: ['web', 'customerWeb', 'providerWeb', 'customer', 'provider'] }],
      mode: { type: String, enum: ['immediate', 'scheduled'], default: 'scheduled' },
      status: { type: String, enum: ['scheduled', 'active', 'completed', 'cancelled'], default: 'scheduled' },
      message: { type: String, default: "System is under maintenance. Please try again later." },
      scheduledStart: { type: Date, required: true },
      expectedEnd: { type: Date, default: null },
      actualStart: { type: Date, default: null },
      actualEnd: { type: Date, default: null },
      sendNotifications: { type: Boolean, default: true },
      notificationsSent: {
        published: { type: Boolean, default: false },
        reminder1h: { type: Boolean, default: false },
        started: { type: Boolean, default: false },
        updated: { type: Boolean, default: false },
        cancelled: { type: Boolean, default: false },
        restored: { type: Boolean, default: false },
      },
      notificationSummary: {
        sentCount: { type: Number, default: 0 },
        failedCount: { type: Number, default: 0 },
        lastEvent: { type: String, default: "" },
        lastDispatchedAt: { type: Date, default: null },
      },
      createdBy: { type: String, default: "Admin" },
      updatedBy: { type: String, default: "Admin" },
      createdAt: { type: Date, default: Date.now },
      updatedAt: { type: Date, default: Date.now },
    }],
    featureFlags: {
      walletEnabled: {
        type: Boolean,
        default: true
      },
      referralDisplay: {
        type: Boolean,
        default: true
      },
      subscriptionAvailable: {
        type: Boolean,
        default: true
      },
      promotionalBanners: {
        type: Boolean,
        default: true
      },
      serviceVisibility: {
        type: Boolean,
        default: true
      },
      marketingFeatures: {
        type: Boolean,
        default: true
      }
    },
    securitySettings: {
      maxLoginAttempts: {
        type: Number,
        default: 5
      },
      otpExpiryMinutes: {
        type: Number,
        default: 10
      },
      sessionTimeoutHours: {
        type: Number,
        default: 24
      }
    },
    uploadSettings: {
      maxImageSizeMB: {
        type: Number,
        default: 5
      },
      allowedImageFormats: [{
        type: String
      }]
    },
    webBranding: {
      appName: { type: String, default: "Raj Electrical Services" },
      shortName: { type: String, default: "Raj Services" },
      tagline: { type: String, default: "" },
      logo: { type: String, default: "" },
      headerLogo: { type: String, default: "" },
      authLogo: { type: String, default: "" },
      lightLogo: { type: String, default: "" },
      darkLogo: { type: String, default: "" },
      loadingLogo: { type: String, default: "" },
      icon: { type: String, default: "" },
      splashScreen: { type: String, default: "" },
      favicon: { type: String, default: "" },
      browserTitle: { type: String, default: "Raj Electrical Services | Book Trusted Electricians Near You" },
      description: { type: String, default: "Book certified electricians for home and commercial electrical repairs, installations, and maintenance." },
      supportPhone: { type: String, default: "" },
      supportEmail: { type: String, default: "" },
      whatsappNumber: { type: String, default: "" },
      address: { type: String, default: "" },
      announcement: { type: String, default: "" }
    },
    customerBranding: {
      appName: { type: String, default: "Raj Electrical Service" },
      shortName: { type: String, default: "Raj Service" },
      tagline: { type: String, default: "" },
      logo: { type: String, default: "" },
      headerLogo: { type: String, default: "" },
      authLogo: { type: String, default: "" },
      lightLogo: { type: String, default: "" },
      darkLogo: { type: String, default: "" },
      loadingLogo: { type: String, default: "" },
      icon: { type: String, default: "" },
      splashScreen: { type: String, default: "" },
      browserTitle: { type: String, default: "Raj Electrical Service | Book Trusted Electricians Near You" },
      description: { type: String, default: "Book certified electricians for home and commercial electrical repairs, installations, and maintenance. Fast, reliable, and affordable electrician service at your doorstep." },
      supportPhone: { type: String, default: "" },
      supportEmail: { type: String, default: "" },
      whatsappNumber: { type: String, default: "" },
      address: { type: String, default: "" },
      announcement: { type: String, default: "" }
    },
    providerBranding: {
      appName: { type: String, default: "Raj Provider" },
      shortName: { type: String, default: "Raj Partner" },
      tagline: { type: String, default: "" },
      logo: { type: String, default: "" },
      headerLogo: { type: String, default: "" },
      authLogo: { type: String, default: "" },
      lightLogo: { type: String, default: "" },
      darkLogo: { type: String, default: "" },
      loadingLogo: { type: String, default: "" },
      icon: { type: String, default: "" },
      splashScreen: { type: String, default: "" },
      browserTitle: { type: String, default: "Raj Electrical Partner | Earn as a Certified Electrician" },
      description: { type: String, default: "Join Raj Electrical Service as a certified partner. Accept electrical repair and installation bookings and grow your earnings." },
      supportPhone: { type: String, default: "" },
      supportEmail: { type: String, default: "" },
      whatsappNumber: { type: String, default: "" },
      address: { type: String, default: "" },
      announcement: { type: String, default: "" }
    },
    adminBranding: {
      appName: { type: String, default: "Raj Electrical Services Admin" },
      shortName: { type: String, default: "Admin" },
      logo: { type: String, default: "" },
      icon: { type: String, default: "" },
      splashScreen: { type: String, default: "" },
      favicon: { type: String, default: "" },
      browserTitle: { type: String, default: "Raj Electrical Services Control Panel" },
      description: { type: String, default: "Raj Electrical Services Control Panel" }
    },
    themeSettings: {
      light: { type: mongoose.Schema.Types.Mixed, default: {} },
      dark: { type: mongoose.Schema.Types.Mixed, default: {} },
      targetOverrides: {
        admin: { light: { type: mongoose.Schema.Types.Mixed, default: {} }, dark: { type: mongoose.Schema.Types.Mixed, default: {} } },
        web: { light: { type: mongoose.Schema.Types.Mixed, default: {} }, dark: { type: mongoose.Schema.Types.Mixed, default: {} } },
        customer: { light: { type: mongoose.Schema.Types.Mixed, default: {} }, dark: { type: mongoose.Schema.Types.Mixed, default: {} } },
        provider: { light: { type: mongoose.Schema.Types.Mixed, default: {} }, dark: { type: mongoose.Schema.Types.Mixed, default: {} } }
      }
    },
    nativeBrandingPrep: {
      customer: {
        appId: { type: String, default: "com.rajelectrical.customer" },
        appLabel: { type: String, default: "Raj Electrical Services" },
        launcherIconUrl: { type: String, default: "" },
        notificationIconUrl: { type: String, default: "" },
        splashLogoUrl: { type: String, default: "" },
        splashBackgroundColor: { type: String, default: "#0D9488" },
        lastPreparedAt: { type: Date, default: null }
      },
      provider: {
        appId: { type: String, default: "com.rajelectrical.provider" },
        appLabel: { type: String, default: "Raj Electrical Partner" },
        launcherIconUrl: { type: String, default: "" },
        notificationIconUrl: { type: String, default: "" },
        splashLogoUrl: { type: String, default: "" },
        splashBackgroundColor: { type: String, default: "#0D9488" },
        lastPreparedAt: { type: Date, default: null }
      }
    },
    appReleases: {
      customer: {
        appId: { type: String, default: "com.rajelectrical.customer" },
        latestVersionName: { type: String, default: "1.0.0" },
        latestVersionCode: { type: Number, default: 1 },
        minSupportedVersionCode: { type: Number, default: 1 },
        releaseDate: { type: Date, default: null },
        releaseNotes: { type: String, default: "" },
        apkUrl: { type: String, default: "" },
        playStoreUrl: { type: String, default: "" },
        apkSize: { type: Number, default: 0 },
        sha256: { type: String, default: "" },
        signingCertFingerprint: { type: String, default: "" },
        storageProvider: { type: String, default: "" },
        storageKey: { type: String, default: "" },
        storageAvailable: { type: Boolean, default: true },
        lastStorageVerifiedAt: { type: Date, default: null },
        storageError: { type: String, default: "" },
        updateType: { type: String, enum: ['optional', 'mandatory'], default: 'optional' },
        history: [{
          releaseId: { type: String, required: true },
          target: { type: String, enum: ['customer', 'provider'], default: 'customer' },
          appId: { type: String, default: 'com.rajelectrical.customer' },
          versionName: { type: String, required: true },
          versionCode: { type: Number, required: true },
          minSupportedVersionCode: { type: Number, default: 1 },
          releaseNotes: { type: String, default: "" },
          releaseType: { type: String, enum: ['optional', 'mandatory'], default: 'optional' },
          apkUrl: { type: String, default: "" },
          playStoreUrl: { type: String, default: "" },
          apkSize: { type: Number, default: 0 },
          sha256: { type: String, default: "" },
          signingCertFingerprint: { type: String, default: "" },
          storageProvider: { type: String, default: "" },
          storageKey: { type: String, default: "" },
          storageAvailable: { type: Boolean, default: true },
          lastStorageVerifiedAt: { type: Date, default: null },
          storageError: { type: String, default: "" },
          releaseDate: { type: Date, default: Date.now },
          status: { type: String, enum: ['draft', 'published', 'superseded', 'archived'], default: 'draft' },
          verified: { type: Boolean, default: false },
          uploadedBy: { type: String, default: "" },
          publishedAt: { type: Date, default: null }
        }]
      },
      provider: {
        appId: { type: String, default: "com.rajelectrical.provider" },
        latestVersionName: { type: String, default: "1.0.0" },
        latestVersionCode: { type: Number, default: 1 },
        minSupportedVersionCode: { type: Number, default: 1 },
        releaseDate: { type: Date, default: null },
        releaseNotes: { type: String, default: "" },
        apkUrl: { type: String, default: "" },
        playStoreUrl: { type: String, default: "" },
        apkSize: { type: Number, default: 0 },
        sha256: { type: String, default: "" },
        signingCertFingerprint: { type: String, default: "" },
        storageProvider: { type: String, default: "" },
        storageKey: { type: String, default: "" },
        storageAvailable: { type: Boolean, default: true },
        lastStorageVerifiedAt: { type: Date, default: null },
        storageError: { type: String, default: "" },
        updateType: { type: String, enum: ['optional', 'mandatory'], default: 'optional' },
        history: [{
          releaseId: { type: String, required: true },
          target: { type: String, enum: ['customer', 'provider'], default: 'provider' },
          appId: { type: String, default: 'com.rajelectrical.provider' },
          versionName: { type: String, required: true },
          versionCode: { type: Number, required: true },
          minSupportedVersionCode: { type: Number, default: 1 },
          releaseNotes: { type: String, default: "" },
          releaseType: { type: String, enum: ['optional', 'mandatory'], default: 'optional' },
          apkUrl: { type: String, default: "" },
          playStoreUrl: { type: String, default: "" },
          apkSize: { type: Number, default: 0 },
          sha256: { type: String, default: "" },
          signingCertFingerprint: { type: String, default: "" },
          storageProvider: { type: String, default: "" },
          storageKey: { type: String, default: "" },
          storageAvailable: { type: Boolean, default: true },
          lastStorageVerifiedAt: { type: Date, default: null },
          storageError: { type: String, default: "" },
          releaseDate: { type: Date, default: Date.now },
          status: { type: String, enum: ['draft', 'published', 'superseded', 'archived'], default: 'draft' },
          verified: { type: Boolean, default: false },
          uploadedBy: { type: String, default: "" },
          publishedAt: { type: Date, default: null }
        }]
      }
    },
    otaUpdates: {
      customer: {
        latestBundleVersion: { type: Number, default: 1 },
        minNativeVersionCode: { type: Number, default: 1 },
        bundleUrl: { type: String, default: "" },
        sha256: { type: String, default: "" },
        signature: { type: String, default: "" },
        bundleSize: { type: Number, default: 0 },
        releaseNotes: { type: String, default: "" },
        publishedAt: { type: Date, default: null },
        status: { type: String, enum: ['idle', 'published', 'rolled_back'], default: 'idle' },
        adoptionStats: {
          downloads: { type: Number, default: 0 },
          activations: { type: Number, default: 0 },
          failures: { type: Number, default: 0 },
        },
        history: [{
          bundleVersion: { type: Number, required: true },
          minNativeVersionCode: { type: Number, default: 1 },
          bundleUrl: { type: String, default: "" },
          sha256: { type: String, default: "" },
          signature: { type: String, default: "" },
          bundleSize: { type: Number, default: 0 },
          releaseNotes: { type: String, default: "" },
          publishedAt: { type: Date, default: Date.now },
          publishedBy: { type: String, default: "" },
          status: { type: String, enum: ['published', 'rolled_back', 'superseded'], default: 'published' },
        }],
        failedReports: [{
          bundleVersion: { type: Number },
          nativeVersionCode: { type: Number },
          reason: { type: String, default: "" },
          timestamp: { type: Date, default: Date.now },
        }],
      },
      provider: {
        latestBundleVersion: { type: Number, default: 1 },
        minNativeVersionCode: { type: Number, default: 1 },
        bundleUrl: { type: String, default: "" },
        sha256: { type: String, default: "" },
        signature: { type: String, default: "" },
        bundleSize: { type: Number, default: 0 },
        releaseNotes: { type: String, default: "" },
        publishedAt: { type: Date, default: null },
        status: { type: String, enum: ['idle', 'published', 'rolled_back'], default: 'idle' },
        adoptionStats: {
          downloads: { type: Number, default: 0 },
          activations: { type: Number, default: 0 },
          failures: { type: Number, default: 0 },
        },
        history: [{
          bundleVersion: { type: Number, required: true },
          minNativeVersionCode: { type: Number, default: 1 },
          bundleUrl: { type: String, default: "" },
          sha256: { type: String, default: "" },
          signature: { type: String, default: "" },
          bundleSize: { type: Number, default: 0 },
          releaseNotes: { type: String, default: "" },
          publishedAt: { type: Date, default: Date.now },
          publishedBy: { type: String, default: "" },
          status: { type: String, enum: ['published', 'rolled_back', 'superseded'], default: 'published' },
        }],
        failedReports: [{
          bundleVersion: { type: Number },
          nativeVersionCode: { type: Number },
          reason: { type: String, default: "" },
          timestamp: { type: Date, default: Date.now },
        }],
      },
    },
    remoteConfigVersion: {
      type: Number,
      default: 1
    },
    configMigrationVersion: {
      type: Number,
      default: 0
    },
    seoSettings: {
      siteUrl: { type: String, trim: true, default: "https://rajelectricalservices.vercel.app" },
      defaultTitle: { type: String, trim: true, default: "Raj Electrical Services | Book Trusted Electricians Near You" },
      defaultDescription: { type: String, trim: true, default: "Book certified electricians for home and commercial electrical repairs, installations, and maintenance at your doorstep." },
      defaultShareImage: { type: String, trim: true, default: "" },
      defaultTemplate: { type: String, enum: ['standard', 'spotlight', 'app_card'], default: 'standard' },
      customerShareTitle: { type: String, trim: true, default: "Download Raj Electrical Services (Customer App)" },
      customerShareDescription: { type: String, trim: true, default: "Book certified electricians, track live arrival, and pay securely via Razorpay or COD." },
      customerShareImage: { type: String, trim: true, default: "" },
      providerShareTitle: { type: String, trim: true, default: "Download Raj Electrical Partner (Provider App)" },
      providerShareDescription: { type: String, trim: true, default: "Join as a certified electrician partner, accept nearby jobs, and track earnings." },
      providerShareImage: { type: String, trim: true, default: "" },
      pageOverrides: { type: mongoose.Schema.Types.Mixed, default: {} }
    },
    configAuditLogs: [{
      domain: { type: String, default: 'Branding' },
      changedSetting: { type: String, required: true },
      description: { type: String, default: '' },
      previousValue: { type: mongoose.Schema.Types.Mixed },
      newValue: { type: mongoose.Schema.Types.Mixed },
      changes: [{
        settingKey: { type: String },
        label: { type: String },
        domain: { type: String },
        previousValue: { type: mongoose.Schema.Types.Mixed },
        newValue: { type: mongoose.Schema.Types.Mixed },
      }],
      target: { type: String, default: 'all' },
      adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
      adminEmail: { type: String, default: '' },
      timestamp: { type: Date, default: Date.now },
      configVersion: { type: Number, default: 1 }
    }],
    configSnapshots: [{
      configVersion: { type: Number, required: true },
      timestamp: { type: Date, default: Date.now },
      adminEmail: { type: String, default: '' },
      summary: { type: String, default: '' },
      snapshot: { type: mongoose.Schema.Types.Mixed }
    }],
    appVersions: {
      customer: { type: Number, default: 1 },
      provider: { type: Number, default: 1 },
      admin: { type: Number, default: 1 },
      web: { type: Number, default: 1 }
    },
    lastPublished: {
      customer: { type: Date, default: Date.now },
      provider: { type: Date, default: Date.now },
      admin: { type: Date, default: Date.now },
      web: { type: Date, default: Date.now }
    },
    invalidTokenCleanupCount: {
      type: Number,
      default: 0
    },

    emailTemplates: {
      forgotPasswordOtp: { type: emailTemplateSchema },
      providerRegistrationOtp: { type: emailTemplateSchema },
      providerApproval: { type: emailTemplateSchema },
      providerRejection: { type: emailTemplateSchema },
      contactReply: { type: emailTemplateSchema },
      withdrawApproved: { type: emailTemplateSchema },
      withdrawRejected: { type: emailTemplateSchema },
      complaintResponse: { type: emailTemplateSchema },
      adminBookingCancelledCustomer: { type: emailTemplateSchema },
      adminBookingCancelledProvider: { type: emailTemplateSchema }
    },
    referralSettings: {
      referralProgramPaused: { type: Boolean, default: false },
      referralExpiryDays: { type: Number, default: 90 },
      welcomeRewardEnabled: { type: Boolean, default: false },
      welcomeRewardType: { type: String, enum: ['wallet', 'coupon', 'both'], default: 'wallet' },
      welcomeRewardValue: { type: Number, default: 0 },
      maxWelcomeRewardValue: { type: Number, default: 500 },
      dailyQualifiedReferralLimit: { type: Number, default: 5 },
      monthlyQualifiedReferralLimit: { type: Number, default: 20 },
      customerProgramEnabled: { type: Boolean, default: true },
      providerProgramEnabled: { type: Boolean, default: true },
      minBookingAmount: { type: Number, default: 0 },
      commissionPercentage: { type: Number, default: 10 },
      payoutHoldHours: { type: Number, default: 48 },
      monthlyBudget: { type: Number, default: 50000 },
      monthlyCapPerUser: { type: Number, default: 5000 },
      dailyCapPerUser: { type: Number, default: 500 },
      expiryDays: { type: Number, default: 30 },
      maxRewardPerReferral: { type: Number, default: 1000 },
      providerCommissionDiscountPercent: { type: Number, default: 10 },
      providerCommissionDiscountLimitBookings: { type: Number, default: 5 },
      providerCommissionDiscountMaxBenefit: { type: Number, default: 1000 },
      fraudScoreThreshold: { type: Number, default: 50 },
      programVersion: { type: Number, default: 1 },
      rewardCalculationMode: { type: String, enum: ['commission', 'conditional', 'fixed', 'commissionshare', 'cashincentive'], default: 'commission' },
      rewardThresholdAmount: { type: Number, default: 1000 },
      fixedRewardAmount: { type: Number, default: 50 },
      customerReferralEligibilityBookings: { type: Number, default: 1 },
      providerReferralEligibilityBookings: { type: Number, default: 1 },
      dailyReferralLimitPerUser: { type: Number, default: 5 },
      monthlyReferralLimitPerUser: { type: Number, default: 20 },
      systemReferralOwner: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
      // Customer Referral Specific Fields
      customerReferralEnabled: { type: Boolean, default: true },
      customerReferralPaused: { type: Boolean, default: false },
      customerReferrerRewardType: { type: String, enum: ['CASH', 'COUPON'], default: 'CASH' },
      customerReferrerRewardAmount: { type: Number, default: 100 },
      customerReferrerCouponConfig: {
        discountType: { type: String, enum: ['percentage', 'flat', 'fixed'], default: 'flat' },
        discountValue: { type: Number, default: 100 },
        maxDiscount: { type: Number, default: 100 },
        minBookingAmount: { type: Number, default: 300 },
        validityDays: { type: Number, default: 30 },
        usageLimit: { type: Number, default: 1 }
      },
      newCustomerRewardEnabled: { type: Boolean, default: true },
      newCustomerRewardTrigger: { type: String, enum: ['REGISTRATION', 'FIRST_COMPLETED_BOOKING'], default: 'FIRST_COMPLETED_BOOKING' },
      newCustomerRewardType: { type: String, enum: ['CASH', 'COUPON'], default: 'CASH' },
      newCustomerRewardAmount: { type: Number, default: 50 },
      newCustomerCouponConfig: {
        discountType: { type: String, enum: ['percentage', 'flat', 'fixed'], default: 'flat' },
        discountValue: { type: Number, default: 50 },
        maxDiscount: { type: Number, default: 100 },
        minBookingAmount: { type: Number, default: 200 },
        validityDays: { type: Number, default: 30 },
        usageLimit: { type: Number, default: 1 }
      },
      firstBookingRequired: { type: Boolean, default: true },
      customerMinimumBookingAmount: { type: Number, default: 100 },
      customerRewardValidityDays: { type: Number, default: 30 },
      customerMaxRewardPerReferral: { type: Number, default: 500 },
      customerDailyRewardCap: { type: Number, default: 500 },
      customerMonthlyRewardCap: { type: Number, default: 3000 },
      customerMonthlyBudget: { type: Number, default: 20000 },
      providerMilestones: {
        type: [
          {
            bookingsCount: { type: Number, required: true },
            rewardAmount: { type: Number, required: true },
            description: { type: String, required: true }
          }
        ],
        default: [
          { bookingsCount: 5, rewardAmount: 250, description: "5 Completed Bookings" },
          { bookingsCount: 10, rewardAmount: 500, description: "10 Completed Bookings" }
        ]
      }
    },
    metadata: {
      updatedBy: { type: String },
      updatedAt: { type: Date }
    }
  },
  { timestamps: true }
);

/* ===============================
   Category Schema
================================ */

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    icon: {
      type: String, // icon URL or icon name
    },
    description: {
      type: String,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true
    },
    deletedAt: {
      type: Date,
      default: null,
      index: true
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      default: null
    }
  },
  { timestamps: true }
);

/* ===============================
   Banner Schema
================================ */

const Banner = mongoose.model("Banner", bannerSchema);

/* ===============================
   Models Export
================================ */

const SystemConfig = mongoose.model("SystemConfig", systemConfigSchema);
const Category = mongoose.model("Category", categorySchema);

module.exports = {
  SystemConfig,
  Category,
  Banner,
};
