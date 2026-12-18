const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const app = require('../src/app');
const User = require('../src/models/User');
const Service = require('../src/models/Service');

const REQUIRED_TEST_DB_NAME = 'opspulse_test';
const TEST_JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-for-testing-only';
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = TEST_JWT_SECRET;
}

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

describe('OpsPulse Service API Tests (non-DB)', () => {
  it('Rejects unauthenticated requests to all /api/v1/services endpoints with 401', async () => {
    const validId = '507f1f77bcf86cd799439011';

    const listRes = await request(app).get('/api/v1/services');
    assert.equal(listRes.status, 401);

    const getRes = await request(app).get(`/api/v1/services/${validId}`);
    assert.equal(getRes.status, 401);

    const createRes = await request(app)
      .post('/api/v1/services')
      .send({ name: 'Auth Gateway' });
    assert.equal(createRes.status, 401);

    const updateRes = await request(app)
      .patch(`/api/v1/services/${validId}`)
      .send({ status: 'healthy' });
    assert.equal(updateRes.status, 401);

    const deleteRes = await request(app).delete(`/api/v1/services/${validId}`);
    assert.equal(deleteRes.status, 401);
  });

  it('Rejects invalid JWT on /api/v1/services with 401', async () => {
    const badToken = jwt.sign(
      { userId: '507f1f77bcf86cd799439011', role: 'admin' },
      'wrong-secret',
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    const res = await request(app)
      .get('/api/v1/services')
      .set('Authorization', `Bearer ${badToken}`);
    assert.equal(res.status, 401);
  });

  it('Service Mongoose schema validates required fields, enums, and unique name index', async () => {
    const indexes = Service.schema.indexes();
    const nameIndexes = indexes.filter(([fields]) => fields.name === 1);
    assert.equal(nameIndexes.length, 1);
    assert.equal(nameIndexes[0][1].unique, true);

    const invalidService = new Service({
      environment: 'qa',
      status: 'offline',
      criticality: 'extreme',
    });

    await assert.rejects(
      () => invalidService.validate(),
      (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(err.errors.name);
        assert.ok(err.errors.environment);
        assert.ok(err.errors.status);
        assert.ok(err.errors.criticality);
        assert.ok(err.errors.createdBy);
        return true;
      }
    );
  });
});

describe('OpsPulse Service API Integration Tests (requires opspulse_test DB)', () => {
  let dbSkipReason = null;
  let adminUser;
  let operatorUser;
  let viewerUser;
  let adminToken;
  let operatorToken;
  let viewerToken;
  let createdServiceId;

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

      await Service.deleteMany({});
      await User.deleteMany({});

      adminUser = await User.create({
        name: 'Service Admin',
        email: 'service-admin@opspulse.com',
        password: 'adminTestPassword123!',
        role: 'admin',
      });
      operatorUser = await User.create({
        name: 'Service Operator',
        email: 'service-operator@opspulse.com',
        password: 'operatorTestPassword456!',
        role: 'operator',
      });
      viewerUser = await User.create({
        name: 'Service Viewer',
        email: 'service-viewer@opspulse.com',
        password: 'viewerTestPassword789!',
        role: 'viewer',
      });

      adminToken = jwt.sign(
        { userId: adminUser._id, role: adminUser.role },
        TEST_JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );
      operatorToken = jwt.sign(
        { userId: operatorUser._id, role: operatorUser.role },
        TEST_JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );
      viewerToken = jwt.sign(
        { userId: viewerUser._id, role: viewerUser.role },
        TEST_JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );

      await Service.syncIndexes();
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
          await Service.deleteMany({});
          await User.deleteMany({});
        }
      } finally {
        await mongoose.connection.close();
      }
    }
  });

  it('POST /api/v1/services creates service for Admin and Operator, ignores spoofed createdBy, and forbids Viewer', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const viewerRes = await request(app)
      .post('/api/v1/services')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ name: 'Viewer Blocked Service' });
    assert.equal(viewerRes.status, 403);

    const adminRes = await request(app)
      .post('/api/v1/services')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: '  Payment API  ',
        description: 'Handles payment processing',
        environment: 'production',
        status: 'healthy',
        criticality: 'critical',
        createdBy: viewerUser._id.toString(),
      });
    assert.equal(adminRes.status, 201);
    assert.equal(adminRes.body.service.name, 'Payment API');
    assert.equal(adminRes.body.service.environment, 'production');
    assert.equal(adminRes.body.service.status, 'healthy');
    assert.equal(adminRes.body.service.criticality, 'critical');
    assert.equal(adminRes.body.service.createdBy._id, adminUser._id.toString());
    assert.equal('password' in adminRes.body.service.createdBy, false);
    createdServiceId = adminRes.body.service._id;

    const operatorRes = await request(app)
      .post('/api/v1/services')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        name: 'Telemetry Collector',
        environment: 'staging',
      });
    assert.equal(operatorRes.status, 201);
    assert.equal(operatorRes.body.service.status, 'unknown');
    assert.equal(operatorRes.body.service.criticality, 'medium');
    assert.equal(operatorRes.body.service.createdBy._id, operatorUser._id.toString());
  });

  it('POST /api/v1/services returns 400 on invalid input and 409 on duplicate service name', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const invalidRes = await request(app)
      .post('/api/v1/services')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: '', environment: 'invalid-env' });
    assert.equal(invalidRes.status, 400);
    assert.equal(invalidRes.body.error, 'Validation failed');
    assert.ok(Array.isArray(invalidRes.body.details));

    const duplicateRes = await request(app)
      .post('/api/v1/services')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ name: 'Payment API' });
    assert.equal(duplicateRes.status, 409);
    assert.equal(duplicateRes.body.error, 'A service with this name already exists');
    assert.equal(duplicateRes.body.error.includes('E11000'), false);
  });

  it('GET /api/v1/services lists services for Admin, Operator, and Viewer with optional validated filters', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    for (const token of [adminToken, operatorToken, viewerToken]) {
      const res = await request(app)
        .get('/api/v1/services')
        .set('Authorization', `Bearer ${token}`);
      assert.equal(res.status, 200);
      assert.equal(res.body.count, 2);
      assert.equal(res.body.services.length, 2);
    }

    const filteredRes = await request(app)
      .get('/api/v1/services?environment=production&criticality=critical')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(filteredRes.status, 200);
    assert.equal(filteredRes.body.count, 1);
    assert.equal(filteredRes.body.services[0].name, 'Payment API');

    const badFilterRes = await request(app)
      .get('/api/v1/services?status=broken')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(badFilterRes.status, 400);
  });

  it('GET /api/v1/services/:id retrieves service for all roles and handles invalid ID / 404', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const viewerRes = await request(app)
      .get(`/api/v1/services/${createdServiceId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(viewerRes.status, 200);
    assert.equal(viewerRes.body.service._id, createdServiceId);

    const invalidIdRes = await request(app)
      .get('/api/v1/services/not-a-valid-object-id')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(invalidIdRes.status, 400);
    assert.equal(invalidIdRes.body.error, 'Validation failed');

    const missingIdRes = await request(app)
      .get('/api/v1/services/507f1f77bcf86cd799439999')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(missingIdRes.status, 404);
    assert.equal(missingIdRes.body.error, 'Service not found');
  });

  it('PATCH /api/v1/services/:id allows Admin and Operator, forbids Viewer, validates input/ID/duplicates', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const viewerRes = await request(app)
      .patch(`/api/v1/services/${createdServiceId}`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ status: 'degraded' });
    assert.equal(viewerRes.status, 403);

    const operatorRes = await request(app)
      .patch(`/api/v1/services/${createdServiceId}`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'degraded', criticality: 'high' });
    assert.equal(operatorRes.status, 200);
    assert.equal(operatorRes.body.service.status, 'degraded');
    assert.equal(operatorRes.body.service.criticality, 'high');

    const adminRes = await request(app)
      .patch(`/api/v1/services/${createdServiceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'down' });
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.body.service.status, 'down');

    const emptyUpdateRes = await request(app)
      .patch(`/api/v1/services/${createdServiceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(emptyUpdateRes.status, 400);

    const invalidIdRes = await request(app)
      .patch('/api/v1/services/bad-id')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'healthy' });
    assert.equal(invalidIdRes.status, 400);

    const notFoundRes = await request(app)
      .patch('/api/v1/services/507f1f77bcf86cd799439999')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'healthy' });
    assert.equal(notFoundRes.status, 404);

    const duplicateNameRes = await request(app)
      .patch(`/api/v1/services/${createdServiceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Telemetry Collector' });
    assert.equal(duplicateNameRes.status, 409);
  });

  it('DELETE /api/v1/services/:id allows Admin only, forbids Operator/Viewer, and handles invalid ID / 404', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const viewerRes = await request(app)
      .delete(`/api/v1/services/${createdServiceId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(viewerRes.status, 403);

    const operatorRes = await request(app)
      .delete(`/api/v1/services/${createdServiceId}`)
      .set('Authorization', `Bearer ${operatorToken}`);
    assert.equal(operatorRes.status, 403);

    const invalidIdRes = await request(app)
      .delete('/api/v1/services/bad-id')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(invalidIdRes.status, 400);

    const deleteRes = await request(app)
      .delete(`/api/v1/services/${createdServiceId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(deleteRes.status, 200);

    const verifyMissingRes = await request(app)
      .get(`/api/v1/services/${createdServiceId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(verifyMissingRes.status, 404);

    const secondDeleteRes = await request(app)
      .delete(`/api/v1/services/${createdServiceId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(secondDeleteRes.status, 404);
  });
});
