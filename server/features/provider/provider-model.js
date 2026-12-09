const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const walletSchema = new mongoose.Schema({
    availableBalance: {
        type: Number,
        default: 0
    },
    heldBalance: {
        type: Number,
        default: 0
    },
    pendingWithdrawal: {
        type: Number,
        default: 0
    },
    totalWithdrawn: {
        type: Number,
        default: 0
    },
    lastUpdated: {
        type: Date,
        default: Date.now
    }
}, { _id: false });

const providerSchema = new mongoose.Schema({
    // Identifiers
    providerId: {
        type: String,
        unique: true,
        sparse: true
    },
    // Basic Information
    name: {
        type: String,
        required: [true, 'Full name is required'],
        trim: true
    },
    email: {
        type: String,
        required: [true, 'Email is required'],
        unique: true,
        lowercase: true,
        match: [/\S+@\S+\.\S+/, 'Please enter a valid email']
    },
    referralCode: {
        type: String,
        unique: true,
        sparse: true,
        trim: true
    },
    referredBy: {
        type: String,
        trim: true
    },
    referralBenefit: {
        commissionDiscountPercent: {
            type: Number,
            default: 0
        },
        validTill: {
            type: Date,
            default: null
        },
        bookingsLimit: {
            type: Number,
            default: 5
        },
        bookingsCount: {
            type: Number,
            default: 0
        },
        maxMonetaryBenefit: {
            type: Number,
            default: 1000
        },
        currentMonetaryBenefit: {
            type: Number,
            default: 0
        }
    },
    onboardingPriorityExpiresAt: {
        type: Date,
        default: null
    },
    phone: {
        type: String,
        required: [true, 'Mobile number is required'],
        maxlength: [10, 'Mobile number cannot exceed 10 characters'],
        match: [/^[0-9]{10}$/, 'Please enter a valid 10-digit mobile number'],
    },
    password: {
        type: String,
        required: function () { return !this.authProvider || this.authProvider === 'email'; },
        minlength: [8, 'Password must be at least 8 characters long'],
        select: false
    },
    // Firebase / OAuth fields
    firebaseUid: { type: String, sparse: true, index: true },
    authProvider: {
        type: String,
        enum: ['email', 'google', 'phone'],
        default: 'email'
    },
    // Refresh token sessions (max 5)
    refreshTokens: [{
        tokenHash: { type: String, required: true },
        deviceId: { type: String },
        fingerprint: { type: String },
        ipHash: { type: String },
        userAgent: { type: String },
        createdAt: { type: Date, default: Date.now },
        expiresAt: { type: Date, required: true },
        isValid: { type: Boolean, default: true }
    }],
    // Known devices
    deviceIds: [{
        deviceId: { type: String },
        fingerprint: { type: String },
        platform: { type: String },
        userAgent: { type: String },
        firstSeen: { type: Date, default: Date.now },
        lastSeen: { type: Date, default: Date.now },
        isTrusted: { type: Boolean, default: true }
    }],
    // Login history (last 20)
    loginHistory: [{
        timestamp: { type: Date, default: Date.now },
        ip: { type: String },
        userAgent: { type: String },
        deviceId: { type: String },
        method: { type: String, enum: ['email', 'google', 'phone', 'refresh'] },
        success: { type: Boolean, default: true },
        suspiciousFlag: { type: Boolean, default: false }
    }],
    lastLoginIp: { type: String },
    lastLoginAt: { type: Date },
    suspiciousScore: { type: Number, default: 0 },

    dateOfBirth: {
        type: Date,
        required: [true, 'Date of birth is required']
    },

    // Professional Information
    role: {
        type: String,
        default: 'provider'
    },

    services: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Category",
        required: [true, 'Service is required'],
    }],
    experience: {
        type: Number,
        min: [0, 'Experience cannot be negative'],
        max: [40, 'Experience cannot be more than 40 years']
    },
    serviceArea: {
        type: String,
    },

    address: {
        street: { type: String },
        city: { type: String },
        state: { type: String },
        postalCode: { type: String },
        country: { type: String, default: 'India' },
        lat: { type: Number, default: null },
        lng: { type: Number, default: null },
        s2CellId: { type: String, index: true, default: null },
        s2CellIdPrecise: { type: String, index: true, default: null },
        addressLine: { type: String },
        houseNumber: { type: String },
        road: { type: String },
        landmark: { type: String },
        area: { type: String },
        pincode: { type: String },
        formattedAddress: { type: String }
    },

    currentLocation: {
        type: {
            type: String,
            enum: ["Point"],
            default: "Point"
        },
        coordinates: {
            type: [Number],
            default: [0, 0]
        },
        s2CellId: { type: String, index: true, default: null },
        s2CellIdPrecise: { type: String, index: true, default: null },
        lastUpdated: {
            type: Date,
            default: Date.now
        }
    },
    // Zone tracking fields
    currentZone: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Zone', default: null
    },
    zoneUpdatedAt: {
        type: Date,
        default: null
    },

    s2CellId: {
        type: String,
        index: true,
        default: null
    },
    s2CellIdPrecise: {
        type: String,
        index: true,
        default: null
    },


    isOnline: {
        type: Boolean,
        default: false
    },

    availabilityStatus: {
        type: String,
        enum: ['online', 'busy', 'break', 'leave'],
        default: 'online'
    },
    calendarBookings: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Booking'
    }],
    trustedProvider: {
        type: Boolean,
        default: false
    },
    instantBookingEnabled: {
        type: Boolean,
        default: true
    },
    emergencyBookingEnabled: {
        type: Boolean,
        default: true
    },
    scheduledBookingEnabled: {
        type: Boolean,
        default: true
    },
    lastActive: {
        type: Date,
        default: Date.now
    },
    providerReliabilityScore: {
        type: Number,
        default: 100,
        min: 0,
        max: 100
    },

    activeBooking: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Booking",
        default: null
    },

    // RazorpayX Payout Contact
    razorpayContactId: {
        type: String,
        default: null
    },

    // Bank Details
    bankDetails: {
        accountNo: {
            type: String,
            validate: {
                validator: function (v) {
                    return /^[0-9]{9,18}$/.test(v);
                },
                message: props => `${props.value} is not a valid account number!`
            }
        },
        ifsc: {
            type: String,
            validate: {
                validator: function (v) {
                    return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v);
                },
                message: props => `${props.value} is not a valid IFSC code!`
            }
        },
        bankName: String,
        district: String,
        city: String,
        address: String,
        accountName: String,
        passbookImage: String,
        passbookImagePublicId: String,
        uploadedAt: {
            type: Date,
            default: null
        },
        updatedAt: {
            type: Date,
            default: null
        },
        verified: {
            type: Boolean,
            default: false
        },
        bankVerificationStatus: {
            type: String,
            enum: ['pending', 'verified', 'rejected'],
            default: 'pending'
        },
        bankVerifiedAt: {
            type: Date,
            default: null
        },
        bankVerifiedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Admin',
            default: null
        },
        bankRejectReason: {
            type: String,
            default: null
        },
        payoutEnabled: {
            type: Boolean,
            default: false
        },
        preferredMethod: {
            type: String,
            enum: ['bank_account', 'upi'],
            default: 'bank_account'
        },
        verificationHistory: [{
            status: { type: String, enum: ['pending', 'verified', 'rejected'] },
            timestamp: { type: Date, default: Date.now },
            updatedBy: { type: String, default: 'provider' },
            verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
            reason: { type: String, default: null },
            accountNo: { type: String, default: null },
            ifsc: { type: String, default: null },
            bankName: { type: String, default: null },
            accountName: { type: String, default: null },
            passbookImage: { type: String, default: null },
            passbookImagePublicId: { type: String, default: null }
        }],
        razorpayFundAccountId: {
            type: String,
            default: null
        },
        upiId: {
            type: String,
            default: null
        },
        razorpayVpaFundAccountId: {
            type: String,
            default: null
        }
    },

    // KYC Status
    kycStatus: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending'
    },
    rejectionReason: {
        type: String,
    },

    // Profile
    profilePicUrl: {
        type: String,
        default: 'default-provider.jpg'
    },
    profilePicPublicId: String,
    aadhaarFront: String,
    aadhaarFrontPublicId: String,
    aadhaarBack: String,
    aadhaarBackPublicId: String,
    panCard: String,
    panCardPublicId: String,
    liveSelfie: String,
    liveSelfiePublicId: String,
    addressSame: {
        type: Boolean,
        default: false
    },
    currentAddress: {
        houseNumber: String,
        street: String,
        landmark: String,
        villageCity: String,
        district: String,
        state: String,
        pincode: String
    },
    permanentAddress: {
        houseNumber: String,
        street: String,
        landmark: String,
        villageCity: String,
        district: String,
        state: String,
        pincode: String
    },

    // Service Stats
    approved: {
        type: Boolean,
        default: false
    },
    testPassed: {
        type: Boolean,
        default: false
    },

    // Performance Score
    performanceScore: {
        rating: { type: Number, default: 0 },
        onTimePercentage: { type: Number, default: 0 },
        completionPercentage: { type: Number, default: 0 },
        badge: {
            type: String,
            enum: ['bronze', 'silver', 'gold', 'platinum'],
            default: 'bronze',
            trim: true
        },
        cancellationRatio: { type: Number, default: 0 },
        complaintRatio: { type: Number, default: 0 },
        codAbuseRisk: { type: String, default: 'LOW' },
        restrictionsActive: { type: Boolean, default: false },
        restrictedUntil: { type: Date, default: null },
        restrictionReason: { type: String, default: null },
        acceptanceRate: { type: Number, default: 100 },
        completionRate: { type: Number, default: 100 },
        emergencySuccessRate: { type: Number, default: 100 },
        cancellationRate: { type: Number, default: 0 },
        averageRating: { type: Number, default: 5 },
        lateArrival: { type: Number, default: 0 },
        responseTime: { type: Number, default: 0 }, // in seconds
        arrivalTime: { type: Number, default: 0 }, // in minutes
        lateCount: { type: Number, default: 0 },
        onTimePercentageNew: { type: Number, default: 100 },
        reassignmentCount: { type: Number, default: 0 },
        penaltyScore: { type: Number, default: 0 }
    },

    completedBookings: {
        type: Number,
        default: 0
    },
    canceledBookings: {
        type: Number,
        default: 0
    },

    // References
    feedbacks: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Feedback'
    }],

    // Status
    blockedTill: Date,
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
    },
    isActive: {
        type: Boolean,
        default: false
    },
    profileComplete: {
        type: Boolean,
        default: false
    },
    registrationDate: {
        type: Date,
        default: Date.now
    },
    lastReminderSentAt: {
        type: Date,
        default: null
    },

    // Wallet Information
    wallet: walletSchema,
    fcmDevices: [{
        token: { type: String, required: true },
        deviceId: { type: String, required: true },
        platform: { type: String },
        lastActive: { type: Date, default: Date.now },
        isActive: { type: Boolean, default: true },
        appVersion: { type: String }
    }],
    withdrawalSecurity: {
        otp: String,
        otpExpires: Date,
        attempts: { type: Number, default: 0 },
        lastRequestTime: Date,
        isFlagged: { type: Boolean, default: false },
        flagReason: String,
        pendingAmount: Number,
        pendingRequestTime: Date
    },
    metadata: {
        ip: String,
        device: String,
        userAgent: String,
        lastLogin: Date
    },
    loginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date },
    isSuspended: {
        type: Boolean,
        default: false
    },
    suspensionReason: String,
    deletionRequested: {
        type: Boolean,
        default: false
    },
    deletionRequestedAt: {
        type: Date,
        default: null
    },
    deletionReason: {
        type: String,
        default: null
    },
    notificationPreferences: {
        bookingAlertTone: { type: Boolean, default: true },
        bookingVibration: { type: Boolean, default: true },
        bookingAlertDuration: { type: Number, default: 30 },
        bookingRepeatAlert: { type: Boolean, default: false },
        promotional: { type: Boolean, default: true },
        pushEnabled: { type: Boolean, default: true },
        emailMarketing: { type: Boolean, default: true },
        smsMarketing: { type: Boolean, default: false },
        unsubscribedAt: { type: Date, default: null }
    },
    // Legal Acceptance & Agreement
    legalAcceptance: {
        selfDeclaration: { type: Boolean, default: false },
        agreementAccepted: { type: Boolean, default: false },
        termsAccepted: { type: Boolean, default: false },
        privacyAccepted: { type: Boolean, default: false },
        acceptedAt: { type: Date, default: null },
        ipAddress: { type: String, default: '' },
        userAgent: { type: String, default: '' },
        version: { type: String, default: '1.0' }
    },
    digitalSignature: {
        signatureUrl: { type: String, default: '' },
        signaturePublicId: { type: String, default: '' },
        signedName: { type: String, default: '' },
        signedAt: { type: Date, default: null },
        method: { type: String, enum: ['draw', 'type', ''], default: '' },
        deviceInfo: { type: String, default: '' },
        ipAddress: { type: String, default: '' }
    },
    agreementPdfUrl: { type: String, default: '' },
    agreementPdfPublicId: { type: String, default: '' },
    approvalLetterUrl: { type: String, default: '' },
    approvalLetterPublicId: { type: String, default: '' },
    lastSeen: {
        type: Date,
        default: null
    }
}, {
    timestamps: true,
    toJSON: {
        virtuals: true,
        transform: function (doc, ret) {
            delete ret.password;
            delete ret.isDeleted;
            return ret;
        }
    }
});

