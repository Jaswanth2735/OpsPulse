const mongoose = require('mongoose');
const Incident = require('../models/Incident');
const Service = require('../models/Service');
const RemediationRule = require('../models/RemediationRule');
const RemediationExecution = require('../models/RemediationExecution');
const {
  evaluateRulesForIncident,
  runControlledExecution,
} = require('../services/diagnosisEngine');
const { logActivity } = require('../services/auditLogger');

const FILTERABLE_QUERY_FIELDS = ['status', 'actionType', 'riskLevel', 'incident', 'service'];

const populateExecution = (queryOrDoc) =>
  queryOrDoc
    .populate('incident', 'title severity status source detectedAt resolvedAt escalatedAt escalationReason')
    .populate('service', 'name environment status criticality')
    .populate('rule', 'name actionType riskLevel confidenceThreshold minEvidenceCount')
    .populate('approvedBy', 'name email role')
    .populate('rejectedBy', 'name email role')
    .populate('triggeredBy', 'name email role');

const handleRemediationError = (error, res, next) => {
  if (error.statusCode && error.statusCode < 500) {
    return res.status(error.statusCode).json({
      error: error.message,
    });
  }

  if (error.name === 'ValidationError') {
    const details = Object.values(error.errors).map((err) => ({
      field: err.path,
      message: err.message,
    }));
    return res.status(400).json({
      error: 'Validation failed',
      details,
    });
  }

  if (error.name === 'CastError') {
    return res.status(400).json({
      error: 'Invalid ID format',
    });
  }

  return next(error);
};

// POST /api/v1/incidents/:id/diagnose
const diagnoseIncident = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid incident ID format' });
    }

    const incident = await Incident.findById(id);
    if (!incident) {
      return res.status(404).json({ error: 'Incident not found' });
    }

    if (incident.status !== 'open') {
      return res.status(409).json({
        error: `Only open incidents can be diagnosed (current status: "${incident.status}")`,
      });
    }

    const activeExecution = await RemediationExecution.findOne({
      incident: incident._id,
      status: { $in: ['pending_approval', 'running'] },
    });
    if (activeExecution) {
      return res.status(409).json({
        error: 'Incident already has an active remediation execution',
      });
    }

    const service = await Service.findById(incident.service);
    if (!service) {
      return res.status(404).json({ error: 'Associated service not found' });
    }

    const evaluation = await evaluateRulesForIncident(incident, service);

    if (!evaluation.eligible) {
      incident.status = 'escalated';
      incident.escalatedAt = new Date();
      incident.escalatedBy = req.userId;
      incident.escalationReason = evaluation.reason;
      await incident.save();

      await logActivity({
        action: 'incident_escalated',
        actorId: req.userId,
        targetType: 'Incident',
        targetId: incident._id,
        summary: `Incident escalated during diagnosis: ${evaluation.reason}`,
        metadata: {
          serviceId: service._id,
          escalationReason: evaluation.reason,
        },
      });

      const populatedIncident = await incident
        .populate('service', 'name environment status criticality')
        .then((doc) => doc.populate('escalatedBy', 'name email role'));

      return res.json({
        outcome: 'escalated',
        reason: evaluation.reason,
        incident: populatedIncident,
        remediation: null,
        evaluations: evaluation.evaluations,
      });
    }

    const { rule, stats } = evaluation.selected;
    const autoExecute =
      req.body && req.body.autoExecute !== undefined ? req.body.autoExecute : true;

    const execution = new RemediationExecution({
      incident: incident._id,
      service: service._id,
      rule: rule._id,
      actionType: rule.actionType,
      riskLevel: rule.riskLevel,
      status: 'pending_approval',
      confidenceScore: stats.confidenceScore,
      evidenceCount: stats.evidenceCount,
      triggeredBy: req.userId,
    });

    // Never allow historical confidence to override risk policy
    if (rule.riskLevel === 'risky' || !autoExecute) {
      await execution.save();
      incident.status = 'investigating';
      await incident.save();

      const populatedExecution = await populateExecution(
        RemediationExecution.findById(execution._id)
      );
      const populatedIncident = await incident.populate(
        'service',
        'name environment status criticality'
      );

      return res.json({
        outcome: 'pending_approval',
        reason:
          rule.riskLevel === 'risky'
            ? 'Matched rule is marked risky and requires approval before execution'
            : 'Auto-execution disabled; remediation queued as eligible for execution',
        incident: populatedIncident,
        remediation: populatedExecution,
        evaluations: evaluation.evaluations,
      });
    }

    const execResult = await runControlledExecution({
      execution,
      incident,
      service,
      actorId: req.userId,
    });

    const populatedExecution = await populateExecution(
      RemediationExecution.findById(execResult.execution._id)
    );
    const populatedIncident = await execResult.incident.populate(
      'service',
      'name environment status criticality'
    );

    return res.json({
      outcome:
        execResult.execution.status === 'succeeded' ? 'executed' : 'execution_failed',
      reason:
        execResult.execution.status === 'succeeded'
          ? 'Safe remediation executed and verified successfully'
          : execResult.execution.errorSummary || 'Safe remediation execution failed',
      incident: populatedIncident,
      service: execResult.service,
      remediation: populatedExecution,
      evaluations: evaluation.evaluations,
    });
  } catch (error) {
    return handleRemediationError(error, res, next);
  }
};

