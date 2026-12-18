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
const Incident = require('../src/models/Incident');
const {
  runSimulationWithCompensatingRollback,
  isTransactionUnsupportedError,
} = require('../src/controllers/incidentController');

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

describe('OpsPulse Incident API Tests (non-DB)', () => {
  it('Rejects unauthenticated requests to all /api/v1/incidents endpoints with 401', async () => {
    const validId = '507f1f77bcf86cd799439011';

    const listRes = await request(app).get('/api/v1/incidents');
    assert.equal(listRes.status, 401);

    const getRes = await request(app).get(`/api/v1/incidents/${validId}`);
    assert.equal(getRes.status, 401);

    const simRes = await request(app)
      .post('/api/v1/incidents/simulate')
      .send({ serviceId: validId });
    assert.equal(simRes.status, 401);

    const statusRes = await request(app)
      .patch(`/api/v1/incidents/${validId}/status`)
      .send({ status: 'investigating' });
    assert.equal(statusRes.status, 401);
  });

  it('Rejects invalid JWT on /api/v1/incidents with 401', async () => {
    const badToken = jwt.sign(
      { userId: '507f1f77bcf86cd799439011', role: 'admin' },
      'wrong-secret',
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    const res = await request(app)
      .get('/api/v1/incidents')
      .set('Authorization', `Bearer ${badToken}`);
    assert.equal(res.status, 401);
  });

  it('Incident Mongoose schema validates required fields, enums, and defaults', async () => {
    const validServiceId = new mongoose.Types.ObjectId();
    const defaultIncident = new Incident({
      service: validServiceId,
      title: 'Latency spike',
      severity: 'medium',
    });
    await defaultIncident.validate();
    assert.equal(defaultIncident.status, 'open');
    assert.equal(defaultIncident.source, 'monitoring');
    assert.equal(defaultIncident.resolvedAt, null);
    assert.ok(defaultIncident.detectedAt instanceof Date);

    const invalidIncident = new Incident({
      severity: 'extreme',
      status: 'closed',
      source: 'manual',
    });

    await assert.rejects(
      () => invalidIncident.validate(),
      (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(err.errors.service);
        assert.ok(err.errors.title);
        assert.ok(err.errors.severity);
        assert.ok(err.errors.status);
        assert.ok(err.errors.source);
        return true;
      }
    );
  });

  it('Compensating rollback restores service status if Incident.create fails', async () => {
    const origFindById = Service.findById;
    const origFindOneAndUpdate = Service.findOneAndUpdate;
    const origFindByIdAndUpdate = Service.findByIdAndUpdate;
    const origIncidentCreate = Incident.create;

    const fakeServiceId = new mongoose.Types.ObjectId();
    const rollbackCalls = [];

    try {
      assert.equal(
        isTransactionUnsupportedError({
          code: 20,
          message: 'Transaction numbers are only allowed on a replica set member or mongos',
        }),
        true
      );

      Service.findById = async () => ({
        _id: fakeServiceId,
        name: 'Checkout API',
        status: 'healthy',
      });
      Service.findOneAndUpdate = async () => ({
        _id: fakeServiceId,
        name: 'Checkout API',
        status: 'down',
      });
      Service.findByIdAndUpdate = async (id, update) => {
        rollbackCalls.push({ id, update });
        return { _id: id, ...update };
      };
      Incident.create = async () => {
        throw new Error('Simulated incident write failure');
      };

      await assert.rejects(
        () =>
          runSimulationWithCompensatingRollback(fakeServiceId.toString(), {
            severity: 'critical',
            nextServiceStatus: 'down',
          }),
        /Simulated incident write failure/
      );

      assert.equal(rollbackCalls.length, 1);
      assert.equal(rollbackCalls[0].id, fakeServiceId.toString());
      assert.deepEqual(rollbackCalls[0].update, { status: 'healthy' });
    } finally {
      Service.findById = origFindById;
      Service.findOneAndUpdate = origFindOneAndUpdate;
      Service.findByIdAndUpdate = origFindByIdAndUpdate;
      Incident.create = origIncidentCreate;
    }
  });
});

describe('OpsPulse Incident API Integration Tests (requires opspulse_test DB)', () => {
  let dbSkipReason = null;
  let adminUser;
  let operatorUser;
  let viewerUser;
  let adminToken;
  let operatorToken;
  let viewerToken;
  let serviceA;
  let serviceB;
  let incidentAId;
  let incidentBId;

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

      await Incident.deleteMany({});
      await Service.deleteMany({});
      await User.deleteMany({});

      adminUser = await User.create({
        name: 'Incident Admin',
        email: 'incident-admin@opspulse.com',
        password: 'adminTestPassword123!',
        role: 'admin',
      });
      operatorUser = await User.create({
        name: 'Incident Operator',
        email: 'incident-operator@opspulse.com',
        password: 'operatorTestPassword456!',
        role: 'operator',
      });
      viewerUser = await User.create({
        name: 'Incident Viewer',
        email: 'incident-viewer@opspulse.com',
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

      serviceA = await Service.create({
        name: 'Auth Edge Service',
        environment: 'production',
        status: 'healthy',
        criticality: 'critical',
        createdBy: adminUser._id,
      });
      serviceB = await Service.create({
        name: 'Metrics Ingestion Service',
        environment: 'staging',
        status: 'healthy',
        criticality: 'high',
        createdBy: operatorUser._id,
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
          await Incident.deleteMany({});
          await Service.deleteMany({});
          await User.deleteMany({});
        }
      } finally {
        await mongoose.connection.close();
      }
    }
  });

  it('POST /api/v1/incidents/simulate validates serviceId, rejects nonexistent service, and enforces RBAC', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const viewerRes = await request(app)
      .post('/api/v1/incidents/simulate')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ serviceId: serviceA._id.toString(), severity: 'high' });
    assert.equal(viewerRes.status, 403);

    const invalidIdRes = await request(app)
      .post('/api/v1/incidents/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ serviceId: 'not-a-valid-id', severity: 'high' });
    assert.equal(invalidIdRes.status, 400);
    assert.equal(invalidIdRes.body.error, 'Validation failed');

    const missingServiceRes = await request(app)
      .post('/api/v1/incidents/simulate')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ serviceId: '507f1f77bcf86cd799439999', severity: 'high' });
    assert.equal(missingServiceRes.status, 404);
    assert.equal(missingServiceRes.body.error, 'Target service not found');

    const inconsistentRes = await request(app)
      .post('/api/v1/incidents/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        serviceId: serviceA._id.toString(),
        severity: 'critical',
        targetStatus: 'degraded',
      });
    assert.equal(inconsistentRes.status, 400);
  });

  it('POST /api/v1/incidents/simulate creates Incident records and updates Service status cleanly', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    // Operator simulates a high severity failure -> service becomes degraded
    const opRes = await request(app)
      .post('/api/v1/incidents/simulate')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        serviceId: serviceB._id.toString(),
        severity: 'high',
        title: 'High CPU saturation',
        description: 'Simulated CPU spike on ingestion worker',
      });
    assert.equal(opRes.status, 201);
    assert.equal(opRes.body.incident.status, 'open');
    assert.equal(opRes.body.incident.source, 'simulation');
    assert.equal(opRes.body.incident.severity, 'high');
    assert.equal(opRes.body.incident.resolvedAt, null);
    assert.equal(opRes.body.service.status, 'degraded');
    incidentBId = opRes.body.incident._id;

    const updatedB = await Service.findById(serviceB._id);
    assert.equal(updatedB.status, 'degraded');

    // Admin simulates a critical failure -> service becomes down
    const adminRes = await request(app)
      .post('/api/v1/incidents/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        serviceId: serviceA._id.toString(),
        severity: 'critical',
      });
    assert.equal(adminRes.status, 201);
    assert.equal(adminRes.body.incident.severity, 'critical');
    assert.equal(adminRes.body.incident.source, 'simulation');
    assert.equal(adminRes.body.service.status, 'down');
    incidentAId = adminRes.body.incident._id;

    const updatedA = await Service.findById(serviceA._id);
    assert.equal(updatedA.status, 'down');

    // Prevent downgrading an already-down service to degraded
    const downgradeRes = await request(app)
      .post('/api/v1/incidents/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        serviceId: serviceA._id.toString(),
        severity: 'medium',
        targetStatus: 'degraded',
      });
    assert.equal(downgradeRes.status, 409);

    const stillDownA = await Service.findById(serviceA._id);
    assert.equal(stillDownA.status, 'down');
  });

  it('GET /api/v1/incidents and GET /api/v1/incidents/:id allow all roles and support filtering', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    for (const token of [adminToken, operatorToken, viewerToken]) {
      const listRes = await request(app)
        .get('/api/v1/incidents')
        .set('Authorization', `Bearer ${token}`);
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.count, 2);
    }

    const filteredRes = await request(app)
      .get(`/api/v1/incidents?status=open&severity=critical&service=${serviceA._id.toString()}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(filteredRes.status, 200);
    assert.equal(filteredRes.body.count, 1);
    assert.equal(filteredRes.body.incidents[0]._id, incidentAId);

    const badFilterRes = await request(app)
      .get('/api/v1/incidents?status=nonexistent')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(badFilterRes.status, 400);

    const detailRes = await request(app)
      .get(`/api/v1/incidents/${incidentBId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.incident._id, incidentBId);
    assert.equal(detailRes.body.incident.service._id, serviceB._id.toString());

    const badIdRes = await request(app)
      .get('/api/v1/incidents/invalid-id')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(badIdRes.status, 400);

    const notFoundRes = await request(app)
      .get('/api/v1/incidents/507f1f77bcf86cd799439999')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(notFoundRes.status, 404);
  });

  it('PATCH /api/v1/incidents/:id/status enforces RBAC and valid status transitions', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    // Viewer cannot update incident status
    const viewerRes = await request(app)
      .patch(`/api/v1/incidents/${incidentAId}/status`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ status: 'investigating' });
    assert.equal(viewerRes.status, 403);

    // Same-status transition rejected
    const sameStatusRes = await request(app)
      .patch(`/api/v1/incidents/${incidentAId}/status`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'open' });
    assert.equal(sameStatusRes.status, 409);

    // open -> investigating (operator)
    const invRes = await request(app)
      .patch(`/api/v1/incidents/${incidentAId}/status`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'investigating' });
    assert.equal(invRes.status, 200);
    assert.equal(invRes.body.incident.status, 'investigating');
    assert.equal(invRes.body.incident.resolvedAt, null);

    // investigating -> open rejected
    const backToOpenRes = await request(app)
      .patch(`/api/v1/incidents/${incidentAId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'open' });
    assert.equal(backToOpenRes.status, 409);

    // investigating -> escalated -> resolved (admin)
    const escRes = await request(app)
      .patch(`/api/v1/incidents/${incidentAId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'escalated' });
    assert.equal(escRes.status, 200);
    assert.equal(escRes.body.incident.status, 'escalated');

    const resolvedRes = await request(app)
      .patch(`/api/v1/incidents/${incidentAId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'resolved' });
    assert.equal(resolvedRes.status, 200);
    assert.equal(resolvedRes.body.incident.status, 'resolved');
    assert.ok(resolvedRes.body.incident.resolvedAt);

    // resolved -> investigating rejected (terminal state)
    const reopenRes = await request(app)
      .patch(`/api/v1/incidents/${incidentAId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'investigating' });
    assert.equal(reopenRes.status, 409);

    // Invalid ID & missing incident checks
    const badIdRes = await request(app)
      .patch('/api/v1/incidents/bad-id/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'resolved' });
    assert.equal(badIdRes.status, 400);

    const missingRes = await request(app)
      .patch('/api/v1/incidents/507f1f77bcf86cd799439999/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'resolved' });
    assert.equal(missingRes.status, 404);
  });
});
