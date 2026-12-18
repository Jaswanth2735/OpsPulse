import { api } from './api';
import type {
  IncidentRecord,
  RemediationExecutionRecord,
  RemediationRiskLevel,
  RemediationStatus,
  ServiceRecord,
  User,
} from '../types/api';

export interface RemediationFilters {
  status?: RemediationStatus | '';
  actionType?: string;
  riskLevel?: RemediationRiskLevel | '';
  incident?: string;
  service?: string;
}

export interface RemediationActionResponse {
  outcome: 'executed' | 'execution_failed' | 'rejected';
  remediation: RemediationExecutionRecord;
  incident: IncidentRecord | null;
  service?: ServiceRecord;
}

export const REMEDIATION_ACTION_TYPES = [
  'restart_service',
  'clear_cache',
  'scale_replicas',
  'rollback_deployment',
  'rotate_credentials',
  'drain_traffic',
] as const;

export function isSelfRequestedRemediation(
  remediation: RemediationExecutionRecord,
  currentUser: User | null
): boolean {
  const requesterId = remediation.triggeredBy?._id;
  const reviewerId = currentUser?.id || currentUser?._id;
  return Boolean(requesterId && reviewerId && requesterId === reviewerId);
}

export function isSafeExecutionEligible(remediation: RemediationExecutionRecord): boolean {
  if (remediation.riskLevel !== 'safe') return false;
  if (!['pending_approval', 'failed'].includes(remediation.status)) return false;
  if (remediation.rule) {
    if (remediation.rule.riskLevel !== 'safe') return false;
    if (
      remediation.evidenceCount < remediation.rule.minEvidenceCount ||
      remediation.confidenceScore < remediation.rule.confidenceThreshold
    ) {
      return false;
    }
  }
  if (remediation.incident?.status === 'resolved') return false;
  return true;
}

export async function fetchRemediations(
  filters: RemediationFilters = {}
): Promise<RemediationExecutionRecord[]> {
  const params: Record<string, string> = {};
  if (filters.status) params.status = filters.status;
  if (filters.actionType) params.actionType = filters.actionType;
  if (filters.riskLevel) params.riskLevel = filters.riskLevel;
  if (filters.incident) params.incident = filters.incident;
  if (filters.service) params.service = filters.service;

  const res = await api.get<{
    remediations: RemediationExecutionRecord[];
    count: number;
  }>('/remediations', { params });
  return res.data.remediations;
}

export async function fetchRemediationById(
  id: string
): Promise<RemediationExecutionRecord> {
  const res = await api.get<{ remediation: RemediationExecutionRecord }>(
    `/remediations/${id}`
  );
  return res.data.remediation;
}

export async function executeSafeRemediation(
  id: string
): Promise<RemediationActionResponse> {
  const res = await api.post<RemediationActionResponse>(`/remediations/${id}/execute`);
  return res.data;
}

export async function approveRemediation(
  id: string
): Promise<RemediationActionResponse> {
  const res = await api.post<RemediationActionResponse>(`/remediations/${id}/approve`);
  return res.data;
}

export async function rejectRemediation(
  id: string,
  reason: string
): Promise<RemediationActionResponse> {
  const res = await api.post<RemediationActionResponse>(`/remediations/${id}/reject`, {
    reason,
  });
  return res.data;
}
