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
const RemediationRule = require('../src/models/RemediationRule');
const RemediationExecution = require('../src/models/RemediationExecution');
const ActivityLog = require('../src/models/ActivityLog');
const { sanitizeMetadata } = require('../src/services/auditLogger');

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

describe('OpsPulse Approval, Escalation & Audit Tests (non-DB)', () => {
  it('Rejects unauthenticated requests to approval and escalation endpoints with 401', async () => {
    const validId = '507f1f77bcf86cd799439011';

    const approveRes = await request(app).post(`/api/v1/remediations/${validId}/approve`);
    assert.equal(approveRes.status, 401);

    const rejectRes = await request(app)
      .post(`/api/v1/remediations/${validId}/reject`)
      .send({ reason: 'Not safe' });
    assert.equal(rejectRes.status, 401);

    const escalatedRes = await request(app).get('/api/v1/incidents/escalated');
    assert.equal(escalatedRes.status, 401);

    const updateEscRes = await request(app)
      .patch(`/api/v1/incidents/${validId}/escalation`)
      .send({ escalationReason: 'Needs SRE' });
    assert.equal(updateEscRes.status, 401);
  });

  it('sanitizeMetadata strips passwords, tokens, and secret keys from audit metadata', () => {
    const sanitized = sanitizeMetadata({
      reason: 'High traffic freeze',
      password: 'plainPassword123',
      jwtToken: 'eyJ...',
      nested: {
        secretKey: 'supersecret',
        authorization: 'Bearer abc',
        serviceId: 'svc-1',
      },
    });

    assert.equal(sanitized.reason, 'High traffic freeze');
    assert.equal('password' in sanitized, false);
    assert.equal('jwtToken' in sanitized, false);
    assert.equal('secretKey' in sanitized.nested, false);
    assert.equal('authorization' in sanitized.nested, false);
    assert.equal(sanitized.nested.serviceId, 'svc-1');
  });
});

