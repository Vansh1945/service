require('dotenv').config();
const express = require("express");
const cors = require("cors");
const winston = require('winston');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');
const compression = require("compression");
const helmet = require("helmet");

const http = require('http');
const mongoSanitize = require('./shared/middlewares/mongo-sanitize');

// Database & Socket imports
const connectDB = require('./shared/config/db');
const { initSocket } = require('./shared/socket/socket-server');

// Middleware imports
const { parseFraudHeaders } = require('./shared/middlewares/fraud-middleware');

// Route imports
const adminRoutes = require('./features/admin/admin-routes');
const providerRoutes = require('./features/provider/provider-routes');
const customerRoutes = require('./features/user/user-routes');
const authRoutes = require('./features/auth/auth-routes');
const questionRoutes = require('./features/zone/question-routes');
const testRoutes = require('./features/zone/test-routes');
const serviceRoutes = require('./features/catalog/service-routes');
const categoryRoutes = require('./features/catalog/category-routes');
const couponRoutes = require('./features/coupon/coupon-routes');
const bookingRoutes = require('./features/booking/booking-routes');
const transactionRoutes = require('./features/payment/transaction-routes');
const complaintRoutes = require('./features/complaint/complaint-routes');
const feedbackRoutes = require('./features/feedback/feedback-routes');
const commissionRoutes = require('./features/payment/commission-routes');
const paymentRoutes = require('./features/payment/payment-routes');
const systemSettingRoutes = require('./features/system-setting/system-setting-routes');
const contactRoutes = require('./features/contact/contact-routes');
const notificationRoutes = require('./features/notification/notification-routes');
const chatRoutes = require('./features/chat/chat-routes');
const zoneRoutes = require('./features/zone/zone-routes');
const surgeRoutes = require('./features/zone/surge-routes');
const referralRoutes = require('./features/referral/referral-routes');
const templateRoutes = require('./features/template/template-routes');
const appAnalyticsRoutes = require('./features/analytics/app-analytics-routes');


// Initialize express app
const app = express();
const PORT = process.env.PORT || 5000;

// Configure Express Trust Proxy for production reverse proxies (e.g. Render, Cloudflare, Nginx, Vercel)
// Supports process.env.TRUST_PROXY override if configured; defaults to 1 hop in production, false in dev.
const trustProxySetting = process.env.TRUST_PROXY !== undefined
  ? (isNaN(process.env.TRUST_PROXY) ? process.env.TRUST_PROXY : parseInt(process.env.TRUST_PROXY, 10))
  : (process.env.NODE_ENV === 'production' ? 1 : false);
app.set('trust proxy', trustProxySetting);

const Sentry = require('@sentry/node');

// Initialize Sentry Backend Error Monitoring
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'production',
    tracesSampleRate: 1.0,
  });
  console.log('[Sentry Node] Backend monitoring initialized.');
}

// ─────────────────────────────────────────────────────────────────────────────
// 1️⃣ LOGGING CONFIGURATION (WINSTON & MORGAN)
// ─────────────────────────────────────────────────────────────────────────────

// Ensure logs directory exists
const logDir = path.join(__dirname, 'logs');
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir);
}

const { combine, timestamp, printf, errors } = winston.format;
const logFormat = printf(({ level, message, timestamp, stack }) => {
  return `${timestamp} [${level.toUpperCase()}]: ${stack || message}`;
});

const logger = winston.createLogger({
  level: 'info',
  format: combine(
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    errors({ stack: true }),
    logFormat
  ),
  transports: [
    new winston.transports.File({ filename: path.join(logDir, 'error.log'), level: 'error' }),
    new winston.transports.File({ filename: path.join(logDir, 'combined.log') }),
    // Always include Console transport so hosting platforms (Render, Cloudflare, Vercel, Docker) capture stdout/stderr logs
    new winston.transports.Console({
      format: process.env.NODE_ENV === 'production'
        ? combine(timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }), errors({ stack: true }), logFormat)
        : combine(winston.format.colorize(), logFormat)
    })
  ]
});

global.logger = logger;

