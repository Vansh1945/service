const crypto = require('crypto');
const mongoose = require('mongoose');
const { SystemConfig } = require('./system-setting-model');
const { MAINTENANCE_TARGETS, recordConfigAudit } = require('./remote-config-service');
const { emitConfigUpdated } = require('../../shared/socket/realtime-events');

const TARGET_LABELS = {
  web: 'Website & PWA',
  customerWeb: 'Customer Web Panel',
  providerWeb: 'Provider Web Panel',
  customer: 'Customer Android App',
  provider: 'Provider Android App',
};

const formatIst = (dt) => {
  if (!dt) return 'To be announced';
  try {
    return new Date(dt).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }) + ' IST';
  } catch {
    return new Date(dt).toISOString();
  }
};

const validateScheduleInput = ({ targets, mode, scheduledStart, expectedEnd, message }, existingSchedules = [], excludeId = null) => {
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new Error('Select at least one application target.');
  }
  const cleanTargets = [...new Set(targets.filter((t) => MAINTENANCE_TARGETS.includes(t)))];
  if (cleanTargets.length === 0) {
    throw new Error('No valid maintenance targets provided.');
  }

  const now = new Date();
  const startDate = mode === 'immediate' ? now : new Date(scheduledStart);
  if (Number.isNaN(startDate.getTime())) {
    throw new Error('Valid maintenance start date and time are required.');
  }

  let endDate = null;
  if (expectedEnd) {
    endDate = new Date(expectedEnd);
    if (Number.isNaN(endDate.getTime())) {
      throw new Error('Invalid expected end date/time.');
    }
    if (endDate.getTime() <= startDate.getTime()) {
      throw new Error('Expected end time must be after the start time.');
    }
  } else if (mode === 'scheduled') {
    throw new Error('Expected end date and time are required for scheduled maintenance.');
  }

  // Prevent conflicting active/scheduled windows on overlapping targets
  for (const existing of existingSchedules) {
    if (existing.scheduleId === excludeId) continue;
    if (!['scheduled', 'active'].includes(existing.status)) continue;
    const overlapTargets = (existing.targets || []).filter((t) => cleanTargets.includes(t));
    if (overlapTargets.length === 0) continue;

    const exStart = new Date(existing.scheduledStart).getTime();
    const exEnd = existing.expectedEnd ? new Date(existing.expectedEnd).getTime() : Infinity;
    const newStart = startDate.getTime();
    const newEnd = endDate ? endDate.getTime() : Infinity;

    if (newStart < exEnd && newEnd > exStart) {
      throw new Error(
        `Conflicting ${existing.status} maintenance already exists for: ${overlapTargets.map((t) => TARGET_LABELS[t] || t).join(', ')}.`
      );
    }
  }

  return {
    targets: cleanTargets,
    mode: mode === 'immediate' ? 'immediate' : 'scheduled',
    startDate,
    endDate,
    message: (message || 'We are performing scheduled maintenance to improve your experience.').trim(),
  };
};

const syncMaintenanceTargetsFromSchedules = (config) => {
  if (!config.maintenanceMode) config.maintenanceMode = {};
  const activeSchedules = (config.maintenanceSchedules || []).filter((s) => s.status === 'active');

  for (const target of MAINTENANCE_TARGETS) {
    const matching = activeSchedules.find((s) => (s.targets || []).includes(target));
    if (!config.maintenanceMode[target]) config.maintenanceMode[target] = {};
    if (matching) {
      config.maintenanceMode[target].enabled = true;
      config.maintenanceMode[target].message = matching.message;
      config.maintenanceMode[target].scheduledStart = matching.actualStart || matching.scheduledStart;
      config.maintenanceMode[target].expectedEnd = matching.expectedEnd || null;
      config.maintenanceMode[target].autoExpire = true;
    } else {
      config.maintenanceMode[target].enabled = false;
    }
  }
  config.markModified('maintenanceMode');
};

