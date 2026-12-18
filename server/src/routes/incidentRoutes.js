const express = require('express');
const router = express.Router();

const { authenticate, authorize } = require('../middleware/authMiddleware');
const {
  validate,
  listIncidentsSchema,
  incidentIdParamSchema,
  simulateIncidentSchema,
  updateIncidentStatusSchema,
  diagnoseIncidentSchema,
  listEscalatedIncidentsSchema,
  updateEscalationSchema,
} = require('../middleware/validation');
const {
  listIncidents,
  getIncidentById,
  simulateIncident,
  updateIncidentStatus,
  listEscalatedIncidents,
  updateEscalation,
} = require('../controllers/incidentController');
const { diagnoseIncident } = require('../controllers/remediationController');

// All incident routes require authentication
router.use(authenticate);

router.get('/', authorize('admin', 'operator', 'viewer'), validate(listIncidentsSchema), listIncidents);
router.get('/escalated', authorize('admin', 'operator', 'viewer'), validate(listEscalatedIncidentsSchema), listEscalatedIncidents);
router.post('/simulate', authorize('admin', 'operator'), validate(simulateIncidentSchema), simulateIncident);
router.get('/:id', authorize('admin', 'operator', 'viewer'), validate(incidentIdParamSchema), getIncidentById);
router.patch('/:id/status', authorize('admin', 'operator'), validate(updateIncidentStatusSchema), updateIncidentStatus);
router.patch('/:id/escalation', authorize('admin', 'operator'), validate(updateEscalationSchema), updateEscalation);
router.post('/:id/diagnose', authorize('admin', 'operator'), validate(diagnoseIncidentSchema), diagnoseIncident);

module.exports = router;
