const mongoose = require('mongoose');
const {
  REMEDIATION_ACTION_TYPES,
  REMEDIATION_RISK_LEVELS,
} = require('./RemediationRule');

const REMEDIATION_STATUSES = [
  'pending_approval',
  'running',
  'succeeded',
  'failed',
  'rejected',
];

const verificationResultSchema = new mongoose.Schema(
  {
    verified: {
      type: Boolean,
      default: null,
    },
    previousServiceStatus: {
      type: String,
      default: null,
    },
    observedServiceStatus: {
      type: String,
      default: null,
    },
    message: {
      type: String,
      default: '',
    },
  },
  { _id: false }
);

const remediationExecutionSchema = new mongoose.Schema(
  {
    incident: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      required: [true, 'Incident reference is required'],
      index: true,
    },
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: [true, 'Service reference is required'],
      index: true,
    },
    rule: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RemediationRule',
      required: [true, 'Rule reference is required'],
      index: true,
    },
    actionType: {
      type: String,
      enum: {
        values: REMEDIATION_ACTION_TYPES,
        message: `{VALUE} is not a valid actionType. Allowed values: ${REMEDIATION_ACTION_TYPES.join(', ')}`,
      },
      required: [true, 'Action type is required'],
    },
    riskLevel: {
      type: String,
      enum: {
        values: REMEDIATION_RISK_LEVELS,
        message: `{VALUE} is not a valid riskLevel. Allowed values: ${REMEDIATION_RISK_LEVELS.join(', ')}`,
      },
      required: [true, 'Risk level is required'],
    },
    status: {
      type: String,
      enum: {
        values: REMEDIATION_STATUSES,
        message: `{VALUE} is not a valid status. Allowed values: ${REMEDIATION_STATUSES.join(', ')}`,
      },
      required: [true, 'Execution status is required'],
      index: true,
    },
    confidenceScore: {
      type: Number,
      min: [0, 'Confidence score must be between 0 and 1'],
      max: [1, 'Confidence score must be between 0 and 1'],
      required: [true, 'Confidence score is required'],
    },
    evidenceCount: {
      type: Number,
      min: [0, 'Evidence count cannot be negative'],
      required: [true, 'Evidence count is required'],
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    rejectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    rejectedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: null,
      maxlength: [500, 'Rejection reason must not exceed 500 characters'],
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    verificationResult: {
      type: verificationResultSchema,
      default: () => ({}),
    },
    errorSummary: {
      type: String,
      default: null,
    },
    triggeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const RemediationExecution = mongoose.model(
  'RemediationExecution',
  remediationExecutionSchema
);

module.exports = RemediationExecution;
module.exports.REMEDIATION_STATUSES = REMEDIATION_STATUSES;
