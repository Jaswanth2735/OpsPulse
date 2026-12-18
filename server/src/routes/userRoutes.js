const express = require('express');
const router = express.Router();

const { authenticate, authorize } = require('../middleware/authMiddleware');
const { validate, listUsersSchema } = require('../middleware/validation');
const { listUsers } = require('../controllers/userController');

// User directory requires authentication and operational role
router.use(authenticate);

router.get(
  '/',
  authorize('admin', 'operator'),
  validate(listUsersSchema),
  listUsers
);

module.exports = router;
