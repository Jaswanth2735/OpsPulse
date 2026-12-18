import { api } from './api';
import type {
  DiagnoseIncidentResponse,
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
  RemediationExecutionRecord,
  ServiceRecord,
} from '../types/api';

export interface IncidentFilters {
  status?: IncidentStatus | '';
  severity?: IncidentSeverity | '';
  service?: string;
}

export interface SimulateIncidentPayload {
  serviceId: string;
  title?: string;
  description?: string;
  severity?: IncidentSeverity;
  targetStatus?: 'degraded' | 'down';
}

export const INCIDENT_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  open: ['investigating', 'escalated', 'resolved'],
  investigating: ['escalated', 'resolved'],
  escalated: ['investigating', 'resolved'],
  resolved: [],
};

export async function fetchIncidents(
  filters: IncidentFilters = {}
): Promise<IncidentRecord[]> {
  const params: Record<string, string> = {};
  if (filters.status) params.status = filters.status;
  if (filters.severity) params.severity = filters.severity;
  if (filters.service) params.service = filters.service;

  const res = await api.get<{ incidents: IncidentRecord[]; count: number }>('/incidents', {
    params,
  });
  return res.data.incidents;
}

export async function fetchIncidentById(id: string): Promise<IncidentRecord> {
  const res = await api.get<{ incident: IncidentRecord }>(`/incidents/${id}`);
  return res.data.incident;
}

export async function simulateIncident(
  payload: SimulateIncidentPayload
): Promise<{ incident: IncidentRecord; service: ServiceRecord }> {
  const res = await api.post<{ incident: IncidentRecord; service: ServiceRecord }>(
    '/incidents/simulate',
    payload
  );
  return res.data;
}

export async function updateIncidentStatus(
  id: string,
  status: IncidentStatus
): Promise<IncidentRecord> {
  const res = await api.patch<{ incident: IncidentRecord }>(`/incidents/${id}/status`, {
    status,
  });
  return res.data.incident;
}

export async function diagnoseIncident(
  id: string,
  autoExecute = true
): Promise<DiagnoseIncidentResponse> {
  const res = await api.post<DiagnoseIncidentResponse>(`/incidents/${id}/diagnose`, {
    autoExecute,
  });
  return res.data;
}

export async function fetchRemediationsForIncident(
  incidentId: string
): Promise<RemediationExecutionRecord[]> {
  const res = await api.get<{
    remediations: RemediationExecutionRecord[];
    count: number;
  }>('/remediations', {
    params: { incident: incidentId },
  });
  return res.data.remediations;
}
