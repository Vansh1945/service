const User = require('../user/user-model');
const Provider = require('../provider/provider-model');
const Admin = require('../admin/admin-model');
const { sendOTP, verifyOTP, clearOTP } = require('./otp-send');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const firebaseAdmin = require('../../shared/config/firebase-admin');

// ── Helpers ───────────────────────────────────────────────────────────────
const hashToken = (raw) => crypto.createHash('sha256').update(raw).digest('hex');
const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getCookieOptions = () => {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/'
  };
};

const getRefreshCookieName = (appTarget) => {
  const t = String(appTarget || '').trim().toLowerCase();
  if (t === 'customer') return 'refreshToken_customer';
  if (t === 'provider') return 'refreshToken_provider';
  if (t === 'admin') return 'refreshToken_admin';
  return 'refreshToken';
};

const isNativeAppRequest = (req) => {
  const platform = String(req.headers['x-app-platform'] || '').trim().toLowerCase();
  const origin = String(req.headers.origin || '').trim().toLowerCase();
  return platform === 'android' || origin === 'https://localhost' || origin === 'capacitor://localhost';
};

const extractRefreshToken = (req) => {
  const reqAppTarget = String(req.body?.appTarget || req.query?.appTarget || req.headers['x-app-target'] || '').trim().toLowerCase();
  const cookieName = getRefreshCookieName(reqAppTarget);
  let token = req.cookies?.[cookieName];
  if (!token && req.headers?.cookie) {
    const cookies = req.headers.cookie.split(';').reduce((acc, c) => {
      const [k, v] = c.trim().split('=');
      if (k && v) acc[k] = decodeURIComponent(v);
      return acc;
    }, {});
    token = cookies[cookieName] || (cookieName === 'refreshToken' ? cookies.refreshToken : undefined);
  }
  return { token: token || req.body?.refreshToken, cookieName };
};

const extractDeviceInfo = (req) => {
  const ip = req.clientIp || req.ip || req.socket?.remoteAddress || '';
  return {
    ip,
    deviceId: req.headers['x-device-id'] || req.body?.deviceId || '',
    fingerprint: req.deviceFingerprint || req.body?.fingerprint || '',
    ipHash: ip ? crypto.createHash('sha256').update(ip).digest('hex') : '',
    userAgent: req.headers['user-agent'] || '',
    platform: req.headers['x-device-platform'] || ''
  };
};

const recordLoginHistory = (user, deviceInfo, method = 'email', success = true) => {
  if (!user.loginHistory) user.loginHistory = [];
  user.loginHistory.push({ ip: deviceInfo.ip, userAgent: deviceInfo.userAgent, deviceId: deviceInfo.deviceId, method, success });
  if (user.loginHistory.length > 20) user.loginHistory = user.loginHistory.slice(-20);
  user.lastLoginIp = deviceInfo.ip;
  user.lastLoginAt = new Date();
};

const registerDevice = (user, deviceInfo) => {
  if (!deviceInfo.deviceId) return;
  if (!user.deviceIds) user.deviceIds = [];
  const existing = user.deviceIds.find(d => d.deviceId === deviceInfo.deviceId);
  if (existing) { existing.lastSeen = new Date(); }
  else { user.deviceIds.push({ deviceId: deviceInfo.deviceId, platform: deviceInfo.platform, userAgent: deviceInfo.userAgent }); }
};

/**
 * @desc    Unified login for all user types
 * @route   POST /api/auth/login
 * @access  Public
 */
