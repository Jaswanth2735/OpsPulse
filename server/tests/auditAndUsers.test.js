const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const app = require('../src/app');
const User = require('../src/models/User');
const ActivityLog = require('../src/models/ActivityLog');
const {
  listAuditLogsSchema,
  listUsersSchema,
} = require('../src/middleware/validation');
const {
  logActivity,
  sanitizeMetadata,
} = require('../src/services/auditLogger');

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

describe('OpsPulse Audit Log & User Directory Tests (non-DB)', () => {
  it('Rejects unauthenticated requests to /api/v1/audit-logs and /api/v1/users with 401', async () => {
    const auditRes = await request(app).get('/api/v1/audit-logs');
    assert.equal(auditRes.status, 401);

    const usersRes = await request(app).get('/api/v1/users');
    assert.equal(usersRes.status, 401);
  });

  it('Rejects invalid JWT on /api/v1/audit-logs and /api/v1/users with 401', async () => {
    const badToken = jwt.sign(
      { userId: '507f1f77bcf86cd799439011', role: 'admin' },
      'wrong-secret',
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    const auditRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${badToken}`);
    assert.equal(auditRes.status, 401);

    const usersRes = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${badToken}`);
    assert.equal(usersRes.status, 401);
  });

  it('Validates pagination, enum, ObjectId, and date range filters on audit and user schemas', () => {
    assert.equal(
      listAuditLogsSchema.safeParse({
        query: {
          action: 'remediation_approved',
          targetType: 'RemediationExecution',
          actor: '507f1f77bcf86cd799439011',
          from: '2026-12-01',
          to: '2026-12-18',
          page: '1',
          limit: '25',
        },
      }).success,
      true
    );

    assert.equal(
      listAuditLogsSchema.safeParse({
        query: { action: 'unknown_action' },
      }).success,
      false
    );

    assert.equal(
      listAuditLogsSchema.safeParse({
        query: { actor: 'not-an-object-id' },
      }).success,
      false
    );

    assert.equal(
      listAuditLogsSchema.safeParse({
        query: { from: '2026-12-20', to: '2026-12-10' },
      }).success,
      false
    );

    assert.equal(
      listAuditLogsSchema.safeParse({
        query: { page: '0', limit: '25' },
      }).success,
      false
    );

    assert.equal(
      listAuditLogsSchema.safeParse({
        query: { limit: '101' },
      }).success,
      false
    );

    assert.equal(
      listUsersSchema.safeParse({
        query: { role: 'operator', page: '1', limit: '50' },
      }).success,
      true
    );

    assert.equal(
      listUsersSchema.safeParse({
        query: { role: 'superadmin' },
      }).success,
      false
    );

    assert.equal(
      listUsersSchema.safeParse({
        query: { page: '-1' },
      }).success,
      false
    );
  });

  it('sanitizeMetadata converts direct, nested, and arrayed ObjectIds to 24-hex strings while preserving ordinary objects and redacting secrets', () => {
    const directOid = new mongoose.Types.ObjectId();
    const nestedOid = new mongoose.Types.ObjectId();
    const arrayOidA = new mongoose.Types.ObjectId();
    const arrayOidB = new mongoose.Types.ObjectId();
    const itemOid = new mongoose.Types.ObjectId();

    // Verify direct ObjectId
    assert.equal(sanitizeMetadata(directOid), directOid.toHexString());
    assert.match(sanitizeMetadata(directOid), /^[a-f0-9]{24}$/);

    const sanitized = sanitizeMetadata({
      serviceId: directOid,
      nested: {
        incidentId: nestedOid,
        password: 'plain-password',
        authorization: 'Bearer secret',
      },
      relatedIds: [arrayOidA, arrayOidB],
      items: [
        { id: itemOid, apiKey: 'secret-key', cookie: 'sid=123', label: 'edge' },
      ],
      ordinaryNumericMap: { i0: 1, i1: 2, i2: 3, i3: 4 },
      fakeBsonWithoutMethod: { _bsontype: 'ObjectId', note: 'ordinary object' },
      jwt: 'hidden',
      secretToken: 'hidden',
    });

    assert.equal(sanitized.serviceId, directOid.toHexString());
    assert.equal(sanitized.nested.incidentId, nestedOid.toHexString());
    assert.deepEqual(sanitized.relatedIds, [
      arrayOidA.toHexString(),
      arrayOidB.toHexString(),
    ]);
    assert.deepEqual(sanitized.items, [
      { id: itemOid.toHexString(), label: 'edge' },
    ]);
    assert.deepEqual(sanitized.ordinaryNumericMap, { i0: 1, i1: 2, i2: 3, i3: 4 });
    assert.deepEqual(sanitized.fakeBsonWithoutMethod, {
      _bsontype: 'ObjectId',
      note: 'ordinary object',
    });
    assert.equal('password' in sanitized.nested, false);
    assert.equal('authorization' in sanitized.nested, false);
    assert.equal('jwt' in sanitized, false);
    assert.equal('secretToken' in sanitized, false);
  });
});

