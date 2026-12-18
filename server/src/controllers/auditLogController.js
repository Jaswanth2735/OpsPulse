const mongoose = require('mongoose');
const ActivityLog = require('../models/ActivityLog');
const { sanitizeMetadata } = require('../services/auditLogger');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const parseDateBound = (value, endOfDay = false) => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const trimmed = value.trim();
  if (endOfDay && DATE_ONLY_REGEX.test(trimmed)) {
    return new Date(`${trimmed}T23:59:59.999Z`);
  }
  return new Date(trimmed);
};

const toSafeAuditLog = (entry) => ({
  _id: entry._id,
  action: entry.action,
  actor: entry.actor
    ? {
        _id: entry.actor._id,
        name: entry.actor.name,
        email: entry.actor.email,
        role: entry.actor.role,
      }
    : null,
  targetType: entry.targetType,
  targetId: entry.targetId,
  summary: entry.summary,
  metadata: sanitizeMetadata(entry.metadata || {}),
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt,
});

// GET /api/v1/audit-logs
const listAuditLogs = async (req, res, next) => {
  try {
    const filter = {};

    if (typeof req.query.action === 'string' && req.query.action.length > 0) {
      filter.action = req.query.action;
    }

    if (typeof req.query.targetType === 'string' && req.query.targetType.length > 0) {
      filter.targetType = req.query.targetType;
    }

    if (typeof req.query.actor === 'string' && req.query.actor.length > 0) {
      if (!mongoose.Types.ObjectId.isValid(req.query.actor)) {
        return res.status(400).json({ error: 'Invalid actor ID format' });
      }
      filter.actor = req.query.actor;
    }

    const fromDate = parseDateBound(req.query.from, false);
    const toDate = parseDateBound(req.query.to, true);
    if (fromDate || toDate) {
      filter.createdAt = {};
      if (fromDate) filter.createdAt.$gte = fromDate;
      if (toDate) filter.createdAt.$lte = toDate;
    }

    const { page, limit, skip } = parsePagination(req.query, 25, 100);

    const [entries, total] = await Promise.all([
      ActivityLog.find(filter)
        .populate('actor', 'name email role')
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ActivityLog.countDocuments(filter),
    ]);

    const auditLogs = entries.map(toSafeAuditLog);

    return res.json({
      auditLogs,
      count: auditLogs.length,
      pagination: buildPaginationMeta(total, page, limit),
    });
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({ error: 'Invalid filter parameter format' });
    }
    return next(error);
  }
};

module.exports = {
  listAuditLogs,
};