exports.Login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both email and password'
      });
    }

    // Trim and normalize email
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPassword = password.trim();

    const safeEmailRegex = new RegExp(`^${escapeRegex(trimmedEmail)}$`, 'i');

    // Try to find user in all collections with case-insensitive search
    let user = await User.findOne({
      email: { $regex: safeEmailRegex }
    }).select('+password');

    let userType = 'customer';

    if (!user) {
      user = await Provider.findOne({
        email: { $regex: safeEmailRegex }
      }).select('+password +approved +blockedTill +deletionRequested +isDeleted');
      userType = 'provider';
    }

    if (!user) {
      user = await Admin.findOne({
        email: { $regex: safeEmailRegex }
      }).select('+password');
      userType = 'admin';
    }

    // If no user found
    if (!user) {
      const { trackEvent } = require('../../shared/middlewares/fraud-middleware');
      await trackEvent({
        req,
        actionType: 'failed_login',
        flagReason: `Failed login attempt: Email ${trimmedEmail} not found`,
        role: 'customer'
      });
      if (global.logger) global.logger.warn(`Failed login attempt: Email ${trimmedEmail} not found`);

      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Check if account is locked
    if (user.lockUntil && user.lockUntil > Date.now()) {
      const { trackEvent } = require('../../shared/middlewares/fraud-middleware');
      await trackEvent({
        req,
        actionType: 'login_lockout',
        userId: user._id,
        userModel: userType === 'admin' ? 'Admin' : (userType === 'provider' ? 'Provider' : 'User'),
        role: userType === 'admin' ? 'admin' : (userType === 'provider' ? 'provider' : 'customer'),
        flagReason: `Blocked login attempt: Account locked until ${user.lockUntil}`
      });
      return res.status(429).json({
        success: false,
        message: 'Too many failed login attempts. Please try again after 15 minutes.',
        error: 'TOO_MANY_FAILED_LOGINS'
      });
    }

    const { SystemConfig } = require('../system-setting/system-setting-model');
    const settings = await SystemConfig.findOne();

    // Verify password
    let isMatch;
    try {
      // Always use bcrypt.compare for consistency across all user types
      isMatch = await bcrypt.compare(trimmedPassword, user.password);
    } catch (error) {
      global.logger.error(`[AuthController.Login] Route: ${req.originalUrl || req.url} - Error during login: ${error.message}`, error);
      return next(error);
    }

    if (!isMatch) {
      user.loginAttempts = (user.loginAttempts || 0) + 1;
      let locked = false;
      const maxAttempts = settings?.securitySettings?.maxLoginAttempts || 5;
      if (user.loginAttempts >= maxAttempts) {
        user.lockUntil = new Date(Date.now() + 15 * 60 * 1000); // 15 mins
        locked = true;
      }
      await user.save();

      const { trackEvent } = require('../../shared/middlewares/fraud-middleware');
      await trackEvent({
        req,
        actionType: 'failed_login',
        userId: user._id,
        userModel: userType === 'admin' ? 'Admin' : (userType === 'provider' ? 'Provider' : 'User'),
        role: userType === 'admin' ? 'admin' : (userType === 'provider' ? 'provider' : 'customer'),
        flagReason: `Failed login attempt: Incorrect password for ${trimmedEmail}. Attempts: ${user.loginAttempts}${locked ? ' - Account locked for 15 mins' : ''}`
      });
      if (global.logger) global.logger.warn(`Failed login attempt: Incorrect password for ${trimmedEmail}. Attempts: ${user.loginAttempts}`);

      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Enforce application target isolation after password verification (no account enumeration)
    const reqAppTarget = String(req.body?.appTarget || '').trim().toLowerCase();
    if (reqAppTarget === 'customer' && userType !== 'customer') {
      return res.status(403).json({
        success: false,
        message:
          userType === 'provider'
            ? 'This app is for customers only. Please use the Provider App to access your provider account.'
            : 'Admin accounts cannot sign in to the Customer App.',
      });
    }
    if (reqAppTarget === 'provider' && userType !== 'provider') {
      return res.status(403).json({
        success: false,
        message:
          userType === 'customer'
            ? 'This app is for service providers only. Please use the Customer App to access your customer account.'
            : 'Admin accounts cannot sign in to the Provider App.',
      });
    }
    if (reqAppTarget === 'admin' && userType !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Only administrator accounts can sign in to the Admin Portal.',
      });
    }

    // Reset attempts on successful login
    if ((user.loginAttempts && user.loginAttempts > 0) || user.lockUntil) {
      user.loginAttempts = 0;
      user.lockUntil = undefined;
      // We don't call save here yet because it is saved later in the controller logic (e.g. line 220: await user.save())
    }

    // Check if user is suspended
    if (user.isSuspended) {
      const displayMsg = user.role === 'customer'
        ? 'Your account has been blocked. Please contact support.'
        : `Your account has been suspended. Reason: ${user.suspensionReason || 'Suspicious/fraudulent activity detected.'}`;
      return res.status(403).json({
        success: false,
        message: displayMsg
      });
    }

    // Check if provider is blocked, deleted, or requested deletion
    if (userType === 'provider') {
      if (user.isDeleted) {
        return res.status(403).json({
          success: false,
          message: 'Your account has been deleted.'
        });
      }
      if (user.deletionRequested) {
        return res.status(403).json({
          success: false,
          message: 'Your account is disabled. You cannot log in at this time.'
        });
      }
      if (user.blockedTill && new Date(user.blockedTill) > new Date()) {
        return res.status(403).json({
          success: false,
          message: `Your provider account has been blocked by the administrator until ${new Date(user.blockedTill).toLocaleDateString()}.`
        });
      }
    }

    // Check Global Maintenance Mode Restrictions (schedule & origin aware)
    try {
      const { isTargetInMaintenance } = require('../system-setting/remote-config-service');
      const origin = String(req.headers.origin || '').toLowerCase();
      const isCapOrigin = reqAppTarget === 'customer' || reqAppTarget === 'provider' || origin === 'https://localhost' || origin === 'capacitor://localhost';
      const nowMs = Date.now();

      if (userType === 'customer') {
        const targetKey = isCapOrigin ? 'customer' : 'customerWeb';
        if (isTargetInMaintenance(settings?.maintenanceMode, targetKey, nowMs)) {
          return res.status(503).json({
            success: false,
            maintenance: true,
            role: 'customer',
            target: targetKey,
            message:
              settings.maintenanceMode[targetKey]?.message ||
              settings.maintenanceMode.globalMessage ||
              'Customer services are under maintenance.'
          });
        }
      }

      if (userType === 'provider') {
        const targetKey = isCapOrigin ? 'provider' : 'providerWeb';
        if (isTargetInMaintenance(settings?.maintenanceMode, targetKey, nowMs)) {
          return res.status(503).json({
            success: false,
            maintenance: true,
            role: 'provider',
            target: targetKey,
            message:
              settings.maintenanceMode[targetKey]?.message ||
              settings.maintenanceMode.globalMessage ||
              'Provider services are under maintenance.'
          });
        }
      }
    } catch (maintenanceErr) {
      // Ignore database or check errors to avoid locking out login entirely
    }

    // Provider Specific Login Restrictions
    if (userType === 'provider') {
      if (!user.profileComplete) {
        return res.status(403).json({
          success: false,
          message: 'Your profile is incomplete. Please complete registration.'
        });
      }
    }

    // Generate access token (dynamic)
    const token = jwt.sign(
      { id: user._id, email: user.email, role: userType === 'admin' ? 'admin' : user.role || userType },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Prepare response data
    const userData = {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: userType === 'admin' ? 'admin' : user.role || userType,
      ...(userType === 'provider' && { approved: user.approved, testPassed: user.testPassed, serviceArea: user.serviceArea, providerId: user.providerId }),
      ...(userType === 'customer' && { phone: user.phone, address: user.address })
    };

    // Generate refresh token + record history
    const deviceInfo = extractDeviceInfo(req);
    let refreshTokenRaw = null;
    user.metadata = { ip: deviceInfo.ip, device: deviceInfo.deviceId || req.deviceFingerprint, userAgent: deviceInfo.userAgent, lastLogin: new Date() };
    recordLoginHistory(user, deviceInfo, 'email', true);
    registerDevice(user, deviceInfo);
    if (user.generateRefreshToken) {
      const { raw } = user.generateRefreshToken(deviceInfo);
      refreshTokenRaw = raw;
    }
    if (user.performanceScore?.badge && typeof user.performanceScore.badge === 'string') {
      user.performanceScore.badge = user.performanceScore.badge.toLowerCase().trim();
    }
    await user.save();

    const { trackEvent } = require('../../shared/middlewares/fraud-middleware');
    await trackEvent({
      req, actionType: 'login', userId: user._id,
      userModel: userType === 'admin' ? 'Admin' : (userType === 'provider' ? 'Provider' : 'User'),
      role: userType === 'admin' ? 'admin' : (userType === 'provider' ? 'provider' : 'customer'),
      flagReason: 'Successful login'
    });

    if (refreshTokenRaw) {
      res.cookie(getRefreshCookieName(reqAppTarget), refreshTokenRaw, getCookieOptions());
    }

    res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      ...(isNativeAppRequest(req) && refreshTokenRaw ? { refreshToken: refreshTokenRaw } : {}),
      user: userData
    });

  } catch (error) {
    global.logger.error(`[AuthController.Login] Route: ${req.originalUrl || req.url} - Login error: ${error.message}`, error);
    next(error);
  }
};


