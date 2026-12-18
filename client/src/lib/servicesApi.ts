import { api } from './api';
import type {
  ServiceCriticality,
  ServiceEnvironment,
  ServiceRecord,
  ServiceStatus,
} from '../types/api';

export interface ServiceFilters {
  environment?: ServiceEnvironment | '';
  status?: ServiceStatus | '';
  criticality?: ServiceCriticality | '';
}

export interface ServiceInputPayload {
  name: string;
  description?: string;
  environment?: ServiceEnvironment;
  status?: ServiceStatus;
  criticality?: ServiceCriticality;
}

export async function fetchServices(filters: ServiceFilters = {}): Promise<ServiceRecord[]> {
  const params: Record<string, string> = {};
  if (filters.environment) params.environment = filters.environment;
  if (filters.status) params.status = filters.status;
  if (filters.criticality) params.criticality = filters.criticality;

  const res = await api.get<{ services: ServiceRecord[]; count: number }>('/services', {
    params,
  });
  return res.data.services;
}

export async function fetchServiceById(id: string): Promise<ServiceRecord> {
  const res = await api.get<{ service: ServiceRecord }>(`/services/${id}`);
  return res.data.service;
}

export async function createService(payload: ServiceInputPayload): Promise<ServiceRecord> {
  const res = await api.post<{ service: ServiceRecord }>('/services', payload);
  return res.data.service;
}

export async function updateService(
  id: string,
  payload: Partial<ServiceInputPayload>
): Promise<ServiceRecord> {
  const res = await api.patch<{ service: ServiceRecord }>(`/services/${id}`, payload);
  return res.data.service;
}

export async function deleteService(id: string): Promise<void> {
  await api.delete(`/services/${id}`);
}
