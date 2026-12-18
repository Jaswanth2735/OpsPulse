const mongoose = require('mongoose');
const Incident = require('../models/Incident');
const Service = require('../models/Service');
const User = require('../models/User');
const { ALLOWED_STATUS_TRANSITIONS } = require('../models/Incident');
const { logActivity } = require('../services/auditLogger');

const populateIncident = (queryOrDoc) =>
  queryOrDoc
    .populate('service', 'name environment status criticality')
    .populate('escalatedBy', 'name email role')
    .populate('assignedTo', 'name email role');

const FILTERABLE_QUERY_FIELDS = ['status', 'severity', 'service'];

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const isTransactionUnsupportedError = (error) => {
  if (!error) return false;
  if (error.code === 20 || error.code === 303) return true;
  const msg = String(error.message || '');
  return (
    /transaction numbers are only allowed/i.test(msg) ||
    /sessions are not supported/i.test(msg) ||
    /does not support transactions/i.test(msg)
  );
};

const handleIncidentError = (error, res, next) => {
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

const resolveSimulatedServiceStatus = (severity, requestedTargetStatus) => {
  if (requestedTargetStatus) {
    if (severity === 'critical' && requestedTargetStatus === 'degraded') {
      throw createHttpError(
        400,
        'Critical severity simulation requires targetStatus "down"'
      );
    }
    return requestedTargetStatus;
  }

  return severity === 'critical' ? 'down' : 'degraded';
};

const validateSimulationState = (service, nextServiceStatus) => {
  if (!service) {
    throw createHttpError(404, 'Target service not found');
  }

  if (service.status === 'down' && nextServiceStatus === 'degraded') {
    throw createHttpError(
      409,
      'Cannot simulate a degraded failure on a service that is already down'
    );
  }
};

const buildIncidentPayload = (service, { severity, nextServiceStatus, title, description }) => ({
  service: service._id,
  title: title || `Simulated ${severity} failure on ${service.name}`,
  description:
    description !== undefined
      ? description
      : `Simulated ${severity} incident updating service status to ${nextServiceStatus}`,
  severity,
  status: 'open',
  source: 'simulation',
  detectedAt: new Date(),
  resolvedAt: null,
});

const runSimulationWithTransaction = async (serviceId, simParams) => {
  const session = await mongoose.startSession();
  let createdIncident = null;
  let updatedService = null;

  try {
    await session.withTransaction(async () => {
      const service = await Service.findById(serviceId).session(session);
      validateSimulationState(service, simParams.nextServiceStatus);

      service.status = simParams.nextServiceStatus;
      updatedService = await service.save({ session });

      const [incident] = await Incident.create(
        [buildIncidentPayload(service, simParams)],
        { session }
      );
      createdIncident = incident;
    });

    return { incident: createdIncident, service: updatedService };
  } finally {
    await session.endSession();
  }
};

const runSimulationWithCompensatingRollback = async (serviceId, simParams) => {
  const service = await Service.findById(serviceId);
  validateSimulationState(service, simParams.nextServiceStatus);

  const previousStatus = service.status;

  // Step 1: Conditionally update service status to avoid concurrent downgrade races
  const updatedService = await Service.findOneAndUpdate(
    { _id: serviceId, status: previousStatus },
    { status: simParams.nextServiceStatus },
    { returnDocument: 'after', runValidators: true }
  );

  if (!updatedService) {
    throw createHttpError(409, 'Service status changed concurrently; please retry simulation');
  }

  // Step 2: Create Incident record; compensate Step 1 if creation fails
  try {
    const incident = await Incident.create(buildIncidentPayload(updatedService, simParams));
    return { incident, service: updatedService };
  } catch (createError) {
    try {
      await Service.findByIdAndUpdate(serviceId, { status: previousStatus });
    } catch (rollbackError) {
      console.error('Compensating rollback failed:', rollbackError.message);
    }
    throw createError;
  }
};

// GET /api/v1/incidents
const listIncidents = async (req, res, next) => {
  try {
    const filter = {};
    for (const field of FILTERABLE_QUERY_FIELDS) {
      if (typeof req.query[field] === 'string' && req.query[field].length > 0) {
        filter[field] = req.query[field];
      }
    }

    const incidents = await populateIncident(
      Incident.find(filter).sort({ detectedAt: -1, createdAt: -1 })
    );

    return res.json({
      incidents,
      count: incidents.length,
    });
  } catch (error) {
    return handleIncidentError(error, res, next);
  }
};

// GET /api/v1/incidents/:id
const getIncidentById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: 'Invalid incident ID format',
      });
    }

    const incident = await populateIncident(Incident.findById(id));

    if (!incident) {
      return res.status(404).json({
        error: 'Incident not found',
      });
    }

    return res.json({ incident });
  } catch (error) {
    return handleIncidentError(error, res, next);
  }
};

// POST /api/v1/incidents/simulate
const simulateIncident = async (req, res, next) => {
  try {
    const { serviceId, title, description, targetStatus } = req.body;
    const severity = req.body.severity || 'high';

    if (!mongoose.Types.ObjectId.isValid(serviceId)) {
      return res.status(400).json({
        error: 'Invalid service ID format',
      });
    }

    const nextServiceStatus = resolveSimulatedServiceStatus(severity, targetStatus);
    const simParams = {
      severity,
      nextServiceStatus,
      title,
      description,
    };

    let result;
    try {
      result = await runSimulationWithTransaction(serviceId, simParams);
    } catch (txError) {
      if (!isTransactionUnsupportedError(txError)) {
        throw txError;
      }
      result = await runSimulationWithCompensatingRollback(serviceId, simParams);
    }

    const populatedIncident = await result.incident.populate(
      'service',
      'name environment status criticality'
    );

    return res.status(201).json({
      incident: populatedIncident,
      service: result.service,
    });
  } catch (error) {
    return handleIncidentError(error, res, next);
  }
};

