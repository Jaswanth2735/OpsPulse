const mongoose = require('mongoose');
const { INCIDENT_SEVERITIES, INCIDENT_SOURCES } = require('./Incident');
const {
  SERVICE_ENVIRONMENTS,
  SERVICE_STATUSES,
  SERVICE_CRITICALITIES,
} = require('./Service');

const REMEDIATION_ACTION_TYPES = [
  'restart_service',
  'clear_cache',
  'scale_replicas',
  'rollback_deployment',
  'rotate_credentials',
  'drain_traffic',
];

const REMEDIATION_RISK_LEVELS = ['safe', 'risky'];

const matchingCharacteristicsSchema = new mongoose.Schema(
  {
    titleKeywords: {
      type: [String],
      default: [],
    },
    sources: {
      type: [String],
      enum: INCIDENT_SOURCES,
      default: [],
    },
    environments: {
      type: [String],
      enum: SERVICE_ENVIRONMENTS,
      default: [],
    },
    serviceStatuses: {
      type: [String],
      enum: SERVICE_STATUSES,
      default: [],
    },
    serviceCriticalities: {
      type: [String],
      enum: SERVICE_CRITICALITIES,
      default: [],
    },
  },
  { _id: false }
);

const remediationRuleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Rule name is required'],
      unique: true,
      trim: true,
      maxlength: [120, 'Rule name must not exceed 120 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Description must not exceed 500 characters'],
    },
    matchingSeverity: {
      type: [String],
      enum: {
        values: INCIDENT_SEVERITIES,
        message: `{VALUE} is not a valid severity. Allowed values: ${INCIDENT_SEVERITIES.join(', ')}`,
      },
      required: [true, 'At least one matching severity is required'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one matching severity is required',
      },
    },
    matchingCharacteristics: {
      type: matchingCharacteristicsSchema,
      default: () => ({}),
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
    enabled: {
      type: Boolean,
      default: true,
      index: true,
    },
    confidenceThreshold: {
      type: Number,
      min: [0, 'Confidence threshold must be between 0 and 1'],
      max: [1, 'Confidence threshold must be between 0 and 1'],
      default: 0.7,
    },
    minEvidenceCount: {
      type: Number,
      min: [0, 'Minimum historical evidence count cannot be negative'],
      default: 3,
      validate: {
        validator: Number.isInteger,
        message: 'Minimum historical evidence count must be an integer',
      },
    },
  },
  {
    timestamps: true,
  }
);

const RemediationRule = mongoose.model('RemediationRule', remediationRuleSchema);

module.exports = RemediationRule;
module.exports.REMEDIATION_ACTION_TYPES = REMEDIATION_ACTION_TYPES;
module.exports.REMEDIATION_RISK_LEVELS = REMEDIATION_RISK_LEVELS;
