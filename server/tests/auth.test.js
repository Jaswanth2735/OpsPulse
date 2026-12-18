const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const app = require('../src/app');
const User = require('../src/models/User');
const { authenticate, authorize } = require('../src/middleware/authMiddleware');
const { validate } = require('../src/middleware/validation');
const { z } = require('zod');

const REQUIRED_TEST_DB_NAME = 'opspulse_test';
const TEST_JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-for-testing-only';
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
}

const ADMIN_USER = {
  name: 'Admin',
  email: 'admin@opspulse.com',
  password: 'adminTestPassword123!',
  role: 'admin',
};

const OPERATOR_USER = {
  name: 'Operator',
  email: 'operator@opspulse.com',
  password: 'operatorTestPassword456!',
  role: 'operator',
};

const VIEWER_USER = {
  name: 'Viewer',
  email: 'viewer@opspulse.com',
  password: 'viewerTestPassword789!',
  role: 'viewer',
};

function extractDatabaseName(mongoUri) {
  if (!mongoUri || typeof mongoUri !== 'string') return null;
  const normalized = mongoUri
    .replace(/^mongodb\+srv:\/\//i, 'https://')
    .replace(/^mongodb:\/\//i, 'http://');
  const parsed = new URL(normalized);
  const dbName = parsed.pathname.replace(/^\/+/, '').split('/')[0];
  return dbName || null;
}

function assertSafeTestDatabaseConnection() {
  const connectedName = mongoose.connection.name;
  const driverDbName = mongoose.connection.db && mongoose.connection.db.databaseName;
  if (connectedName !== REQUIRED_TEST_DB_NAME || driverDbName !== REQUIRED_TEST_DB_NAME) {
    throw new Error(
      `Refusing destructive DB operation: expected database "${REQUIRED_TEST_DB_NAME}", got "${connectedName}" / "${driverDbName}"`
    );
  }
}

describe('OpsPulse Auth & API Tests (non-DB)', () => {
  it('GET /api/v1/health returns OK', async () => {
    const res = await request(app).get('/api/v1/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'OK');
    assert.equal(res.body.service, 'OpsPulse');
    assert.ok(res.body.timestamp);
    assert.equal(typeof res.body.uptime, 'number');
  });

  it('User schema has a single unique index on email and hashes password on pre-save hook', async () => {
    const indexes = User.schema.indexes();
    const emailIndexes = indexes.filter(([fields]) => fields.email === 1);
    assert.equal(emailIndexes.length, 1);
    assert.equal(emailIndexes[0][1].unique, true);

    const user = new User({ ...ADMIN_USER });
    const saveHooks = User.schema.s.hooks._pres.get('save') || [];
    assert.ok(saveHooks.length > 0);
    await User.schema.s.hooks.execPre('save', user, []);
    assert.notEqual(user.password, ADMIN_USER.password);
    assert.ok(user.password.startsWith('$2'));
    const valid = await user.comparePassword(ADMIN_USER.password);
    assert.equal(valid, true);
  });

  it('POST /api/v1/auth/login fails with 400 validation error for missing email', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ password: ADMIN_USER.password });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'Validation failed');
    assert.ok(Array.isArray(res.body.details));
    assert.ok(res.body.details.some((d) => d.field.includes('email')));
  });

  it('POST /api/v1/auth/login fails with 400 validation error for missing password', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_USER.email });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'Validation failed');
    assert.ok(res.body.details.some((d) => d.field.includes('password')));
  });

  it('POST /api/v1/auth/login fails with 400 validation error for invalid email format', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email', password: 'password123' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'Validation failed');
  });

  it('validate middleware preserves Express 5 req.query and req.params when schema omits them', async () => {
    const testApp = express();
    testApp.use(express.json());
    const bodyOnlySchema = z.object({
      body: z.object({ email: z.string().trim().toLowerCase().email() }),
    });

    testApp.post('/items/:id', validate(bodyOnlySchema), (req, res) => {
      res.json({
        id: req.params.id,
        filter: req.query.filter,
        email: req.body.email,
      });
    });

    const res = await request(testApp)
      .post('/items/42?filter=active')
      .send({ email: '  Admin@OpsPulse.com ' });

    assert.equal(res.status, 200);
    assert.equal(res.body.id, '42');
    assert.equal(res.body.filter, 'active');
    assert.equal(res.body.email, 'admin@opspulse.com');
  });

  it('Health endpoint is excluded from global rate limiter while API and login routes enforce limits', async () => {
    const beforeServicesRes = await request(app).get('/api/v1/services');
    assert.equal(beforeServicesRes.status, 401);
    assert.equal(beforeServicesRes.headers['ratelimit-limit'], '100');
    const remainingBefore = Number(beforeServicesRes.headers['ratelimit-remaining']);

    // Repeated health polling must not emit rate-limit headers or consume global API quota
    for (let i = 0; i < 5; i += 1) {
      const healthRes = await request(app).get('/api/v1/health');
      assert.equal(healthRes.status, 200);
      assert.equal(healthRes.headers['ratelimit-limit'], undefined);
      assert.equal(healthRes.headers['ratelimit-remaining'], undefined);
    }

    const afterServicesRes = await request(app).get('/api/v1/services');
    assert.equal(afterServicesRes.status, 401);
    assert.equal(afterServicesRes.headers['ratelimit-limit'], '100');
    const remainingAfter = Number(afterServicesRes.headers['ratelimit-remaining']);
    assert.equal(remainingAfter, remainingBefore - 1);

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email' });
    assert.equal(loginRes.status, 400);
    assert.equal(loginRes.headers['ratelimit-limit'], '10');
  });

  it('Global API rate limiter returns structured JSON 429 when limit is exceeded', async () => {
    const limitedApp = express();
    limitedApp.use(app.createApiLimiter({ limit: 2 }));
    limitedApp.get('/api/v1/ping', (req, res) => res.json({ ok: true }));

    const first = await request(limitedApp).get('/api/v1/ping');
    assert.equal(first.status, 200);

    const second = await request(limitedApp).get('/api/v1/ping');
    assert.equal(second.status, 200);

    const third = await request(limitedApp).get('/api/v1/ping');
    assert.equal(third.status, 429);
    assert.equal(third.body.error, 'Too many requests, please try again later.');
  });

  it('GET /api/v1/auth/me rejects non-HS256 JWT tokens', async () => {
    const hs384Token = jwt.sign(
      { userId: '507f1f77bcf86cd799439011', role: 'admin' },
      TEST_JWT_SECRET,
      { algorithm: 'HS384', expiresIn: '1h' }
    );
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${hs384Token}`);
    assert.equal(res.status, 401);
    assert.match(res.body.error, /Invalid or expired token/);
  });

  it('GET /api/v1/auth/me parses Bearer scheme case-insensitively and rejects extra segments', async () => {
    const expiredToken = jwt.sign(
      { userId: '507f1f77bcf86cd799439011', role: 'admin' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '-1h' }
    );
    const lowerRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `bearer ${expiredToken}`);
    assert.equal(lowerRes.status, 401);
    assert.match(lowerRes.body.error, /Invalid or expired token/);

    const extraSegmentRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredToken} extra`);
    assert.equal(extraSegmentRes.status, 401);
    assert.match(extraSegmentRes.body.error, /Invalid token format/);
  });

  it('GET /api/v1/auth/me fails with 401 when token is missing', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    assert.equal(res.status, 401);
    assert.match(res.body.error, /No token provided/);
  });

  it('GET /api/v1/auth/me fails with 401 when Authorization header format is invalid', async () => {
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'InvalidFormat');
    assert.equal(res.status, 401);
    assert.match(res.body.error, /Invalid token format/);
  });

  it('GET /api/v1/auth/me fails with 401 for invalid JWT signature', async () => {
    const badSigToken = jwt.sign(
      { userId: '507f1f77bcf86cd799439011', role: 'admin' },
      'wrong-secret',
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${badSigToken}`);
    assert.equal(res.status, 401);
    assert.match(res.body.error, /Invalid or expired token/);
  });

  it('GET /api/v1/auth/me fails with 401 for expired token', async () => {
    const expiredToken = jwt.sign(
      { userId: '507f1f77bcf86cd799439011', role: 'admin' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '-1h' }
    );
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    assert.equal(res.status, 401);
    assert.match(res.body.error, /Invalid or expired token/);
  });

  it('authorize middleware enforces roles over HTTP (401 missing role, 403 forbidden, 200 allowed)', async () => {
    const rbacApp = express();
    const injectRole = (req, res, next) => {
      if (req.headers['x-test-role']) {
        req.userRole = req.headers['x-test-role'];
      }
      next();
    };

    rbacApp.get('/admin-only', injectRole, authorize('admin'), (req, res) => {
      res.json({ ok: true, role: req.userRole });
    });
    rbacApp.get('/ops-or-admin', injectRole, authorize('operator', 'admin'), (req, res) => {
      res.json({ ok: true, role: req.userRole });
    });

    const missingRoleRes = await request(rbacApp).get('/admin-only');
    assert.equal(missingRoleRes.status, 401);

    const forbiddenRes = await request(rbacApp)
      .get('/admin-only')
      .set('x-test-role', 'viewer');
    assert.equal(forbiddenRes.status, 403);
    assert.match(forbiddenRes.body.error, /Insufficient permissions/);

    const operatorAllowedRes = await request(rbacApp)
      .get('/ops-or-admin')
      .set('x-test-role', 'operator');
    assert.equal(operatorAllowedRes.status, 200);
    assert.equal(operatorAllowedRes.body.ok, true);

    const adminAllowedRes = await request(rbacApp)
      .get('/admin-only')
      .set('x-test-role', 'admin');
    assert.equal(adminAllowedRes.status, 200);
    assert.equal(adminAllowedRes.body.ok, true);
  });

  it('Centralized error handler redacts 5xx messages outside development', async () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const errApp = express();
      errApp.get('/boom', () => {
        throw new Error('sensitive db connection detail');
      });
      // Reuse the centralized error handler from app._router / stack
      const errorHandler = app.router.stack[app.router.stack.length - 1].handle;
      errApp.use(errorHandler);

      const res = await request(errApp).get('/boom');
      assert.equal(res.status, 500);
      assert.equal(res.body.error, 'Internal Server Error');
      assert.equal('stack' in res.body, false);
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });
});

describe('OpsPulse Auth Integration Tests (requires opspulse_test DB)', () => {
  let dbSkipReason = null;
  let adminToken;
  let operatorToken;
  let viewerToken;
  let rbacApp;

  before(async () => {
    const testUri = process.env.TEST_MONGO_URI;
    if (!testUri || !testUri.trim()) {
      dbSkipReason = 'TEST_MONGO_URI is not configured; skipping destructive DB tests';
      return;
    }

    let parsedDbName;
    try {
      parsedDbName = extractDatabaseName(testUri);
    } catch {
      dbSkipReason = 'TEST_MONGO_URI is not a valid URI; skipping destructive DB tests';
      return;
    }

    if (parsedDbName !== REQUIRED_TEST_DB_NAME) {
      dbSkipReason = `TEST_MONGO_URI database must be "${REQUIRED_TEST_DB_NAME}", got "${parsedDbName}"; skipping destructive DB tests`;
      return;
    }

    try {
      await mongoose.connect(testUri, { serverSelectionTimeoutMS: 5000 });
      assertSafeTestDatabaseConnection();

      await User.deleteMany({});

      const admin = await User.create({ ...ADMIN_USER });
      const operator = await User.create({ ...OPERATOR_USER });
      const viewer = await User.create({ ...VIEWER_USER });

      adminToken = jwt.sign(
        { userId: admin._id, role: admin.role },
        TEST_JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );
      operatorToken = jwt.sign(
        { userId: operator._id, role: operator.role },
        TEST_JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );
      viewerToken = jwt.sign(
        { userId: viewer._id, role: viewer.role },
        TEST_JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );

      rbacApp = express();
      rbacApp.get('/admin-only', authenticate, authorize('admin'), (req, res) => {
        res.json({ role: req.userRole });
      });
      rbacApp.get('/operator-or-admin', authenticate, authorize('operator', 'admin'), (req, res) => {
        res.json({ role: req.userRole });
      });
    } catch (error) {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.close();
      }
      dbSkipReason = `Could not connect to ${REQUIRED_TEST_DB_NAME}: ${error.message}`;
    }
  });

  after(async () => {
    if (mongoose.connection.readyState !== 0) {
      try {
        if (!dbSkipReason) {
          assertSafeTestDatabaseConnection();
          await User.deleteMany({});
        }
      } finally {
        await mongoose.connection.close();
      }
    }
  });

  it('POST /api/v1/auth/login succeeds for admin (with case-insensitive trimmed email) and omits password', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: '  ADMIN@OpsPulse.com ', password: ADMIN_USER.password });

    assert.equal(res.status, 200);
    assert.ok(res.body.token);
    assert.equal(res.body.user.email, ADMIN_USER.email);
    assert.equal(res.body.user.role, 'admin');
    assert.equal('password' in res.body.user, false);
  });

  it('POST /api/v1/auth/login succeeds for operator and viewer', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const opRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: OPERATOR_USER.email, password: OPERATOR_USER.password });
    assert.equal(opRes.status, 200);
    assert.equal(opRes.body.user.role, 'operator');

    const vwRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: VIEWER_USER.email, password: VIEWER_USER.password });
    assert.equal(vwRes.status, 200);
    assert.equal(vwRes.body.user.role, 'viewer');
  });

  it('POST /api/v1/auth/login fails with 401 for wrong password or unknown user', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const wrongPass = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_USER.email, password: 'wrongpassword' });
    assert.equal(wrongPass.status, 401);
    assert.equal(wrongPass.body.error, 'Invalid credentials');

    const unknownUser = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nonexistent@opspulse.com', password: 'anypassword' });
    assert.equal(unknownUser.status, 401);
    assert.equal(unknownUser.body.error, 'Invalid credentials');
  });

  it('GET /api/v1/auth/me returns authenticated user without password', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.email, ADMIN_USER.email);
    assert.equal(res.body.role, 'admin');
    assert.equal('password' in res.body, false);
  });

  it('GET /api/v1/auth/me fails with 401 when user no longer exists', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const deletedUserToken = jwt.sign(
      { userId: '507f1f77bcf86cd799439999', role: 'admin' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${deletedUserToken}`);

    assert.equal(res.status, 401);
    assert.match(res.body.error, /User not found/);
  });

  it('authenticate + authorize enforces RBAC end-to-end over HTTP', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const viewerAdminRes = await request(rbacApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(viewerAdminRes.status, 403);

    const operatorAdminRes = await request(rbacApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${operatorToken}`);
    assert.equal(operatorAdminRes.status, 403);

    const adminAdminRes = await request(rbacApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminAdminRes.status, 200);
    assert.equal(adminAdminRes.body.role, 'admin');

    const operatorOpsRes = await request(rbacApp)
      .get('/operator-or-admin')
      .set('Authorization', `Bearer ${operatorToken}`);
    assert.equal(operatorOpsRes.status, 200);
    assert.equal(operatorOpsRes.body.role, 'operator');
  });
});