// Indexes for query optimization (Redundant single-field prefix indexes removed)
providerSchema.index({ services: 1 });
providerSchema.index({ approved: 1, isDeleted: 1 });
providerSchema.index({ 'performanceScore.rating': -1 });
providerSchema.index({ currentLocation: '2dsphere' });
providerSchema.index({ currentZone: 1 });
providerSchema.index({ createdAt: -1 });
providerSchema.index({ isActive: 1, approved: 1, isDeleted: 1 });
providerSchema.index({ isDeleted: 1, deletedAt: -1 });
providerSchema.index({ role: 1, isActive: 1, approved: 1, isOnline: 1, kycStatus: 1 });



providerSchema.pre('save', async function (next) {
    // Populate S2 cell fields on creation or coordinate modifications
    if (this.isModified('address.lat') || this.isModified('address.lng') || this.isNew) {
        try {
            const { latLngToS2CellId } = require('../../shared/utils/s2-helper');
            if (this.address && typeof this.address.lat === 'number' && typeof this.address.lng === 'number') {
                this.address.s2CellId = latLngToS2CellId(this.address.lat, this.address.lng, 13);
                this.address.s2CellIdPrecise = latLngToS2CellId(this.address.lat, this.address.lng, 20);
            }
        } catch (s2Err) {
            console.error('Error computing provider address S2 cells in pre-save:', s2Err);
        }
    }

    if (this.isModified('currentLocation.coordinates') || this.isNew) {
        try {
            const { latLngToS2CellId } = require('../../shared/utils/s2-helper');
            if (this.currentLocation && this.currentLocation.coordinates && this.currentLocation.coordinates.length === 2) {
                const lng = this.currentLocation.coordinates[0];
                const lat = this.currentLocation.coordinates[1];
                if (typeof lat === 'number' && typeof lng === 'number' && (lat !== 0 || lng !== 0)) {
                    const cell13 = latLngToS2CellId(lat, lng, 13);
                    const cell20 = latLngToS2CellId(lat, lng, 20);
                    this.currentLocation.s2CellId = cell13;
                    this.currentLocation.s2CellIdPrecise = cell20;
                    // Also populate top level fields
                    this.s2CellId = cell13;
                    this.s2CellIdPrecise = cell20;
                }
            }
        } catch (s2Err) {
            console.error('Error computing provider currentLocation S2 cells in pre-save:', s2Err);
        }
    }

    if (this.isNew) {
        const existingProvider = await this.constructor.findOne({
            email: this.email,
            isActive: true,
            approved: true
        });
        if (existingProvider) {
            return next(new Error('A fully active and approved provider with this email already exists.'));
        }
    }
    next();
});

