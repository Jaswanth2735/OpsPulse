const express = require('express');
const router = express.Router();

const { authenticate, authorize } = require('../middleware/authMiddleware');
const {
  validate,
  listRemediationsSchema,
  remediationIdParamSchema,
  rejectRemediationSchema,
} = require('../middleware/validation');
const {
  listRemediations,
  getRemediationById,
  executeRemediation,
  approveRemediation,
  rejectRemediation,
} = require('../controllers/remediationController');

// All remediation routes require authentication
router.use(authenticate);

router.get('/', authorize('admin', 'operator', 'viewer'), validate(listRemediationsSchema), listRemediations);
router.get('/:id', authorize('admin', 'operator', 'viewer'), validate(remediationIdParamSchema), getRemediationById);
router.post('/:id/execute', authorize('admin', 'operator'), validate(remediationIdParamSchema), executeRemediation);
router.post('/:id/approve', authorize('admin', 'operator'), validate(remediationIdParamSchema), approveRemediation);
router.post('/:id/reject', authorize('admin', 'operator'), validate(rejectRemediationSchema), rejectRemediation);

module.exports = router;