describe('OpsPulse Approval, Escalation & Audit Integration Tests (requires opspulse_test DB)', () => {
  let dbSkipReason = null;
  let adminUser;
  let operatorA;
  let operatorB;
  let viewerUser;
  let adminToken;
  let operatorAToken;
  let operatorBToken;
  let viewerToken;
  let prodService;
  let riskyRule;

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
      await RemediationExecution.deleteMany({});
      await RemediationRule.deleteMany({});
      await Incident.deleteMany({});
      await Service.deleteMany({});
      await User.deleteMany({});

      adminUser = await User.create({
        name: 'Approval Admin',
        email: 'app-admin@opspulse.com',
        password: 'adminTestPassword123!',
        role: 'admin',
      });
      operatorA = await User.create({
        name: 'Operator Alpha',
        email: 'app-op-a@opspulse.com',
        password: 'operatorTestPassword456!',
        role: 'operator',
      });
      operatorB = await User.create({
        name: 'Operator Beta',
        email: 'app-op-b@opspulse.com',
        password: 'operatorTestPassword789!',
        role: 'operator',
      });
      viewerUser = await User.create({
        name: 'Approval Viewer',
        email: 'app-viewer@opspulse.com',
        password: 'viewerTestPassword123!',
        role: 'viewer',
      });

      adminToken = jwt.sign(
        { userId: adminUser._id, role: adminUser.role },
        TEST_JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );
      operatorAToken = jwt.sign(
        { userId: operatorA._id, role: operatorA.role },
        TEST_JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );
      operatorBToken = jwt.sign(
        { userId: operatorB._id, role: operatorB.role },
        TEST_JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );
      viewerToken = jwt.sign(
        { userId: viewerUser._id, role: viewerUser.role },
        TEST_JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );

      prodService = await Service.create({
        name: 'Billing Core',
        environment: 'production',
        status: 'down',
        criticality: 'critical',
        createdBy: adminUser._id,
      });

      riskyRule = await RemediationRule.create({
        name: 'Risky Deployment Rollback',
        matchingSeverity: ['critical'],
        matchingCharacteristics: {
          titleKeywords: ['deployment'],
          environments: ['production'],
        },
        actionType: 'rollback_deployment',
        riskLevel: 'risky',
        enabled: true,
        confidenceThreshold: 0.7,
        minEvidenceCount: 2,
      });

      const histIncident = await Incident.create({
        service: prodService._id,
        title: 'Baseline rollback incident',
        severity: 'critical',
        status: 'resolved',
        source: 'monitoring',
      });

      for (let i = 0; i < 2; i += 1) {
        await RemediationExecution.create({
          incident: histIncident._id,
          service: prodService._id,
          rule: riskyRule._id,
          actionType: riskyRule.actionType,
          riskLevel: riskyRule.riskLevel,
          status: 'succeeded',
          confidenceScore: 1,
          evidenceCount: 2,
        });
      }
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
          await RemediationExecution.deleteMany({});
          await RemediationRule.deleteMany({});
          await Incident.deleteMany({});
          await Service.deleteMany({});
          await User.deleteMany({});
        }
      } finally {
        await mongoose.connection.close();
      }
    }
  });

  it('Prevents self-approval/self-rejection, enforces viewer restrictions, and allows Admin approval execution with audit logs', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    await Service.findByIdAndUpdate(prodService._id, { status: 'down' });
    const incident = await Incident.create({
      service: prodService._id,
      title: 'Failed deployment regression',
      severity: 'critical',
      status: 'open',
      source: 'simulation',
    });

    // Operator A triggers diagnosis -> pending_approval
    const diagRes = await request(app)
      .post(`/api/v1/incidents/${incident._id.toString()}/diagnose`)
      .set('Authorization', `Bearer ${operatorAToken}`)
      .send({});
    assert.equal(diagRes.status, 200);
    assert.equal(diagRes.body.outcome, 'pending_approval');
    const remId = diagRes.body.remediation._id;

    // Self-approval & self-rejection blocked
    const selfApproveRes = await request(app)
      .post(`/api/v1/remediations/${remId}/approve`)
      .set('Authorization', `Bearer ${operatorAToken}`);
    assert.equal(selfApproveRes.status, 403);

    const selfRejectRes = await request(app)
      .post(`/api/v1/remediations/${remId}/reject`)
      .set('Authorization', `Bearer ${operatorAToken}`)
      .send({ reason: 'Self reject attempt' });
    assert.equal(selfRejectRes.status, 403);

    // Viewer blocked
    const viewerApproveRes = await request(app)
      .post(`/api/v1/remediations/${remId}/approve`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(viewerApproveRes.status, 403);

    const viewerRejectRes = await request(app)
      .post(`/api/v1/remediations/${remId}/reject`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ reason: 'Viewer cannot reject' });
    assert.equal(viewerRejectRes.status, 403);

    // Admin approves Operator A's pending remediation
    const approveRes = await request(app)
      .post(`/api/v1/remediations/${remId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.outcome, 'executed');
    assert.equal(approveRes.body.remediation.status, 'succeeded');
    assert.equal(approveRes.body.remediation.approvedBy._id, adminUser._id.toString());
    assert.ok(approveRes.body.remediation.approvedAt);
    assert.equal(approveRes.body.remediation.verificationResult.verified, true);
    assert.equal(approveRes.body.service.status, 'healthy');
    assert.equal(approveRes.body.incident.status, 'resolved');

    // Repeated approval rejected
    const repeatApproveRes = await request(app)
      .post(`/api/v1/remediations/${remId}/approve`)
      .set('Authorization', `Bearer ${operatorBToken}`);
    assert.equal(repeatApproveRes.status, 409);

    // Verify audit logs for approval and execution
    const logs = await ActivityLog.find({ targetId: remId }).sort({ createdAt: 1 });
    assert.equal(logs.length, 2);
    assert.equal(logs[0].action, 'remediation_approved');
    assert.equal(logs[0].actor.toString(), adminUser._id.toString());
    assert.equal(logs[1].action, 'remediation_executed');
    assert.equal(logs[1].metadata.verified, true);
  });

  it('Allows Operator approval, handles rejection with required reason, prevents post-rejection execution, and checks invalid IDs', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    // Operator B can approve Admin's risky remediation
    await Service.findByIdAndUpdate(prodService._id, { status: 'down' });
    const inc1 = await Incident.create({
      service: prodService._id,
      title: 'Canary deployment stall',
      severity: 'critical',
      status: 'open',
      source: 'simulation',
    });

    const diag1 = await request(app)
      .post(`/api/v1/incidents/${inc1._id.toString()}/diagnose`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(diag1.status, 200);
    const rem1Id = diag1.body.remediation._id;

    const opApprove = await request(app)
      .post(`/api/v1/remediations/${rem1Id}/approve`)
      .set('Authorization', `Bearer ${operatorBToken}`);
    assert.equal(opApprove.status, 200);
    assert.equal(opApprove.body.remediation.status, 'succeeded');
    assert.equal(opApprove.body.remediation.approvedBy._id, operatorB._id.toString());

    // Rejection workflow
    await Service.findByIdAndUpdate(prodService._id, { status: 'down' });
    const inc2 = await Incident.create({
      service: prodService._id,
      title: 'Peak deployment anomaly',
      severity: 'critical',
      status: 'open',
      source: 'simulation',
    });

    const diag2 = await request(app)
      .post(`/api/v1/incidents/${inc2._id.toString()}/diagnose`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(diag2.status, 200);
    const rem2Id = diag2.body.remediation._id;

    // Missing rejection reason -> 400
    const missingReasonRes = await request(app)
      .post(`/api/v1/remediations/${rem2Id}/reject`)
      .set('Authorization', `Bearer ${operatorAToken}`)
      .send({});
    assert.equal(missingReasonRes.status, 400);

    const rejectRes = await request(app)
      .post(`/api/v1/remediations/${rem2Id}/reject`)
      .set('Authorization', `Bearer ${operatorAToken}`)
      .send({ reason: 'Change freeze in effect' });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.body.outcome, 'rejected');
    assert.equal(rejectRes.body.remediation.status, 'rejected');
    assert.equal(rejectRes.body.remediation.rejectionReason, 'Change freeze in effect');
    assert.equal(rejectRes.body.remediation.rejectedBy._id, operatorA._id.toString());
    assert.ok(rejectRes.body.remediation.rejectedAt);
    assert.equal(rejectRes.body.incident.status, 'escalated');

    // Service must remain down (never executed)
    const serviceAfterReject = await Service.findById(prodService._id);
    assert.equal(serviceAfterReject.status, 'down');

    // Cannot approve, reject again, or execute a rejected remediation
    const approveRejectedRes = await request(app)
      .post(`/api/v1/remediations/${rem2Id}/approve`)
      .set('Authorization', `Bearer ${operatorBToken}`);
    assert.equal(approveRejectedRes.status, 409);

    const execRejectedRes = await request(app)
      .post(`/api/v1/remediations/${rem2Id}/execute`)
      .set('Authorization', `Bearer ${operatorBToken}`);
    assert.equal(execRejectedRes.status, 403);

    // Invalid/missing IDs
    const badIdApprove = await request(app)
      .post('/api/v1/remediations/invalid-id/approve')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(badIdApprove.status, 400);

    const missingApprove = await request(app)
      .post('/api/v1/remediations/507f1f77bcf86cd799439999/approve')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(missingApprove.status, 404);

    // Rejection audit log recorded
    const rejectLog = await ActivityLog.findOne({
      targetId: rem2Id,
      action: 'remediation_rejected',
    });
    assert.ok(rejectLog);
    assert.equal(rejectLog.metadata.reason, 'Change freeze in effect');
  });

  it('Manages incident escalation, assignment, invalid user rejection, listing, and audit logs', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const openIncident = await Incident.create({
      service: prodService._id,
      title: 'Manual escalation candidate',
      severity: 'high',
      status: 'open',
      source: 'monitoring',
    });

    // Viewer cannot modify escalation
    const viewerEscPatch = await request(app)
      .patch(`/api/v1/incidents/${openIncident._id.toString()}/escalation`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ escalationReason: 'Viewer attempt' });
    assert.equal(viewerEscPatch.status, 403);

    // Invalid assigned user ID format -> 400
    const badUserFormatRes = await request(app)
      .patch(`/api/v1/incidents/${openIncident._id.toString()}/escalation`)
      .set('Authorization', `Bearer ${operatorAToken}`)
      .send({ assignedTo: 'not-a-user-id' });
    assert.equal(badUserFormatRes.status, 400);

    // Nonexistent assigned user -> 404
    const missingUserRes = await request(app)
      .patch(`/api/v1/incidents/${openIncident._id.toString()}/escalation`)
      .set('Authorization', `Bearer ${operatorAToken}`)
      .send({ assignedTo: '507f1f77bcf86cd799439999' });
    assert.equal(missingUserRes.status, 404);

    // Escalate and assign to Operator B
    const escRes = await request(app)
      .patch(`/api/v1/incidents/${openIncident._id.toString()}/escalation`)
      .set('Authorization', `Bearer ${operatorAToken}`)
      .send({
        escalationReason: 'Requires database specialist',
        assignedTo: operatorB._id.toString(),
        escalationNotes: 'Check primary replica lag',
      });
    assert.equal(escRes.status, 200);
    assert.equal(escRes.body.incident.status, 'escalated');
    assert.equal(escRes.body.incident.escalationReason, 'Requires database specialist');
    assert.equal(escRes.body.incident.escalationNotes, 'Check primary replica lag');
    assert.equal(escRes.body.incident.escalatedBy._id, operatorA._id.toString());
    assert.equal(escRes.body.incident.assignedTo._id, operatorB._id.toString());
    assert.ok(escRes.body.incident.escalatedAt);

    // Viewer, Operator, and Admin can read escalated incidents
    const viewerListEsc = await request(app)
      .get(`/api/v1/incidents/escalated?assignedTo=${operatorB._id.toString()}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(viewerListEsc.status, 200);
    assert.ok(
      viewerListEsc.body.incidents.some((inc) => inc._id === openIncident._id.toString())
    );

    // Verify audit events for escalation and assignment
    const escLog = await ActivityLog.findOne({
      targetId: openIncident._id,
      action: 'incident_escalated',
    });
    assert.ok(escLog);

    const assignLog = await ActivityLog.findOne({
      targetId: openIncident._id,
      action: 'escalation_assigned',
    });
    assert.ok(assignLog);
    assert.equal(assignLog.metadata.assignedTo, operatorB._id.toString());

    // Cannot escalate a resolved incident
    const resolvedIncident = await Incident.create({
      service: prodService._id,
      title: 'Already resolved incident',
      severity: 'low',
      status: 'resolved',
      resolvedAt: new Date(),
      source: 'monitoring',
    });
    const resolvedEscRes = await request(app)
      .patch(`/api/v1/incidents/${resolvedIncident._id.toString()}/escalation`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ escalationReason: 'Too late' });
    assert.equal(resolvedEscRes.status, 409);
  });
});
