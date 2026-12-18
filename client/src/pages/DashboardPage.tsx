import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/useAuth';
import { api, getApiErrorMessage } from '../lib/api';
import type {
  IncidentRecord,
  RemediationExecutionRecord,
  ServiceRecord,
} from '../types/api';
import { Button } from '../components/ui/Button';
import { DetailDrawer } from '../components/ui/DetailDrawer';
import { EmptyState } from '../components/ui/EmptyState';
import { OperationalTable, type TableColumn } from '../components/ui/OperationalTable';
import { ErrorBanner } from '../components/ui/StateFeedback';
import { StatusBadge } from '../components/ui/StatusBadge';

interface DashboardData {
  services: ServiceRecord[];
  incidents: IncidentRecord[];
  escalated: IncidentRecord[];
  remediations: RemediationExecutionRecord[];
}

interface ChartDatum {
  label: string;
  count: number;
  color: string;
}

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

export function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData>({
    services: [],
    incidents: [],
    escalated: [],
    remediations: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [servicesRes, incidentsRes, escalatedRes, remediationsRes] =
        await Promise.all([
          api.get<{ services: ServiceRecord[] }>('/services'),
          api.get<{ incidents: IncidentRecord[] }>('/incidents'),
          api.get<{ incidents: IncidentRecord[] }>('/incidents/escalated'),
          api.get<{ remediations: RemediationExecutionRecord[] }>('/remediations'),
        ]);

      setData({
        services: servicesRes.data.services,
        incidents: incidentsRes.data.incidents,
        escalated: escalatedRes.data.incidents,
        remediations: remediationsRes.data.remediations,
      });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to fetch operational overview'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTelemetry();
  }, [loadTelemetry]);

  const metrics = useMemo(() => {
    const healthyServices = data.services.filter((s) => s.status === 'healthy').length;
    const activeIncidents = data.incidents.filter(
      (i) => i.status === 'open' || i.status === 'investigating'
    ).length;
    const pendingApprovals = data.remediations.filter(
      (r) => r.status === 'pending_approval'
    ).length;

    return {
      totalServices: data.services.length,
      healthyServices,
      activeIncidents,
      escalatedCount: data.escalated.length,
      pendingApprovals,
    };
  }, [data]);

  const serviceStatusSeries = useMemo<ChartDatum[]>(() => {
    const counts = { healthy: 0, degraded: 0, down: 0, unknown: 0 };
    for (const svc of data.services) {
      counts[svc.status] += 1;
    }
    return [
      { label: 'Healthy', count: counts.healthy, color: '#22c55e' },
      { label: 'Degraded', count: counts.degraded, color: '#f59e0b' },
      { label: 'Down', count: counts.down, color: '#ef4444' },
      { label: 'Unknown', count: counts.unknown, color: '#94a3b8' },
    ];
  }, [data.services]);

  const incidentSeveritySeries = useMemo<ChartDatum[]>(() => {
    const counts = { low: 0, medium: 0, high: 0, critical: 0 };
    for (const inc of data.incidents) {
      counts[inc.severity] += 1;
    }
    return [
      { label: 'Low', count: counts.low, color: '#94a3b8' },
      { label: 'Medium', count: counts.medium, color: '#f59e0b' },
      { label: 'High', count: counts.high, color: '#f97316' },
      { label: 'Critical', count: counts.critical, color: '#ef4444' },
    ];
  }, [data.incidents]);

  const recentIncidents = useMemo(() => data.incidents.slice(0, 8), [data.incidents]);

  const incidentColumns: Array<TableColumn<IncidentRecord>> = [
    {
      key: 'title',
      header: 'Incident',
      render: (row) => (
        <div className="min-w-0 max-w-[260px]">
          <p className="truncate font-medium text-[var(--text-primary)]">{row.title}</p>
          <p className="truncate text-[12px] text-[var(--text-secondary)]">
            {row.service?.name ?? 'Unknown service'}
          </p>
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
        <span className="font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
          {formatTimestamp(row.detectedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Inspect',
      align: 'right',
      render: (row) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setSelectedIncident(row)}
        >
          Details
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            id="dashboard-heading"
            tabIndex={-1}
            className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
          >
            Operational Overview
          </h1>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
            Live service health, incident triage, and controlled remediation posture
            {user ? ` · Signed in as ${user.role}` : ''}.
          </p>
        </div>
        <Button
          variant="secondary"
          loading={loading}
          onClick={() => void loadTelemetry()}
          icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
        >
          {loading ? 'Refreshing...' : 'Refresh Telemetry'}
        </Button>
      </div>

      {error ? (
        <ErrorBanner
          title="Telemetry sync error"
          message={error}
          onRetry={() => void loadTelemetry()}
        />
      ) : null}

      {/* KPI Strip */}
      <section aria-label="Operational summary" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-[12px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)]">
            Monitored Services
          </p>
          <p className="mt-2 text-[24px] font-semibold leading-tight text-[var(--text-primary)] tabular-nums">
            {loading ? '—' : metrics.totalServices}
          </p>
          <p className="mt-1 text-[12px] text-[var(--text-muted)] tabular-nums">
            {loading ? 'Syncing registry' : `${metrics.healthyServices} healthy`}
          </p>
        </div>

        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-[12px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)]">
            Active Incidents
          </p>
          <p className="mt-2 text-[24px] font-semibold leading-tight text-[var(--text-primary)] tabular-nums">
            {loading ? '—' : metrics.activeIncidents}
          </p>
          <p className="mt-1 text-[12px] text-[var(--text-muted)] tabular-nums">
            {loading ? 'Syncing incidents' : `${data.incidents.length} total recorded`}
          </p>
        </div>

        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-[12px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)]">
            Escalated Queue
          </p>
          <p className="mt-2 text-[24px] font-semibold leading-tight text-[var(--text-primary)] tabular-nums">
            {loading ? '—' : metrics.escalatedCount}
          </p>
          <p className="mt-1 text-[12px] text-[var(--text-muted)]">
            Requires operator triage
          </p>
        </div>

        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-[12px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)]">
            Pending Approvals
          </p>
          <p className="mt-2 text-[24px] font-semibold leading-tight text-[var(--text-primary)] tabular-nums">
            {loading ? '—' : metrics.pendingApprovals}
          </p>
          <p className="mt-1 text-[12px] text-[var(--text-muted)] tabular-nums">
            {loading ? 'Syncing remediations' : `${data.remediations.length} total executions`}
          </p>
        </div>
      </section>

      {/* Real-Data Telemetry Charts */}
      <section aria-label="Operational distribution charts" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Service Health Distribution
            </h2>
            <span className="font-mono-telemetry text-[12px] text-[var(--text-muted)]">
              services ({data.services.length})
            </span>
          </div>
          {loading && data.services.length === 0 ? (
            <div
              role="status"
              aria-label="Loading service health chart"
              className="h-[220px] w-full animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-elevated)]"
            />
          ) : data.services.length === 0 ? (
            <EmptyState
              title="No services registered"
              description="Service health distribution renders once services are created in the backend registry."
            />
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={serviceStatusSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="#1f2735" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#9aa8be', fontSize: 12 }}
                    axisLine={{ stroke: '#2a3446' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#9aa8be', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(28, 35, 49, 0.55)' }}
                    contentStyle={{
                      backgroundColor: '#171d29',
                      border: '1px solid #2a3446',
                      borderRadius: '6px',
                      color: '#e6edf6',
                      fontSize: '12px',
                      fontFamily: 'var(--font-mono)',
                    }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={42}>
                    {serviceStatusSeries.map((entry) => (
                      <Cell key={entry.label} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Incidents by Severity
            </h2>
            <span className="font-mono-telemetry text-[12px] text-[var(--text-muted)]">
              incidents ({data.incidents.length})
            </span>
          </div>
          {loading && data.incidents.length === 0 ? (
            <div
              role="status"
              aria-label="Loading incident severity chart"
              className="h-[220px] w-full animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-elevated)]"
            />
          ) : data.incidents.length === 0 ? (
            <EmptyState
              title="No incidents recorded"
              description="Severity distribution renders once monitoring or simulated incidents are logged."
            />
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={incidentSeveritySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="#1f2735" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#9aa8be', fontSize: 12 }}
                    axisLine={{ stroke: '#2a3446' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#9aa8be', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(28, 35, 49, 0.55)' }}
                    contentStyle={{
                      backgroundColor: '#171d29',
                      border: '1px solid #2a3446',
                      borderRadius: '6px',
                      color: '#e6edf6',
                      fontSize: '12px',
                      fontFamily: 'var(--font-mono)',
                    }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={42}>
                    {incidentSeveritySeries.map((entry) => (
                      <Cell key={entry.label} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Recent Incidents Table */}
      <section aria-label="Recent incidents" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
            Recent Incidents
          </h2>
          <span className="font-mono-telemetry text-[12px] text-[var(--text-muted)]">
            Showing {recentIncidents.length} of {data.incidents.length}
          </span>
        </div>

        <OperationalTable
          caption="Recent incidents"
          columns={incidentColumns}
          rows={recentIncidents}
          getRowKey={(row) => row._id}
          loading={loading}
          emptyTitle="No incidents logged"
          emptyDescription={
            error
              ? 'Incident rows are unavailable until telemetry sync succeeds.'
              : 'All monitored services currently have zero recorded incidents in the backend.'
          }
          onRowInspect={(row) => setSelectedIncident(row)}
        />
      </section>

      <DetailDrawer
        open={Boolean(selectedIncident)}
        title={selectedIncident?.title ?? 'Incident Detail'}
        subtitle={selectedIncident ? `ID: ${selectedIncident._id}` : undefined}
        onClose={() => setSelectedIncident(null)}
      >
        {selectedIncident ? (
          <div className="flex flex-col gap-4 text-[13px]">
            <div className="flex flex-wrap gap-2">
              <StatusBadge value={selectedIncident.severity} />
              <StatusBadge value={selectedIncident.status} />
              <StatusBadge value={selectedIncident.source} tone="neutral" showDot={false} />
            </div>

            <dl className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Service
                </dt>
                <dd className="mt-0.5 text-[var(--text-primary)]">
                  {selectedIncident.service?.name ?? '—'} (
                  {selectedIncident.service?.environment ?? '—'})
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Description
                </dt>
                <dd className="mt-0.5 text-[var(--text-secondary)]">
                  {selectedIncident.description || 'No additional description provided.'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Detected At
                </dt>
                <dd className="mt-0.5 font-mono-telemetry text-[var(--text-primary)]">
                  {new Date(selectedIncident.detectedAt).toISOString()}
                </dd>
              </div>
              {selectedIncident.escalationReason ? (
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                    Escalation Reason
                  </dt>
                  <dd className="mt-0.5 text-[var(--text-secondary)]">
                    {selectedIncident.escalationReason}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        ) : null}
      </DetailDrawer>
    </div>
  );
}
