const express = require('express');
const router = express.Router();

const { authenticate, authorize } = require('../middleware/authMiddleware');
const {
  validate,
  listServicesSchema,
  serviceIdParamSchema,
  createServiceSchema,
  updateServiceSchema,
} = require('../middleware/validation');
const {
  listServices,
  getServiceById,
  createService,
  updateService,
  deleteService,
} = require('../controllers/serviceController');

// All service routes require authentication
router.use(authenticate);

router.get('/', authorize('admin', 'operator', 'viewer'), validate(listServicesSchema), listServices);
router.get('/:id', authorize('admin', 'operator', 'viewer'), validate(serviceIdParamSchema), getServiceById);
router.post('/', authorize('admin', 'operator'), validate(createServiceSchema), createService);
router.patch('/:id', authorize('admin', 'operator'), validate(updateServiceSchema), updateService);
router.delete('/:id', authorize('admin'), validate(serviceIdParamSchema), deleteService);

module.exports = router;
