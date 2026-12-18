const mongoose = require('mongoose');
const ActivityLog = require('../models/ActivityLog');

const SENSITIVE_KEY_PATTERN = /(password|token|secret|authorization|jwt|cookie|apikey|api_key)/i;

const isBsonObjectId = (value) =>
  value instanceof mongoose.Types.ObjectId ||
  (typeof value === 'object' &&
    value !== null &&
    value._bsontype === 'ObjectId' &&
    typeof value.toHexString === 'function');

const sanitizeMetadata = (value) => {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMetadata(item));
  }
  if (value instanceof Date) {
    return value;
  }
  if (isBsonObjectId(value)) {
    return value.toHexString();
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        continue;
      }
      clean[key] = sanitizeMetadata(val);
    }
    return clean;
  }
  return value;
};

/**
 * Records a sanitized audit trail event in ActivityLog.
 * Never persists passwords, tokens, or secret fields.
 */
const logActivity = async ({
  action,
  actorId = null,
  targetType,
  targetId,
  summary,
  metadata = {},
}) => {
  return ActivityLog.create({
    action,
    actor: actorId,
    targetType,
    targetId,
    summary,
    metadata: sanitizeMetadata(metadata),
  });
};

module.exports = {
  logActivity,
  sanitizeMetadata,
};
