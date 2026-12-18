const mongoose = require('mongoose');

const SERVICE_ENVIRONMENTS = ['development', 'staging', 'production'];
const SERVICE_STATUSES = ['healthy', 'degraded', 'down', 'unknown'];
const SERVICE_CRITICALITIES = ['low', 'medium', 'high', 'critical'];

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Service name is required'],
      unique: true,
      trim: true,
      maxlength: [100, 'Service name must not exceed 100 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Description must not exceed 500 characters'],
    },
    environment: {
      type: String,
      enum: {
        values: SERVICE_ENVIRONMENTS,
        message: `{VALUE} is not a valid environment. Allowed values: ${SERVICE_ENVIRONMENTS.join(', ')}`,
      },
      default: 'development',
    },
    status: {
      type: String,
      enum: {
        values: SERVICE_STATUSES,
        message: `{VALUE} is not a valid status. Allowed values: ${SERVICE_STATUSES.join(', ')}`,
      },
      default: 'unknown',
    },
    criticality: {
      type: String,
      enum: {
        values: SERVICE_CRITICALITIES,
        message: `{VALUE} is not a valid criticality. Allowed values: ${SERVICE_CRITICALITIES.join(', ')}`,
      },
      default: 'medium',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Creator reference is required'],
    },
  },
  {
    timestamps: true,
  }
);

const Service = mongoose.model('Service', serviceSchema);

module.exports = Service;
module.exports.SERVICE_ENVIRONMENTS = SERVICE_ENVIRONMENTS;
module.exports.SERVICE_STATUSES = SERVICE_STATUSES;
module.exports.SERVICE_CRITICALITIES = SERVICE_CRITICALITIES;