// Password hashing middleware (skip Firebase users)
providerSchema.pre('save', async function (next) {
    if (!this.isModified('password') || !this.password) return next();
    try {
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
        return next();
    } catch (err) {
        return next(err);
    }
});

// Methods
providerSchema.methods.comparePassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

providerSchema.methods.generateJWT = function (sessionTimeoutHours = 24) {
    return jwt.sign(
        { id: this._id, email: this.email, role: this.role, kycStatus: this.kycStatus },
        process.env.JWT_SECRET,
        { expiresIn: `${sessionTimeoutHours}h` }
    );
};

providerSchema.methods.generateAccessToken = providerSchema.methods.generateJWT;

providerSchema.methods.generateRefreshToken = function (deviceInfo = {}) {
    const raw = crypto.randomBytes(64).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(raw).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    this.refreshTokens = (this.refreshTokens || [])
        .filter(t => t.isValid && t.expiresAt > new Date())
        .slice(-4);

    this.refreshTokens.push({
        tokenHash,
        deviceId: deviceInfo.deviceId || '',
        fingerprint: deviceInfo.fingerprint || '',
        ipHash: deviceInfo.ipHash || '',
        userAgent: deviceInfo.userAgent || '',
        expiresAt,
        isValid: true
    });

    return { raw, expiresAt };
};