// Morgan API Request Logging
app.use(morgan((tokens, req, res) => {
  let url = tokens.url(req, res);
  // Redact sensitive query params
  if (url) {
    url = url.replace(/(token|secret|password|refreshToken|otp|firebaseToken|key|auth|authorization)=[^&]+/ig, '$1=***');
  }
  const method = tokens.method(req, res);
  const status = tokens.status(req, res);
  const responseTimeVal = parseFloat(tokens['response-time'](req, res)) || 0;
  const responseTime = responseTimeVal.toFixed(2);
  const role = req.role || req.user?.role || req.provider?.role || (req.admin ? 'admin' : '-');
  const userId = req.userID || req.user?._id || req.provider?._id || req.admin?._id || '-';
  const ip = req.clientIp || req.ip || req.socket?.remoteAddress || '-';

  return `${method} ${url} ${status} ${responseTime} ms - Role: ${role} - UserID: ${userId} - IP: ${ip}`;
}, {
  stream: {
    write: message => {
      const trimmed = message.trim();
      const timeMatch = trimmed.match(/ (\d+\.\d+) ms/);
      const time = timeMatch ? parseFloat(timeMatch[1]) : 0;

      let level = 'info';
      if (time > 3000) {
        level = 'error'; // Critical > 3000ms
      } else if (time > 1500) {
        level = 'warn';  // Warning > 1500ms
      }

      if (level === 'error') {
        logger.error(trimmed);
      } else if (level === 'warn') {
        logger.warn(trimmed);
      } else {
        logger.info(trimmed);
      }
    }
  },
  skip: (req, res) => {
    const url = req.originalUrl || req.url || '';
    return url.includes('/system-logs');
  }
}));

// ─────────────────────────────────────────────────────────────────────────────
// 2️⃣ SECURITY & BODY PARSERS MIDDLEWARES
// ─────────────────────────────────────────────────────────────────────────────

app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      "default-src": ["'self'"],
      "script-src": ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://checkout.razorpay.com", "https://*.firebaseapp.com", "https://apis.google.com", "https://*.cloudinary.com"],
      "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://unpkg.com"],
      "font-src": ["'self'", "data:", "https://fonts.gstatic.com"],
      "img-src": ["'self'", "data:", "blob:", "https://res.cloudinary.com", "https://*.razorpay.com", "https://*.tile.openstreetmap.org", "https://maps.gstatic.com", "https://*.googleusercontent.com"],
      "connect-src": ["'self'", "wss:", "https:", "http://localhost:*", "http://127.0.0.1:*"],
      "frame-src": ["'self'", "https://api.razorpay.com", "https://*.firebaseapp.com"],
      "object-src": ["'none'"]
    }
  }
}));
app.use(compression({
  filter: (req, res) => {
    if (req.path.includes('/releases/download/') || req.path.endsWith('.apk')) {
      return false;
    }
    const ct = res.getHeader('Content-Type');
    if (ct && /application\/vnd\.android\.package-archive|image\//i.test(String(ct))) {
      return false;
    }
    return compression.filter(req, res);
  }
}));

