const mongoose = require('mongoose');
const Service = require('../models/Service');

const ALLOWED_SERVICE_FIELDS = ['name', 'description', 'environment', 'status', 'criticality'];
const FILTERABLE_QUERY_FIELDS = ['environment', 'status', 'criticality'];

const pickServiceFields = (body = {}) => {
  const picked = {};
  for (const field of ALLOWED_SERVICE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field) && body[field] !== undefined) {
      picked[field] = body[field];
    }
  }
  return picked;
};

const handleServiceError = (error, res, next) => {
  if (error.code === 11000) {
    return res.status(409).json({
      error: 'A service with this name already exists',
    });
  }

  if (error.name === 'ValidationError') {
    const details = Object.values(error.errors).map((err) => ({
      field: err.path,
      message: err.message,
    }));
    return res.status(400).json({
      error: 'Validation failed',
      details,
    });
  }

  if (error.name === 'CastError') {
    return res.status(400).json({
      error: 'Invalid service ID format',
    });
  }

  return next(error);
};

// GET /api/v1/services
const listServices = async (req, res, next) => {
  try {
    const filter = {};
    for (const field of FILTERABLE_QUERY_FIELDS) {
      if (typeof req.query[field] === 'string' && req.query[field].length > 0) {
        filter[field] = req.query[field];
      }
    }

    const services = await Service.find(filter)
      .populate('createdBy', 'name email role')
      .sort({ createdAt: -1 });

    return res.json({
      services,
      count: services.length,
    });
  } catch (error) {
    return handleServiceError(error, res, next);
  }
};

// GET /api/v1/services/:id
const getServiceById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: 'Invalid service ID format',
      });
    }

    const service = await Service.findById(id).populate('createdBy', 'name email role');
    if (!service) {
      return res.status(404).json({
        error: 'Service not found',
      });
    }

    return res.json({ service });
  } catch (error) {
    return handleServiceError(error, res, next);
  }
};

// POST /api/v1/services
const createService = async (req, res, next) => {
  try {
    const payload = {
      ...pickServiceFields(req.body),
      createdBy: req.userId,
    };

    const created = await Service.create(payload);
    const service = await created.populate('createdBy', 'name email role');

    return res.status(201).json({ service });
  } catch (error) {
    return handleServiceError(error, res, next);
  }
};

// PATCH /api/v1/services/:id
const updateService = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: 'Invalid service ID format',
      });
    }

    const updates = pickServiceFields(req.body);
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        error: 'At least one valid field must be provided for update',
      });
    }

    const service = await Service.findByIdAndUpdate(id, updates, {
      returnDocument: 'after',
      runValidators: true,
    }).populate('createdBy', 'name email role');

    if (!service) {
      return res.status(404).json({
        error: 'Service not found',
      });
    }

    return res.json({ service });
  } catch (error) {
    return handleServiceError(error, res, next);
  }
};

// DELETE /api/v1/services/:id
const deleteService = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: 'Invalid service ID format',
      });
    }

    const service = await Service.findByIdAndDelete(id);
    if (!service) {
      return res.status(404).json({
        error: 'Service not found',
      });
    }

    return res.json({
      message: 'Service deleted successfully',
    });
  } catch (error) {
    return handleServiceError(error, res, next);
  }
};

module.exports = {
  listServices,
  getServiceById,
  createService,
  updateService,
  deleteService,
};
