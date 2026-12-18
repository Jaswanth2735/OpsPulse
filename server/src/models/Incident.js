const mongoose = require('mongoose');

const INCIDENT_SEVERITIES = ['low', 'medium', 'high', 'critical'];
const INCIDENT_STATUSES = ['open', 'investigating', 'resolved', 'escalated'];
const INCIDENT_SOURCES = ['simulation', 'monitoring'];

const ALLOWED_STATUS_TRANSITIONS = {
  open: ['investigating', 'escalated', 'resolved'],
  investigating: ['escalated', 'resolved'],
  escalated: ['investigating', 'resolved'],
  resolved: [],
};

const incidentSchema = new mongoose.Schema(
  {
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: [true, 'Service reference is required'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Incident title is required'],
      trim: true,
      maxlength: [150, 'Incident title must not exceed 150 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Description must not exceed 1000 characters'],
    },
    severity: {
      type: String,
      enum: {
        values: INCIDENT_SEVERITIES,
        message: `{VALUE} is not a valid severity. Allowed values: ${INCIDENT_SEVERITIES.join(', ')}`,
      },
      required: [true, 'Incident severity is required'],
    },
    status: {
      type: String,
      enum: {
        values: INCIDENT_STATUSES,
        message: `{VALUE} is not a valid status. Allowed values: ${INCIDENT_STATUSES.join(', ')}`,
      },
      default: 'open',
    },
    source: {
      type: String,
      enum: {
        values: INCIDENT_SOURCES,
        message: `{VALUE} is not a valid source. Allowed values: ${INCIDENT_SOURCES.join(', ')}`,
      },
      default: 'monitoring',
    },
    detectedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    escalationReason: {
      type: String,
      trim: true,
      default: null,
      maxlength: [500, 'Escalation reason must not exceed 500 characters'],
    },
    escalatedAt: {
      type: Date,
      default: null,
    },
    escalatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    escalationNotes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Escalation notes must not exceed 1000 characters'],
    },
  },
  {
    timestamps: true,
  }
);

const Incident = mongoose.model('Incident', incidentSchema);

module.exports = Incident;
module.exports.INCIDENT_SEVERITIES = INCIDENT_SEVERITIES;
module.exports.INCIDENT_STATUSES = INCIDENT_STATUSES;
module.exports.INCIDENT_SOURCES = INCIDENT_SOURCES;
module.exports.ALLOWED_STATUS_TRANSITIONS = ALLOWED_STATUS_TRANSITIONS;
