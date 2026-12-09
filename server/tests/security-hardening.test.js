const jwt = require('jsonwebtoken');
const crypto = require('crypto');

process.env.JWT_SECRET = 'test_jwt_secret_key_for_unit_tests_only_12345';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_12345';

jest.mock('../features/user/user-model', () => ({
  findById: jest.fn(),
}));

jest.mock('../features/provider/provider-model', () => ({
  findById: jest.fn(),
}));

jest.mock('../features/admin/admin-model', () => ({
  findById: jest.fn(),
}));

const User = require('../features/user/user-model');
const Provider = require('../features/provider/provider-model');
const Admin = require('../features/admin/admin-model');

const { userAuthMiddleware } = require('../shared/middlewares/user-middleware');
const { providerAuthMiddleware } = require('../shared/middlewares/provider-middleware');
const adminAuthMiddleware = require('../shared/middlewares/admin-middleware');
const PaymentService = require('../features/payment/payment-service');

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('Security Hardening Regression Tests', () => {
  beforeEach(() => {
    global.logger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
  });

  describe('JWT & Auth Middlewares', () => {
    test('rejects missing Authorization header', async () => {
      const req = { header: () => undefined };
      const res = createMockRes();
      const next = jest.fn();

      await userAuthMiddleware(req, res, next);
      expect(res.statusCode).toBe(401);
      expect(next).not.toHaveBeenCalled();
    });

    test('rejects unsigned alg:none JWT', async () => {
      const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(JSON.stringify({ id: '507f1f77bcf86cd799439011', role: 'customer' })).toString('base64url');
      const forgedToken = `${header}.${payload}.`;

      const req = { header: () => `Bearer ${forgedToken}` };
      const res = createMockRes();
      const next = jest.fn();

      await userAuthMiddleware(req, res, next);
      expect(res.statusCode).toBe(401);
      expect(next).not.toHaveBeenCalled();
    });

    test('rejects expired JWT with tokenExpired: true', async () => {
      const expiredToken = jwt.sign(
        { id: '507f1f77bcf86cd799439011', role: 'customer' },
        process.env.JWT_SECRET,
        { expiresIn: '-10s' }
      );

      const req = { header: () => `Bearer ${expiredToken}` };
      const res = createMockRes();
      const next = jest.fn();

      await userAuthMiddleware(req, res, next);
      expect(res.statusCode).toBe(401);
      expect(res.body.tokenExpired).toBe(true);
      expect(next).not.toHaveBeenCalled();
    });

    test('rejects suspended customer account', async () => {
      const token = jwt.sign({ id: '507f1f77bcf86cd799439011', role: 'customer' }, process.env.JWT_SECRET, { expiresIn: '1h' });
      const selectMock2 = jest.fn().mockResolvedValue({
        _id: '507f1f77bcf86cd799439011',
        role: 'customer',
        isSuspended: true,
        refreshTokens: [],
      });
      const selectMock1 = jest.fn().mockReturnValue({ select: selectMock2 });
      User.findById.mockReturnValue({ select: selectMock1 });

      const req = { header: () => `Bearer ${token}` };
      const res = createMockRes();
      const next = jest.fn();

      await userAuthMiddleware(req, res, next);
      expect(res.statusCode).toBe(403);
      expect(next).not.toHaveBeenCalled();
    });

    test('rejects deleted provider account', async () => {
      const token = jwt.sign({ id: '507f1f77bcf86cd799439012', role: 'provider' }, process.env.JWT_SECRET, { expiresIn: '1h' });
      Provider.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue({
          _id: '507f1f77bcf86cd799439012',
          isDeleted: true,
          refreshTokens: [],
        }),
      });

      const req = { header: () => `Bearer ${token}` };
      const res = createMockRes();
      const next = jest.fn();

      await providerAuthMiddleware(req, res, next);
      expect(res.statusCode).toBe(403);
      expect(next).not.toHaveBeenCalled();
    });

    test('rejects non-admin user in adminAuthMiddleware', async () => {
      const token = jwt.sign({ id: '507f1f77bcf86cd799439013', role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
      Admin.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue({
          _id: '507f1f77bcf86cd799439013',
          isAdmin: false,
          refreshTokens: [],
        }),
      });

      const req = { header: () => `Bearer ${token}` };
      const res = createMockRes();
      const next = jest.fn();

      await adminAuthMiddleware(req, res, next);
      expect(res.statusCode).toBe(403);
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('Razorpay Webhook Signature Verification', () => {
    test('rejects webhook with missing signature header', async () => {
      const req = { headers: {}, body: {} };
      const res = createMockRes();
      await PaymentService.handleWebhook(req, res, jest.fn());
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/Missing signature/i);
    });

    test('rejects webhook with invalid signature', async () => {
      const payload = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_123' } } } });
      const req = {
        headers: { 'x-razorpay-signature': '0'.repeat(64) },
        rawBody: Buffer.from(payload, 'utf8'),
        body: JSON.parse(payload),
      };
      const res = createMockRes();
      await PaymentService.handleWebhook(req, res, jest.fn());
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/Invalid signature/i);
    });
  });
});
