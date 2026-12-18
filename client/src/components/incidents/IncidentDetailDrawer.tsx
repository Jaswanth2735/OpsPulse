import { Link } from 'react-router-dom';
import { Cpu, ExternalLink, ShieldAlert } from 'lucide-react';
import { INCIDENT_TRANSITIONS } from '../../lib/incidentsApi';
import type {
  DiagnoseIncidentResponse,
  IncidentRecord,
  IncidentStatus,
  RemediationExecutionRecord,
} from '../../types/api';
import { Button } from '../ui/Button';
import { DetailDrawer } from '../ui/DetailDrawer';
import { StatusBadge } from '../ui/StatusBadge';

interface IncidentDetailDrawerProps {
  incident: IncidentRecord | null;
  remediations: RemediationExecutionRecord[];
  remediationsLoading: boolean;
  diagnosisResult: DiagnoseIncidentResponse | null;
  canWrite: boolean;
  diagnosing: boolean;
  updatingStatus: boolean;
  actionError: string | null;
  onClose: () => void;
  onDiagnose: (incident: IncidentRecord) => void;
  onUpdateStatus: (incident: IncidentRecord, nextStatus: IncidentStatus) => void;
}

const TRANSITION_LABELS: Record<IncidentStatus, string> = {
  open: 'Reopen',
  investigating: 'Mark Investigating',
  escalated: 'Escalate',
  resolved: 'Mark Resolved',
};

function formatPercent(score: number): string {
  return `${(score * 100).toFixed(1)}%`;
}

