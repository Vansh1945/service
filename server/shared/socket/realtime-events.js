const crypto = require('crypto');

let ioGetter = null;

/**
 * Lazily resolve the initialized Socket.IO instance to avoid circular dependencies.
 */
const getSafeIO = () => {
  try {
    if (!ioGetter) {
      ioGetter = require('./socket-server').getIO;
    }
    return ioGetter();
  } catch {
    return null;
  }
};

/**
 * Build a standardized real-time event envelope.
 */
const createEventPayload = (eventType, entityId, data = {}, version = 1) => ({
  eventId: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  eventType,
  entityId: entityId ? entityId.toString() : null,
  timestamp: new Date().toISOString(),
  version,
  ...data,
});

const emitToUser = (userId, eventName, payload) => {
  const io = getSafeIO();
  if (!io || !userId) return;
  io.to(userId.toString()).emit(eventName, payload);
};

const emitToAdmins = (eventName, payload) => {
  const io = getSafeIO();
  if (!io) return;
  io.to('admin_live_room').emit(eventName, payload);
};

const emitToBookingRoom = (bookingId, eventName, payload) => {
  const io = getSafeIO();
  if (!io || !bookingId) return;
  io.to(`booking_${bookingId.toString()}`).emit(eventName, payload);
};

/**
 * Emit standardized booking lifecycle sync event to authorized parties (customer, provider, admins)
 * while maintaining backward-compatible `booking-updated` events.
 */
const emitBookingSync = ({
  eventType = 'booking.updated',
  bookingId,
  customerId,
  providerId,
  status,
  data = {},
}) => {
  const payload = createEventPayload(eventType, bookingId, {
    bookingId: bookingId ? bookingId.toString() : null,
    status,
    ...data,
  });

  if (customerId) {
    emitToUser(customerId, eventType, payload);
    emitToUser(customerId, 'booking-updated', payload);
  }
  if (providerId) {
    emitToUser(providerId, eventType, payload);
    emitToUser(providerId, 'booking-updated', payload);
  }
  if (bookingId) {
    emitToBookingRoom(bookingId, eventType, payload);
    emitToBookingRoom(bookingId, 'booking-updated', payload);
  }
  emitToAdmins(eventType, payload);
  emitToAdmins('booking-updated', payload);
  emitToAdmins('dashboard.updated', createEventPayload('dashboard.updated', bookingId, { scope: 'bookings' }));
};

/**
 * Emit standardized payment / transaction / refund / wallet sync events to the owning user and admins.
 */
const emitPaymentSync = ({
  eventType = 'payment.updated',
  entityId,
  bookingId,
  userId,
  providerId,
  status,
  amount,
  data = {},
}) => {
  const payload = createEventPayload(eventType, entityId || bookingId, {
    bookingId: bookingId ? bookingId.toString() : null,
    status,
    amount,
    ...data,
  });

  if (userId) emitToUser(userId, eventType, payload);
  if (providerId) emitToUser(providerId, eventType, payload);
  emitToAdmins(eventType, payload);
  emitToAdmins('transaction.updated', payload);
  emitToAdmins('dashboard.updated', createEventPayload('dashboard.updated', entityId || bookingId, { scope: 'finance' }));
};

/**
 * Emit wallet / payout / withdrawal sync event to the owning user/provider and admins.
 */
const emitWalletSync = ({
  eventType = 'wallet.updated',
  entityId,
  userId,
  providerId,
  balance,
  data = {},
}) => {
  const payload = createEventPayload(eventType, entityId || userId || providerId, {
    balance,
    ...data,
  });

  if (userId) emitToUser(userId, eventType, payload);
  if (providerId) emitToUser(providerId, eventType, payload);
  emitToAdmins(eventType, payload);
};

/**
 * Broadcast non-sensitive remote configuration / branding / maintenance / release updates
 * to all connected Web, Customer, and Provider clients without interrupting active sessions.
 */
const emitConfigUpdated = ({
  eventType = 'config.updated',
  target = 'all',
  scope = 'all',
  configVersion = 1,
  data = {},
}) => {
  const io = getSafeIO();
  if (!io) return;

  const payload = createEventPayload(eventType, 'system_config', {
    target,
    scope,
    configVersion,
    ...data,
  }, configVersion);

  io.emit('config.updated', payload);
  if (scope === 'branding' || scope === 'theme' || scope === 'all') {
    io.emit('branding.updated', payload);
  }
};

module.exports = {
  createEventPayload,
  emitToUser,
  emitToAdmins,
  emitToBookingRoom,
  emitBookingSync,
  emitPaymentSync,
  emitWalletSync,
  emitConfigUpdated,
};
