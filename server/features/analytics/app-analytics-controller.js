const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const axios = require('axios');
const AppInstallation = require('./app-installation-model');
const AppSession = require('./app-session-model');
const AppAnalyticsEvent = require('./app-analytics-event-model');
const User = require('../user/user-model');
const Provider = require('../provider/provider-model');
const Notification = require('../notification/notification-model');
const { SystemConfig } = require('../system-setting/system-setting-model');
const cache = require('../../shared/utils/cache');

const ONLINE_THRESHOLD_MS = 120 * 1000; // 120 seconds
const MAX_SESSION_IDLE_SEC = 1800; // Cap single-heartbeat jump at 30 mins
const VALID_TARGETS = ['customer', 'provider', 'web'];
const VALID_PLATFORMS = ['android_apk', 'pwa', 'website'];
const VALID_PERMISSIONS = ['granted', 'denied', 'default', 'unknown'];

let lastAdminEmitAt = 0;
const emitAnalyticsUpdated = (scope = 'overview') => {
  const now = Date.now();
  if (now - lastAdminEmitAt < 3000) return; // Throttle to max once per 3s
  lastAdminEmitAt = now;
  try {
    const { getIO } = require('../../shared/socket/socket-server');
    const io = getIO();
    if (io) {
      io.to('admin_live_room').emit('analytics.updated', {
        scope,
        timestamp: new Date().toISOString(),
      });
    }
  } catch {
    // Socket may not be initialized in unit tests
  }
};

const extractAuthUser = (req) => {
  try {
    const authHeader = req.headers?.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return { userId: null, userRole: null };
    const token = authHeader.slice(7).trim();
    if (!token || token === 'null' || token === 'undefined') return { userId: null, userRole: null };
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!decoded?.id || !mongoose.Types.ObjectId.isValid(decoded.id)) {
      return { userId: null, userRole: null };
    }
    const role = ['customer', 'provider', 'admin'].includes(decoded.role) ? decoded.role : null;
    return { userId: new mongoose.Types.ObjectId(decoded.id), userRole: role };
  } catch {
    return { userId: null, userRole: null };
  }
};

const sanitizeMetadata = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const blockedKeys = /password|token|secret|key|auth|otp|pin|card|cvv|upi|bank|message|email|phone/i;
  const clean = {};
  for (const [k, v] of Object.entries(raw).slice(0, 12)) {
    if (blockedKeys.test(k)) continue;
    if (typeof v === 'string') clean[k] = v.slice(0, 160);
    else if (typeof v === 'number' || typeof v === 'boolean') clean[k] = v;
  }
  return clean;
};

const getDayKey = (date = new Date()) => date.toISOString().slice(0, 10);

const resolveDateRange = (query = {}) => {
  const preset = String(query.preset || '7d').trim().toLowerCase();
  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  let start;
  let end = now;

  if (preset === 'today') {
    start = startOfToday;
  } else if (preset === 'yesterday') {
    start = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
    end = new Date(startOfToday.getTime() - 1);
  } else if (preset === '30d') {
    start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  } else if (preset === '90d') {
    start = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  } else if (preset === 'custom' && query.startDate) {
    const parsedStart = new Date(query.startDate);
    const parsedEnd = query.endDate ? new Date(query.endDate) : now;
    start = Number.isNaN(parsedStart.getTime()) ? new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) : parsedStart;
    end = Number.isNaN(parsedEnd.getTime()) ? now : parsedEnd;
    if (end.getUTCHours() === 0 && end.getUTCMinutes() === 0) {
      end.setUTCHours(23, 59, 59, 999);
    }
  } else {
    start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  }

  const spanMs = Math.max(60 * 1000, end.getTime() - start.getTime());
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - spanMs);

  return { preset, start, end, prevStart, prevEnd, now };
};

const buildScopeFilter = (query = {}) => {
  const filter = {};
  const appTarget = String(query.appTarget || 'all').trim().toLowerCase();
  const platform = String(query.platform || 'all').trim().toLowerCase();
  const version = query.version ? String(query.version).trim() : '';

  if (VALID_TARGETS.includes(appTarget)) filter.appTarget = appTarget;
  if (VALID_PLATFORMS.includes(platform)) filter.platform = platform;
  if (version) {
    const numVer = Number(version);
    if (!Number.isNaN(numVer) && numVer > 0) {
      filter.$or = [{ apkVersionCode: numVer }, { otaBundleVersion: numVer }];
    } else {
      filter.apkVersionName = version;
    }
  }
  return filter;
};

const calcPctChange = (current, previous) => {
  if (typeof previous !== 'number' || previous <= 0) return null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
};