// GET /api/v1/remediations
const listRemediations = async (req, res, next) => {
  try {
    const filter = {};
    for (const field of FILTERABLE_QUERY_FIELDS) {
      if (typeof req.query[field] === 'string' && req.query[field].length > 0) {
        filter[field] = req.query[field];
      }
    }

    const remediations = await populateExecution(
      RemediationExecution.find(filter).sort({ createdAt: -1 })
    );

    return res.json({
      remediations,
      count: remediations.length,
    });
  } catch (error) {
    return handleRemediationError(error, res, next);
  }
};

// GET /api/v1/remediations/:id
const getRemediationById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid remediation ID format' });
    }

    const remediation = await populateExecution(RemediationExecution.findById(id));
    if (!remediation) {
      return res.status(404).json({ error: 'Remediation execution not found' });
    }

    return res.json({ remediation });
  } catch (error) {
    return handleRemediationError(error, res, next);
  }
};

// POST /api/v1/remediations/:id/execute
const executeRemediation = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid remediation ID format' });
    }

    const execution = await RemediationExecution.findById(id);
    if (!execution) {
      return res.status(404).json({ error: 'Remediation execution not found' });
    }

    if (execution.riskLevel !== 'safe') {
      return res.status(403).json({
        error: 'Risky remediations require approval and cannot be executed directly',
      });
    }

    if (!['pending_approval', 'failed'].includes(execution.status)) {
      return res.status(409).json({
        error: `Remediation execution with status "${execution.status}" is not eligible for execution`,
      });
    }

    const rule = await RemediationRule.findById(execution.rule);
    if (!rule || !rule.enabled) {
      return res.status(409).json({
        error: 'Associated remediation rule is disabled or missing',
      });
    }

    if (rule.riskLevel !== 'safe') {
      return res.status(403).json({
        error: 'Risky remediations require approval and cannot be executed directly',
      });
    }

    if (
      execution.evidenceCount < rule.minEvidenceCount ||
      execution.confidenceScore < rule.confidenceThreshold
    ) {
      return res.status(409).json({
        error: 'Remediation execution does not meet rule evidence or confidence thresholds',
      });
    }

    const [incident, service] = await Promise.all([
      Incident.findById(execution.incident),
      Service.findById(execution.service),
    ]);

    if (!incident) {
      return res.status(404).json({ error: 'Associated incident not found' });
    }
    if (!service) {
      return res.status(404).json({ error: 'Associated service not found' });
    }

    if (incident.status === 'resolved') {
      return res.status(409).json({
        error: 'Cannot execute remediation for an already resolved incident',
      });
    }

    const execResult = await runControlledExecution({
      execution,
      incident,
      service,
      actorId: req.userId,
    });

    const populatedExecution = await populateExecution(
      RemediationExecution.findById(execResult.execution._id)
    );
    const populatedIncident = await execResult.incident.populate(
      'service',
      'name environment status criticality'
    );

    return res.json({
      outcome:
        execResult.execution.status === 'succeeded' ? 'executed' : 'execution_failed',
      remediation: populatedExecution,
      incident: populatedIncident,
      service: execResult.service,
    });
  } catch (error) {
    return handleRemediationError(error, res, next);
  }
};