app.use(express.json({
  limit: '1mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ limit: '1mb', extended: true }));
app.use(mongoSanitize({ allowDots: true, replaceWith: '_' }));

// Custom Security Headers Parser
app.use(parseFraudHeaders);

const CAPACITOR_ORIGINS = ['https://localhost', 'capacitor://localhost'];

// CSRF Defense-in-Depth Origin Validation Middleware for Cookie Auth Endpoints
app.use((req, res, next) => {
  const isAuthMutation = req.path === '/api/auth/refresh-token' || req.path === '/api/auth/logout';
  if (isAuthMutation && req.method === 'POST') {
    const origin = req.headers.origin || req.headers.referer;
    if (origin) {
      const isDev = process.env.NODE_ENV !== 'production';
      let allowedOrigins = [];
      if (process.env.FRONTEND_URL) {
        allowedOrigins = process.env.FRONTEND_URL.split(',').map(url => url.trim().replace(/\/$/, ""));
      }
      const normOrigin = origin.trim().replace(/\/$/, "");
      const isAllowed = allowedOrigins.some(allowed => normOrigin.startsWith(allowed)) ||
        CAPACITOR_ORIGINS.includes(normOrigin) ||
        (isDev && (normOrigin.startsWith('http://localhost:') || normOrigin.startsWith('http://127.0.0.1:')));

      if (!isAllowed) {
        if (global.logger) global.logger.warn(`[CSRF Protection] Rejected request to ${req.path} from untrusted origin: ${origin}`);
        return res.status(403).json({ success: false, message: 'Security Alert: Untrusted request origin' });
      }
    }
  }
  next();
});

// CORS Settings
const corsOptions = {
  origin: function (origin, callback) {
    const isDev = process.env.NODE_ENV !== 'production';

    // Parse FRONTEND_URL as comma-separated allowed origins
    let allowedOrigins = [];
    if (process.env.FRONTEND_URL) {
      allowedOrigins = process.env.FRONTEND_URL.split(',').map(url => url.trim().replace(/\/$/, ""));
    }

    // Normalized origin (no trailing slash)
    const normalizedOrigin = origin ? origin.trim().replace(/\/$/, "") : '';

    // Allow requests with no origin (mobile apps, postman), Capacitor native origins, allowed origins, or localhost in development
    if (!origin || CAPACITOR_ORIGINS.includes(normalizedOrigin) || allowedOrigins.includes(normalizedOrigin) || (isDev && (normalizedOrigin.startsWith('http://localhost:') || normalizedOrigin.startsWith('http://127.0.0.1:')))) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'x-device-screenresolution',
    'x-device-timezone',
    'x-device-language',
    'x-device-platform',
    'x-device-hardwareconcurrency',
    'x-device-devicememory',
    'x-device-id',
    'x-idempotency-key',
    'idempotency-key',
    'x-skip-error-toast',
    'x-app-target',
    'x-app-platform'
  ]
};
app.use(cors(corsOptions));

// Static Folders with security restriction against sensitive KYC files
app.use("/uploads", (req, res, next) => {
  const sensitivePatterns = [/kyc/i, /aadhaar/i, /pan/i, /passbook/i, /selfie/i, /private/i];
  if (sensitivePatterns.some(p => p.test(req.path))) {
    return res.status(403).json({ success: false, message: 'Security Alert: Access denied to restricted document' });
  }
  next();
}, express.static("uploads"));
app.use("/assets", express.static("assets"));
app.use("/downloads/apk", express.static(path.join(__dirname, "uploads/apk"), {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.apk')) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
  }
}));
app.use("/downloads/ota", express.static(path.join(__dirname, "uploads/ota"), {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.zip')) {
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
  }
}));

// HTTP Cache-Control Header Middleware for API GET requests
app.use((req, res, next) => {
  if (req.method === 'GET') {
    const url = req.originalUrl || req.url || '';
    // Personalized/authenticated routes must never be cached by shared or browser caches
    const isPrivate = url.includes('/admin') ||
      url.includes('/customer') ||
      url.includes('/provider') ||
      url.includes('/auth') ||
      url.includes('/booking') ||
      url.includes('/transaction') ||
      url.includes('/complaint') ||
      url.includes('/feedback') ||
      url.includes('/chat') ||
      url.includes('/notifications') ||
      url.includes('/payment') ||
      url.includes('/system-setting') ||
      url.includes('/referral/customer') ||
      url.includes('/referral/provider') ||
      url.includes('/referral/admin') ||
      url.includes('/analytics/admin');

    if (isPrivate) {
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
    } else if (url.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
    }
  }
  next();
});



// ─────────────────────────────────────────────────────────────────────────────
// 4️⃣ MAINTENANCE MODE MIDDLEWARE
// ─────────────────────────────────────────────────────────────────────────────

const cache = require('./shared/utils/cache');
const jwt = require('jsonwebtoken');
const { SystemConfig } = require('./features/system-setting/system-setting-model');
const { isTargetInMaintenance } = require('./features/system-setting/remote-config-service');

app.use(async (req, res, next) => {
  // Always allow health checks, test-routes, static assets, downloads, and payment webhooks/verification
  if (
    req.path === '/health' ||
    req.path === '/api/health' ||
    req.path === '/api/test-route' ||
    req.path.startsWith('/uploads') ||
    req.path.startsWith('/assets') ||
    req.path.startsWith('/downloads') ||
    req.path.includes('/webhook') ||
    req.path.includes('/payment/verify')
  ) {
    return next();
  }

  try {
    let settings = cache.get('system_config');
    if (!settings) {
      settings = await SystemConfig.findOne().lean();
      if (settings) {
        cache.set('system_config', settings, 30); // 30 seconds cache TTL
      }
    }

    if (!settings?.maintenanceMode) {
      return next();
    }

    // Always allow admin routes
    if (
      req.path.startsWith('/api/admin') ||
      req.path === '/admin/login' ||
      req.path.startsWith('/api/system-setting')
    ) {
      return next();
    }

    let role = null;

    // Extract role from token if exists
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        role = decoded.role;
      } catch { }
    }

    const nowMs = Date.now();
    const origin = (req.headers.origin || '').toLowerCase();
    const isCapacitorOrigin = origin === 'https://localhost' || origin === 'capacitor://localhost';

    const sendMaintenance503 = (targetKey, roleName) => {
      const m = settings.maintenanceMode[targetKey] || {};
      const endMs = m.expectedEnd ? new Date(m.expectedEnd).getTime() : null;
      const retryAfterSec = endMs && endMs > nowMs ? Math.max(30, Math.ceil((endMs - nowMs) / 1000)) : 300;
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(503).json({
        success: false,
        maintenance: true,
        target: targetKey,
        role: roleName,
        scheduledStart: m.scheduledStart || null,
        expectedEnd: m.expectedEnd || null,
        message: m.message || settings.maintenanceMode.globalMessage,
      });
    };

    // CUSTOMER MAINTENANCE (uses origin context for Capacitor vs Web, or enforces if either is active)
    if (role === 'customer') {
      const androidActive = isTargetInMaintenance(settings.maintenanceMode, 'customer', nowMs);
      const webActive = isTargetInMaintenance(settings.maintenanceMode, 'customerWeb', nowMs);
      if (isCapacitorOrigin && androidActive) return sendMaintenance503('customer', 'customer');
      if (!isCapacitorOrigin && origin && webActive) return sendMaintenance503('customerWeb', 'customer');
      if (!origin && (androidActive || webActive)) {
        return sendMaintenance503(androidActive ? 'customer' : 'customerWeb', 'customer');
      }
    }

    // PROVIDER MAINTENANCE
    if (role === 'provider') {
      const androidActive = isTargetInMaintenance(settings.maintenanceMode, 'provider', nowMs);
      const webActive = isTargetInMaintenance(settings.maintenanceMode, 'providerWeb', nowMs);
      if (isCapacitorOrigin && androidActive) return sendMaintenance503('provider', 'provider');
      if (!isCapacitorOrigin && origin && webActive) return sendMaintenance503('providerWeb', 'provider');
      if (!origin && (androidActive || webActive)) {
        return sendMaintenance503(androidActive ? 'provider' : 'providerWeb', 'provider');
      }
    }

    next();
  } catch (err) {
    next();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5️⃣ ROUTES REGISTRATION
// ─────────────────────────────────────────────────────────────────────────────

// Test & Health routes
app.get('/health', (req, res) => {
  const dbReady = require('mongoose').connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({ status: dbReady ? 'OK' : 'DEGRADED', dbReady, timestamp: new Date() });
});
app.get('/api/health', (req, res) => {
  const dbReady = require('mongoose').connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({ status: dbReady ? 'OK' : 'DEGRADED', dbReady, timestamp: new Date() });
});

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/provider", providerRoutes);
app.use("/api/customer", customerRoutes);
app.use("/api/question", questionRoutes);
app.use("/api/test", testRoutes);
app.use("/api/service", serviceRoutes);
app.use("/api/category", categoryRoutes);
app.use("/api/coupon", couponRoutes);
app.use("/api/booking", bookingRoutes);
app.use('/api/transaction', transactionRoutes);
app.use('/api/complaint', complaintRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/commission', commissionRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/system-setting', systemSettingRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/zones', zoneRoutes);
app.use('/api/surge', surgeRoutes);
app.use('/api/referral', referralRoutes);
app.use('/api/templates', templateRoutes);
app.use('/api/analytics', appAnalyticsRoutes);


// Catch-all 404 handler for unknown routes
app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: "Resource not found",
    error: {
      code: "NOT_FOUND",
      details: null
    }
  });
});