const fetchGithubReleaseDownloadCount = async (apkUrl) => {
  if (!apkUrl || typeof apkUrl !== 'string') return null;
  const match = apkUrl.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\/download\/([^/]+)\/([^/?#]+)/i);
  if (!match) return null;
  const [, owner, repo, tag, assetName] = match;
  const cacheKey = `gh_dl_${owner}_${repo}_${tag}_${assetName}`;
  const cached = cache.get(cacheKey);
  if (cached !== undefined) return cached;

  try {
    const apiUrl = `https://api.github.com/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`;
    const res = await axios.get(apiUrl, { timeout: 2500, headers: { Accept: 'application/vnd.github+json' } });
    const asset = (res.data?.assets || []).find((a) => a.name === decodeURIComponent(assetName));
    const count = asset ? Number(asset.download_count || 0) : null;
    cache.set(cacheKey, count, 300);
    return count;
  } catch {
    cache.set(cacheKey, null, 120);
    return null;
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC / TELEMETRY INGESTION ENDPOINTS
// ─────────────────────────────────────────────────────────────────────────────

exports.registerInstallation = async (req, res) => {
  try {
    const {
      installationId,
      appTarget = 'web',
      platform = 'website',
      osVersion = '',
      apkVersionName = '',
      apkVersionCode = null,
      otaBundleVersion = null,
      notificationPermission = 'unknown',
      pwaInstalled = false,
      fcmTokenStatus = 'unknown',
    } = req.body || {};

    if (!installationId || typeof installationId !== 'string' || installationId.length < 8) {
      return res.status(400).json({ success: false, message: 'Valid installationId is required.' });
    }
    if (!VALID_TARGETS.includes(appTarget)) {
      return res.status(400).json({ success: false, message: 'Invalid appTarget.' });
    }

    const safePlatform = VALID_PLATFORMS.includes(platform) ? platform : 'website';
    const safePermission = VALID_PERMISSIONS.includes(notificationPermission) ? notificationPermission : 'unknown';
    const { userId, userRole } = extractAuthUser(req);
    const now = new Date();
    const todayKey = getDayKey(now);

    const existing = await AppInstallation.findOne({ installationId, appTarget }).lean();
    const updateSet = {
      platform: safePlatform,
      osVersion: String(osVersion || '').slice(0, 64),
      apkVersionName: String(apkVersionName || '').slice(0, 32),
      notificationPermission: safePermission,
      lastSeenAt: now,
      lastHeartbeatAt: now,
      ...(apkVersionCode !== null && !Number.isNaN(Number(apkVersionCode)) ? { apkVersionCode: Number(apkVersionCode) } : {}),
      ...(otaBundleVersion !== null && !Number.isNaN(Number(otaBundleVersion)) ? { otaBundleVersion: Number(otaBundleVersion) } : {}),
      ...(pwaInstalled ? { pwaInstalled: true } : {}),
      ...(['active', 'invalid', 'unknown'].includes(fcmTokenStatus) && fcmTokenStatus !== 'unknown' ? { fcmTokenStatus } : {}),
    };

    if (userId) {
      updateSet.userId = userId;
      updateSet.userRole = userRole;
      updateSet.hasAuthenticatedHistory = true;
      updateSet.lastLoginAt = now;
    }

    const recentDays = Array.isArray(existing?.activeDaysLast7)
      ? existing.activeDaysLast7.filter((d) => {
          const ageDays = (now.getTime() - new Date(d).getTime()) / (24 * 60 * 60 * 1000);
          return !Number.isNaN(ageDays) && ageDays <= 7;
        })
      : [];
    if (!recentDays.includes(todayKey)) recentDays.push(todayKey);
    updateSet.activeDaysLast7 = recentDays;

    const doc = await AppInstallation.findOneAndUpdate(
      { installationId, appTarget },
      {
        $set: updateSet,
        $setOnInsert: {
          installationId,
          appTarget,
          firstSeenAt: now,
        },
      },
      { upsert: true, new: true }
    );

    // Confirm native update if versionCode increased over previous installation record
    if (
      existing &&
      safePlatform === 'android_apk' &&
      apkVersionCode &&
      existing.apkVersionCode &&
      Number(apkVersionCode) > Number(existing.apkVersionCode)
    ) {
      const idempKey = `native_upd_${installationId}_${appTarget}_${apkVersionCode}`;
      await AppAnalyticsEvent.updateOne(
        { idempotencyKey: idempKey },
        {
          $setOnInsert: {
            idempotencyKey: idempKey,
            eventType: 'native_update_confirmed',
            appTarget,
            platform: safePlatform,
            installationId,
            userId: userId || existing.userId || null,
            userRole: userRole || existing.userRole || null,
            versionCode: Number(apkVersionCode),
            metadata: { previousVersionCode: existing.apkVersionCode },
          },
        },
        { upsert: true }
      ).catch(() => {});
    }

    emitAnalyticsUpdated('overview');
    return res.status(200).json({ success: true, data: { isNew: !existing, installationId: doc.installationId } });
  } catch (error) {
    global.logger?.error(`[AppAnalytics.registerInstallation] ${error.message}`);
    return res.status(200).json({ success: false, nonBlocking: true });
  }
};

exports.recordSessionHeartbeat = async (req, res) => {
  try {
    const {
      sessionId,
      installationId,
      appTarget = 'web',
      platform = 'website',
      action = 'heartbeat', // 'start' | 'heartbeat' | 'end'
      screen = '',
    } = req.body || {};

    if (!sessionId || !installationId || !VALID_TARGETS.includes(appTarget)) {
      return res.status(400).json({ success: false, message: 'Invalid session payload.' });
    }

    const safePlatform = VALID_PLATFORMS.includes(platform) ? platform : 'website';
    const { userId, userRole } = extractAuthUser(req);
    const now = new Date();
    const todayKey = getDayKey(now);

    const existing = await AppSession.findOne({ sessionId });
    if (!existing) {
      await AppSession.create({
        sessionId,
        installationId,
        userId,
        userRole,
        appTarget,
        platform: safePlatform,
        startedAt: now,
        lastActiveAt: now,
        endedAt: action === 'end' ? now : null,
        durationSec: 0,
        isActive: action !== 'end',
        screensVisited: screen ? [String(screen).slice(0, 64)] : [],
      });
    } else {
      const deltaSec = Math.max(0, Math.round((now.getTime() - new Date(existing.lastActiveAt).getTime()) / 1000));
      // Exclude excessive background idle gaps from active duration
      if (deltaSec <= MAX_SESSION_IDLE_SEC) {
        existing.durationSec = (existing.durationSec || 0) + deltaSec;
      }
      existing.lastActiveAt = now;
      if (userId && !existing.userId) {
        existing.userId = userId;
        existing.userRole = userRole;
      }
      if (screen && typeof screen === 'string') {
        const cleanScreen = screen.slice(0, 64);
        if (!existing.screensVisited.includes(cleanScreen) && existing.screensVisited.length < 30) {
          existing.screensVisited.push(cleanScreen);
        }
      }
      if (action === 'end') {
        existing.endedAt = now;
        existing.isActive = false;
      }
      await existing.save();
    }

    const instUpdate = {
      lastSeenAt: now,
      lastHeartbeatAt: now,
      ...(userId ? { userId, userRole, hasAuthenticatedHistory: true } : {}),
    };
    await AppInstallation.updateOne(
      { installationId, appTarget },
      {
        $set: instUpdate,
        $addToSet: { activeDaysLast7: todayKey },
      }
    );

    emitAnalyticsUpdated('presence');
    return res.status(200).json({ success: true });
  } catch (error) {
    global.logger?.error(`[AppAnalytics.recordSessionHeartbeat] ${error.message}`);
    return res.status(200).json({ success: false, nonBlocking: true });
  }
};

exports.ingestEvents = async (req, res) => {
  try {
    const rawEvents = Array.isArray(req.body?.events) ? req.body.events.slice(0, 25) : req.body?.eventType ? [req.body] : [];
    if (rawEvents.length === 0) {
      return res.status(400).json({ success: false, message: 'No analytics events provided.' });
    }

    const { userId, userRole } = extractAuthUser(req);
    const docs = [];

    for (const ev of rawEvents) {
      if (!ev || !AppAnalyticsEvent.ALLOWED_EVENT_TYPES.includes(ev.eventType)) continue;
      const appTarget = VALID_TARGETS.includes(ev.appTarget) ? ev.appTarget : 'web';
      const platform = VALID_PLATFORMS.includes(ev.platform) ? ev.platform : 'website';
      docs.push({
        ...(ev.idempotencyKey ? { idempotencyKey: String(ev.idempotencyKey).slice(0, 160) } : {}),
        eventType: ev.eventType,
        appTarget,
        platform,
        installationId: ev.installationId ? String(ev.installationId).slice(0, 128) : null,
        userId,
        userRole,
        releaseId: ev.releaseId ? String(ev.releaseId).slice(0, 128) : null,
        versionCode: ev.versionCode !== undefined && ev.versionCode !== null ? Number(ev.versionCode) : null,
        bundleVersion: ev.bundleVersion !== undefined && ev.bundleVersion !== null ? Number(ev.bundleVersion) : null,
        downloadSource: ev.downloadSource ? String(ev.downloadSource).slice(0, 64) : null,
        category: ev.category ? String(ev.category).slice(0, 64) : null,
        metadata: sanitizeMetadata(ev.metadata),
      });
    }

    if (docs.length > 0) {
      try {
        await AppAnalyticsEvent.insertMany(docs, { ordered: false });
      } catch (insertErr) {
        // Ignore duplicate idempotencyKey (11000) errors cleanly
        if (insertErr.code !== 11000 && !String(insertErr.message).includes('E11000')) {
          throw insertErr;
        }
      }
      emitAnalyticsUpdated('events');
    }

    return res.status(200).json({ success: true, accepted: docs.length });
  } catch (error) {
    global.logger?.error(`[AppAnalytics.ingestEvents] ${error.message}`);
    return res.status(200).json({ success: false, nonBlocking: true });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN ANALYTICS QUERIES
// ─────────────────────────────────────────────────────────────────────────────

exports.getOverview = async (req, res, next) => {
  try {
    const { start, end, prevStart, prevEnd, now } = resolveDateRange(req.query);
    const scope = buildScopeFilter(req.query);
    const onlineCutoff = new Date(now.getTime() - ONLINE_THRESHOLD_MS);
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const sysConfig = await SystemConfig.findOne().lean();
    const latestCustApk = Number(sysConfig?.appReleases?.customer?.latestVersionCode || 1);
    const latestProvApk = Number(sysConfig?.appReleases?.provider?.latestVersionCode || 1);
    const latestCustOta = Number(sysConfig?.otaUpdates?.customer?.latestBundleVersion || 1);
    const latestProvOta = Number(sysConfig?.otaUpdates?.provider?.latestBundleVersion || 1);

    const [
      totalInstallations,
      customerInstallations,
      providerInstallations,
      newInstallsRange,
      newInstallsPrev,
      newInstallsToday,
      newInstallsWeek,
      newInstallsMonth,
      unauthenticatedInstalls,
      uniqueRegisteredUsersAgg,
      currentlyOnlineInstalls,
      permissionGrantedCount,
      apkDownloadRequests,
      apkDownloadPrev,
      dauAgg,
      wauAgg,
      mauAgg,
      sessionStatsAgg,
      sessionStatsPrevAgg,
      inactiveUsersAgg,
      dormantUsersAgg,
      regularUsersAgg,
      returningUsersAgg,
      installTrendAgg,
      dauTrendAgg,
      platformDistAgg,
      custGhDownloads,
      provGhDownloads,
      latestApkAdoptedCount,
      latestOtaAdoptedCount,
    ] = await Promise.all([
      AppInstallation.countDocuments(scope),
      AppInstallation.countDocuments({ ...scope, appTarget: 'customer' }),
      AppInstallation.countDocuments({ ...scope, appTarget: 'provider' }),
      AppInstallation.countDocuments({ ...scope, firstSeenAt: { $gte: start, $lte: end } }),
      AppInstallation.countDocuments({ ...scope, firstSeenAt: { $gte: prevStart, $lte: prevEnd } }),
      AppInstallation.countDocuments({ ...scope, firstSeenAt: { $gte: dayAgo } }),
      AppInstallation.countDocuments({ ...scope, firstSeenAt: { $gte: weekAgo } }),
      AppInstallation.countDocuments({ ...scope, firstSeenAt: { $gte: monthAgo } }),
      AppInstallation.countDocuments({ ...scope, hasAuthenticatedHistory: false }),
      AppInstallation.distinct('userId', { ...scope, userId: { $ne: null } }),
      AppInstallation.countDocuments({ ...scope, lastHeartbeatAt: { $gte: onlineCutoff } }),
      AppInstallation.countDocuments({ ...scope, notificationPermission: 'granted' }),
      AppAnalyticsEvent.countDocuments({
        ...(scope.appTarget ? { appTarget: scope.appTarget } : {}),
        eventType: 'apk_download_request',
        createdAt: { $gte: start, $lte: end },
      }),
      AppAnalyticsEvent.countDocuments({
        ...(scope.appTarget ? { appTarget: scope.appTarget } : {}),
        eventType: 'apk_download_request',
        createdAt: { $gte: prevStart, $lte: prevEnd },
      }),
      AppSession.distinct('userId', { ...scope, userId: { $ne: null }, startedAt: { $gte: dayAgo } }),
      AppSession.distinct('userId', { ...scope, userId: { $ne: null }, startedAt: { $gte: weekAgo } }),
      AppSession.distinct('userId', { ...scope, userId: { $ne: null }, startedAt: { $gte: monthAgo } }),
      AppSession.aggregate([
        { $match: { ...scope, startedAt: { $gte: start, $lte: end } } },
        { $group: { _id: null, totalSessions: { $sum: 1 }, avgDurationSec: { $avg: '$durationSec' } } },
      ]),
      AppSession.aggregate([
        { $match: { ...scope, startedAt: { $gte: prevStart, $lte: prevEnd } } },
        { $group: { _id: null, totalSessions: { $sum: 1 }, avgDurationSec: { $avg: '$durationSec' } } },
      ]),
      AppInstallation.distinct('userId', { ...scope, userId: { $ne: null }, lastSeenAt: { $lt: weekAgo, $gte: monthAgo } }),
      AppInstallation.distinct('userId', { ...scope, userId: { $ne: null }, lastSeenAt: { $lt: monthAgo } }),
      AppSession.aggregate([
        { $match: { ...scope, userId: { $ne: null }, startedAt: { $gte: weekAgo } } },
        { $group: { _id: { userId: '$userId', day: { $dateToString: { format: '%Y-%m-%d', date: '$startedAt' } } } } },
        { $group: { _id: '$_id.userId', days: { $sum: 1 } } },
        { $match: { days: { $gte: 3 } } },
        { $count: 'count' },
      ]),
      AppSession.aggregate([
        { $match: { ...scope, userId: { $ne: null }, startedAt: { $gte: start, $lte: end } } },
        { $group: { _id: '$userId', sessions: { $sum: 1 } } },
        { $match: { sessions: { $gte: 2 } } },
        { $count: 'count' },
      ]),
      AppInstallation.aggregate([
        { $match: { ...scope, firstSeenAt: { $gte: start, $lte: end } } },
        {
          $group: {
            _id: {
              date: { $dateToString: { format: '%Y-%m-%d', date: '$firstSeenAt' } },
              appTarget: '$appTarget',
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { '_id.date': 1 } },
      ]),
      AppSession.aggregate([
        { $match: { ...scope, userId: { $ne: null }, startedAt: { $gte: start, $lte: end } } },
        {
          $group: {
            _id: { date: { $dateToString: { format: '%Y-%m-%d', date: '$startedAt' } } },
            users: { $addToSet: '$userId' },
          },
        },
        { $project: { _id: 0, date: '$_id.date', dau: { $size: '$users' } } },
        { $sort: { date: 1 } },
      ]),
      AppInstallation.aggregate([
        { $match: scope },
        { $group: { _id: '$platform', count: { $sum: 1 } } },
      ]),
      fetchGithubReleaseDownloadCount(sysConfig?.appReleases?.customer?.apkUrl),
      fetchGithubReleaseDownloadCount(sysConfig?.appReleases?.provider?.apkUrl),
      AppInstallation.countDocuments({
        ...scope,
        platform: 'android_apk',
        $or: [
          { appTarget: 'customer', apkVersionCode: { $gte: latestCustApk } },
          { appTarget: 'provider', apkVersionCode: { $gte: latestProvApk } },
        ],
      }),
      AppInstallation.countDocuments({
        ...scope,
        platform: 'android_apk',
        $or: [
          { appTarget: 'customer', otaBundleVersion: { $gte: latestCustOta } },
          { appTarget: 'provider', otaBundleVersion: { $gte: latestProvOta } },
        ],
      }),
    ]);

    const androidInstallCount = await AppInstallation.countDocuments({ ...scope, platform: 'android_apk' });
    const sessCurr = sessionStatsAgg[0] || { totalSessions: 0, avgDurationSec: 0 };
    const sessPrev = sessionStatsPrevAgg[0] || { totalSessions: 0, avgDurationSec: 0 };

    // Build merged installation trend by date
    const trendMap = new Map();
    for (const row of installTrendAgg) {
      const d = row._id.date;
      if (!trendMap.has(d)) trendMap.set(d, { date: d, customer: 0, provider: 0, web: 0, total: 0 });
      const entry = trendMap.get(d);
      entry[row._id.appTarget] = (entry[row._id.appTarget] || 0) + row.count;
      entry.total += row.count;
    }

    const externalDownloadTotal =
      custGhDownloads !== null || provGhDownloads !== null
        ? (custGhDownloads || 0) + (provGhDownloads || 0)
        : null;

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalApkDownloadRequests: apkDownloadRequests,
          apkDownloadRequestsChangePct: calcPctChange(apkDownloadRequests, apkDownloadPrev),
          externalReleaseDownloads: externalDownloadTotal,
          externalReleaseDownloadsBreakdown: { customer: custGhDownloads, provider: provGhDownloads },
          totalInstallations,
          customerInstallations,
          providerInstallations,
          newInstallationsRange: newInstallsRange,
          newInstallationsChangePct: calcPctChange(newInstallsRange, newInstallsPrev),
          newInstallationsToday: newInstallsToday,
          newInstallationsWeek: newInstallsWeek,
          newInstallationsMonth: newInstallsMonth,
          uniqueRegisteredUsers: uniqueRegisteredUsersAgg.length,
          unauthenticatedInstallations: unauthenticatedInstalls,
          currentlyOnlineUsers: currentlyOnlineInstalls,
          dau: dauAgg.length,
          wau: wauAgg.length,
          mau: mauAgg.length,
          regularUsers: regularUsersAgg[0]?.count || 0,
          returningUsers: returningUsersAgg[0]?.count || 0,
          inactiveUsers: inactiveUsersAgg.length,
          dormantUsers: dormantUsersAgg.length,
          avgSessionDurationSec: Math.round(sessCurr.avgDurationSec || 0),
          totalSessions: sessCurr.totalSessions || 0,
          totalSessionsChangePct: calcPctChange(sessCurr.totalSessions || 0, sessPrev.totalSessions || 0),
          latestApkAdoptionPct: androidInstallCount > 0 ? Number(((latestApkAdoptedCount / androidInstallCount) * 100).toFixed(1)) : null,
          latestOtaAdoptionPct: androidInstallCount > 0 ? Number(((latestOtaAdoptedCount / androidInstallCount) * 100).toFixed(1)) : null,
          notificationPermissionEnabledPct: totalInstallations > 0 ? Number(((permissionGrantedCount / totalInstallations) * 100).toFixed(1)) : null,
        },
        charts: {
          installationTrend: Array.from(trendMap.values()),
          dauTrend: dauTrendAgg,
          platformDistribution: platformDistAgg.map((p) => ({ platform: p._id, count: p.count })),
        },
        meta: {
          trackingStartedAt: sysConfig?.createdAt || null,
          dataLimitationNote: 'Installation and session telemetry begins from the release supporting installation tracking. Reinstalling or clearing app data generates a new installation ID.',
        },
      },
    });
  } catch (error) {
    global.logger?.error(`[AppAnalytics.getOverview] ${error.message}`, error);
    next(error);
  }
};

exports.getUsersAndDevices = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 15));
    const search = String(req.query.search || '').trim();
    const activityStatus = String(req.query.activityStatus || 'all').trim().toLowerCase();
    const sortBy = ['lastSeenAt', 'firstSeenAt', 'apkVersionCode', 'otaBundleVersion'].includes(req.query.sortBy)
      ? req.query.sortBy
      : 'lastSeenAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;

    const now = new Date();
    const onlineCutoff = new Date(now.getTime() - ONLINE_THRESHOLD_MS);
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const filter = buildScopeFilter(req.query);
    if (req.query.userRole && ['customer', 'provider', 'admin'].includes(req.query.userRole)) {
      filter.userRole = req.query.userRole;
    }
    if (req.query.startDate || req.query.endDate) {
      const { start, end } = resolveDateRange({ preset: 'custom', startDate: req.query.startDate, endDate: req.query.endDate });
      filter.lastSeenAt = { $gte: start, $lte: end };
    }

    if (activityStatus === 'online') filter.lastHeartbeatAt = { $gte: onlineCutoff };
    else if (activityStatus === 'active') filter.lastSeenAt = { $gte: weekAgo };
    else if (activityStatus === 'inactive') filter.lastSeenAt = { $lt: weekAgo, $gte: monthAgo };
    else if (activityStatus === 'dormant') filter.lastSeenAt = { $lt: monthAgo };
    else if (activityStatus === 'never_logged_in') filter.hasAuthenticatedHistory = false;

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const [matchingCustomers, matchingProviders] = await Promise.all([
        User.find({ $or: [{ name: regex }, { email: regex }] }).select('_id').limit(50).lean(),
        Provider.find({ $or: [{ name: regex }, { email: regex }] }).select('_id').limit(50).lean(),
      ]);
      const matchedIds = [...matchingCustomers, ...matchingProviders].map((d) => d._id);
      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [
          { installationId: regex },
          { apkVersionName: regex },
          ...(matchedIds.length > 0 ? [{ userId: { $in: matchedIds } }] : []),
        ],
      });
    }

    const [total, items, sysConfig] = await Promise.all([
      AppInstallation.countDocuments(filter),
      AppInstallation.find(filter)
        .sort({ [sortBy]: sortOrder })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      SystemConfig.findOne().lean(),
    ]);

    const userIds = items.map((i) => i.userId).filter(Boolean);
    const [customers, providers, deviceCountsAgg] = await Promise.all([
      userIds.length > 0 ? User.find({ _id: { $in: userIds } }).select('name').lean() : [],
      userIds.length > 0 ? Provider.find({ _id: { $in: userIds } }).select('name').lean() : [],
      userIds.length > 0
        ? AppInstallation.aggregate([{ $match: { userId: { $in: userIds } } }, { $group: { _id: '$userId', count: { $sum: 1 } } }])
        : [],
    ]);

    const nameMap = new Map();
    customers.forEach((c) => nameMap.set(c._id.toString(), c.name));
    providers.forEach((p) => nameMap.set(p._id.toString(), p.name));
    const countMap = new Map(deviceCountsAgg.map((d) => [d._id.toString(), d.count]));

    const latestCustApk = Number(sysConfig?.appReleases?.customer?.latestVersionCode || 1);
    const latestProvApk = Number(sysConfig?.appReleases?.provider?.latestVersionCode || 1);

    const rows = items.map((item) => {
      const isOnline = item.lastHeartbeatAt && new Date(item.lastHeartbeatAt) >= onlineCutoff;
      let status = 'never_logged_in';
      if (isOnline) status = 'online';
      else if (item.hasAuthenticatedHistory) {
        const lastMs = new Date(item.lastSeenAt).getTime();
        if (lastMs >= weekAgo.getTime()) {
          status = (item.activeDaysLast7?.length || 0) >= 3 ? 'regular' : 'active';
        } else if (lastMs >= monthAgo.getTime()) {
          status = 'inactive';
        } else {
          status = 'dormant';
        }
      }

      const targetLatestApk = item.appTarget === 'provider' ? latestProvApk : latestCustApk;
      let updateStatus = 'unknown';
      if (item.platform === 'android_apk' && item.apkVersionCode) {
        updateStatus = item.apkVersionCode >= targetLatestApk ? 'up_to_date' : 'update_available';
      }

      return {
        _id: item._id,
        installationId: item.installationId,
        userId: item.userId ? item.userId.toString() : null,
        userName: item.userId ? nameMap.get(item.userId.toString()) || 'Registered User' : 'Anonymous',
        userRole: item.userRole || 'anonymous',
        appTarget: item.appTarget,
        platform: item.platform,
        firstSeenAt: item.firstSeenAt,
        lastLoginAt: item.lastLoginAt,
        lastSeenAt: item.lastSeenAt,
        activityStatus: status,
        isOnline: Boolean(isOnline),
        apkVersionName: item.apkVersionName || '—',
        apkVersionCode: item.apkVersionCode || null,
        otaBundleVersion: item.otaBundleVersion || null,
        osVersion: item.osVersion || '—',
        notificationPermission: item.notificationPermission || 'unknown',
        fcmTokenStatus: item.fcmTokenStatus || 'unknown',
        updateStatus,
        associatedInstallations: item.userId ? countMap.get(item.userId.toString()) || 1 : 1,
      };
    });

    res.status(200).json({
      success: true,
      data: {
        rows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (error) {
    global.logger?.error(`[AppAnalytics.getUsersAndDevices] ${error.message}`, error);
    next(error);
  }
};

exports.getEngagement = async (req, res, next) => {
  try {
    const { start, end, now } = resolveDateRange(req.query);
    const scope = buildScopeFilter(req.query);
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [sessionSummary, dauList, mauList, newUsersCount, returningUsersAgg, screenStats] = await Promise.all([
      AppSession.aggregate([
        { $match: { ...scope, startedAt: { $gte: start, $lte: end } } },
        {
          $group: {
            _id: null,
            totalSessions: { $sum: 1 },
            avgDurationSec: { $avg: '$durationSec' },
            uniqueUsers: { $addToSet: '$userId' },
          },
        },
      ]),
      AppSession.distinct('userId', { ...scope, userId: { $ne: null }, startedAt: { $gte: dayAgo } }),
      AppSession.distinct('userId', { ...scope, userId: { $ne: null }, startedAt: { $gte: monthAgo } }),
      AppInstallation.countDocuments({ ...scope, firstSeenAt: { $gte: start, $lte: end } }),
      AppSession.aggregate([
        { $match: { ...scope, userId: { $ne: null }, startedAt: { $gte: start, $lte: end } } },
        { $group: { _id: '$userId', count: { $sum: 1 } } },
        { $match: { count: { $gte: 2 } } },
        { $count: 'count' },
      ]),
      AppSession.aggregate([
        { $match: { ...scope, startedAt: { $gte: start, $lte: end } } },
        { $unwind: '$screensVisited' },
        { $group: { _id: '$screensVisited', visits: { $sum: 1 } } },
        { $sort: { visits: -1 } },
        { $limit: 10 },
      ]),
    ]);

    const calcCohortRetention = async (days) => {
      const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
      const eligible = await AppInstallation.find({
        ...scope,
        hasAuthenticatedHistory: true,
        firstSeenAt: { $lte: cutoff },
      })
        .select('firstSeenAt lastSeenAt')
        .lean();

      if (eligible.length === 0) {
        return { days, rate: null, retained: 0, eligible: 0, insufficientData: true };
      }
      const retained = eligible.filter(
        (u) => new Date(u.lastSeenAt).getTime() - new Date(u.firstSeenAt).getTime() >= days * 24 * 60 * 60 * 1000
      ).length;
      return {
        days,
        rate: Number(((retained / eligible.length) * 100).toFixed(1)),
        retained,
        eligible: eligible.length,
        insufficientData: false,
      };
    };

    const [d1, d7, d30] = await Promise.all([calcCohortRetention(1), calcCohortRetention(7), calcCohortRetention(30)]);
    const s = sessionSummary[0] || { totalSessions: 0, avgDurationSec: 0, uniqueUsers: [] };
    const uniqueActiveCount = (s.uniqueUsers || []).filter(Boolean).length;

    res.status(200).json({
      success: true,
      data: {
        totalSessions: s.totalSessions || 0,
        uniqueActiveUsers: uniqueActiveCount,
        avgSessionDurationSec: Math.round(s.avgDurationSec || 0),
        avgSessionsPerActiveUser: uniqueActiveCount > 0 ? Number((s.totalSessions / uniqueActiveCount).toFixed(2)) : 0,
        newInstallations: newUsersCount,
        returningUsers: returningUsersAgg[0]?.count || 0,
        dauMauRatio: mauList.length > 0 ? Number(((dauList.length / mauList.length) * 100).toFixed(1)) : null,
        retention: { d1, d7, d30 },
        topScreens: screenStats.map((r) => ({ screen: r._id, visits: r.visits })),
      },
    });
  } catch (error) {
    global.logger?.error(`[AppAnalytics.getEngagement] ${error.message}`, error);
    next(error);
  }
};

exports.getUpdates = async (req, res, next) => {
  try {
    const { start, end } = resolveDateRange(req.query);
    const targetParam = String(req.query.appTarget || 'all').trim().toLowerCase();
    const targetFilter = ['customer', 'provider'].includes(targetParam) ? { appTarget: targetParam } : { appTarget: { $in: ['customer', 'provider'] } };

    const sysConfig = await SystemConfig.findOne().lean();
    const custLatestApk = Number(sysConfig?.appReleases?.customer?.latestVersionCode || 1);
    const provLatestApk = Number(sysConfig?.appReleases?.provider?.latestVersionCode || 1);
    const custLatestOta = Number(sysConfig?.otaUpdates?.customer?.latestBundleVersion || 1);
    const provLatestOta = Number(sysConfig?.otaUpdates?.provider?.latestBundleVersion || 1);

    const [apkDist, otaDist, funnelAgg, totalAndroid] = await Promise.all([
      AppInstallation.aggregate([
        { $match: { ...targetFilter, platform: 'android_apk' } },
        { $group: { _id: { target: '$appTarget', versionCode: '$apkVersionCode', versionName: '$apkVersionName' }, count: { $sum: 1 } } },
        { $sort: { '_id.versionCode': -1 } },
      ]),
      AppInstallation.aggregate([
        { $match: { ...targetFilter, platform: 'android_apk' } },
        { $group: { _id: { target: '$appTarget', bundleVersion: '$otaBundleVersion' }, count: { $sum: 1 } } },
        { $sort: { '_id.bundleVersion': -1 } },
      ]),
      AppAnalyticsEvent.aggregate([
        {
          $match: {
            ...targetFilter,
            createdAt: { $gte: start, $lte: end },
            eventType: {
              $in: [
                'update_detected',
                'update_banner_displayed',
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
              ],
            },
          },
        },
        { $group: { _id: '$eventType', count: { $sum: 1 } } },
      ]),
      AppInstallation.countDocuments({ ...targetFilter, platform: 'android_apk' }),
    ]);

    const funnelMap = Object.fromEntries(funnelAgg.map((f) => [f._id, f.count]));

    let latestApkUsers = 0;
    let olderApkUsers = 0;
    for (const row of apkDist) {
      const latest = row._id.target === 'provider' ? provLatestApk : custLatestApk;
      if (Number(row._id.versionCode || 0) >= latest) latestApkUsers += row.count;
      else olderApkUsers += row.count;
    }

    res.status(200).json({
      success: true,
      data: {
        releases: {
          customer: {
            latestApkVersionCode: custLatestApk,
            latestApkVersionName: sysConfig?.appReleases?.customer?.latestVersionName || '1.0.0',
            latestOtaVersion: custLatestOta,
          },
          provider: {
            latestApkVersionCode: provLatestApk,
            latestApkVersionName: sysConfig?.appReleases?.provider?.latestVersionName || '1.0.0',
            latestOtaVersion: provLatestOta,
          },
        },
        summary: {
          eligibleInstallations: totalAndroid,
          latestApkUsers,
          olderApkUsers,
          apkAdoptionPct: totalAndroid > 0 ? Number(((latestApkUsers / totalAndroid) * 100).toFixed(1)) : null,
        },
        funnel: funnelMap,
        apkDistribution: apkDist.map((d) => ({
          target: d._id.target,
          versionCode: d._id.versionCode || 0,
          versionName: d._id.versionName || 'Unknown',
          count: d.count,
        })),
        otaDistribution: otaDist.map((d) => ({
          target: d._id.target,
          bundleVersion: d._id.bundleVersion || 1,
          count: d.count,
        })),
      },
    });
  } catch (error) {
    global.logger?.error(`[AppAnalytics.getUpdates] ${error.message}`, error);
    next(error);
  }
};

exports.getNotificationsAndHealth = async (req, res, next) => {
  try {
    const { start, end } = resolveDateRange(req.query);
    const scope = buildScopeFilter(req.query);

    const notifRoleFilter = {};
    if (scope.appTarget === 'customer') notifRoleFilter.role = 'customer';
    else if (scope.appTarget === 'provider') notifRoleFilter.role = 'provider';

    const [notifAgg, notifCategoryAgg, healthEventsAgg, recentErrors] = await Promise.all([
      Notification.aggregate([
        { $match: { ...notifRoleFilter, createdAt: { $gte: start, $lte: end } } },
        {
          $group: {
            _id: null,
            totalCreated: { $sum: 1 },
            fcmAccepted: { $sum: { $ifNull: ['$successCount', 0] } },
            fcmRejected: { $sum: { $ifNull: ['$failureCount', 0] } },
            confirmedDelivered: { $sum: { $cond: [{ $ne: ['$delivered_at', null] }, 1, 0] } },
            openedCount: { $sum: { $cond: [{ $ne: ['$clicked_at', null] }, 1, 0] } },
            readCount: { $sum: { $cond: [{ $eq: ['$isRead', true] }, 1, 0] } },
          },
        },
      ]),
      Notification.aggregate([
        { $match: { ...notifRoleFilter, createdAt: { $gte: start, $lte: end } } },
        {
          $group: {
            _id: '$type',
            total: { $sum: 1 },
            read: { $sum: { $cond: [{ $eq: ['$isRead', true] }, 1, 0] } },
            opened: { $sum: { $cond: [{ $ne: ['$clicked_at', null] }, 1, 0] } },
          },
        },
        { $sort: { total: -1 } },
      ]),
      AppAnalyticsEvent.aggregate([
        {
          $match: {
            ...(scope.appTarget ? { appTarget: scope.appTarget } : {}),
            createdAt: { $gte: start, $lte: end },
            eventType: {
              $in: [
                'app_error',
                'api_failure',
                'auth_failure',
                'fcm_registration_failure',
                'startup_failure',
                'update_download_failed',
                'ota_activation_failed',
                'ota_rollback_completed',
              ],
            },
          },
        },
        { $group: { _id: '$eventType', count: { $sum: 1 } } },
      ]),
      AppAnalyticsEvent.find({
        ...(scope.appTarget ? { appTarget: scope.appTarget } : {}),
        createdAt: { $gte: start, $lte: end },
        eventType: { $in: ['app_error', 'api_failure', 'ota_activation_failed', 'ota_rollback_completed', 'startup_failure'] },
      })
        .sort({ createdAt: -1 })
        .limit(20)
        .select('eventType appTarget platform versionCode bundleVersion metadata createdAt')
        .lean(),
    ]);

    const n = notifAgg[0] || {
      totalCreated: 0,
      fcmAccepted: 0,
      fcmRejected: 0,
      confirmedDelivered: 0,
      openedCount: 0,
      readCount: 0,
    };

    const healthMap = Object.fromEntries(healthEventsAgg.map((h) => [h._id, h.count]));

    res.status(200).json({
      success: true,
      data: {
        notifications: {
          ...n,
          unknownDeliveryCount: Math.max(0, n.totalCreated - n.confirmedDelivered),
          byCategory: notifCategoryAgg.map((c) => ({
            category: c._id || 'system',
            total: c.total,
            read: c.read,
            opened: c.opened,
          })),
        },
        health: {
          counts: healthMap,
          recentErrors,
        },
      },
    });
  } catch (error) {
    global.logger?.error(`[AppAnalytics.getNotificationsAndHealth] ${error.message}`, error);
    next(error);
  }
};

exports.exportCsv = async (req, res, next) => {
  try {
    const filter = buildScopeFilter(req.query);
    const items = await AppInstallation.find(filter).sort({ lastSeenAt: -1 }).limit(1000).lean();

    const headers = [
      'Installation ID',
      'App Target',
      'Platform',
      'User Role',
      'APK Version',
      'APK Code',
      'OTA Version',
      'OS Version',
      'Notification Permission',
      'First Seen',
      'Last Seen',
    ];
    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.join(',')];

    for (const item of items) {
      lines.push(
        [
          item.installationId,
          item.appTarget,
          item.platform,
          item.userRole || 'anonymous',
          item.apkVersionName || '',
          item.apkVersionCode || '',
          item.otaBundleVersion || '',
          item.osVersion || '',
          item.notificationPermission || 'unknown',
          item.firstSeenAt ? new Date(item.firstSeenAt).toISOString() : '',
          item.lastSeenAt ? new Date(item.lastSeenAt).toISOString() : '',
        ]
          .map(escapeCsv)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="app-analytics-devices-${getDayKey()}.csv"`);
    res.status(200).send(lines.join('\n'));
  } catch (error) {
    global.logger?.error(`[AppAnalytics.exportCsv] ${error.message}`, error);
    next(error);
  }
};