// Password Reset (All User)
exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check in all user types
    let user = await User.findOne({ email: normalizedEmail }) ||
      await Provider.findOne({ email: normalizedEmail }) ||
      await Admin.findOne({ email: normalizedEmail });

    if (user) {
      // Get FCM token if provider
      let fcmToken = null;
      if (user.fcmDevices && user.fcmDevices.length > 0) {
        fcmToken = user.fcmDevices[0].token;
      }

      await sendOTP(normalizedEmail, fcmToken);

      // Track OTP request event
      let userModel = 'User';
      let role = 'customer';
      if (user.providerId) {
        userModel = 'Provider';
        role = 'provider';
      } else if (user.role === 'admin') {
        userModel = 'Admin';
        role = 'admin';
      }

      const { trackEvent } = require('../../shared/middlewares/fraud-middleware');
      await trackEvent({
        req,
        actionType: 'otp_request',
        userId: user._id,
        userModel,
        role,
        flagReason: 'Forgot password OTP request'
      });
    }

    res.status(200).json({
      success: true,
      message: "If this email is registered, an OTP has been sent."
    });

  } catch (err) {
    global.logger.error(`[AuthController.forgotPassword] Route: ${req.originalUrl || req.url} - Forgot password error: ${err.message}`, err);
    next(err);
  }
};

