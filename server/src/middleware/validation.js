const { z } = require('zod');
const {
  SERVICE_ENVIRONMENTS,
  SERVICE_STATUSES,
  SERVICE_CRITICALITIES,
} = require('../models/Service');
const {
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
} = require('../models/Incident');
const {
  REMEDIATION_ACTION_TYPES,
  REMEDIATION_RISK_LEVELS,
} = require('../models/RemediationRule');
const { REMEDIATION_STATUSES } = require('../models/RemediationExecution');
const { ACTIVITY_ACTIONS, ACTIVITY_TARGET_TYPES } = require('../models/ActivityLog');
const { USER_ROLES } = require('../models/User');

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

const positiveIntQuery = (max, fieldLabel) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, `${fieldLabel} must be a positive integer`)
    .refine((val) => {
      const num = Number(val);
      return Number.isSafeInteger(num) && num >= 1 && num <= max;
    }, `${fieldLabel} must be between 1 and ${max}`);

const isoDateQuery = (fieldLabel) =>
  z
    .string()
    .trim()
    .min(1, `${fieldLabel} cannot be empty`)
    .refine((val) => !Number.isNaN(Date.parse(val)), `${fieldLabel} must be a valid ISO date`);

// Login validation schema
const loginSchema = z.object({
  body: z.object({
    email: z.string().trim().toLowerCase().email('Invalid email format'),
    password: z.string().min(1, 'Password is required').max(128, 'Password must not exceed 128 characters'),
  }),
});

// Service validation schemas
const listServicesSchema = z.object({
  query: z.object({
    environment: z.enum(SERVICE_ENVIRONMENTS).optional(),
    status: z.enum(SERVICE_STATUSES).optional(),
    criticality: z.enum(SERVICE_CRITICALITIES).optional(),
  }),
});

const serviceIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid service ID format'),
  }),
});

const createServiceSchema = z.object({
  body: z.object({
    name: z
      .string()
      .trim()
      .min(1, 'Service name is required')
      .max(100, 'Service name must not exceed 100 characters'),
    description: z
      .string()
      .trim()
      .max(500, 'Description must not exceed 500 characters')
      .optional(),
    environment: z.enum(SERVICE_ENVIRONMENTS).optional(),
    status: z.enum(SERVICE_STATUSES).optional(),
    criticality: z.enum(SERVICE_CRITICALITIES).optional(),
  }),
});

const updateServiceSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid service ID format'),
  }),
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(1, 'Service name cannot be empty')
        .max(100, 'Service name must not exceed 100 characters')
        .optional(),
      description: z
        .string()
        .trim()
        .max(500, 'Description must not exceed 500 characters')
        .optional(),
      environment: z.enum(SERVICE_ENVIRONMENTS).optional(),
      status: z.enum(SERVICE_STATUSES).optional(),
      criticality: z.enum(SERVICE_CRITICALITIES).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

// Incident validation schemas
const listIncidentsSchema = z.object({
  query: z.object({
    status: z.enum(INCIDENT_STATUSES).optional(),
    severity: z.enum(INCIDENT_SEVERITIES).optional(),
    service: z.string().regex(objectIdRegex, 'Invalid service ID format').optional(),
  }),
});

const incidentIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid incident ID format'),
  }),
});

const simulateIncidentSchema = z.object({
  body: z.object({
    serviceId: z.string().regex(objectIdRegex, 'Invalid service ID format'),
    title: z
      .string()
      .trim()
      .min(1, 'Incident title cannot be empty')
      .max(150, 'Incident title must not exceed 150 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(1000, 'Description must not exceed 1000 characters')
      .optional(),
    severity: z.enum(INCIDENT_SEVERITIES).optional(),
    targetStatus: z.enum(['degraded', 'down']).optional(),
  }),
});

const updateIncidentStatusSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid incident ID format'),
  }),
  body: z.object({
    status: z.enum(INCIDENT_STATUSES),
  }),
});

// Remediation validation schemas
const diagnoseIncidentSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid incident ID format'),
  }),
  body: z
    .object({
      autoExecute: z.boolean().optional(),
    })
    .optional(),
});

