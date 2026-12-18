const express = require('express');
const router = express.Router();

const { authenticate, authorize } = require('../middleware/authMiddleware');
const { validate, listAuditLogsSchema } = require('../middleware/validation');
const { listAuditLogs } = require('../controllers/auditLogController');

// All audit log routes require authentication
router.use(authenticate);

router.get(
  '/',
  authorize('admin', 'operator', 'viewer'),
  validate(listAuditLogsSchema),
  listAuditLogs
);

module.exports = router;
