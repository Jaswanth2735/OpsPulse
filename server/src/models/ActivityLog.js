const mongoose = require('mongoose');

const ACTIVITY_ACTIONS = [
  'remediation_approved',
  'remediation_rejected',
  'remediation_executed',
  'incident_escalated',
  'escalation_assigned',
];

const ACTIVITY_TARGET_TYPES = ['RemediationExecution', 'Incident'];

const activityLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: {
        values: ACTIVITY_ACTIONS,
        message: `{VALUE} is not a valid activity action. Allowed values: ${ACTIVITY_ACTIONS.join(', ')}`,
      },
      required: [true, 'Activity action is required'],
      index: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    targetType: {
      type: String,
      enum: {
        values: ACTIVITY_TARGET_TYPES,
        message: `{VALUE} is not a valid targetType. Allowed values: ${ACTIVITY_TARGET_TYPES.join(', ')}`,
      },
      required: [true, 'Target type is required'],
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Target ID is required'],
      index: true,
    },
    summary: {
      type: String,
      required: [true, 'Activity summary is required'],
      trim: true,
      maxlength: [300, 'Activity summary must not exceed 300 characters'],
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

const ActivityLog = mongoose.model('ActivityLog', activityLogSchema);

module.exports = ActivityLog;
module.exports.ACTIVITY_ACTIONS = ACTIVITY_ACTIONS;
module.exports.ACTIVITY_TARGET_TYPES = ACTIVITY_TARGET_TYPES;
