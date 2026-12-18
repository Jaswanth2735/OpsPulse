const User = require('../models/User');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

const toSafeDirectoryUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
});

// GET /api/v1/users
const listUsers = async (req, res, next) => {
  try {
    const filter = {};
    if (typeof req.query.role === 'string' && req.query.role.length > 0) {
      filter.role = req.query.role;
    }

    const { page, limit, skip } = parsePagination(req.query, 50, 100);

    const [docs, total] = await Promise.all([
      User.find(filter)
        .select('name email role')
        .sort({ name: 1, _id: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    const users = docs.map(toSafeDirectoryUser);

    return res.json({
      users,
      count: users.length,
      pagination: buildPaginationMeta(total, page, limit),
    });
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({ error: 'Invalid query parameter format' });
    }
    return next(error);
  }
};

module.exports = {
  listUsers,
};
