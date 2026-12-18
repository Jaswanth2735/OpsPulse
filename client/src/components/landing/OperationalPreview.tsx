import { useState } from 'react';
import { CheckCircle2, Lock, ShieldAlert, Terminal } from 'lucide-react';
import type { HealthResponse } from '../../types/api';
import { StatusBadge } from '../ui/StatusBadge';

export interface LiveWorkspaceSummary {
  servicesCount: number;
  healthyServices: number;
  incidentsCount: number;
  remediationsCount: number;
}

interface OperationalPreviewProps {
  health: HealthResponse | null;
  healthState: 'checking' | 'healthy' | 'offline';
  liveSummary: LiveWorkspaceSummary | null;
}

interface DemoServiceRow {
  name: string;
  environment: 'production' | 'staging';
  status: 'healthy' | 'degraded' | 'down';
  criticality: 'critical' | 'high' | 'medium';
}

interface DemoRemediationRow {
  id: string;
  incidentTitle: string;
  actionType: string;
  riskLevel: 'safe' | 'risky';
  confidenceLabel: string;
  status: 'succeeded' | 'pending_approval' | 'escalated';
  outcomeNote: string;
}

const ILLUSTRATIVE_SERVICES: DemoServiceRow[] = [
  { name: 'auth-edge-gateway', environment: 'production', status: 'healthy', criticality: 'critical' },
  { name: 'cache-session-worker', environment: 'staging', status: 'degraded', criticality: 'medium' },
  { name: 'billing-settlement-api', environment: 'production', status: 'down', criticality: 'critical' },
  { name: 'telemetry-ingestor', environment: 'production', status: 'healthy', criticality: 'high' },
];

const ILLUSTRATIVE_REMEDIATIONS: DemoRemediationRow[] = [
  {
    id: 'REM-401',
    incidentTitle: 'Redis pool saturation on cache-session-worker',
    actionType: 'clear_cache',
    riskLevel: 'safe',
    confidenceLabel: '88% · 16 runs (min 75%)',
    status: 'succeeded',
    outcomeNote: 'Service verified healthy after execution',
  },
  {
    id: 'REM-402',
    incidentTitle: 'Crash loop after release on billing-settlement-api',
    actionType: 'rollback_deployment',
    riskLevel: 'risky',
    confidenceLabel: '100% · 6 runs (min 70%)',
    status: 'pending_approval',
    outcomeNote: 'Blocked by risk policy — requires second operator approval',
  },
  {
    id: 'ESC-109',
    incidentTitle: 'Unrecognized upstream DNS timeout on checkout-proxy',
    actionType: 'no_rule_match',
    riskLevel: 'safe',
    confidenceLabel: '0 runs · unverified pattern',
    status: 'escalated',
    outcomeNote: 'Escalated automatically to on-call operator',
  },
];

const ILLUSTRATIVE_AUDIT = [
  {
    time: '14:22:09 UTC',
    action: 'remediation_executed',
    detail: 'clear_cache succeeded on cache-session-worker (verified healthy)',
  },
  {
    time: '14:24:41 UTC',
    action: 'incident_escalated',
    detail: 'checkout-proxy escalated: no matching rule above threshold',
  },
  {
    time: '14:26:15 UTC',
    action: 'pending_approval',
    detail: 'rollback_deployment queued on billing-settlement-api (risky policy)',
  },
];

