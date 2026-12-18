const Incident = require('../models/Incident');
const Service = require('../models/Service');
const RemediationRule = require('../models/RemediationRule');
const RemediationExecution = require('../models/RemediationExecution');
const { controlledServiceAdapter } = require('./remediationAdapter');
const { logActivity } = require('./auditLogger');

const doesRuleMatchIncident = (rule, incident, service) => {
  if (!rule || !rule.enabled) {
    return { matched: false, specificity: 0 };
  }

  if (!Array.isArray(rule.matchingSeverity) || !rule.matchingSeverity.includes(incident.severity)) {
    return { matched: false, specificity: 0 };
  }

  let specificity = 1;
  const chars = rule.matchingCharacteristics || {};

  if (Array.isArray(chars.titleKeywords) && chars.titleKeywords.length > 0) {
    const haystack = `${incident.title || ''} ${incident.description || ''}`.toLowerCase();
    const hasKeyword = chars.titleKeywords.some((kw) => {
      const normalized = String(kw || '').trim().toLowerCase();
      return normalized.length > 0 && haystack.includes(normalized);
    });
    if (!hasKeyword) return { matched: false, specificity: 0 };
    specificity += 1;
  }

  if (Array.isArray(chars.sources) && chars.sources.length > 0) {
    if (!chars.sources.includes(incident.source)) {
      return { matched: false, specificity: 0 };
    }
    specificity += 1;
  }

  if (Array.isArray(chars.environments) && chars.environments.length > 0) {
    if (!chars.environments.includes(service.environment)) {
      return { matched: false, specificity: 0 };
    }
    specificity += 1;
  }

  if (Array.isArray(chars.serviceStatuses) && chars.serviceStatuses.length > 0) {
    if (!chars.serviceStatuses.includes(service.status)) {
      return { matched: false, specificity: 0 };
    }
    specificity += 1;
  }

  if (Array.isArray(chars.serviceCriticalities) && chars.serviceCriticalities.length > 0) {
    if (!chars.serviceCriticalities.includes(service.criticality)) {
      return { matched: false, specificity: 0 };
    }
    specificity += 1;
  }

  return { matched: true, specificity };
};

const calculateRuleConfidence = async (ruleId) => {
  const [succeededCount, failedCount] = await Promise.all([
    RemediationExecution.countDocuments({ rule: ruleId, status: 'succeeded' }),
    RemediationExecution.countDocuments({ rule: ruleId, status: 'failed' }),
  ]);

  const evidenceCount = succeededCount + failedCount;
  const confidenceScore =
    evidenceCount > 0 ? Number((succeededCount / evidenceCount).toFixed(4)) : 0;

  return {
    evidenceCount,
    succeededCount,
    failedCount,
    confidenceScore,
  };
};

const evaluateRulesForIncident = async (incident, service) => {
  const enabledRules = await RemediationRule.find({ enabled: true }).sort({ createdAt: 1 });
  const evaluations = [];
  const eligibleCandidates = [];

  for (const rule of enabledRules) {
    const match = doesRuleMatchIncident(rule, incident, service);
    if (!match.matched) {
      continue;
    }

    const stats = await calculateRuleConfidence(rule._id);
    const meetsMinEvidence = stats.evidenceCount >= rule.minEvidenceCount;
    const meetsConfidence = stats.confidenceScore >= rule.confidenceThreshold;
    const eligible = meetsMinEvidence && meetsConfidence;

    const entry = {
      ruleId: rule._id,
      ruleName: rule.name,
      actionType: rule.actionType,
      riskLevel: rule.riskLevel,
      specificity: match.specificity,
      evidenceCount: stats.evidenceCount,
      minEvidenceCount: rule.minEvidenceCount,
      confidenceScore: stats.confidenceScore,
      confidenceThreshold: rule.confidenceThreshold,
      meetsMinEvidence,
      meetsConfidence,
      eligible,
    };
    evaluations.push(entry);

    if (eligible) {
      eligibleCandidates.push({ rule, match, stats });
    }
  }

  if (evaluations.length === 0) {
    return {
      matched: false,
      eligible: false,
      reason: 'No enabled remediation rule matched the incident characteristics',
      selected: null,
      evaluations,
    };
  }

  if (eligibleCandidates.length === 0) {
    return {
      matched: true,
      eligible: false,
      reason: 'Matched rule(s) did not meet minimum historical evidence or confidence thresholds',
      selected: null,
      evaluations,
    };
  }

  eligibleCandidates.sort((a, b) => {
    if (b.stats.confidenceScore !== a.stats.confidenceScore) {
      return b.stats.confidenceScore - a.stats.confidenceScore;
    }
    if (b.match.specificity !== a.match.specificity) {
      return b.match.specificity - a.match.specificity;
    }
    return b.stats.evidenceCount - a.stats.evidenceCount;
  });

  return {
    matched: true,
    eligible: true,
    reason: 'Matched eligible remediation rule',
    selected: eligibleCandidates[0],
    evaluations,
  };
};

const runControlledExecution = async ({
  execution,
  incident,
  service,
  actorId = null,
  adapter = controlledServiceAdapter,
}) => {
  const previousServiceStatus = service.status;

  execution.status = 'running';
  execution.startedAt = new Date();
  execution.completedAt = null;
  execution.errorSummary = null;
  await execution.save();

  if (incident.status !== 'investigating') {
    incident.status = 'investigating';
    await incident.save();
  }

  let executionError = null;
  try {
    await adapter.executeAction({
      serviceId: service._id,
      actionType: execution.actionType,
      incident,
    });
  } catch (err) {
    executionError = err;
  }

  const verification = await adapter.verifyServiceHealth({
    serviceId: service._id,
    previousServiceStatus,
  });

  execution.completedAt = new Date();
  execution.verificationResult = verification;

  if (!executionError && verification.verified) {
    execution.status = 'succeeded';
    execution.errorSummary = null;
    incident.status = 'resolved';
    incident.resolvedAt = new Date();
  } else {
    execution.status = 'failed';
    execution.errorSummary = executionError
      ? executionError.message
      : verification.message;
    incident.status = 'escalated';
    incident.escalatedAt = new Date();
    incident.escalatedBy = actorId || incident.escalatedBy || null;
    incident.escalationReason = execution.errorSummary || 'Remediation execution failed';
  }

  await execution.save();
  await incident.save();

  await logActivity({
    action: 'remediation_executed',
    actorId,
    targetType: 'RemediationExecution',
    targetId: execution._id,
    summary: `Remediation ${execution.actionType} ${execution.status} for service ${service.name}`,
    metadata: {
      incidentId: incident._id,
      serviceId: service._id,
      actionType: execution.actionType,
      riskLevel: execution.riskLevel,
      status: execution.status,
      verified: verification.verified,
      errorSummary: execution.errorSummary,
    },
  });

  if (execution.status === 'failed') {
    await logActivity({
      action: 'incident_escalated',
      actorId,
      targetType: 'Incident',
      targetId: incident._id,
      summary: `Incident escalated after failed remediation on ${service.name}`,
      metadata: {
        serviceId: service._id,
        remediationId: execution._id,
        escalationReason: incident.escalationReason,
      },
    });
  }

  const updatedService = await Service.findById(service._id);
  return {
    execution,
    incident,
    service: updatedService,
  };
};

module.exports = {
  doesRuleMatchIncident,
  calculateRuleConfidence,
  evaluateRulesForIncident,
  runControlledExecution,
};