// PATCH /api/v1/incidents/:id/status
const updateIncidentStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status: nextStatus } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: 'Invalid incident ID format',
      });
    }

    const incident = await Incident.findById(id);
    if (!incident) {
      return res.status(404).json({
        error: 'Incident not found',
      });
    }

    const allowedNext = ALLOWED_STATUS_TRANSITIONS[incident.status] || [];
    if (!allowedNext.includes(nextStatus)) {
      return res.status(409).json({
        error: `Invalid status transition from "${incident.status}" to "${nextStatus}"`,
      });
    }

    incident.status = nextStatus;
    if (nextStatus === 'resolved') {
      incident.resolvedAt = new Date();
    }
    if (nextStatus === 'escalated') {
      incident.escalatedAt = incident.escalatedAt || new Date();
      incident.escalatedBy = incident.escalatedBy || req.userId || null;
    }

    await incident.save();

    if (nextStatus === 'escalated') {
      await logActivity({
        action: 'incident_escalated',
        actorId: req.userId || null,
        targetType: 'Incident',
        targetId: incident._id,
        summary: `Incident status updated to escalated`,
        metadata: {
          serviceId: incident.service,
          escalationReason: incident.escalationReason,
        },
      });
    }

    const populatedIncident = await populateIncident(Incident.findById(incident._id));

    return res.json({ incident: populatedIncident });
  } catch (error) {
    return handleIncidentError(error, res, next);
  }
};

// GET /api/v1/incidents/escalated
const listEscalatedIncidents = async (req, res, next) => {
  try {
    const filter = { status: 'escalated' };
    for (const field of ['severity', 'service', 'assignedTo']) {
      if (typeof req.query[field] === 'string' && req.query[field].length > 0) {
        filter[field] = req.query[field];
      }
    }

    const incidents = await populateIncident(
      Incident.find(filter).sort({ escalatedAt: -1, updatedAt: -1 })
    );

    return res.json({
      incidents,
      count: incidents.length,
    });
  } catch (error) {
    return handleIncidentError(error, res, next);
  }
};

// PATCH /api/v1/incidents/:id/escalation
const updateEscalation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { escalationReason, assignedTo, escalationNotes } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid incident ID format' });
    }

    const incident = await Incident.findById(id);
    if (!incident) {
      return res.status(404).json({ error: 'Incident not found' });
    }

    if (incident.status === 'resolved') {
      return res.status(409).json({
        error: 'Cannot escalate or update escalation on a resolved incident',
      });
    }

    if (assignedTo !== undefined && assignedTo !== null) {
      if (!mongoose.Types.ObjectId.isValid(assignedTo)) {
        return res.status(400).json({ error: 'Invalid assigned user ID format' });
      }
      const assignee = await User.findById(assignedTo);
      if (!assignee) {
        return res.status(404).json({ error: 'Assigned user not found' });
      }
    }

    const wasEscalated = incident.status === 'escalated';
    if (!wasEscalated) {
      const allowedNext = ALLOWED_STATUS_TRANSITIONS[incident.status] || [];
      if (!allowedNext.includes('escalated')) {
        return res.status(409).json({
          error: `Cannot escalate incident from status "${incident.status}"`,
        });
      }
      incident.status = 'escalated';
      incident.escalatedAt = new Date();
      incident.escalatedBy = req.userId;
    } else {
      incident.escalatedAt = incident.escalatedAt || new Date();
      incident.escalatedBy = incident.escalatedBy || req.userId;
    }

    if (escalationReason !== undefined) {
      incident.escalationReason = escalationReason;
    }
    if (escalationNotes !== undefined) {
      incident.escalationNotes = escalationNotes;
    }
    if (assignedTo !== undefined) {
      incident.assignedTo = assignedTo;
    }

    await incident.save();

    if (!wasEscalated) {
      await logActivity({
        action: 'incident_escalated',
        actorId: req.userId,
        targetType: 'Incident',
        targetId: incident._id,
        summary: incident.escalationReason
          ? `Incident escalated: ${incident.escalationReason}`
          : 'Incident escalated',
        metadata: {
          serviceId: incident.service,
          escalationReason: incident.escalationReason,
        },
      });
    }

    if (assignedTo !== undefined) {
      await logActivity({
        action: 'escalation_assigned',
        actorId: req.userId,
        targetType: 'Incident',
        targetId: incident._id,
        summary: assignedTo
          ? `Escalated incident assigned to user ${assignedTo}`
          : 'Escalated incident assignment cleared',
        metadata: {
          serviceId: incident.service,
          assignedTo,
        },
      });
    }

    const populatedIncident = await populateIncident(Incident.findById(incident._id));
    return res.json({ incident: populatedIncident });
  } catch (error) {
    return handleIncidentError(error, res, next);
  }
};

module.exports = {
  listIncidents,
  getIncidentById,
  simulateIncident,
  updateIncidentStatus,
  listEscalatedIncidents,
  updateEscalation,
  runSimulationWithCompensatingRollback,
  isTransactionUnsupportedError,
};