exports.verifyResetOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: "Email and OTP are required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Verify OTP
    /* BACKUP COMMENT: Original was: const isValid = verifyOTP(normalizedEmail, otp); */
    const isValid = await verifyOTP(normalizedEmail, otp);
    if (!isValid) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired OTP"
      });
    }

    res.status(200).json({
      success: true,
      message: "OTP verified successfully"
    });

  } catch (err) {
    console.error("OTP verification error:", err);
    res.status(400).json({
      success: false,
      message: err.message || "OTP verification failed"
    });
  }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const { email, otp, newPassword } = req.body;

    if (!email || !otp || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Email, OTP, and new password are required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Validate password strength
    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long'
      });
    }

    // Verify OTP before allowing password reset
    try {
      const isValidOTP = await verifyOTP(normalizedEmail, otp, true);
      if (!isValidOTP) {
        return res.status(400).json({
          success: false,
          message: 'Invalid or expired OTP'
        });
      }
    } catch (otpError) {
      console.error('OTP verification error during password reset:', otpError.message);
      return res.status(400).json({
        success: false,
        message: otpError.message
      });
    }

    // Find the user and select password field which is hidden by default
    let user = await User.findOne({ email: normalizedEmail }).select('+password');
    let userType = 'customer';

    if (!user) {
      user = await Provider.findOne({ email: normalizedEmail }).select('+password');
      userType = 'provider';
    }

    if (!user) {
      user = await Admin.findOne({ email: normalizedEmail }).select('+password');
      userType = 'admin';
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found"
      });
    }

    // Check if new password is same as current password
    if (user.password) {
      const isSame = await bcrypt.compare(newPassword, user.password);
      if (isSame) {
        return res.status(400).json({
          success: false,
          message: "New password cannot be same as previous password"
        });
      }
    }

    // Assign new password - the model's pre-save hook will handle hashing
    user.password = newPassword;
    await user.save();

    // Clear OTP after successful password reset
    await clearOTP(normalizedEmail);

    res.status(200).json({
      success: true,
      message: "Password reset successfully"
    });

  } catch (err) {
    global.logger.error(`[AuthController.resetPassword] Route: ${req.originalUrl || req.url} - Reset password error: ${err.message}`, err);
    next(err);
  }
};

