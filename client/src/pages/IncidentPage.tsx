import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Cpu,
  Eye,
  FlaskConical,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { getApiErrorMessage } from '../lib/api';
import {
  diagnoseIncident,
  fetchIncidentById,
  fetchIncidents,
  fetchRemediationsForIncident,
  simulateIncident,
  updateIncidentStatus,
  type SimulateIncidentPayload,
} from '../lib/incidentsApi';
import { fetchServices } from '../lib/servicesApi';
import type {
  DiagnoseIncidentResponse,
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
  RemediationExecutionRecord,
  ServiceRecord,
} from '../types/api';
import { IncidentDetailDrawer } from '../components/incidents/IncidentDetailDrawer';
import { SimulateIncidentModal } from '../components/incidents/SimulateIncidentModal';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/FormControls';
import { OperationalTable, type TableColumn } from '../components/ui/OperationalTable';
import { ErrorBanner } from '../components/ui/StateFeedback';
import { StatusBadge } from '../components/ui/StatusBadge';

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function IncidentPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canWrite = user?.role === 'admin' || user?.role === 'operator';
  const initialIncidentId = searchParams.get('id') || '';

  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<IncidentStatus | ''>('');
  const [severityFilter, setSeverityFilter] = useState<IncidentSeverity | ''>('');
  const [serviceFilter, setServiceFilter] = useState('');

  // Mutation / drawer states
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [simulateOpen, setSimulateOpen] = useState(false);

  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);
  const [remediations, setRemediations] = useState<RemediationExecutionRecord[]>([]);
  const [remediationsLoading, setRemediationsLoading] = useState(false);
  const [latestDiagnosis, setLatestDiagnosis] = useState<DiagnoseIncidentResponse | null>(
    null
  );
  const [diagnosingId, setDiagnosingId] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [incidentList, serviceList] = await Promise.all([
        fetchIncidents({
          status: statusFilter,
          severity: severityFilter,
          service: serviceFilter,
        }),
        fetchServices(),
      ]);
      setIncidents(incidentList);
      setServices(serviceList);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load incidents'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, severityFilter, serviceFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredIncidents = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return incidents;
    return incidents.filter(
      (inc) =>
        inc.title.toLowerCase().includes(query) ||
        (inc.description && inc.description.toLowerCase().includes(query)) ||
        (inc.service?.name && inc.service.name.toLowerCase().includes(query))
    );
  }, [incidents, searchTerm]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() || statusFilter || severityFilter || serviceFilter
  );

  const clearFilters = () => {
    setSearchTerm('');
    setStatusFilter('');
    setSeverityFilter('');
    setServiceFilter('');
  };

  const openIncidentDetails = useCallback(async (
    incident: IncidentRecord,
    diagnosisOverride: DiagnoseIncidentResponse | null = null
  ) => {
    setSelectedIncident(incident);
    setLatestDiagnosis(diagnosisOverride);
    setDrawerError(null);
    setRemediationsLoading(true);

    try {
      const [freshIncident, remList] = await Promise.all([
        fetchIncidentById(incident._id),
        fetchRemediationsForIncident(incident._id),
      ]);
      setSelectedIncident(freshIncident);
      setRemediations(remList);
    } catch {
      // Keep passed snapshot if background detail fetch fails
    } finally {
      setRemediationsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialIncidentId) return;
    const match = incidents.find((inc) => inc._id === initialIncidentId);
    if (match) {
      void openIncidentDetails(match);
    }
  }, [initialIncidentId, incidents, openIncidentDetails]);

  const handleSimulate = async (payload: SimulateIncidentPayload) => {
    const result = await simulateIncident(payload);
    setSimulateOpen(false);
    setActionError(null);
    setFeedbackMessage(
      `Simulated incident "${result.incident.title}" created; service "${result.service.name}" is now ${result.service.status}.`
    );
    await loadData();
  };

  const handleDiagnose = async (incident: IncidentRecord) => {
    if (diagnosingId) return;
    setDiagnosingId(incident._id);
    setActionError(null);
    setDrawerError(null);

    try {
      const result = await diagnoseIncident(incident._id, true);
      setFeedbackMessage(
        `Diagnosis completed (${result.outcome.replace('_', ' ')}): ${result.reason}`
      );
      await loadData();
      await openIncidentDetails(result.incident, result);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to diagnose incident');
      if (selectedIncident?._id === incident._id) {
        setDrawerError(msg);
      } else {
        setActionError(msg);
      }
    } finally {
      setDiagnosingId(null);
    }
  };

  const handleUpdateStatus = async (
    incident: IncidentRecord,
    nextStatus: IncidentStatus
  ) => {
    if (updatingStatus) return;
    setUpdatingStatus(true);
    setDrawerError(null);
    setActionError(null);

    try {
      const updated = await updateIncidentStatus(incident._id, nextStatus);
      setSelectedIncident(updated);
      setFeedbackMessage(
        `Incident "${updated.title}" transitioned to ${updated.status}.`
      );
      await loadData();
    } catch (err) {
      setDrawerError(getApiErrorMessage(err, 'Failed to update incident status'));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const columns: Array<TableColumn<IncidentRecord>> = [
    {
      key: 'title',
      header: 'Incident Title',
      render: (row) => (
        <button
          type="button"
          onClick={() => void openIncidentDetails(row)}
          className="max-w-[260px] truncate text-left font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)] hover:underline"
        >
          {row.title}
        </button>
      ),
    },
    {
      key: 'service',
      header: 'Affected Service',
      render: (row) => (
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="font-medium text-[var(--text-primary)]">
            {row.service?.name ?? 'Unknown'}
          </span>
          {row.service?.environment ? (
            <StatusBadge value={row.service.environment} showDot={false} />
          ) : null}
        </div>
      ),
    },
    {
      key: 'severity',
      header: 'Severity',
      render: (row) => <StatusBadge value={row.severity} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge value={row.status} />,
    },
    {
      key: 'source',
      header: 'Source',
      render: (row) => (
        <span className="font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
          {row.source}
        </span>
      ),
    },
    {
      key: 'detectedAt',
      header: 'Detected',
      align: 'right',
      render: (row) => (
        <span className="font-mono-telemetry text-[12px] text-[var(--text-secondary)] whitespace-nowrap">
          {formatTimestamp(row.detectedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Inspect ${row.title}`}
            onClick={() => void openIncidentDetails(row)}
            icon={<Eye size={14} strokeWidth={1.75} aria-hidden="true" />}
          >
            Details
          </Button>
          {canWrite && row.status === 'open' ? (
            <Button
              size="sm"
              variant="secondary"
              aria-label={`Diagnose ${row.title}`}
              loading={diagnosingId === row._id}
              disabled={Boolean(diagnosingId)}
              onClick={() => void handleDiagnose(row)}
              icon={<Cpu size={13} strokeWidth={1.75} aria-hidden="true" />}
            >
              {diagnosingId === row._id ? 'Diagnosing...' : 'Diagnose'}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            id="incidents-heading"
            tabIndex={-1}
            className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
          >
            Incident Management
          </h1>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
            {canWrite
              ? 'Simulate service failures, run deterministic diagnosis, and manage incident lifecycle states.'
              : 'Inspect active and historical incidents, diagnosis outcomes, and remediation records (Viewer: read-only).'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            loading={loading}
            onClick={() => void loadData()}
            icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </Button>
          {canWrite ? (
            <Button
              variant="primary"
              onClick={() => {
                setActionError(null);
                setSimulateOpen(true);
              }}
              icon={<FlaskConical size={15} strokeWidth={1.75} aria-hidden="true" />}
            >
              Simulate Failure
            </Button>
          ) : null}
        </div>
      </div>

      {/* Feedback Banners */}
      {feedbackMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-4 py-2.5 text-[13px] text-[var(--text-primary)]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2
              size={16}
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
            className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            <X size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {actionError ? <ErrorBanner title="Incident action failed" message={actionError} /> : null}

      {/* Search & Filter Bar */}
      <search aria-label="Filter incidents">
        <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <Input
              id="incidents-search"
              name="search"
              aria-label="Search incidents by title, description, or service"
              type="search"
              autoComplete="off"
              spellCheck={false}
              placeholder="Search incidents by title, description, or service..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:items-center">
            <Select
              id="incidents-filter-status"
              name="status"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as IncidentStatus | '')}
              className="lg:w-[145px]"
            >
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="investigating">Investigating</option>
              <option value="escalated">Escalated</option>
              <option value="resolved">Resolved</option>
            </Select>

            <Select
              id="incidents-filter-severity"
              name="severity"
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) =>
                setSeverityFilter(e.target.value as IncidentSeverity | '')
              }
              className="lg:w-[140px]"
            >
              <option value="">All severities</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </Select>

            <Select
              id="incidents-filter-service"
              name="service"
              aria-label="Filter by service"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="lg:w-[175px]"
            >
              <option value="">All services</option>
              {services.map((svc) => (
                <option key={svc._id} value={svc._id}>
                  {svc.name}
                </option>
              ))}
            </Select>

            {hasActiveFilters ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Clear Filters
              </Button>
            ) : null}
          </div>
        </div>
      </search>

      {/* Count */}
      <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
        <span className="font-mono-telemetry">
          Showing {filteredIncidents.length} of {incidents.length} incidents
        </span>
      </div>

      {/* Table */}
      <OperationalTable
        caption="Incidents"
        columns={columns}
        rows={filteredIncidents}
        getRowKey={(row) => row._id}
        loading={loading}
        error={error}
        onRetry={() => void loadData()}
        emptyTitle={hasActiveFilters ? 'No matching incidents' : 'No incidents recorded'}
        emptyDescription={
          hasActiveFilters
            ? 'Adjust or clear your search and status/severity/service filters.'
            : canWrite
              ? 'Simulate a controlled service failure to test incident triage and deterministic diagnosis.'
              : 'No operational incidents are currently recorded.'
        }
        emptyAction={
          hasActiveFilters ? (
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Clear Filters
            </Button>
          ) : canWrite && services.length > 0 ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setSimulateOpen(true)}
              icon={<FlaskConical size={14} strokeWidth={1.75} aria-hidden="true" />}
            >
              Simulate Failure
            </Button>
          ) : undefined
        }
        onRowInspect={(row) => void openIncidentDetails(row)}
      />

      {/* Simulate Failure Modal */}
      <SimulateIncidentModal
        open={simulateOpen}
        services={services}
        onClose={() => setSimulateOpen(false)}
        onSimulate={handleSimulate}
      />

      {/* Incident Detail Drawer */}
      <IncidentDetailDrawer
        incident={selectedIncident}
        remediations={remediations}
        remediationsLoading={remediationsLoading}
        diagnosisResult={latestDiagnosis}
        canWrite={canWrite}
        diagnosing={Boolean(
          selectedIncident && diagnosingId === selectedIncident._id
        )}
        updatingStatus={updatingStatus}
        actionError={drawerError}
        onClose={() => {
          setSelectedIncident(null);
          setLatestDiagnosis(null);
          setDrawerError(null);
          if (initialIncidentId) {
            const next = new URLSearchParams(searchParams);
            next.delete('id');
            setSearchParams(next);
          }
        }}
        onDiagnose={(inc) => void handleDiagnose(inc)}
        onUpdateStatus={(inc, next) => void handleUpdateStatus(inc, next)}
      />
    </div>
  );
}