const buildNotificationCopy = (schedule, eventType, config) => {
  const companyName = config?.companyName || 'Raj Electrical Services';
  const targetNames = (schedule.targets || []).map((t) => TARGET_LABELS[t] || t).join(', ');
  const startStr = formatIst(schedule.scheduledStart);
  const endStr = formatIst(schedule.expectedEnd);
  const supportPhone = config?.maintenanceMode?.supportContact?.phone || config?.supportPhone || config?.phone || '';
  const supportSuffix = supportPhone ? ` Support: ${supportPhone}` : '';

  switch (eventType) {
    case 'published':
      return {
        title: `${companyName}: Scheduled Maintenance Notice`,
        body: `Maintenance for ${targetNames} is scheduled from ${startStr} to ${endStr}. ${schedule.message}${supportSuffix}`,
      };
    case 'reminder1h':
      return {
        title: `${companyName}: Maintenance Starts in 1 Hour`,
        body: `${targetNames} will undergo maintenance starting at ${startStr} (expected back ${endStr}).${supportSuffix}`,
      };
    case 'started':
      return {
        title: `${companyName}: Maintenance In Progress`,
        body: `${targetNames} is now under maintenance until ${endStr}. ${schedule.message}${supportSuffix}`,
      };
    case 'updated':
      return {
        title: `${companyName}: Maintenance Schedule Updated`,
        body: `Updated maintenance window for ${targetNames}: ${startStr} to ${endStr}.${supportSuffix}`,
      };
    case 'cancelled':
      return {
        title: `${companyName}: Maintenance Cancelled`,
        body: `The scheduled maintenance for ${targetNames} (${startStr}) has been cancelled. All services remain operational.`,
      };
    case 'restored':
      return {
        title: `${companyName}: Services Restored`,
        body: `Maintenance is complete and ${targetNames} is back online. Thank you for your patience!`,
      };
    default:
      return {
        title: `${companyName}: Service Update`,
        body: schedule.message,
      };
  }
};

/**
 * Dispatch deduplicated push & in-app notifications ONLY to users affected by schedule.targets.
 */
const dispatchMaintenanceNotifications = async (schedule, eventType, config) => {
  if (!schedule?.sendNotifications) {
    return { sentCount: 0, failedCount: 0, skipped: true };
  }

  let sentCount = 0;
  let failedCount = 0;

  try {
    const { sendPushNotification } = require('../notification/notification-service');
    const Notification = mongoose.model('Notification');
    const User = mongoose.model('User');
    const Provider = mongoose.model('Provider');

    const targets = schedule.targets || [];
    const includeCustomers = targets.some((t) => ['web', 'customerWeb', 'customer'].includes(t));
    const includeProviders = targets.some((t) => ['web', 'providerWeb', 'provider'].includes(t));

    const { title, body } = buildNotificationCopy(schedule, eventType, config);
    const seenTokens = new Set();
    const recipients = [];

    if (includeCustomers) {
      const users = await User.find({ isDeleted: { $ne: true }, fcmTokens: { $exists: true, $ne: [] } })
        .select('_id fcmTokens notificationPreferences')
        .lean();
      for (const u of users) {
        if (u.notificationPreferences?.push === false) continue;
        const tokens = (u.fcmTokens || [])
          .map((t) => (typeof t === 'string' ? t : t?.token))
          .filter((tok) => tok && !seenTokens.has(tok));
        tokens.forEach((tok) => seenTokens.add(tok));
        if (tokens.length > 0) {
          recipients.push({ userId: u._id, role: 'customer', tokens });
        }
      }
    }

    if (includeProviders) {
      const providers = await Provider.find({ isDeleted: { $ne: true }, fcmTokens: { $exists: true, $ne: [] } })
        .select('_id fcmTokens notificationPreferences')
        .lean();
      for (const p of providers) {
        if (p.notificationPreferences?.push === false) continue;
        const tokens = (p.fcmTokens || [])
          .map((t) => (typeof t === 'string' ? t : t?.token))
          .filter((tok) => tok && !seenTokens.has(tok));
        tokens.forEach((tok) => seenTokens.add(tok));
        if (tokens.length > 0) {
          recipients.push({ userId: p._id, role: 'provider', tokens });
        }
      }
    }

    for (const r of recipients) {
      try {
        await sendPushNotification(r.tokens, title, body, {
          type: 'maintenance_update',
          eventType,
          scheduleId: schedule.scheduleId,
        });
        await Notification.create({
          recipient: r.userId,
          recipientModel: r.role === 'provider' ? 'Provider' : 'User',
          title,
          message: body,
          type: 'system',
          status: 'sent',
          sentAt: new Date(),
        }).catch(() => {});
        sentCount += 1;
      } catch {
        failedCount += 1;
      }
    }
  } catch (err) {
    global.logger?.warn?.(`[MaintenanceService] Notification dispatch error (${eventType}): ${err.message}`);
  }

  schedule.notificationSummary = {
    sentCount: (schedule.notificationSummary?.sentCount || 0) + sentCount,
    failedCount: (schedule.notificationSummary?.failedCount || 0) + failedCount,
    lastEvent: eventType,
    lastDispatchedAt: new Date(),
  };
  return { sentCount, failedCount };
};

