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
const { doesRuleMatchIncident } = require('../src/services/diagnosisEngine');
const { controlledServiceAdapter } = require('../src/services/remediationAdapter');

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

describe('OpsPulse Remediation & Diagnosis Tests (non-DB)', () => {
  it('Rejects unauthenticated requests to diagnosis and remediation endpoints with 401', async () => {
    const validId = '507f1f77bcf86cd799439011';

    const diagRes = await request(app).post(`/api/v1/incidents/${validId}/diagnose`).send({});
    assert.equal(diagRes.status, 401);

    const listRes = await request(app).get('/api/v1/remediations');
    assert.equal(listRes.status, 401);

    const getRes = await request(app).get(`/api/v1/remediations/${validId}`);
    assert.equal(getRes.status, 401);

    const execRes = await request(app).post(`/api/v1/remediations/${validId}/execute`);
    assert.equal(execRes.status, 401);
  });

  it('Rejects invalid JWT on /api/v1/remediations with 401', async () => {
    const badToken = jwt.sign(
      { userId: '507f1f77bcf86cd799439011', role: 'admin' },
      'wrong-secret',
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    const res = await request(app)
      .get('/api/v1/remediations')
      .set('Authorization', `Bearer ${badToken}`);
    assert.equal(res.status, 401);
  });

  it('RemediationRule and RemediationExecution schemas validate enums, thresholds, and counts', async () => {
    const invalidRule = new RemediationRule({
      name: 'Bad Rule',
      matchingSeverity: [],
      actionType: 'drop_database',
      riskLevel: 'extreme',
      confidenceThreshold: 1.5,
      minEvidenceCount: 1.5,
    });

    await assert.rejects(
      () => invalidRule.validate(),
      (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(err.errors.matchingSeverity);
        assert.ok(err.errors.actionType);
        assert.ok(err.errors.riskLevel);
        assert.ok(err.errors.confidenceThreshold);
        assert.ok(err.errors.minEvidenceCount);
        return true;
      }
    );

    const invalidExecution = new RemediationExecution({
      actionType: 'invalid_action',
      riskLevel: 'moderate',
      status: 'done',
      confidenceScore: -0.1,
      evidenceCount: -1,
    });

    await assert.rejects(
      () => invalidExecution.validate(),
      (err) => {
        assert.equal(err.name, 'ValidationError');
        assert.ok(err.errors.incident);
        assert.ok(err.errors.service);
        assert.ok(err.errors.rule);
        assert.ok(err.errors.actionType);
        assert.ok(err.errors.riskLevel);
        assert.ok(err.errors.status);
        assert.ok(err.errors.confidenceScore);
        assert.ok(err.errors.evidenceCount);
        return true;
      }
    );
  });

  it('doesRuleMatchIncident deterministically evaluates severity and incident/service characteristics', () => {
    const rule = {
      enabled: true,
      matchingSeverity: ['high', 'critical'],
      matchingCharacteristics: {
        titleKeywords: ['memory', 'oom'],
        sources: ['simulation'],
        environments: ['production'],
        serviceStatuses: ['degraded', 'down'],
        serviceCriticalities: ['high', 'critical'],
      },
    };

    const incident = {
      title: 'OOM heap pressure',
      description: 'Worker exhausted memory',
      severity: 'high',
      source: 'simulation',
    };

    const service = {
      environment: 'production',
      status: 'degraded',
      criticality: 'critical',
    };

    const match = doesRuleMatchIncident(rule, incident, service);
    assert.equal(match.matched, true);
    assert.equal(match.specificity, 6);

    const wrongEnv = doesRuleMatchIncident(rule, incident, { ...service, environment: 'staging' });
    assert.equal(wrongEnv.matched, false);

    const disabled = doesRuleMatchIncident({ ...rule, enabled: false }, incident, service);
    assert.equal(disabled.matched, false);
  });
});

describe('OpsPulse Diagnosis & Remediation Integration Tests (requires opspulse_test DB)', () => {
  let dbSkipReason = null;
  let adminUser;
  let operatorUser;
  let viewerUser;
  let adminToken;
  let operatorToken;
  let viewerToken;
  let prodService;
  let stagingService;
  let safeCacheRule;
  let riskyRollbackRule;
  let lowConfidenceRule;
  let safeRemediationId;
  let riskyRemediationId;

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

      await RemediationExecution.deleteMany({});
      await RemediationRule.deleteMany({});
      await Incident.deleteMany({});
      await Service.deleteMany({});
      await User.deleteMany({});

      adminUser = await User.create({
        name: 'Remediation Admin',
        email: 'rem-admin@opspulse.com',
        password: 'adminTestPassword123!',
        role: 'admin',
      });
      operatorUser = await User.create({
        name: 'Remediation Operator',
        email: 'rem-operator@opspulse.com',
        password: 'operatorTestPassword456!',
        role: 'operator',
      });
      viewerUser = await User.create({
        name: 'Remediation Viewer',
        email: 'rem-viewer@opspulse.com',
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

      prodService = await Service.create({
        name: 'Orders API',
        environment: 'production',
        status: 'degraded',
        criticality: 'critical',
        createdBy: adminUser._id,
      });

      stagingService = await Service.create({
        name: 'Cache Worker',
        environment: 'staging',
        status: 'degraded',
        criticality: 'medium',
        createdBy: operatorUser._id,
      });

      safeCacheRule = await RemediationRule.create({
        name: 'Safe Clear Cache Rule',
        description: 'Clear cache on cache saturation',
        matchingSeverity: ['medium', 'high'],
        matchingCharacteristics: {
          titleKeywords: ['cache'],
          serviceStatuses: ['degraded'],
        },
        actionType: 'clear_cache',
        riskLevel: 'safe',
        enabled: true,
        confidenceThreshold: 0.75,
        minEvidenceCount: 3,
      });

      riskyRollbackRule = await RemediationRule.create({
        name: 'Risky Rollback Deployment Rule',
        description: 'Rollback deployment on critical outage',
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

      lowConfidenceRule = await RemediationRule.create({
        name: 'Low Confidence Restart Rule',
        description: 'Restart service on connection pool exhaustion',
        matchingSeverity: ['high'],
        matchingCharacteristics: {
          titleKeywords: ['pool'],
        },
        actionType: 'restart_service',
        riskLevel: 'safe',
        enabled: true,
        confidenceThreshold: 0.8,
        minEvidenceCount: 2,
      });

      const historicalIncident = await Incident.create({
        service: stagingService._id,
        title: 'Historical baseline incident',
        severity: 'medium',
        status: 'resolved',
        source: 'monitoring',
      });

      // Seed historical evidence:
      // safeCacheRule: 4 succeeded, 1 failed => evidenceCount=5, confidenceScore=0.80 (>=0.75, >=3)
      const safeHistory = ['succeeded', 'succeeded', 'succeeded', 'succeeded', 'failed'];
      for (const status of safeHistory) {
        await RemediationExecution.create({
          incident: historicalIncident._id,
          service: stagingService._id,
          rule: safeCacheRule._id,
          actionType: safeCacheRule.actionType,
          riskLevel: safeCacheRule.riskLevel,
          status,
          confidenceScore: 0.8,
          evidenceCount: 5,
        });
      }

      // riskyRollbackRule: 3 succeeded => evidenceCount=3, confidenceScore=1.00 (>=0.70, >=2)
      for (let i = 0; i < 3; i += 1) {
        await RemediationExecution.create({
          incident: historicalIncident._id,
          service: prodService._id,
          rule: riskyRollbackRule._id,
          actionType: riskyRollbackRule.actionType,
          riskLevel: riskyRollbackRule.riskLevel,
          status: 'succeeded',
          confidenceScore: 1.0,
          evidenceCount: 3,
        });
      }

      // lowConfidenceRule: 1 succeeded, 2 failed => evidenceCount=3, confidenceScore=0.3333 (<0.80)
      for (const status of ['succeeded', 'failed', 'failed']) {
        await RemediationExecution.create({
          incident: historicalIncident._id,
          service: stagingService._id,
          rule: lowConfidenceRule._id,
          actionType: lowConfidenceRule.actionType,
          riskLevel: lowConfidenceRule.riskLevel,
          status,
          confidenceScore: 0.3333,
          evidenceCount: 3,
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

  it('Enforces RBAC on diagnose, execute, and read endpoints', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const incident = await Incident.create({
      service: stagingService._id,
      title: 'Cache latency spike',
      severity: 'medium',
      status: 'open',
      source: 'simulation',
    });

    const viewerDiag = await request(app)
      .post(`/api/v1/incidents/${incident._id.toString()}/diagnose`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({});
    assert.equal(viewerDiag.status, 403);

    const viewerList = await request(app)
      .get('/api/v1/remediations')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(viewerList.status, 200);

    const badIdDiag = await request(app)
      .post('/api/v1/incidents/invalid-id/diagnose')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(badIdDiag.status, 400);

    const missingIdDiag = await request(app)
      .post('/api/v1/incidents/507f1f77bcf86cd799439999/diagnose')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(missingIdDiag.status, 404);
  });

  it('Escalates unknown incidents and incidents below confidence or evidence thresholds', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    // Unknown incident (no rule matches)
    const unknownIncident = await Incident.create({
      service: prodService._id,
      title: 'Unrecognized DNS anomaly',
      severity: 'low',
      status: 'open',
      source: 'monitoring',
    });

    const unknownRes = await request(app)
      .post(`/api/v1/incidents/${unknownIncident._id.toString()}/diagnose`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({});
    assert.equal(unknownRes.status, 200);
    assert.equal(unknownRes.body.outcome, 'escalated');
    assert.equal(unknownRes.body.remediation, null);
    assert.equal(unknownRes.body.incident.status, 'escalated');

    // Low confidence incident (matches lowConfidenceRule with 0.3333 < 0.80)
    const lowConfIncident = await Incident.create({
      service: stagingService._id,
      title: 'Connection pool exhaustion',
      severity: 'high',
      status: 'open',
      source: 'simulation',
    });

    const lowConfRes = await request(app)
      .post(`/api/v1/incidents/${lowConfIncident._id.toString()}/diagnose`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(lowConfRes.status, 200);
    assert.equal(lowConfRes.body.outcome, 'escalated');
    assert.equal(lowConfRes.body.incident.status, 'escalated');
    assert.equal(lowConfRes.body.evaluations[0].confidenceScore, 0.3333);
    assert.equal(lowConfRes.body.evaluations[0].meetsConfidence, false);

    // Insufficient evidence rule (minEvidenceCount=2, 0 historical records)
    await RemediationRule.create({
      name: 'Insufficient Evidence Rule',
      matchingSeverity: ['low'],
      matchingCharacteristics: { titleKeywords: ['disk'] },
      actionType: 'clear_cache',
      riskLevel: 'safe',
      enabled: true,
      confidenceThreshold: 0.5,
      minEvidenceCount: 2,
    });

    const lowEvidenceIncident = await Incident.create({
      service: stagingService._id,
      title: 'Disk temp buffer warning',
      severity: 'low',
      status: 'open',
      source: 'monitoring',
    });

    const lowEvidenceRes = await request(app)
      .post(`/api/v1/incidents/${lowEvidenceIncident._id.toString()}/diagnose`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(lowEvidenceRes.status, 200);
    assert.equal(lowEvidenceRes.body.outcome, 'escalated');
    assert.equal(lowEvidenceRes.body.evaluations[0].evidenceCount, 0);
    assert.equal(lowEvidenceRes.body.evaluations[0].meetsMinEvidence, false);
  });

  it('Automatically executes safe eligible remediation, verifies service health, and resolves incident', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    await Service.findByIdAndUpdate(stagingService._id, { status: 'degraded' });
    const incident = await Incident.create({
      service: stagingService._id,
      title: 'Cache stampede on staging worker',
      severity: 'high',
      status: 'open',
      source: 'simulation',
    });

    const res = await request(app)
      .post(`/api/v1/incidents/${incident._id.toString()}/diagnose`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({});

    assert.equal(res.status, 200);
    assert.equal(res.body.outcome, 'executed');
    assert.equal(res.body.remediation.status, 'succeeded');
    assert.equal(res.body.remediation.actionType, 'clear_cache');
    assert.equal(res.body.remediation.riskLevel, 'safe');
    assert.equal(res.body.remediation.confidenceScore, 0.8);
    assert.equal(res.body.remediation.evidenceCount, 5);
    assert.equal(res.body.remediation.verificationResult.verified, true);
    assert.equal(res.body.remediation.verificationResult.previousServiceStatus, 'degraded');
    assert.equal(res.body.remediation.verificationResult.observedServiceStatus, 'healthy');
    assert.ok(res.body.remediation.startedAt);
    assert.ok(res.body.remediation.completedAt);
    assert.equal(res.body.incident.status, 'resolved');
    assert.ok(res.body.incident.resolvedAt);
    assert.equal(res.body.service.status, 'healthy');

    safeRemediationId = res.body.remediation._id;

    // Diagnosing a non-open incident must be rejected
    const rediagnoseRes = await request(app)
      .post(`/api/v1/incidents/${incident._id.toString()}/diagnose`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(rediagnoseRes.status, 409);
  });

  it('Keeps risky actions pending_approval regardless of 100% historical confidence and blocks direct execute', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    await Service.findByIdAndUpdate(prodService._id, { status: 'down' });
    const criticalIncident = await Incident.create({
      service: prodService._id,
      title: 'Bad deployment caused crash loop',
      severity: 'critical',
      status: 'open',
      source: 'simulation',
    });

    const diagRes = await request(app)
      .post(`/api/v1/incidents/${criticalIncident._id.toString()}/diagnose`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});

    assert.equal(diagRes.status, 200);
    assert.equal(diagRes.body.outcome, 'pending_approval');
    assert.equal(diagRes.body.remediation.status, 'pending_approval');
    assert.equal(diagRes.body.remediation.riskLevel, 'risky');
    assert.equal(diagRes.body.remediation.confidenceScore, 1);
    assert.equal(diagRes.body.remediation.evidenceCount, 3);
    assert.equal(diagRes.body.incident.status, 'investigating');

    const serviceStillDown = await Service.findById(prodService._id);
    assert.equal(serviceStillDown.status, 'down');

    riskyRemediationId = diagRes.body.remediation._id;

    // Direct execution of risky remediation must be blocked
    const execRiskyRes = await request(app)
      .post(`/api/v1/remediations/${riskyRemediationId}/execute`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(execRiskyRes.status, 403);
  });

  it('Supports GET /api/v1/remediations, GET /api/v1/remediations/:id, and POST /execute for safe eligible remediations', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    const listRes = await request(app)
      .get('/api/v1/remediations?riskLevel=risky&status=pending_approval')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.count, 1);
    assert.equal(listRes.body.remediations[0]._id, riskyRemediationId);

    const detailRes = await request(app)
      .get(`/api/v1/remediations/${safeRemediationId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.remediation._id, safeRemediationId);

    const badIdRes = await request(app)
      .get('/api/v1/remediations/invalid-id')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(badIdRes.status, 400);

    const notFoundRes = await request(app)
      .get('/api/v1/remediations/507f1f77bcf86cd799439999')
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(notFoundRes.status, 404);

    // Re-executing an already succeeded remediation returns 409
    const reExecRes = await request(app)
      .post(`/api/v1/remediations/${safeRemediationId}/execute`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(reExecRes.status, 409);

    // Diagnose with autoExecute: false, then execute manually via /execute
    await Service.findByIdAndUpdate(stagingService._id, { status: 'degraded' });
    const queuedIncident = await Incident.create({
      service: stagingService._id,
      title: 'Cache pressure requires manual safe run',
      severity: 'medium',
      status: 'open',
      source: 'simulation',
    });

    const queuedDiag = await request(app)
      .post(`/api/v1/incidents/${queuedIncident._id.toString()}/diagnose`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ autoExecute: false });
    assert.equal(queuedDiag.status, 200);
    assert.equal(queuedDiag.body.outcome, 'pending_approval');
    assert.equal(queuedDiag.body.remediation.riskLevel, 'safe');

    const queuedId = queuedDiag.body.remediation._id;

    const viewerExec = await request(app)
      .post(`/api/v1/remediations/${queuedId}/execute`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(viewerExec.status, 403);

    const opExec = await request(app)
      .post(`/api/v1/remediations/${queuedId}/execute`)
      .set('Authorization', `Bearer ${operatorToken}`);
    assert.equal(opExec.status, 200);
    assert.equal(opExec.body.outcome, 'executed');
    assert.equal(opExec.body.remediation.status, 'succeeded');
    assert.equal(opExec.body.remediation.verificationResult.verified, true);
    assert.equal(opExec.body.incident.status, 'resolved');
    assert.equal(opExec.body.service.status, 'healthy');
  });

  it('Records failed status, verification failure, error summary, and escalates incident when remediation fails', async (t) => {
    if (dbSkipReason) return t.skip(dbSkipReason);

    await Service.findByIdAndUpdate(stagingService._id, { status: 'degraded' });
    const failIncident = await Incident.create({
      service: stagingService._id,
      title: 'Cache flush failure scenario',
      severity: 'high',
      status: 'open',
      source: 'simulation',
    });

    const origExecuteAction = controlledServiceAdapter.executeAction;
    try {
      // Simulate adapter failure where service remains degraded
      controlledServiceAdapter.executeAction = async () => {
        throw new Error('Simulated adapter timeout during cache flush');
      };

      const failRes = await request(app)
        .post(`/api/v1/incidents/${failIncident._id.toString()}/diagnose`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});

      assert.equal(failRes.status, 200);
      assert.equal(failRes.body.outcome, 'execution_failed');
      assert.equal(failRes.body.remediation.status, 'failed');
      assert.equal(
        failRes.body.remediation.errorSummary,
        'Simulated adapter timeout during cache flush'
      );
      assert.equal(failRes.body.remediation.verificationResult.verified, false);
      assert.equal(
        failRes.body.remediation.verificationResult.observedServiceStatus,
        'degraded'
      );
      assert.equal(failRes.body.incident.status, 'escalated');
      assert.equal(failRes.body.service.status, 'degraded');
    } finally {
      controlledServiceAdapter.executeAction = origExecuteAction;
    }
  });
});
