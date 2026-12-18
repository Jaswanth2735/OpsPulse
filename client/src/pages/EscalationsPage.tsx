import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Eye,
  RefreshCw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { getApiErrorMessage } from '../lib/api';
import {
  collectObservedUsers,
  fetchEscalatedIncidents,
  fetchUserDirectory,
  updateEscalation,
  type UpdateEscalationPayload,
} from '../lib/escalationsApi';
import {
  fetchIncidentById,
  fetchRemediationsForIncident,
  updateIncidentStatus,
} from '../lib/incidentsApi';
import { fetchServices } from '../lib/servicesApi';
import type {
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
  RemediationExecutionRecord,
  ServiceRecord,
  UserDirectoryItem,
} from '../types/api';
import { EscalationDetailDrawer } from '../components/escalations/EscalationDetailDrawer';
import { UpdateEscalationModal } from '../components/escalations/UpdateEscalationModal';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/FormControls';
import { OperationalTable, type TableColumn } from '../components/ui/OperationalTable';
import { ErrorBanner } from '../components/ui/StateFeedback';
import { StatusBadge } from '../components/ui/StatusBadge';

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function EscalationsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canWrite = user?.role === 'admin' || user?.role === 'operator';
  const initialIncidentId = searchParams.get('id') || '';

  const [escalated, setEscalated] = useState<IncidentRecord[]>([]);
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<UserDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters (backend-backed + client text search)
  const [searchTerm, setSearchTerm] = useState('');
  const [severityFilter, setSeverityFilter] = useState<IncidentSeverity | ''>('');
  const [serviceFilter, setServiceFilter] = useState('');
  const [assignedToFilter, setAssignedToFilter] = useState('');

  // Drawer & modal state
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);
  const [linkedRemediations, setLinkedRemediations] = useState<
    RemediationExecutionRecord[]
  >([]);
  const [syncingDetail, setSyncingDetail] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [editTarget, setEditTarget] = useState<IncidentRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [escalatedList, serviceList, userDirRes] = await Promise.all([
        fetchEscalatedIncidents({
          severity: severityFilter,
          service: serviceFilter,
          assignedTo: assignedToFilter,
        }),
        fetchServices(),
        canWrite
          ? fetchUserDirectory({ limit: 100 }).catch(() => null)
          : Promise.resolve(null),
      ]);
      setEscalated(escalatedList);
      setServices(serviceList);
      setDirectoryUsers(userDirRes?.users ?? []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load escalated incidents'));
    } finally {
      setLoading(false);
    }
  }, [severityFilter, serviceFilter, assignedToFilter, canWrite]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const observedUsers = useMemo(() => {
    if (directoryUsers.length > 0) {
      const selfId = user?.id || '';
      return directoryUsers
        .map((u) => ({
          ...u,
          isSelf: u.id === selfId,
        }))
        .sort((a, b) => {
          if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
          return a.name.localeCompare(b.name);
        });
    }
    return collectObservedUsers({
      currentUser: user,
      escalatedIncidents: escalated,
      services,
      remediations: linkedRemediations,
    });
  }, [directoryUsers, user, escalated, services, linkedRemediations]);

  const filteredEscalated = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return escalated;
    return escalated.filter(
      (inc) =>
        inc.title.toLowerCase().includes(query) ||
        (inc.service?.name && inc.service.name.toLowerCase().includes(query)) ||
        (inc.escalationReason && inc.escalationReason.toLowerCase().includes(query)) ||
        (inc.escalationNotes && inc.escalationNotes.toLowerCase().includes(query)) ||
        (inc.assignedTo?.name && inc.assignedTo.name.toLowerCase().includes(query)) ||
        (inc.assignedTo?.email && inc.assignedTo.email.toLowerCase().includes(query))
    );
  }, [escalated, searchTerm]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() || severityFilter || serviceFilter || assignedToFilter
  );

  const clearFilters = () => {
    setSearchTerm('');
    setSeverityFilter('');
    setServiceFilter('');
    setAssignedToFilter('');
  };

  const openDetails = useCallback(async (incident: IncidentRecord) => {
    setSelectedIncident(incident);
    setDrawerError(null);
    setSyncingDetail(true);

    try {
      const [freshIncident, remList] = await Promise.all([
        fetchIncidentById(incident._id),
        fetchRemediationsForIncident(incident._id),
      ]);
      setSelectedIncident(freshIncident);
      setLinkedRemediations(remList);
    } catch {
      // Retain list snapshot if background refresh fails transiently
    } finally {
      setSyncingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (!initialIncidentId) return;
    const match = escalated.find((inc) => inc._id === initialIncidentId);
    if (match) {
      void openDetails(match);
    } else if (!loading) {
      void fetchIncidentById(initialIncidentId)
        .then((inc) => openDetails(inc))
        .catch(() => {
          // Ignore invalid/unresolvable deep-link IDs silently on list view
        });
    }
  }, [initialIncidentId, escalated, loading, openDetails]);

  const closeDetails = () => {
    setSelectedIncident(null);
    setDrawerError(null);
    if (searchParams.has('id')) {
      const next = new URLSearchParams(searchParams);
      next.delete('id');
      setSearchParams(next, { replace: true });
    }
  };

  const handleSaveEscalation = async (
    incidentId: string,
    payload: UpdateEscalationPayload
  ) => {
    const updated = await updateEscalation(incidentId, payload);
    setEditTarget(null);
    setActionError(null);
    setDrawerError(null);

    const assigneeText = updated.assignedTo
      ? `assigned to ${updated.assignedTo.name}`
      : 'currently unassigned';
    setFeedbackMessage(`Updated escalation for "${updated.title}" (${assigneeText}).`);

    if (selectedIncident?._id === updated._id) {
      setSelectedIncident(updated);
    }
    await loadData();
  };

  const handleUpdateStatus = async (
    incident: IncidentRecord,
    nextStatus: IncidentStatus
  ) => {
    if (updatingStatus) return;
    setUpdatingStatus(true);
    setActionError(null);
    setDrawerError(null);

    try {
      const updated = await updateIncidentStatus(incident._id, nextStatus);
      setFeedbackMessage(
        `Incident "${updated.title}" transitioned to ${updated.status}.`
      );
      if (selectedIncident?._id === updated._id) {
        setSelectedIncident(updated);
      }
      await loadData();
    } catch (err) {
      setDrawerError(getApiErrorMessage(err, 'Failed to update incident status'));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const columns = useMemo<Array<TableColumn<IncidentRecord>>>(() => {
    return [
      {
        key: 'title',
        header: 'Escalated Incident',
        render: (inc) => (
          <div className="min-w-[180px] max-w-[260px]">
            <button
              type="button"
              onClick={() => void openDetails(inc)}
              className="text-left font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)] hover:underline"
            >
              {inc.title}
            </button>
          </div>
        ),
      },
      {
        key: 'service',
        header: 'Service',
        render: (inc) =>
          inc.service ? (
            <div className="flex flex-col gap-0.5 whitespace-nowrap">
              <span className="font-medium text-[var(--text-primary)]">
                {inc.service.name}
              </span>
              <span className="font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                {inc.service.environment}
              </span>
            </div>
          ) : (
            <span className="text-[var(--text-muted)]">—</span>
          ),
      },
      {
        key: 'severity',
        header: 'Severity',
        render: (inc) => <StatusBadge value={inc.severity} />,
      },
      {
        key: 'reason',
        header: 'Escalation Reason',
        render: (inc) => (
          <p className="max-w-[240px] truncate text-[12px] text-[var(--text-secondary)]">
            {inc.escalationReason || 'Escalated for human review'}
          </p>
        ),
      },
      {
        key: 'escalatedAt',
        header: 'Escalated',
        render: (inc) => (
          <span className="font-mono-telemetry text-[12px] text-[var(--text-secondary)] whitespace-nowrap">
            {formatTimestamp(inc.escalatedAt || inc.updatedAt)}
          </span>
        ),
      },
      {
        key: 'assignedTo',
        header: 'Assigned User',
        render: (inc) =>
          inc.assignedTo ? (
            <div className="flex flex-col gap-0.5 whitespace-nowrap">
              <span className="font-medium text-[var(--text-primary)]">
                {inc.assignedTo.name}
              </span>
              <span className="font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                {inc.assignedTo.role}
              </span>
            </div>
          ) : (
            <StatusBadge value="unassigned" label="Unassigned" tone="neutral" showDot={false} />
          ),
      },
      {
        key: 'status',
        header: 'Status',
        render: (inc) => <StatusBadge value={inc.status} />,
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (inc) => (
          <div className="flex items-center justify-end gap-1 whitespace-nowrap">
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Inspect escalation details for ${inc.title}`}
              onClick={() => void openDetails(inc)}
              icon={<Eye size={14} strokeWidth={1.75} aria-hidden="true" />}
            >
              Details
            </Button>

            {canWrite && inc.status !== 'resolved' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setEditTarget(inc)}
                icon={<UserCheck size={14} strokeWidth={1.75} aria-hidden="true" />}
              >
                Assign / Update
              </Button>
            ) : null}
          </div>
        ),
      },
    ];
  }, [canWrite, openDetails]);

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            Escalation Queue
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            {canWrite
              ? 'Assign escalated incidents to responders, record triage notes, and resolve or investigate.'
              : 'Read-only escalation inspection across services (Viewer role).'}
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => void loadData()}
          disabled={loading}
          icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
        >
          Refresh
        </Button>
      </div>

      {/* Feedback & Errors */}
      {feedbackMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-4 py-2.5 text-[13px] text-[var(--text-primary)]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0 text-[var(--status-success)]"
            />
            <span>{feedbackMessage}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setFeedbackMessage(null)}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {actionError ? (
        <ErrorBanner
          title="Escalation action failed"
          message={actionError}
          onRetry={() => setActionError(null)}
        />
      ) : null}

      {/* Filter Toolbar */}
      <section aria-label="Escalation filters" className="flex flex-col gap-3">
        <search>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <Input
                type="search"
                aria-label="Search escalated incidents"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search title, service, reason, notes, or assignee..."
                className="pl-9"
              />
            </div>

            <div className="md:col-span-2">
              <Select
                aria-label="Filter by severity"
                value={severityFilter}
                onChange={(event) =>
                  setSeverityFilter(event.target.value as IncidentSeverity | '')
                }
              >
                <option value="">All Severities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </div>

            <div className="md:col-span-3">
              <Select
                aria-label="Filter by service"
                value={serviceFilter}
                onChange={(event) => setServiceFilter(event.target.value)}
              >
                <option value="">All Services</option>
                {services.map((svc) => (
                  <option key={svc._id} value={svc._id}>
                    {svc.name} ({svc.environment})
                  </option>
                ))}
              </Select>
            </div>

            <div className="md:col-span-2">
              <Select
                aria-label="Filter by assigned user"
                value={assignedToFilter}
                onChange={(event) => setAssignedToFilter(event.target.value)}
              >
                <option value="">All Assignees</option>
                {observedUsers.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name}
                    {opt.isSelf ? ' (You)' : ''}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </search>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
          <span className="font-mono-telemetry tabular-nums">
            Showing {filteredEscalated.length} of {escalated.length} escalated incidents
          </span>

          {hasActiveFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear Filters
            </Button>
          ) : null}
        </div>
      </section>

      {/* Escalations Table */}
      <OperationalTable
        caption="Escalated Incidents"
        columns={columns}
        rows={filteredEscalated}
        getRowKey={(inc) => inc._id}
        loading={loading}
        error={error}
        onRetry={() => void loadData()}
        onRowInspect={(inc) => void openDetails(inc)}
        emptyTitle={
          hasActiveFilters
            ? 'No escalated incidents match filters'
            : 'Escalation queue is clear'
        }
        emptyDescription={
          hasActiveFilters
            ? 'Clear active filters to inspect all escalated incidents.'
            : 'Incidents appear here when escalated manually or when diagnosis policies require human intervention.'
        }
        emptyAction={
          hasActiveFilters ? (
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Clear Filters
            </Button>
          ) : undefined
        }
      />

      <EscalationDetailDrawer
        incident={selectedIncident}
        remediations={linkedRemediations}
        syncing={syncingDetail}
        canWrite={canWrite}
        updatingStatus={updatingStatus}
        actionError={drawerError}
        onClose={closeDetails}
        onOpenUpdateModal={(inc) => setEditTarget(inc)}
        onUpdateStatus={(inc, next) => void handleUpdateStatus(inc, next)}
      />

      <UpdateEscalationModal
        open={Boolean(editTarget)}
        incident={editTarget}
        currentUser={user}
        onClose={() => setEditTarget(null)}
        onSave={handleSaveEscalation}
      />
    </div>
  );
}