// POST /api/v1/remediations/:id/approve
const approveRemediation = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid remediation ID format' });
    }

    const execution = await RemediationExecution.findById(id);
    if (!execution) {
      return res.status(404).json({ error: 'Remediation execution not found' });
    }

    if (
      execution.triggeredBy &&
      execution.triggeredBy.toString() === req.userId.toString()
    ) {
      return res.status(403).json({
        error: 'Original requester cannot approve or reject their own remediation execution',
      });
    }

    if (execution.status !== 'pending_approval') {
      return res.status(409).json({
        error: `Only pending_approval remediations can be approved (current status: "${execution.status}")`,
      });
    }

    const rule = await RemediationRule.findById(execution.rule);
    if (!rule || !rule.enabled) {
      return res.status(409).json({
        error: 'Associated remediation rule is disabled or missing',
      });
    }

    if (
      execution.evidenceCount < rule.minEvidenceCount ||
      execution.confidenceScore < rule.confidenceThreshold
    ) {
      return res.status(409).json({
        error: 'Remediation execution does not meet rule evidence or confidence thresholds',
      });
    }

    const [incident, service] = await Promise.all([
      Incident.findById(execution.incident),
      Service.findById(execution.service),
    ]);

    if (!incident) {
      return res.status(404).json({ error: 'Associated incident not found' });
    }
    if (!service) {
      return res.status(404).json({ error: 'Associated service not found' });
    }

    if (incident.status === 'resolved') {
      return res.status(409).json({
        error: 'Cannot approve remediation for an already resolved incident',
      });
    }

    execution.approvedBy = req.userId;
    execution.approvedAt = new Date();
    await execution.save();

    await logActivity({
      action: 'remediation_approved',
      actorId: req.userId,
      targetType: 'RemediationExecution',
      targetId: execution._id,
      summary: `Approved ${execution.actionType} remediation for service ${service.name}`,
      metadata: {
        incidentId: incident._id,
        serviceId: service._id,
        ruleId: rule._id,
        actionType: execution.actionType,
        riskLevel: execution.riskLevel,
      },
    });

    const execResult = await runControlledExecution({
      execution,
      incident,
      service,
      actorId: req.userId,
    });

    const populatedExecution = await populateExecution(
      RemediationExecution.findById(execResult.execution._id)
    );
    const populatedIncident = await execResult.incident.populate(
      'service',
      'name environment status criticality'
    );

    return res.json({
      outcome:
        execResult.execution.status === 'succeeded' ? 'executed' : 'execution_failed',
      remediation: populatedExecution,
      incident: populatedIncident,
      service: execResult.service,
    });
  } catch (error) {
    return handleRemediationError(error, res, next);
  }
};

// POST /api/v1/remediations/:id/reject
const rejectRemediation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid remediation ID format' });
    }

    const execution = await RemediationExecution.findById(id);
    if (!execution) {
      return res.status(404).json({ error: 'Remediation execution not found' });
    }

    if (
      execution.triggeredBy &&
      execution.triggeredBy.toString() === req.userId.toString()
    ) {
      return res.status(403).json({
        error: 'Original requester cannot approve or reject their own remediation execution',
      });
    }

    if (execution.status !== 'pending_approval') {
      return res.status(409).json({
        error: `Only pending_approval remediations can be rejected (current status: "${execution.status}")`,
      });
    }

    execution.status = 'rejected';
    execution.rejectedBy = req.userId;
    execution.rejectedAt = new Date();
    execution.rejectionReason = reason;
    await execution.save();

    await logActivity({
      action: 'remediation_rejected',
      actorId: req.userId,
      targetType: 'RemediationExecution',
      targetId: execution._id,
      summary: `Rejected ${execution.actionType} remediation`,
      metadata: {
        incidentId: execution.incident,
        serviceId: execution.service,
        actionType: execution.actionType,
        riskLevel: execution.riskLevel,
        reason,
      },
    });

    const incident = await Incident.findById(execution.incident);
    if (incident && incident.status === 'investigating') {
      incident.status = 'escalated';
      incident.escalatedAt = new Date();
      incident.escalatedBy = req.userId;
      incident.escalationReason = `Remediation rejected: ${reason}`;
      await incident.save();

      await logActivity({
        action: 'incident_escalated',
        actorId: req.userId,
        targetType: 'Incident',
        targetId: incident._id,
        summary: 'Incident escalated after remediation rejection',
        metadata: {
          serviceId: incident.service,
          remediationId: execution._id,
          escalationReason: incident.escalationReason,
        },
      });
    }

    const populatedExecution = await populateExecution(
      RemediationExecution.findById(execution._id)
    );
    const populatedIncident = incident
      ? await incident.populate('service', 'name environment status criticality')
      : null;

    return res.json({
      outcome: 'rejected',
      remediation: populatedExecution,
      incident: populatedIncident,
    });
  } catch (error) {
    return handleRemediationError(error, res, next);
  }
};

module.exports = {
  diagnoseIncident,
  listRemediations,
  getRemediationById,
  executeRemediation,
  approveRemediation,
  rejectRemediation,
};