// Standardize Bank Details Verification Synchronization
providerSchema.pre('save', function (next) {
    if (this.bankDetails) {
        if (this.bankDetails.bankVerificationStatus === 'verified') {
            this.bankDetails.verified = true;
        } else {
            this.bankDetails.verified = false;
            this.bankDetails.payoutEnabled = false;
        }
    }
    next();
});

// KYC methods
providerSchema.methods.rejectKYC = function (reason) {
    this.kycStatus = 'rejected';
    this.rejectionReason = reason;
    this.approved = false;
    return this.save();
};

providerSchema.methods.approveKYC = function () {
    this.kycStatus = 'approved';
    this.approved = true;
    this.rejectionReason = '';
    return this.save();
};

providerSchema.methods.resetKYC = function () {
    this.kycStatus = 'pending';
    this.rejectionReason = '';
    return this.save();
};

// Virtuals
providerSchema.virtual('age').get(function () {
    const today = new Date();
    const birthDate = new Date(this.dateOfBirth);
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
        age--;
    }
    return age;
});

providerSchema.virtual('averageRating').get(function () {
    if (!this.feedbacks || this.feedbacks.length === 0) return 0;
    const validFeedbacks = this.feedbacks.filter(fb => fb && fb.providerFeedback && fb.providerFeedback.rating);
    if (validFeedbacks.length === 0) return 0;

    const sum = validFeedbacks.reduce((total, feedback) =>
        total + feedback.providerFeedback.rating, 0);
    return parseFloat((sum / validFeedbacks.length).toFixed(1));
});

providerSchema.query.active = function () {
    return this.where({ isDeleted: false, blockedTill: { $lte: new Date() } });
};

providerSchema.statics.findByEmail = function (email) {
    return this.findOne({ email: new RegExp(`^${email}$`, 'i') }).select('+password');
};

module.exports = mongoose.model('Provider', providerSchema);