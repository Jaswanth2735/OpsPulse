import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  AlertOctagon,
  FileClock,
  LayoutDashboard,
  Server,
  ShieldCheck,
} from 'lucide-react';
import type { UserRole } from '../../types/api';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
  roles: UserRole[];
  scopeHint: Record<UserRole, string>;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Overview',
    path: '/dashboard',
    icon: LayoutDashboard,
    roles: ['admin', 'operator', 'viewer'],
    scopeHint: {
      admin: 'Full telemetry',
      operator: 'Full telemetry',
      viewer: 'Read-only',
    },
  },
  {
    id: 'services',
    label: 'Services',
    path: '/services',
    icon: Server,
    roles: ['admin', 'operator', 'viewer'],
    scopeHint: {
      admin: 'Manage & delete',
      operator: 'Create & update',
      viewer: 'Read-only',
    },
  },
  {
    id: 'incidents',
    label: 'Incidents',
    path: '/incidents',
    icon: Activity,
    roles: ['admin', 'operator', 'viewer'],
    scopeHint: {
      admin: 'Simulate & diagnose',
      operator: 'Simulate & diagnose',
      viewer: 'Read-only',
    },
  },
  {
    id: 'escalations',
    label: 'Escalations',
    path: '/escalations',
    icon: AlertOctagon,
    roles: ['admin', 'operator', 'viewer'],
    scopeHint: {
      admin: 'Assign & triage',
      operator: 'Assign & triage',
      viewer: 'Read-only',
    },
  },
  {
    id: 'remediations',
    label: 'Remediations',
    path: '/remediations',
    icon: ShieldCheck,
    roles: ['admin', 'operator', 'viewer'],
    scopeHint: {
      admin: 'Execute & approve',
      operator: 'Execute & approve',
      viewer: 'Read-only',
    },
  },
  {
    id: 'audit-logs',
    label: 'Audit Log',
    path: '/audit-logs',
    icon: FileClock,
    roles: ['admin', 'operator', 'viewer'],
    scopeHint: {
      admin: 'Read-only',
      operator: 'Read-only',
      viewer: 'Read-only',
    },
  },
];

export const ROLE_CAPABILITIES: Record<UserRole, string> = {
  admin: 'Full system control: manage services, simulate, diagnose, execute, approve, and delete.',
  operator: 'Operational control: manage services, simulate, diagnose, execute, approve, and escalate.',
  viewer: 'Read-only observability: inspect services, incidents, escalations, and remediation logs.',
};