export function OperationalPreview({
  health,
  healthState,
  liveSummary,
}: OperationalPreviewProps) {
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'healthy' | 'degraded' | 'down'>('all');

  const visibleDemoServices =
    selectedFilter === 'all'
      ? ILLUSTRATIVE_SERVICES
      : ILLUSTRATIVE_SERVICES.filter((row) => row.status === selectedFilter);

  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)]">
      {/* Command Bar Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Terminal size={15} strokeWidth={1.75} aria-hidden="true" className="text-[var(--accent-primary)]" />
          <span className="font-mono-telemetry text-[12px] font-medium text-[var(--text-primary)]">
            opspulse-control-plane
          </span>
          <span className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-muted)] px-2 py-0.5 font-mono-telemetry text-[11px] text-[var(--text-secondary)]">
            Illustrative Operational Preview
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[12px]">
          <div className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor:
                  healthState === 'healthy'
                    ? 'var(--status-success)'
                    : healthState === 'offline'
                      ? 'var(--status-danger)'
                      : 'var(--status-warning)',
              }}
            />
            <span className="font-mono-telemetry text-[var(--text-secondary)]">
              {healthState === 'healthy' && health
                ? `Live API: ${health.status} · uptime ${Math.floor(health.uptime)}s`
                : healthState === 'offline'
                  ? 'Live API: Offline'
                  : 'Live API: Checking...'}
            </span>
          </div>

          {liveSummary ? (
            <span className="rounded-[var(--radius-sm)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2.5 py-1 font-mono-telemetry text-[11px] text-[var(--status-success)]">
              Live Session: {liveSummary.servicesCount} services · {liveSummary.incidentsCount} incidents
            </span>
          ) : null}
        </div>
      </div>

      {/* Disclaimer Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-[12px] text-[var(--text-muted)]">
        <span>
          Example records below illustrate OpsPulse service, rule-policy, and audit flows. Sign in to view and act on live Atlas telemetry.
        </span>
        <span className="inline-flex items-center gap-1 font-mono-telemetry text-[11px] text-[var(--text-secondary)]">
          <Lock size={12} strokeWidth={1.75} aria-hidden="true" />
          RBAC Enforced
        </span>
      </div>

      {/* Two-Column Preview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Service Health Matrix */}
        <div className="border-b border-[var(--border-subtle)] p-4 lg:col-span-5 lg:border-b-0 lg:border-r">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
              Service Registry Snapshot
            </h3>
            <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
              {(['all', 'healthy', 'degraded', 'down'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={selectedFilter === filter}
                  onClick={() => setSelectedFilter(filter)}
                  className={[
                    'rounded-[3px] px-2 py-0.5 text-[11px] font-medium capitalize transition-colors duration-[var(--transition-fast)]',
                    selectedFilter === filter
                      ? 'bg-[var(--accent-subtle)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  {filter}
                </button>
              ))}
            </div>
          </div>

          <ul className="flex flex-col divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            {visibleDemoServices.map((svc) => (
              <li
                key={svc.name}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-[12px]"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono-telemetry font-medium text-[var(--text-primary)]">
                    {svc.name}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {svc.environment} · {svc.criticality} criticality
                  </p>
                </div>
                <StatusBadge value={svc.status} />
              </li>
            ))}
          </ul>

          {/* Audit Mini-Feed */}
          <div className="mt-4">
            <h4 className="mb-2 text-[12px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)]">
              Illustrative Audit Log
            </h4>
            <ul className="flex flex-col gap-1.5">
              {ILLUSTRATIVE_AUDIT.map((entry) => (
                <li
                  key={entry.time + entry.action}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[12px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-telemetry text-[11px] text-[var(--accent-primary)]">
                      {entry.action}
                    </span>
                    <span className="font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                      {entry.time}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                    {entry.detail}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Right: Diagnosis & Controlled Remediation Decisions */}
        <div className="p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
              Diagnosis &amp; Policy Decision Log
            </h3>
            <span className="font-mono-telemetry text-[11px] text-[var(--text-muted)]">
              Deterministic rules · Risk policy enforced
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {ILLUSTRATIVE_REMEDIATIONS.map((item) => (
              <div
                key={item.id}
                className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                        {item.id}
                      </span>
                      <p className="text-[13px] font-medium text-[var(--text-primary)]">
                        {item.incidentTitle}
                      </p>
                    </div>
                    <p className="mt-1 font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
                      action: {item.actionType} · evidence: {item.confidenceLabel}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {item.actionType !== 'no_rule_match' ? (
                      <StatusBadge value={item.riskLevel} showDot={false} />
                    ) : null}
                    <StatusBadge value={item.status} />
                  </div>
                </div>

                <div className="mt-2.5 flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2 text-[12px] text-[var(--text-secondary)]">
                  {item.status === 'succeeded' ? (
                    <CheckCircle2
                      size={14}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0 text-[var(--status-success)]"
                    />
                  ) : (
                    <ShieldAlert
                      size={14}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0 text-[var(--status-warning)]"
                    />
                  )}
                  <span>{item.outcomeNote}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