exports.resendOTP = async (req, res, next) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Find user to get FCM token
    const user = await User.findOne({ email: normalizedEmail }) ||
      await Provider.findOne({ email: normalizedEmail }) ||
      await Admin.findOne({ email: normalizedEmail });

    if (user) {
      // Clear any existing OTP first
      await clearOTP(normalizedEmail);

      let fcmToken = null;
      if (user.fcmDevices && user.fcmDevices.length > 0) {
        fcmToken = user.fcmDevices[0].token;
      }

      // Send new OTP
      await sendOTP(normalizedEmail, fcmToken);

      // Track OTP request event
      let userModel = 'User';
      let role = 'customer';
      if (user.providerId) {
        userModel = 'Provider';
        role = 'provider';
      } else if (user.role === 'admin') {
        userModel = 'Admin';
        role = 'admin';
      }

      const { trackEvent } = require('../../shared/middlewares/fraud-middleware');
      await trackEvent({
        req,
        actionType: 'otp_request',
        userId: user._id,
        userModel,
        role,
        flagReason: 'Resend OTP request'
      });
    }

    res.status(200).json({
      success: true,
      message: "If this email is registered, an OTP has been sent."
    });

  } catch (err) {
    global.logger.error(`[AuthController.resendOTP] Route: ${req.originalUrl || req.url} - Resend OTP error: ${err.message}`, err);
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Firebase Login  (Google + Phone OTP)
// POST /api/auth/firebase-login
// Body: { firebaseToken, role: 'customer'|'provider', deviceId? }
// ─────────────────────────────────────────────────────────────────────────────
exports.firebaseLogin = async (req, res, next) => {
  try {
    const { firebaseToken, role = 'customer', appTarget } = req.body;
    if (!firebaseToken) {
      return res.status(400).json({ success: false, message: 'Firebase token required' });
    }

    const reqAppTarget = String(appTarget || req.headers['x-app-target'] || '').trim().toLowerCase();
    if (reqAppTarget === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Administrator accounts must sign in with email and password.'
      });
    }
    const effectiveRole = reqAppTarget === 'provider' ? 'provider' : reqAppTarget === 'customer' ? 'customer' : role;
    if (reqAppTarget === 'customer' && effectiveRole !== 'customer') {
      return res.status(403).json({
        success: false,
        message: 'This app is for customers only. Please use the Provider App to access your provider account.'
      });
    }
    if (reqAppTarget === 'provider' && effectiveRole !== 'provider') {
      return res.status(403).json({
        success: false,
        message: 'This app is for service providers only. Please use the Customer App to access your customer account.'
      });
    }

    // 1. Verify with Firebase Admin SDK
    let decoded;
    try {
      decoded = await firebaseAdmin.auth().verifyIdToken(firebaseToken);
    } catch (e) {
      return res.status(401).json({ success: false, message: 'Invalid or expired Firebase token' });
    }

    const { uid, email, phone_number, name, picture, firebase: fbData } = decoded;
    const signInProvider = fbData?.sign_in_provider || 'google.com';
    const authProvider = signInProvider === 'phone' ? 'phone' : 'google';
    const deviceInfo = extractDeviceInfo(req);

    // 2. Find or create user
    let user, userType;
    const emailNorm = email ? email.toLowerCase() : null;

    if (effectiveRole === 'provider') {
      userType = 'provider';
      if (emailNorm && (reqAppTarget === 'customer' || reqAppTarget === 'provider')) {
        const isAdminEmail = await Admin.exists({ email: emailNorm });
        if (isAdminEmail) {
          return res.status(403).json({ success: false, message: 'Admin accounts cannot sign in to the Provider App.' });
        }
      }
      user = emailNorm ? await Provider.findOne({ email: emailNorm }) : null;
      if (!user && phone_number) {
        user = await Provider.findOne({ phone: phone_number.replace(/^\+91/, '') });
      }
      if (!user) {
        return res.status(404).json({ success: false, message: 'No provider account found. Please register first.' });
      }
    } else {
      userType = 'customer';
      if (emailNorm && (reqAppTarget === 'customer' || reqAppTarget === 'provider')) {
        const isAdminEmail = await Admin.exists({ email: emailNorm });
        if (isAdminEmail) {
          return res.status(403).json({ success: false, message: 'Admin accounts cannot sign in to the Customer App.' });
        }
      }
      user = emailNorm ? await User.findOne({ email: emailNorm }) : null;
      if (!user && phone_number) {
        user = await User.findOne({ phone: phone_number.replace(/^\+91/, '') });
      }
      if (!user) {
        // Auto-create new customer for Firebase users
        user = new User({
          name: name || 'Customer',
          email: emailNorm || `${uid}@firebase.phone`,
          phone: phone_number ? phone_number.replace(/^\+91/, '') : '',
          authProvider,
          firebaseUid: uid,
          role: 'customer'
        });
        await user.save();
      }
    }

    // 3. Common business checks
    if (user.isSuspended) {
      return res.status(403).json({ success: false, message: `Account suspended: ${user.suspensionReason || 'Suspicious activity'}` });
    }
    if (userType === 'provider' && user.blockedTill && new Date(user.blockedTill) > new Date()) {
      return res.status(403).json({ success: false, message: `Your provider account has been blocked by the administrator until ${new Date(user.blockedTill).toLocaleDateString()}.` });
    }
    let settings = null;
    try {
      const { SystemConfig } = require('../system-setting/system-setting-model');
      const { isTargetInMaintenance } = require('../system-setting/remote-config-service');
      settings = await SystemConfig.findOne();
      const origin = String(req.headers.origin || '').toLowerCase();
      const isCapOrigin = reqAppTarget === 'customer' || reqAppTarget === 'provider' || origin === 'https://localhost' || origin === 'capacitor://localhost';
      const nowMs = Date.now();
      if (userType === 'customer') {
        const targetKey = isCapOrigin ? 'customer' : 'customerWeb';
        if (isTargetInMaintenance(settings?.maintenanceMode, targetKey, nowMs)) {
          return res.status(503).json({ success: false, maintenance: true, target: targetKey, message: settings.maintenanceMode[targetKey]?.message || settings.maintenanceMode.globalMessage });
        }
      }
      if (userType === 'provider') {
        const targetKey = isCapOrigin ? 'provider' : 'providerWeb';
        if (isTargetInMaintenance(settings?.maintenanceMode, targetKey, nowMs)) {
          return res.status(503).json({ success: false, maintenance: true, target: targetKey, message: settings.maintenanceMode[targetKey]?.message || settings.maintenanceMode.globalMessage });
        }
      }
    } catch (e) { }

    if (userType === 'provider') {
      if (!user.profileComplete)
        return res.status(403).json({ success: false, message: 'Profile incomplete. Complete registration first.' });
      if (user.isDeleted)
        return res.status(403).json({ success: false, message: 'Account deactivated' });
    }

    // 4. Link Firebase UID
    if (!user.firebaseUid) { user.firebaseUid = uid; user.authProvider = authProvider; }
    if (picture && !user.profilePicUrl) user.profilePicUrl = picture;

    // 5. Generate tokens
    const sessionTimeoutHours = settings?.securitySettings?.sessionTimeoutHours || 24;

    const accessToken = jwt.sign(
      { id: user._id, email: user.email, role: userType === 'provider' ? 'provider' : 'customer' },
      process.env.JWT_SECRET,
      { expiresIn: `${sessionTimeoutHours}h` }
    );
    const { raw: refreshTokenRaw } = user.generateRefreshToken(deviceInfo);

    // 6. Update metadata / history / devices
    user.metadata = { ip: deviceInfo.ip, device: deviceInfo.deviceId, userAgent: deviceInfo.userAgent, lastLogin: new Date() };
    recordLoginHistory(user, deviceInfo, authProvider, true);
    registerDevice(user, deviceInfo);
    if (user.performanceScore?.badge && typeof user.performanceScore.badge === 'string') {
      user.performanceScore.badge = user.performanceScore.badge.toLowerCase().trim();
    }
    await user.save();

    // 7. Fraud track
    const { trackEvent } = require('../../shared/middlewares/fraud-middleware');
    await trackEvent({
      req, actionType: 'login', userId: user._id,
      userModel: userType === 'provider' ? 'Provider' : 'User',
      role: userType, flagReason: `Firebase ${authProvider} login`
    });

    const userData = {
      _id: user._id, name: user.name, email: user.email,
      role: userType, phone: user.phone, profilePicUrl: user.profilePicUrl,
      ...(userType === 'provider' && { approved: user.approved, testPassed: user.testPassed, kycStatus: user.kycStatus, providerId: user.providerId }),
      isNewUser: !user.loginHistory || user.loginHistory.length <= 1
    };

    if (refreshTokenRaw) {
      res.cookie(getRefreshCookieName(reqAppTarget), refreshTokenRaw, getCookieOptions());
    }

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      token: accessToken,
      ...(isNativeAppRequest(req) && refreshTokenRaw ? { refreshToken: refreshTokenRaw } : {}),
      user: userData
    });
  } catch (err) {
    global.logger.error(`[AuthController.firebaseLogin] Route: ${req.originalUrl || req.url} - Firebase login error: ${err.message}`, err);
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Refresh Access Token
// POST /api/auth/refresh-token
// Body: { refreshToken }
// ─────────────────────────────────────────────────────────────────────────────
exports.refreshAccessToken = async (req, res, next) => {
  try {
    const { token: refreshToken, cookieName } = extractRefreshToken(req);
    if (!refreshToken) {
      return res.status(400).json({ success: false, message: 'Refresh token required' });
    }

    const tokenHash = hashToken(refreshToken);
    const now = new Date();

    // Search all collections for matching token
    let user, userType, Model;
    const collections = [
      { model: User, type: 'customer' },
      { model: Provider, type: 'provider' },
      { model: Admin, type: 'admin' }
    ];

    for (const { model, type } of collections) {
      const found = await model.findOne({ 'refreshTokens.tokenHash': tokenHash });
      if (found) {
        user = found;
        userType = type;
        Model = model;
        break;
      }
    }

    if (!user) {
      res.clearCookie(cookieName, getCookieOptions());
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
    }

    const targetToken = user.refreshTokens.find(t => t.tokenHash === tokenHash);
    if (!targetToken) {
      res.clearCookie(cookieName, getCookieOptions());
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
    }

    // REUSE DETECTION: If token was already invalidated (previously rotated or revoked)
    if (!targetToken.isValid) {
      global.logger.warn(`[Security Alert] Refresh token reuse detected for ${userType} ID ${user._id}. Revoking session tokens.`);
      // Security measure: Revoke all refresh tokens for this user upon reuse of an old/stolen token
      user.refreshTokens.forEach(t => { t.isValid = false; });
      await user.save();
      res.clearCookie(cookieName, getCookieOptions());
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
    }

    // EXPIRATION CHECK
    if (new Date(targetToken.expiresAt) <= now) {
      res.clearCookie(cookieName, getCookieOptions());
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
    }

    // ATOMIC COMPARE-AND-ROTATE
    // Atomically set isValid: false for this tokenHash ONLY if it is currently isValid: true and not expired
    const updatedUser = await Model.findOneAndUpdate(
      {
        _id: user._id,
        refreshTokens: {
          $elemMatch: {
            tokenHash: tokenHash,
            isValid: true,
            expiresAt: { $gt: now }
          }
        }
      },
      {
        $set: {
          'refreshTokens.$.isValid': false
        }
      },
      { new: true }
    );

    if (!updatedUser) {
      // Concurrency race: Another request atomically rotated this token in parallel!
      global.logger.info(`[AuthController.refreshAccessToken] Concurrent refresh request detected for ${userType} ID ${user._id}. Token already rotated.`);
      res.clearCookie(cookieName, getCookieOptions());
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
    }

    // Winning request: Issue new access token and generate & store new refresh token
    const { SystemConfig } = require('../system-setting/system-setting-model');
    const settings = await SystemConfig.findOne();
    const sessionTimeoutHours = settings?.securitySettings?.sessionTimeoutHours || 24;

    const accessToken = jwt.sign(
      { id: updatedUser._id, email: updatedUser.email, role: userType === 'admin' ? 'admin' : updatedUser.role || userType },
      process.env.JWT_SECRET,
      { expiresIn: `${sessionTimeoutHours}h` }
    );

    const deviceInfo = extractDeviceInfo(req);
    const { raw: newRefreshRaw } = updatedUser.generateRefreshToken(deviceInfo);

    recordLoginHistory(updatedUser, deviceInfo, 'refresh', true);
    await updatedUser.save();

    if (newRefreshRaw) {
      res.cookie(cookieName, newRefreshRaw, getCookieOptions());
    }

    return res.status(200).json({
      success: true,
      token: accessToken,
      ...(isNativeAppRequest(req) && newRefreshRaw ? { refreshToken: newRefreshRaw } : {})
    });
  } catch (err) {
    global.logger.error(`[AuthController.refreshAccessToken] Route: ${req.originalUrl || req.url} - Refresh token error: ${err.message}`, err);
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Secure Logout
// POST /api/auth/logout
// Body: { refreshToken, allDevices? }
// ─────────────────────────────────────────────────────────────────────────────
exports.logout = async (req, res, next) => {
  try {
    const { token: refreshToken, cookieName } = extractRefreshToken(req);
    const { fcmToken, allDevices = false } = req.body;
    const collections = [{ model: User }, { model: Provider }, { model: Admin }];

    if (refreshToken) {
      const tokenHash = hashToken(refreshToken);

      for (const { model } of collections) {
        const found = await model.findOne({ 'refreshTokens.tokenHash': tokenHash });
        if (found) {
          if (allDevices) {
            // Revoke all sessions and clear all registered FCM devices for this account
            found.refreshTokens.forEach(t => { t.isValid = false; });
            if (Array.isArray(found.fcmDevices)) {
              found.fcmDevices = [];
            }
          } else {
            const t = found.refreshTokens.find(t => t.tokenHash === tokenHash);
            if (t) t.isValid = false;
            // Disassociate the current device's FCM token so notifications never leak to the next user on this device
            if (fcmToken && Array.isArray(found.fcmDevices)) {
              found.fcmDevices = found.fcmDevices.filter(d => d.token !== fcmToken);
            }
          }
          await found.save();
          break;
        }
      }
    } else if (fcmToken && typeof fcmToken === 'string') {
      // Fallback: if refresh cookie was already absent/expired, still disassociate this device token
      for (const { model } of collections) {
        await model.updateMany(
          { 'fcmDevices.token': fcmToken },
          { $pull: { fcmDevices: { token: fcmToken } } }
        );
      }
    }

    res.clearCookie(cookieName, getCookieOptions());

    return res.status(200).json({ success: true, message: allDevices ? 'Logged out from all devices' : 'Logged out successfully' });
  } catch (err) {
    global.logger.error(`[AuthController.logout] Route: ${req.originalUrl || req.url} - Logout error: ${err.message}`, err);
    next(err);
  }
};
