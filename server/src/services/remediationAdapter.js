const Service = require('../models/Service');
const { REMEDIATION_ACTION_TYPES } = require('../models/RemediationRule');

/**
 * Controlled in-process service adapter for simulated remediation.
 * Never executes shell commands or interacts with external infrastructure.
 */
const controlledServiceAdapter = {
  async executeAction({ serviceId, actionType }) {
    if (!REMEDIATION_ACTION_TYPES.includes(actionType)) {
      throw new Error(`Unsupported remediation action type: ${actionType}`);
    }

    const service = await Service.findById(serviceId);
    if (!service) {
      throw new Error('Target service not found during remediation execution');
    }

    const previousServiceStatus = service.status;

    await Service.findByIdAndUpdate(
      serviceId,
      { status: 'healthy' },
      { returnDocument: 'after', runValidators: true }
    );

    return {
      previousServiceStatus,
      actionType,
    };
  },

  async verifyServiceHealth({ serviceId, previousServiceStatus }) {
    const observedService = await Service.findById(serviceId);
    if (!observedService) {
      return {
        verified: false,
        previousServiceStatus,
        observedServiceStatus: null,
        message: 'Service not found during post-remediation verification',
      };
    }

    const verified = observedService.status === 'healthy';
    return {
      verified,
      previousServiceStatus,
      observedServiceStatus: observedService.status,
      message: verified
        ? 'Service health verified as healthy after simulated remediation'
        : `Post-remediation verification failed: service status is "${observedService.status}"`,
    };
  },
};

module.exports = {
  controlledServiceAdapter,
};