const listRemediationsSchema = z.object({
  query: z.object({
    status: z.enum(REMEDIATION_STATUSES).optional(),
    actionType: z.enum(REMEDIATION_ACTION_TYPES).optional(),
    riskLevel: z.enum(REMEDIATION_RISK_LEVELS).optional(),
    incident: z.string().regex(objectIdRegex, 'Invalid incident ID format').optional(),
    service: z.string().regex(objectIdRegex, 'Invalid service ID format').optional(),
  }),
});

const remediationIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid remediation ID format'),
  }),
});

const rejectRemediationSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid remediation ID format'),
  }),
  body: z.object({
    reason: z
      .string()
      .trim()
      .min(1, 'Rejection reason is required')
      .max(500, 'Rejection reason must not exceed 500 characters'),
  }),
});

// Escalation validation schemas
const listEscalatedIncidentsSchema = z.object({
  query: z.object({
    severity: z.enum(INCIDENT_SEVERITIES).optional(),
    service: z.string().regex(objectIdRegex, 'Invalid service ID format').optional(),
    assignedTo: z.string().regex(objectIdRegex, 'Invalid user ID format').optional(),
  }),
});

const updateEscalationSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid incident ID format'),
  }),
  body: z
    .object({
      escalationReason: z
        .string()
        .trim()
        .min(1, 'Escalation reason cannot be empty')
        .max(500, 'Escalation reason must not exceed 500 characters')
        .optional(),
      assignedTo: z
        .string()
        .regex(objectIdRegex, 'Invalid user ID format')
        .nullable()
        .optional(),
      escalationNotes: z
        .string()
        .trim()
        .max(1000, 'Escalation notes must not exceed 1000 characters')
        .optional(),
    })
    .refine(
      (data) =>
        data.escalationReason !== undefined ||
        data.assignedTo !== undefined ||
        data.escalationNotes !== undefined,
      {
        message: 'At least one escalation field (escalationReason, assignedTo, or escalationNotes) must be provided',
      }
    ),
});

// Audit log validation schema
const listAuditLogsSchema = z.object({
  query: z
    .object({
      action: z.enum(ACTIVITY_ACTIONS).optional(),
      targetType: z.enum(ACTIVITY_TARGET_TYPES).optional(),
      actor: z.string().regex(objectIdRegex, 'Invalid actor ID format').optional(),
      from: isoDateQuery('from').optional(),
      to: isoDateQuery('to').optional(),
      page: positiveIntQuery(10000, 'page').optional(),
      limit: positiveIntQuery(100, 'limit').optional(),
    })
    .refine(
      (q) => !q.from || !q.to || Date.parse(q.from) <= Date.parse(q.to),
      {
        message: '"from" date must not be later than "to" date',
      }
    ),
});

// User directory validation schema
const listUsersSchema = z.object({
  query: z.object({
    role: z.enum(USER_ROLES).optional(),
    page: positiveIntQuery(10000, 'page').optional(),
    limit: positiveIntQuery(100, 'limit').optional(),
  }),
});

// Validation middleware factory
const validate = (schema) => (req, res, next) => {
  try {
    // Parse and validate request inputs
    const result = schema.parse({
      body: req.body ?? {},
      query: req.query,
      params: req.params,
    });

    // Update validated body and params without overwriting Express 5 getter-only req.query
    if (result.body !== undefined) {
      req.body = result.body;
    }
    if (result.params !== undefined) {
      req.params = result.params;
    }

    next();
  } catch (error) {
    if (error instanceof z.ZodError) {
      const errors = error.issues.map((err) => ({
        field: err.path.join('.'),
        message: err.message,
      }));

      return res.status(400).json({
        error: 'Validation failed',
        details: errors,
      });
    }
    next(error);
  }
};

module.exports = {
  loginSchema,
  listServicesSchema,
  serviceIdParamSchema,
  createServiceSchema,
  updateServiceSchema,
  listIncidentsSchema,
  incidentIdParamSchema,
  simulateIncidentSchema,
  updateIncidentStatusSchema,
  diagnoseIncidentSchema,
  listRemediationsSchema,
  remediationIdParamSchema,
  rejectRemediationSchema,
  listEscalatedIncidentsSchema,
  updateEscalationSchema,
  listAuditLogsSchema,
  listUsersSchema,
  validate,
};