describe('OpsPulse Audit Log & User Directory Integration Tests (requires opspulse_test DB)', () => {
  let dbSkipReason = null;
  let adminUser;
  let operatorUser;
  let viewerUser;
  let adminToken;
  let operatorToken;
  let viewerToken;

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

      await ActivityLog.deleteMany({});
      await User.deleteMany({});

      adminUser = await User.create({
        name: 'Audit Admin',
        email: 'audit-admin@opspulse.com',
        password: 'adminTestPassword123!',
        role: 'admin',
      });
      operatorUser = await User.create({
        name: 'Audit Operator',
        email: 'audit-operator@opspulse.com',
        password: 'operatorTestPassword456!',
        role: 'operator',
      });
      viewerUser = await User.create({
        name: 'Audit Viewer',
        email: 'audit-viewer@opspulse.com',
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

      const targetA = new mongoose.Types.ObjectId();
      const targetB = new mongoose.Types.ObjectId();

      await ActivityLog.create([
        {
          action: 'incident_escalated',
          actor: operatorUser._id,
          targetType: 'Incident',
          targetId: targetA,
          summary: 'Escalated due to unknown pattern',
          metadata: {
            escalationReason: 'No rule matched',
            createdAtOverrideNote: 'oldest',
          },
          createdAt: new Date('2026-12-10T10:00:00.000Z'),
        },
        {
          action: 'escalation_assigned',
          actor: adminUser._id,
          targetType: 'Incident',
          targetId: targetA,
          summary: 'Assigned escalated incident to operator',
          metadata: {
            assignedTo: operatorUser._id.toString(),
          },
          createdAt: new Date('2026-12-12T10:00:00.000Z'),
        },
        {
          action: 'remediation_approved',
          actor: adminUser._id,
          targetType: 'RemediationExecution',
          targetId: targetB,
          summary: 'Approved rollback execution',
          metadata: {
            actionType: 'rollback_deployment',
            password: 'should-never-be-exposed',
            token: 'secret-jwt-value',
            nested: {
              api_key: 'top-secret',
              safeNote: 'verified-only',
            },
          },
          createdAt: new Date('2026-12-15T10:00:00.000Z'),
        },
      ]);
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
          await ActivityLog.deleteMany({});
          await User.deleteMany({});
        }
      } finally {
        await mongoose.connection.close();
      }
    }
  });

  it('Allows Admin, Operator, and Viewer to read newest-first paginated audit logs with sanitized metadata and safe actor fields', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    for (const token of [adminToken, operatorToken, viewerToken]) {
      const res = await request(app)
        .get('/api/v1/audit-logs?page=1&limit=2')
        .set('Authorization', `Bearer ${token}`);

      assert.equal(res.status, 200);
      assert.equal(res.body.count, 2);
      assert.equal(res.body.auditLogs.length, 2);
      assert.deepEqual(res.body.pagination, {
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
        hasNextPage: true,
        hasPrevPage: false,
      });

      // Sorted newest first
      assert.equal(res.body.auditLogs[0].action, 'remediation_approved');
      assert.equal(res.body.auditLogs[1].action, 'escalation_assigned');

      // Populated actor has only safe fields
      const actor = res.body.auditLogs[0].actor;
      assert.ok(actor);
      assert.equal(actor.name, 'Audit Admin');
      assert.equal(actor.email, 'audit-admin@opspulse.com');
      assert.equal(actor.role, 'admin');
      assert.equal('password' in actor, false);

      // Sensitive metadata stripped even if present in DB
      const meta = res.body.auditLogs[0].metadata;
      assert.equal(meta.actionType, 'rollback_deployment');
      assert.equal('password' in meta, false);
      assert.equal('token' in meta, false);
      assert.equal('api_key' in meta.nested, false);
      assert.equal(meta.nested.safeNote, 'verified-only');
    }

    // Page 2 returns remaining oldest item
    const page2 = await request(app)
      .get('/api/v1/audit-logs?page=2&limit=2')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(page2.status, 200);
    assert.equal(page2.body.count, 1);
    assert.equal(page2.body.auditLogs[0].action, 'incident_escalated');
    assert.equal(page2.body.pagination.hasNextPage, false);
    assert.equal(page2.body.pagination.hasPrevPage, true);
  });

  it('Filters audit logs by action, targetType, actor, and date range and rejects invalid query params', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const byAction = await request(app)
      .get('/api/v1/audit-logs?action=escalation_assigned')
      .set('Authorization', `Bearer ${operatorToken}`);
    assert.equal(byAction.status, 200);
    assert.equal(byAction.body.count, 1);
    assert.equal(byAction.body.auditLogs[0].action, 'escalation_assigned');

    const byTarget = await request(app)
      .get('/api/v1/audit-logs?targetType=Incident')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(byTarget.status, 200);
    assert.equal(byTarget.body.count, 2);

    const byActor = await request(app)
      .get(`/api/v1/audit-logs?actor=${operatorUser._id.toString()}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(byActor.status, 200);
    assert.equal(byActor.body.count, 1);
    assert.equal(byActor.body.auditLogs[0].actor.email, 'audit-operator@opspulse.com');

    const byDateRange = await request(app)
      .get('/api/v1/audit-logs?from=2026-12-11&to=2026-12-13')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(byDateRange.status, 200);
    assert.equal(byDateRange.body.count, 1);
    assert.equal(byDateRange.body.auditLogs[0].action, 'escalation_assigned');

    const invalidDateRange = await request(app)
      .get('/api/v1/audit-logs?from=2026-12-18&to=2026-12-01')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(invalidDateRange.status, 400);

    const invalidLimit = await request(app)
      .get('/api/v1/audit-logs?limit=250')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(invalidLimit.status, 400);
  });

  it('Enforces RBAC on /api/v1/users, supports role filtering and pagination, and excludes password hashes', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    // Viewer blocked with 403
    const viewerRes = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(viewerRes.status, 403);

    // Admin and Operator allowed
    for (const token of [adminToken, operatorToken]) {
      const res = await request(app)
        .get('/api/v1/users?page=1&limit=2')
        .set('Authorization', `Bearer ${token}`);

      assert.equal(res.status, 200);
      assert.equal(res.body.count, 2);
      assert.deepEqual(res.body.pagination, {
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
        hasNextPage: true,
        hasPrevPage: false,
      });

      for (const u of res.body.users) {
        assert.deepEqual(Object.keys(u).sort(), ['email', 'id', 'name', 'role']);
        assert.equal('password' in u, false);
      }
    }

    // Filter by role
    const operatorsOnly = await request(app)
      .get('/api/v1/users?role=operator')
      .set('Authorization', `Bearer ${operatorToken}`);
    assert.equal(operatorsOnly.status, 200);
    assert.equal(operatorsOnly.body.count, 1);
    assert.equal(operatorsOnly.body.users[0].email, 'audit-operator@opspulse.com');

    // Invalid role filter -> 400
    const badRole = await request(app)
      .get('/api/v1/users?role=owner')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(badRole.status, 400);
  });

  it('Serializes ObjectIds in audit metadata as 24-hex strings via logActivity and GET /api/v1/audit-logs', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const svcOid = new mongoose.Types.ObjectId();
    const childOid = new mongoose.Types.ObjectId();
    const rawOid = new mongoose.Types.ObjectId();
    const incTargetOid = new mongoose.Types.ObjectId();

    await logActivity({
      action: 'escalation_assigned',
      actorId: adminUser._id,
      targetType: 'Incident',
      targetId: incTargetOid,
      summary: 'Assigned escalation with ObjectId metadata',
      metadata: {
        serviceId: svcOid,
        nested: {
          childServiceId: childOid,
          token: 'secret-token',
        },
        linkedIds: [svcOid, childOid],
        password: 'secret-password',
      },
    });

    // Also simulate a document containing raw BSON ObjectId stored directly without logActivity
    await ActivityLog.create({
      action: 'incident_escalated',
      actor: operatorUser._id,
      targetType: 'Incident',
      targetId: incTargetOid,
      summary: 'Escalation with raw BSON ObjectId metadata',
      metadata: {
        serviceId: rawOid,
        ordinaryMap: { i0: 10, i1: 20 },
      },
    });

    const res = await request(app)
      .get(`/api/v1/audit-logs?action=escalation_assigned&actor=${adminUser._id.toString()}`)
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(res.status, 200);
    const logged = res.body.auditLogs.find(
      (entry) => entry.summary === 'Assigned escalation with ObjectId metadata'
    );
    assert.ok(logged);
    assert.equal(typeof logged.metadata.serviceId, 'string');
    assert.equal(logged.metadata.serviceId, svcOid.toHexString());
    assert.equal(logged.metadata.nested.childServiceId, childOid.toHexString());
    assert.deepEqual(logged.metadata.linkedIds, [
      svcOid.toHexString(),
      childOid.toHexString(),
    ]);
    assert.equal('password' in logged.metadata, false);
    assert.equal('token' in logged.metadata.nested, false);

    const rawRes = await request(app)
      .get(`/api/v1/audit-logs?action=incident_escalated&actor=${operatorUser._id.toString()}`)
      .set('Authorization', `Bearer ${viewerToken}`);

    assert.equal(rawRes.status, 200);
    const rawLogged = rawRes.body.auditLogs.find(
      (entry) => entry.summary === 'Escalation with raw BSON ObjectId metadata'
    );
    assert.ok(rawLogged);
    assert.equal(typeof rawLogged.metadata.serviceId, 'string');
    assert.equal(rawLogged.metadata.serviceId, rawOid.toHexString());
    assert.deepEqual(rawLogged.metadata.ordinaryMap, { i0: 10, i1: 20 });
  });
});