const { sanitizeErrorMessage } = require('./shared/utils/error-sanitizer');

// Error handling middleware
app.use((err, req, res, next) => {
  if (process.env.SENTRY_DSN && err && (err.status >= 500 || !err.status)) {
    try {
      Sentry.captureException(err);
    } catch (sentryErr) {
      console.error('[Sentry Error] Failed to report exception:', sentryErr);
    }
  }

  const userSafeMessage = sanitizeErrorMessage(err);
  const statusCode = err.status || err.statusCode || 500;
  const errorCode = err.code || (typeof err.error === 'string' ? err.error : (statusCode === 404 ? 'NOT_FOUND' : 'INTERNAL_SERVER_ERROR'));
  const errorDetails = err.details || (typeof err.error === 'object' ? err.error : null);

  res.status(statusCode).json({
    success: false,
    message: userSafeMessage,
    error: {
      code: errorCode,
      details: errorDetails
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6️⃣ DATABASE CONNECTION & SERVER STARTUP
// ─────────────────────────────────────────────────────────────────────────────

// Create HTTP server (required for Socket.io)
const server = http.createServer(app);

// Initialize Socket.io
initSocket(server);

const startServer = async () => {
  try {
    // Startup Environment Variable Validation
    const requiredEnvVars = ['JWT_SECRET', 'MONGO_URI'];
    const missingEnvVars = requiredEnvVars.filter(v => !process.env[v] && !(v === 'MONGO_URI' && process.env.MONGODB_URI));
    if (missingEnvVars.length > 0) {
      const errorMsg = `[Startup Error] Missing required environment variable(s): ${missingEnvVars.join(', ')}`;
      logger.error(errorMsg);
      console.error(`❌ ${errorMsg}`);
      process.exit(1);
    }

    await connectDB();

    // Auto-migrate branding defaults
    try {
      const { SystemConfig } = require('./features/system-setting/system-setting-model');
      const existingConfig = await SystemConfig.findOne();
      if (existingConfig) {
        let modified = false;
        if (existingConfig.companyName === 'Default Company' || existingConfig.companyName === 'Raj Electrical Services') {
          existingConfig.companyName = 'Raj Electrical Service';
          modified = true;
        }
        if (existingConfig.customerBranding?.appName === 'Raj Electrical Services Customer' || !existingConfig.customerBranding?.appName) {
          existingConfig.customerBranding = {
            appName: 'Raj Electrical Service',
            shortName: 'Raj Service',
            browserTitle: 'Raj Electrical Service | Book Trusted Electricians Near You',
            description: 'Book certified electricians for home and commercial electrical repairs, installations, and maintenance. Fast, reliable, and affordable electrician service at your doorstep.',
            logo: existingConfig.customerBranding?.logo || '',
            icon: existingConfig.customerBranding?.icon || '',
            splashScreen: existingConfig.customerBranding?.splashScreen || ''
          };
          modified = true;
        }
        if (existingConfig.providerBranding?.appName === 'Raj Electrical Services Provider' || !existingConfig.providerBranding?.appName) {
          existingConfig.providerBranding = {
            appName: 'Raj Provider',
            shortName: 'Raj Partner',
            browserTitle: 'Raj Electrical Partner | Earn as a Certified Electrician',
            description: 'Join Raj Electrical Service as a certified partner. Accept electrical repair and installation bookings and grow your earnings.',
            logo: existingConfig.providerBranding?.logo || '',
            icon: existingConfig.providerBranding?.icon || '',
            splashScreen: existingConfig.providerBranding?.splashScreen || ''
          };
          modified = true;
        }
        if (modified) {
          existingConfig.markModified('customerBranding');
          existingConfig.markModified('providerBranding');
          await existingConfig.save();
          global.logger.info('[SEO Migration] Successfully migrated database branding defaults from Raj Electrical Services to Raj Electrical Service!');
        }
      }
    } catch (migError) {
      global.logger.error('[SEO Migration] Failed to auto-migrate database branding: ' + migError.message, migError);
    }

    // Initialize background tasks
    const { releaseHeldEarnings } = require('./features/payment/payment-controller');
    const { startCronJobs } = require('./shared/cron/cron-scheduler');

    // Start background cron scheduler
    startCronJobs();

    // Run releaseHeldEarnings every hour (if cron enabled on this instance)
    if (process.env.DISABLE_CRON !== 'true' && process.env.DISABLE_CRON !== '1') {
      setInterval(async () => {
        global.logger.info('Running background task: releaseHeldEarnings');
        await releaseHeldEarnings();
      }, 60 * 60 * 1000);

      // Initial run on startup
      releaseHeldEarnings().catch(err => global.logger.error('Initial releaseHeldEarnings failed: ' + err.message, err));
    }

    server.listen(PORT, () => {
      global.logger.info(`Server is running on port ${PORT}`);
    });

    // Graceful shutdown handler
    const gracefulShutdown = (signal) => {
      global.logger.info(`[Server] Received ${signal}. Shutting down gracefully...`);
      server.close(async () => {
        try {
          const mongoose = require('mongoose');
          await mongoose.connection.close(false);
          global.logger.info('[Server] MongoDB connection closed.');
        } catch (err) {
          global.logger.error('[Server] Error closing MongoDB connection: ' + err.message, err);
        }
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10000).unref();
    };
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  } catch (error) {
    global.logger.error("MongoDB connection failed: " + error.message, error);
    process.exit(1);
  }
};

startServer();
