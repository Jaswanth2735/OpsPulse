import { api } from './api';
import type {
  ActivityAction,
  ActivityLogRecord,
  ActivityTargetType,
  AuditLogsResponse,
} from '../types/api';

export const ACTIVITY_ACTIONS: ActivityAction[] = [
  'remediation_approved',
  'remediation_rejected',
  'remediation_executed',
  'incident_escalated',
  'escalation_assigned',
];

export const ACTIVITY_TARGET_TYPES: ActivityTargetType[] = [
  'RemediationExecution',
  'Incident',
];

export interface AuditLogFilters {
  action?: ActivityAction | '';
  targetType?: ActivityTargetType | '';
  actor?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

const SENSITIVE_KEY_PATTERN =
  /(password|token|secret|authorization|jwt|cookie|apikey|api_key)/i;

/**
 * Defense-in-depth metadata sanitizer matching backend auditLogger rules.
 */
export function sanitizeAuditMetadata(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditMetadata(item));
  }
  if (typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        continue;
      }
      clean[key] = sanitizeAuditMetadata(val);
    }
    return clean;
  }
  return value;
}

export function formatActivityActionLabel(action: ActivityAction | string): string {
  switch (action) {
    case 'remediation_approved':
      return 'Remediation Approved';
    case 'remediation_rejected':
      return 'Remediation Rejected';
    case 'remediation_executed':
      return 'Remediation Executed';
    case 'incident_escalated':
      return 'Incident Escalated';
    case 'escalation_assigned':
      return 'Escalation Assigned';
    default:
      return action;
  }
}

export function getActivityActionTone(
  action: ActivityAction | string
): 'success' | 'danger' | 'orange' | 'info' | 'neutral' {
  switch (action) {
    case 'remediation_approved':
    case 'remediation_executed':
      return 'success';
    case 'remediation_rejected':
      return 'danger';
    case 'incident_escalated':
      return 'orange';
    case 'escalation_assigned':
      return 'info';
    default:
      return 'neutral';
  }
}

export function getAuditTargetRoute(entry: ActivityLogRecord): string | null {
  if (entry.targetType === 'Incident') {
    return `/incidents?id=${entry.targetId}`;
  }
  if (entry.targetType === 'RemediationExecution') {
    return `/remediations?id=${entry.targetId}`;
  }
  return null;
}

export async function fetchAuditLogs(
  filters: AuditLogFilters = {}
): Promise<AuditLogsResponse> {
  const params: Record<string, string | number> = {};
  if (filters.action) params.action = filters.action;
  if (filters.targetType) params.targetType = filters.targetType;
  if (filters.actor) params.actor = filters.actor;
  if (filters.from) params.from = filters.from;
  if (filters.to) params.to = filters.to;
  if (filters.page) params.page = filters.page;
  if (filters.limit) params.limit = filters.limit;

  const res = await api.get<AuditLogsResponse>('/audit-logs', { params });
  return res.data;
}
