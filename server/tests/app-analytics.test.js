const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-analytics';

jest.mock('../features/analytics/app-installation-model', () => ({
  findOne: jest.fn(),
  findOneAndUpdate: jest.fn(),
  updateOne: jest.fn(),
  countDocuments: jest.fn(),
  distinct: jest.fn(),
  aggregate: jest.fn(),
}));

jest.mock('../features/analytics/app-session-model', () => ({
  findOne: jest.fn(),
  create: jest.fn(),
  distinct: jest.fn(),
  aggregate: jest.fn(),
}));

jest.mock('../features/analytics/app-analytics-event-model', () => ({
  ALLOWED_EVENT_TYPES: [
    'apk_download_click',
    'apk_download_request',
    'website_visit',
    'pwa_launch',
    'update_detected',
    'update_banner_displayed',
    'update_now_clicked',
    'update_postponed',
    'native_update_confirmed',
    'ota_verification_completed',
    'ota_activation_completed',
    'ota_activation_failed',
    'ota_rollback_completed',
    'app_error',
  ],
  updateOne: jest.fn(),
  insertMany: jest.fn(),
}));

const AppInstallation = require('../features/analytics/app-installation-model');
const AppAnalyticsEvent = require('../features/analytics/app-analytics-event-model');
const controller = require('../features/analytics/app-analytics-controller');

const createRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    res.body = data;
    return res;
  };
  return res;
};

describe('App Analytics & User Activity Controller', () => {
  let installStore;
  let capturedEvents;

  beforeEach(() => {
    installStore = new Map();
    capturedEvents = [];

    AppInstallation.findOne.mockImplementation(({ installationId, appTarget }) => ({
      lean: async () => installStore.get(`${appTarget}:${installationId}`) || null,
    }));
    AppInstallation.findOneAndUpdate.mockImplementation(async ({ installationId, appTarget }, update) => {
      const key = `${appTarget}:${installationId}`;
      const existing = installStore.get(key);
      const doc = {
        ...(existing || update.$setOnInsert || {}),
        ...(update.$set || {}),
        installationId,
        appTarget,
      };
      installStore.set(key, doc);
      return doc;
    });
    AppInstallation.updateOne.mockResolvedValue({ modifiedCount: 1 });
    AppAnalyticsEvent.updateOne.mockResolvedValue({ upsertedCount: 1 });
    AppAnalyticsEvent.insertMany.mockImplementation(async (docs) => {
      capturedEvents.push(...docs);
      return docs;
    });
  });

  test('registerInstallation creates one record per installationId+target and associates userId on login without duplicating', async () => {
    const reqAnon = {
      body: {
        installationId: 'inst-uuid-123456',
        appTarget: 'customer',
        platform: 'android_apk',
        apkVersionName: '1.0.3',
        apkVersionCode: 4,
      },
      headers: {},
    };
    const res1 = createRes();
    await controller.registerInstallation(reqAnon, res1);
    expect(res1.statusCode).toBe(200);
    expect(res1.body.data.isNew).toBe(true);

    const userId = new mongoose.Types.ObjectId().toString();
    const token = jwt.sign({ id: userId, role: 'customer' }, process.env.JWT_SECRET, { algorithm: 'HS256' });

    const reqAuth = {
      body: {
        installationId: 'inst-uuid-123456',
        appTarget: 'customer',
        platform: 'android_apk',
        apkVersionName: '1.0.3',
        apkVersionCode: 4,
      },
      headers: { authorization: `Bearer ${token}` },
    };
    const res2 = createRes();
    await controller.registerInstallation(reqAuth, res2);
    expect(res2.statusCode).toBe(200);
    expect(res2.body.data.isNew).toBe(false);
    expect(installStore.size).toBe(1);
  });

  test('registerInstallation confirms native update when apkVersionCode increases', async () => {
    await controller.registerInstallation(
      { body: { installationId: 'inst-upd-1234', appTarget: 'provider', platform: 'android_apk', apkVersionCode: 4 }, headers: {} },
      createRes()
    );
    await controller.registerInstallation(
      { body: { installationId: 'inst-upd-1234', appTarget: 'provider', platform: 'android_apk', apkVersionCode: 5 }, headers: {} },
      createRes()
    );

    expect(AppAnalyticsEvent.updateOne).toHaveBeenCalledWith(
      { idempotencyKey: 'native_upd_inst-upd-1234_provider_5' },
      expect.objectContaining({
        $setOnInsert: expect.objectContaining({ eventType: 'native_update_confirmed', versionCode: 5 }),
      }),
      { upsert: true }
    );
  });

  test('ingestEvents strips sensitive metadata keys and ignores spoofed userId in body', async () => {
    const req = {
      body: {
        events: [
          {
            eventType: 'app_error',
            appTarget: 'customer',
            platform: 'android_apk',
            userId: 'spoofed-id',
            metadata: {
              reason: 'Network timeout',
              password: 'secret-password',
              token: 'jwt-secret',
            },
          },
        ],
      },
      headers: {},
    };
    const res = createRes();
    await controller.ingestEvents(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.accepted).toBe(1);
    expect(capturedEvents[0].userId).toBeNull();
    expect(capturedEvents[0].metadata).toEqual({ reason: 'Network timeout' });
  });
});