/**
 * Reconcile scheduled -> active, 1h reminders, and active -> completed transitions.
 * Idempotent & safe across restarts and multiple backend instances.
 */
const reconcileMaintenanceLifecycle = async (triggerSource = 'cron') => {
  if (mongoose.connection.readyState !== 1) return { changed: false, reason: 'db-not-ready' };

  const config = await SystemConfig.findOne();
  if (!config || !Array.isArray(config.maintenanceSchedules) || config.maintenanceSchedules.length === 0) {
    return { changed: false };
  }

  const now = new Date();
  const nowMs = now.getTime();
  let changed = false;

  for (const schedule of config.maintenanceSchedules) {
    const startMs = new Date(schedule.scheduledStart).getTime();
    const endMs = schedule.expectedEnd ? new Date(schedule.expectedEnd).getTime() : null;

    // 1. 1-hour advance reminder (only for scheduled maintenance starting within 60 minutes)
    if (
      schedule.status === 'scheduled' &&
      schedule.sendNotifications &&
      !schedule.notificationsSent?.reminder1h &&
      startMs > nowMs &&
      startMs - nowMs <= 60 * 60 * 1000
    ) {
      schedule.notificationsSent = { ...(schedule.notificationsSent || {}), reminder1h: true };
      await dispatchMaintenanceNotifications(schedule, 'reminder1h', config);
      changed = true;
    }

    // 2. Scheduled -> Active
    if (schedule.status === 'scheduled' && startMs <= nowMs && (!endMs || endMs > nowMs)) {
      schedule.status = 'active';
      schedule.actualStart = now;
      schedule.updatedAt = now;
      changed = true;

      if (schedule.sendNotifications && !schedule.notificationsSent?.started) {
        schedule.notificationsSent = { ...(schedule.notificationsSent || {}), started: true };
        await dispatchMaintenanceNotifications(schedule, 'started', config);
      }
      recordConfigAudit(config, {
        changedSetting: 'maintenanceSchedules.activate',
        description: `Automatically activated maintenance (${triggerSource}) for ${(schedule.targets || []).join(', ')}`,
        previousValue: { status: 'scheduled' },
        newValue: { status: 'active', scheduleId: schedule.scheduleId },
        target: 'all',
        admin: { email: 'system-scheduler', name: 'Maintenance Scheduler' },
      });
    }

    // 3. Overdue scheduled (missed window completely while server was offline) -> Completed
    if (schedule.status === 'scheduled' && endMs && endMs <= nowMs) {
      schedule.status = 'completed';
      schedule.actualStart = schedule.scheduledStart;
      schedule.actualEnd = now;
      schedule.updatedAt = now;
      changed = true;
    }

    // 4. Active -> Completed (when expectedEnd arrives and DB is healthy)
    if (schedule.status === 'active' && endMs && endMs <= nowMs) {
      const dbHealthy = mongoose.connection.readyState === 1;
      if (dbHealthy) {
        schedule.status = 'completed';
        schedule.actualEnd = now;
        schedule.updatedAt = now;
        changed = true;

        if (schedule.sendNotifications && !schedule.notificationsSent?.restored) {
          schedule.notificationsSent = { ...(schedule.notificationsSent || {}), restored: true };
          await dispatchMaintenanceNotifications(schedule, 'restored', config);
        }
        recordConfigAudit(config, {
          changedSetting: 'maintenanceSchedules.complete',
          description: `Automatically completed maintenance & verified service health (${triggerSource})`,
          previousValue: { status: 'active' },
          newValue: { status: 'completed', scheduleId: schedule.scheduleId },
          target: 'all',
          admin: { email: 'system-scheduler', name: 'Maintenance Scheduler' },
        });
      }
    }
  }

  if (changed) {
    syncMaintenanceTargetsFromSchedules(config);
    config.remoteConfigVersion = (config.remoteConfigVersion || 1) + 1;
    config.markModified('maintenanceSchedules');
    await config.save();

    const { clearSystemConfigCache } = require('./system-setting-controller');
    clearSystemConfigCache();

    emitConfigUpdated({
      eventType: 'config.updated',
      target: 'all',
      scope: 'maintenance',
      configVersion: config.remoteConfigVersion,
      data: { maintenanceMode: config.maintenanceMode, maintenanceSchedules: config.maintenanceSchedules },
    });
  }

  return { changed };
};