export function IncidentDetailDrawer({
  incident,
  remediations,
  remediationsLoading,
  diagnosisResult,
  canWrite,
  diagnosing,
  updatingStatus,
  actionError,
  onClose,
  onDiagnose,
  onUpdateStatus,
}: IncidentDetailDrawerProps) {
  const allowedNext = incident ? INCIDENT_TRANSITIONS[incident.status] : [];
  const busy = diagnosing || updatingStatus;

  return (
    <DetailDrawer
      open={Boolean(incident)}
      title={incident?.title ?? 'Incident Details'}
      subtitle={incident ? `ID: ${incident._id}` : undefined}
      onClose={onClose}
      footer={
        incident && canWrite ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {incident.status === 'open' ? (
              <Button
                variant="primary"
                size="sm"
                loading={diagnosing}
                disabled={busy}
                onClick={() => onDiagnose(incident)}
                icon={<Cpu size={14} strokeWidth={1.75} aria-hidden="true" />}
              >
                {diagnosing ? 'Diagnosing...' : 'Diagnose Incident'}
              </Button>
            ) : (
              <span className="text-[12px] text-[var(--text-muted)]">
                {incident.status === 'resolved'
                  ? 'Incident resolved — lifecycle closed.'
                  : 'Diagnosis applies to open incidents only.'}
              </span>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {allowedNext.map((nextStatus) => (
                <Button
                  key={nextStatus}
                  size="sm"
                  variant={nextStatus === 'resolved' ? 'secondary' : 'ghost'}
                  disabled={busy}
                  onClick={() => onUpdateStatus(incident, nextStatus)}
                >
                  {TRANSITION_LABELS[nextStatus]}
                </Button>
              ))}
            </div>
          </div>
        ) : undefined
      }
    >
      {incident ? (
        <div className="flex flex-col gap-4 text-[13px]">
          {actionError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[12px] text-[var(--status-danger)]"
            >
              {actionError}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={incident.severity} />
            <StatusBadge value={incident.status} />
            <StatusBadge value={incident.source} tone="neutral" showDot={false} />
          </div>

          {/* Core Incident & Affected Service Info */}
          <dl className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <div>
              <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                Description
              </dt>
              <dd className="mt-1 whitespace-pre-wrap text-[var(--text-secondary)]">
                {incident.description || 'No description recorded.'}
              </dd>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Affected Service
                </dt>
                <dd className="mt-1 text-[var(--text-primary)]">
                  {incident.service ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium">{incident.service.name}</span>
                      <StatusBadge value={incident.service.environment} showDot={false} />
                      <StatusBadge value={incident.service.status} />
                    </div>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Service Criticality
                </dt>
                <dd className="mt-1">
                  {incident.service?.criticality ? (
                    <StatusBadge value={incident.service.criticality} />
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Detected At
                </dt>
                <dd className="mt-1 font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
                  {new Date(incident.detectedAt).toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Resolved At
                </dt>
                <dd className="mt-1 font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
                  {incident.resolvedAt
                    ? new Date(incident.resolvedAt).toLocaleString()
                    : 'Not resolved'}
                </dd>
              </div>
            </div>
          </dl>

          {/* Escalation Details */}
          {incident.status === 'escalated' ||
          incident.escalationReason ||
          incident.escalatedAt ||
          incident.assignedTo ? (
            <section
              aria-label="Escalation details"
              className="rounded-[var(--radius-md)] border border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] p-3.5"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="text-[var(--status-orange)]"
                  />
                  <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Escalation Context
                  </h2>
                </div>
                {incident.status === 'escalated' ? (
                  <Link
                    to={`/escalations?id=${incident._id}`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    <span>Open in Escalations</span>
                    <ExternalLink size={11} strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
              <dl className="grid grid-cols-1 gap-2 text-[12px]">
                <div>
                  <dt className="text-[var(--text-muted)]">Reason</dt>
                  <dd className="text-[var(--text-primary)]">
                    {incident.escalationReason || 'Escalated for human review'}
                  </dd>
                </div>
                {incident.escalationNotes ? (
                  <div>
                    <dt className="text-[var(--text-muted)]">Operator Notes</dt>
                    <dd className="text-[var(--text-secondary)]">
                      {incident.escalationNotes}
                    </dd>
                  </div>
                ) : null}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <dt className="text-[var(--text-muted)]">Escalated At</dt>
                    <dd className="font-mono-telemetry text-[var(--text-secondary)]">
                      {incident.escalatedAt
                        ? new Date(incident.escalatedAt).toLocaleString()
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">Assigned To</dt>
                    <dd className="text-[var(--text-primary)]">
                      {incident.assignedTo
                        ? `${incident.assignedTo.name} (${incident.assignedTo.role})`
                        : 'Unassigned'}
                    </dd>
                  </div>
                </div>
              </dl>
            </section>
          ) : null}

          {/* Latest Diagnosis Evaluation Result (when run in this session) */}
          {diagnosisResult ? (
            <section
              aria-label="Latest diagnosis result"
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Diagnosis Outcome
                </h2>
                <StatusBadge
                  value={
                    diagnosisResult.outcome === 'executed'
                      ? 'succeeded'
                      : diagnosisResult.outcome === 'execution_failed'
                        ? 'failed'
                        : diagnosisResult.outcome
                  }
                />
              </div>
              <p className="mt-1.5 text-[12px] text-[var(--text-secondary)]">
                {diagnosisResult.reason}
              </p>

              {diagnosisResult.evaluations.length > 0 ? (
                <div className="mt-3 flex flex-col gap-2">
                  <p className="text-[11px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]">
                    Evaluated Rules
                  </p>
                  {diagnosisResult.evaluations.map((ev) => (
                    <div
                      key={ev.ruleId}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-[12px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[var(--text-primary)]">
                          {ev.ruleName}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge value={ev.riskLevel} showDot={false} />
                          <StatusBadge
                            value={ev.eligible ? 'eligible' : 'below_threshold'}
                            label={ev.eligible ? 'Eligible' : 'Ineligible'}
                            tone={ev.eligible ? 'success' : 'warning'}
                            showDot={false}
                          />
                        </div>
                      </div>
                      <p className="mt-1 font-mono-telemetry text-[11px] text-[var(--text-secondary)]">
                        action: {ev.actionType} · confidence: {formatPercent(ev.confidenceScore)} (min{' '}
                        {formatPercent(ev.confidenceThreshold)}) · evidence: {ev.evidenceCount} (min{' '}
                        {ev.minEvidenceCount})
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                  0 enabled remediation rules matched this incident.
                </p>
              )}
            </section>
          ) : null}

          {/* Persisted Remediation Executions for this Incident */}
          <section
            aria-label="Remediation history"
            className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
                Remediation Executions
              </h2>
              <div className="flex items-center gap-2">
                {remediationsLoading ? (
                  <span className="text-[11px] text-[var(--text-muted)]">Syncing...</span>
                ) : (
                  <span className="font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                    {remediations.length} recorded
                  </span>
                )}
                {remediations.length > 0 ? (
                  <Link
                    to={`/remediations?incident=${incident._id}`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    <span>Manage</span>
                    <ExternalLink size={11} strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            </div>

            {remediations.length === 0 ? (
              <p className="text-[12px] text-[var(--text-muted)]">
                No remediation execution records exist for this incident.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {remediations.map((rem) => (
                  <div
                    key={rem._id}
                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[12px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link
                        to={`/remediations?id=${rem._id}`}
                        onClick={onClose}
                        className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)] hover:underline"
                      >
                        {rem.rule?.name ?? rem.actionType}
                      </Link>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge value={rem.riskLevel} showDot={false} />
                        <StatusBadge value={rem.status} />
                      </div>
                    </div>

                    <p className="mt-1 font-mono-telemetry text-[11px] text-[var(--text-secondary)]">
                      action: {rem.actionType} · confidence: {formatPercent(rem.confidenceScore)} · evidence:{' '}
                      {rem.evidenceCount} runs
                    </p>

                    {rem.verificationResult && rem.verificationResult.verified !== null ? (
                      <div className="mt-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5">
                        <span className="text-[11px] font-medium text-[var(--text-primary)]">
                          Verification:{' '}
                          {rem.verificationResult.verified ? 'Passed' : 'Failed'}
                        </span>
                        <p className="font-mono-telemetry text-[11px] text-[var(--text-secondary)]">
                          {rem.verificationResult.previousServiceStatus ?? '—'} →{' '}
                          {rem.verificationResult.observedServiceStatus ?? '—'} ·{' '}
                          {rem.verificationResult.message}
                        </p>
                      </div>
                    ) : null}

                    {rem.errorSummary ? (
                      <p className="mt-1.5 text-[11px] text-[var(--status-danger)]">
                        Error: {rem.errorSummary}
                      </p>
                    ) : null}

                    {rem.rejectionReason ? (
                      <p className="mt-1.5 text-[11px] text-[var(--status-danger)]">
                        Rejected: {rem.rejectionReason}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </DetailDrawer>
  );
}
