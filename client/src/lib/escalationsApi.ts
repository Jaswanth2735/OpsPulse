import { api } from './api';
import type {
  IncidentRecord,
  IncidentSeverity,
  RemediationExecutionRecord,
  ServiceRecord,
  User,
  UserRole,
  UsersDirectoryResponse,
} from '../types/api';

export const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export interface EscalationFilters {
  severity?: IncidentSeverity | '';
  service?: string;
  assignedTo?: string;
}

export interface UpdateEscalationPayload {
  escalationReason?: string;
  assignedTo?: string | null;
  escalationNotes?: string;
}

export interface ObservedUserOption {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isSelf: boolean;
}

/**
 * Fetches escalated incidents using GET /api/v1/incidents/escalated.
 * Only forwards query params accepted by listEscalatedIncidentsSchema.
 */
export async function fetchEscalatedIncidents(
  filters: EscalationFilters = {}
): Promise<IncidentRecord[]> {
  const params: Record<string, string> = {};
  if (filters.severity) params.severity = filters.severity;
  if (filters.service) params.service = filters.service;
  if (filters.assignedTo) params.assignedTo = filters.assignedTo;

  const res = await api.get<{ incidents: IncidentRecord[]; count: number }>(
    '/incidents/escalated',
    { params }
  );
  return res.data.incidents;
}

/**
 * Updates escalation metadata / assignment via PATCH /api/v1/incidents/:id/escalation.
 */
export async function updateEscalation(
  incidentId: string,
  payload: UpdateEscalationPayload
): Promise<IncidentRecord> {
  const res = await api.patch<{ incident: IncidentRecord }>(
    `/incidents/${incidentId}/escalation`,
    payload
  );
  return res.data.incident;
}

export interface UserDirectoryFilters {
  role?: UserRole | '';
  page?: number;
  limit?: number;
}

/**
 * Fetches safe user directory entries via GET /api/v1/users (Admin & Operator only).
 */
export async function fetchUserDirectory(
  filters: UserDirectoryFilters = {}
): Promise<UsersDirectoryResponse> {
  const params: Record<string, string | number> = {};
  if (filters.role) params.role = filters.role;
  if (filters.page) params.page = filters.page;
  if (filters.limit) params.limit = filters.limit;

  const res = await api.get<UsersDirectoryResponse>('/users', { params });
  return res.data;
}

/**
 * Collects unique real User identities actually returned by backend endpoints
 * (current user, incident escalatedBy/assignedTo, service createdBy, remediation actors).
 * Never synthesizes fake users when no user-directory API is present.
 */
export function collectObservedUsers(sources: {
  currentUser: User | null;
  escalatedIncidents?: IncidentRecord[];
  incidents?: IncidentRecord[];
  services?: ServiceRecord[];
  remediations?: RemediationExecutionRecord[];
}): ObservedUserOption[] {
  const byId = new Map<string, ObservedUserOption>();
  const selfId = sources.currentUser?.id || sources.currentUser?._id || '';

  const addUser = (
    candidate: (Pick<User, 'name' | 'email' | 'role'> & { id?: string; _id?: string }) | null | undefined
  ) => {
    if (!candidate) return;
    const id = candidate._id || candidate.id;
    if (!id || !OBJECT_ID_REGEX.test(id)) return;
    if (!byId.has(id)) {
      byId.set(id, {
        id,
        name: candidate.name,
        email: candidate.email,
        role: candidate.role,
        isSelf: id === selfId,
      });
    }
  };

  addUser(sources.currentUser);

  for (const inc of sources.escalatedIncidents ?? []) {
    addUser(inc.escalatedBy);
    addUser(inc.assignedTo);
  }
  for (const inc of sources.incidents ?? []) {
    addUser(inc.escalatedBy);
    addUser(inc.assignedTo);
  }
  for (const svc of sources.services ?? []) {
    addUser(svc.createdBy);
  }
  for (const rem of sources.remediations ?? []) {
    addUser(rem.triggeredBy);
    addUser(rem.approvedBy);
    addUser(rem.rejectedBy);
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}