const createScheduleEntry = async (payload, admin) => {
  let config = await SystemConfig.findOne();
  if (!config) config = new SystemConfig({ companyName: 'Raj Electrical Services' });
  if (!Array.isArray(config.maintenanceSchedules)) config.maintenanceSchedules = [];

  const valid = validateScheduleInput(payload, config.maintenanceSchedules);
  const now = new Date();
  const isImmediate = valid.mode === 'immediate';

  const entry = {
    scheduleId: `maint_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    targets: valid.targets,
    mode: valid.mode,
    status: isImmediate ? 'active' : 'scheduled',
    message: valid.message,
    scheduledStart: valid.startDate,
    expectedEnd: valid.endDate,
    actualStart: isImmediate ? now : null,
    actualEnd: null,
    sendNotifications: payload.sendNotifications !== false,
    notificationsSent: {
      published: !isImmediate,
      reminder1h: false,
      started: isImmediate,
      updated: false,
      cancelled: false,
      restored: false,
    },
    notificationSummary: { sentCount: 0, failedCount: 0, lastEvent: '', lastDispatchedAt: null },
    createdBy: admin?.email || 'Admin',
    updatedBy: admin?.email || 'Admin',
    createdAt: now,
    updatedAt: now,
  };

  config.maintenanceSchedules.unshift(entry);
  syncMaintenanceTargetsFromSchedules(config);

  if (entry.sendNotifications) {
    await dispatchMaintenanceNotifications(entry, isImmediate ? 'started' : 'published', config);
  }

  recordConfigAudit(config, {
    changedSetting: `maintenanceSchedules.${isImmediate ? 'immediate' : 'scheduled'}`,
    description: `${isImmediate ? 'Started immediate' : 'Scheduled'} maintenance for ${valid.targets.map((t) => TARGET_LABELS[t] || t).join(', ')}`,
    previousValue: null,
    newValue: { scheduleId: entry.scheduleId, targets: entry.targets, scheduledStart: entry.scheduledStart, expectedEnd: entry.expectedEnd, message: entry.message },
    target: valid.targets.length === 1 ? valid.targets[0] : 'all',
    admin,
  });

  config.remoteConfigVersion = (config.remoteConfigVersion || 1) + 1;
  config.markModified('maintenanceSchedules');
  await config.save();

  const { clearSystemConfigCache } = require('./system-setting-controller');
  clearSystemConfigCache();
  emitConfigUpdated({
    eventType: 'config.updated',
    target: 'all',
    scope: 'maintenance',
    configVersion: config.remoteConfigVersion,
  });

  return entry;
};

const updateScheduleEntry = async (scheduleId, payload, admin) => {
  const config = await SystemConfig.findOne();
  if (!config) throw new Error('System configuration not found.');
  const entry = (config.maintenanceSchedules || []).find((s) => s.scheduleId === scheduleId);
  if (!entry) throw new Error('Maintenance schedule not found.');
  if (!['scheduled', 'active'].includes(entry.status)) {
    throw new Error(`Cannot edit a ${entry.status} maintenance schedule.`);
  }

  const valid = validateScheduleInput(
    {
      targets: payload.targets || entry.targets,
      mode: entry.status === 'active' ? 'immediate' : 'scheduled',
      scheduledStart: entry.status === 'active' ? entry.scheduledStart : (payload.scheduledStart || entry.scheduledStart),
      expectedEnd: payload.expectedEnd !== undefined ? payload.expectedEnd : entry.expectedEnd,
      message: payload.message !== undefined ? payload.message : entry.message,
    },
    config.maintenanceSchedules,
    scheduleId
  );

  const prev = { scheduledStart: entry.scheduledStart, expectedEnd: entry.expectedEnd, message: entry.message };
  entry.targets = valid.targets;
  if (entry.status === 'scheduled') entry.scheduledStart = valid.startDate;
  entry.expectedEnd = valid.endDate;
  entry.message = valid.message;
  entry.updatedBy = admin?.email || 'Admin';
  entry.updatedAt = new Date();

  syncMaintenanceTargetsFromSchedules(config);
  if (entry.sendNotifications) {
    entry.notificationsSent.updated = true;
    await dispatchMaintenanceNotifications(entry, 'updated', config);
  }

  recordConfigAudit(config, {
    changedSetting: 'maintenanceSchedules.update',
    description: `${entry.status === 'active' ? 'Extended/updated active' : 'Rescheduled'} maintenance for ${entry.targets.join(', ')}`,
    previousValue: prev,
    newValue: { scheduledStart: entry.scheduledStart, expectedEnd: entry.expectedEnd, message: entry.message },
    target: 'all',
    admin,
  });

  config.remoteConfigVersion = (config.remoteConfigVersion || 1) + 1;
  config.markModified('maintenanceSchedules');
  await config.save();

  const { clearSystemConfigCache } = require('./system-setting-controller');
  clearSystemConfigCache();
  emitConfigUpdated({ eventType: 'config.updated', target: 'all', scope: 'maintenance', configVersion: config.remoteConfigVersion });
  return entry;
};

const transitionScheduleStatus = async (scheduleId, nextStatus, admin) => {
  const config = await SystemConfig.findOne();
  if (!config) throw new Error('System configuration not found.');
  const entry = (config.maintenanceSchedules || []).find((s) => s.scheduleId === scheduleId);
  if (!entry) throw new Error('Maintenance schedule not found.');

  const now = new Date();
  if (nextStatus === 'cancelled') {
    if (entry.status !== 'scheduled') throw new Error('Only upcoming scheduled maintenance can be cancelled.');
    entry.status = 'cancelled';
    entry.updatedAt = now;
    entry.updatedBy = admin?.email || 'Admin';
    if (entry.sendNotifications && !entry.notificationsSent?.cancelled) {
      entry.notificationsSent.cancelled = true;
      await dispatchMaintenanceNotifications(entry, 'cancelled', config);
    }
  } else if (nextStatus === 'completed') {
    if (entry.status !== 'active') throw new Error('Only active maintenance can be ended early.');
    entry.status = 'completed';
    entry.actualEnd = now;
    entry.updatedAt = now;
    entry.updatedBy = admin?.email || 'Admin';
    if (entry.sendNotifications && !entry.notificationsSent?.restored) {
      entry.notificationsSent.restored = true;
      await dispatchMaintenanceNotifications(entry, 'restored', config);
    }
  } else {
    throw new Error('Invalid maintenance transition.');
  }

  syncMaintenanceTargetsFromSchedules(config);
  recordConfigAudit(config, {
    changedSetting: `maintenanceSchedules.${nextStatus}`,
    description: `${nextStatus === 'cancelled' ? 'Cancelled scheduled' : 'Ended active'} maintenance for ${(entry.targets || []).join(', ')}`,
    previousValue: { status: nextStatus === 'cancelled' ? 'scheduled' : 'active' },
    newValue: { status: nextStatus, scheduleId: entry.scheduleId },
    target: 'all',
    admin,
  });

  config.remoteConfigVersion = (config.remoteConfigVersion || 1) + 1;
  config.markModified('maintenanceSchedules');
  await config.save();

  const { clearSystemConfigCache } = require('./system-setting-controller');
  clearSystemConfigCache();
  emitConfigUpdated({ eventType: 'config.updated', target: 'all', scope: 'maintenance', configVersion: config.remoteConfigVersion });
  return entry;
};

module.exports = {
  reconcileMaintenanceLifecycle,
  createScheduleEntry,
  updateScheduleEntry,
  transitionScheduleStatus,
};
