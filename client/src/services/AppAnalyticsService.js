import api from '../api/axiosInstance';

export const registerInstallation = (payload) =>
  api.post('/analytics/install/register', payload, { skipErrorToast: true });

export const sendSessionHeartbeat = (payload) =>
  api.post('/analytics/session/heartbeat', payload, { skipErrorToast: true });

export const sendAnalyticsEvents = (events) =>
  api.post('/analytics/events', { events }, { skipErrorToast: true });

export const getAdminOverview = (params) =>
  api.get('/analytics/admin/overview', { params });

export const getAdminUsersAndDevices = (params) =>
  api.get('/analytics/admin/users-devices', { params });

export const getAdminEngagement = (params) =>
  api.get('/analytics/admin/engagement', { params });

export const getAdminUpdates = (params) =>
  api.get('/analytics/admin/updates', { params });

export const getAdminNotificationsAndHealth = (params) =>
  api.get('/analytics/admin/notifications-health', { params });

export const exportAdminAnalyticsCsv = (params) =>
  api.get('/analytics/admin/export', { params, responseType: 'blob' });
