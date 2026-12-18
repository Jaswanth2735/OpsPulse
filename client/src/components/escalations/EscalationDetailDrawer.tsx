import { Link } from 'react-router-dom';
import { ExternalLink, ShieldAlert, UserCheck } from 'lucide-react';
import { INCIDENT_TRANSITIONS } from '../../lib/incidentsApi';
import type {
  IncidentRecord,
  IncidentStatus,
  RemediationExecutionRecord,
} from '../../types/api';
import { Button } from '../ui/Button';
import { DetailDrawer } from '../ui/DetailDrawer';
import { StatusBadge } from '../ui/StatusBadge';

interface EscalationDetailDrawerProps {
  incident: IncidentRecord | null;
  remediations: RemediationExecutionRecord[];
  syncing: boolean;
  canWrite: boolean;
  updatingStatus: boolean;
  actionError: string | null;
  onClose: () => void;
  onOpenUpdateModal: (incident: IncidentRecord) => void;
  onUpdateStatus: (incident: IncidentRecord, nextStatus: IncidentStatus) => void;
}

const TRANSITION_LABELS: Partial<Record<IncidentStatus, string>> = {
  investigating: 'Mark Investigating',
  resolved: 'Mark Resolved',
};

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
}

export function EscalationDetailDrawer({
  incident,
  remediations,
  syncing,
  canWrite,
  updatingStatus,
  actionError,
  onClose,
  onOpenUpdateModal,
  onUpdateStatus,
}: EscalationDetailDrawerProps) {
  const allowedNext = incident
    ? INCIDENT_TRANSITIONS[incident.status].filter(
        (status) => status === 'investigating' || status === 'resolved'
      )
    : [];

  return (
    <DetailDrawer
      open={Boolean(incident)}
      title={incident?.title ?? 'Escalation Details'}
      subtitle={incident ? `Incident ID: ${incident._id}` : undefined}
      onClose={onClose}
      footer={
        incident ? (
          canWrite ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {incident.status !== 'resolved' ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={updatingStatus}
                  onClick={() => onOpenUpdateModal(incident)}
                  icon={<UserCheck size={14} strokeWidth={1.75} aria-hidden="true" />}
                >
                  Assign / Update
                </Button>
              ) : (
                <span className="text-[12px] text-[var(--text-muted)]">
                  Incident resolved — escalation closed.
                </span>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {allowedNext.map((nextStatus) => (
                  <Button
                    key={nextStatus}
                    size="sm"
                    variant="secondary"
                    disabled={updatingStatus}
                    onClick={() => onUpdateStatus(incident, nextStatus)}
                  >
                    {TRANSITION_LABELS[nextStatus] ?? nextStatus}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[12px] text-[var(--text-muted)]">
              Read-only viewer role: escalation assignment and lifecycle updates are restricted to Admin and Operator roles.
            </p>
          )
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

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={incident.severity} />
              <StatusBadge value={incident.status} />
              <StatusBadge value={incident.source} tone="neutral" showDot={false} />
            </div>
            {syncing ? (
              <span className="text-[11px] text-[var(--text-muted)]">Syncing...</span>
            ) : null}
          </div>

          {/* Escalation Context */}
          <section
            aria-label="Escalation triage context"
            className="rounded-[var(--radius-md)] border border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] p-3.5"
          >
            <div className="mb-2 flex items-center gap-2">
              <ShieldAlert
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="text-[var(--status-orange)]"
              />
              <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
                Escalation Triage
              </h2>
            </div>

            <dl className="grid grid-cols-1 gap-3 text-[12px]">
              <div>
                <dt className="text-[var(--text-muted)]">Escalation Reason</dt>
                <dd className="mt-0.5 text-[var(--text-primary)]">
                  {incident.escalationReason || 'Escalated for human review.'}
                </dd>
              </div>

              <div>
                <dt className="text-[var(--text-muted)]">Operator Notes</dt>
                <dd className="mt-0.5 whitespace-pre-wrap text-[var(--text-secondary)]">
                  {incident.escalationNotes || 'No operator notes recorded yet.'}
                </dd>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-[var(--text-muted)]">Assigned Responder</dt>
                  <dd className="mt-0.5 text-[var(--text-primary)]">
                    {incident.assignedTo
                      ? `${incident.assignedTo.name} (${incident.assignedTo.role})`
                      : 'Unassigned'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Escalated By</dt>
                  <dd className="mt-0.5 text-[var(--text-secondary)]">
                    {incident.escalatedBy
                      ? `${incident.escalatedBy.name} (${incident.escalatedBy.role})`
                      : 'Automated escalation policy'}
                  </dd>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-[var(--text-muted)]">Escalated At</dt>
                  <dd className="mt-0.5 font-mono-telemetry text-[var(--text-secondary)]">
                    {formatDateTime(incident.escalatedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Last Updated</dt>
                  <dd className="mt-0.5 font-mono-telemetry text-[var(--text-secondary)]">
                    {formatDateTime(incident.updatedAt)}
                  </dd>
                </div>
              </div>
            </dl>
          </section>

          {/* Associated Incident & Service Context */}
          <section
            aria-label="Incident and service summary"
            className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
                Incident &amp; Service Context
              </h2>
              <Link
                to={`/incidents?id=${incident._id}`}
                onClick={onClose}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent-primary)] hover:underline"
              >
                <span>Open Incident</span>
                <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>

            <dl className="grid grid-cols-1 gap-3 text-[12px]">
              <div>
                <dt className="text-[var(--text-muted)]">Description</dt>
                <dd className="mt-0.5 whitespace-pre-wrap text-[var(--text-secondary)]">
                  {incident.description || 'No incident description recorded.'}
                </dd>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-[var(--text-muted)]">Affected Service</dt>
                  <dd className="mt-0.5">
                    {incident.service ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-[var(--text-primary)]">
                          {incident.service.name}
                        </span>
                        <StatusBadge value={incident.service.environment} showDot={false} />
                        <StatusBadge value={incident.service.status} />
                      </div>
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Service Criticality</dt>
                  <dd className="mt-0.5">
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
                  <dt className="text-[var(--text-muted)]">Detected At</dt>
                  <dd className="mt-0.5 font-mono-telemetry text-[var(--text-secondary)]">
                    {formatDateTime(incident.detectedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Resolved At</dt>
                  <dd className="mt-0.5 font-mono-telemetry text-[var(--text-secondary)]">
                    {incident.resolvedAt ? formatDateTime(incident.resolvedAt) : 'Not resolved'}
                  </dd>
                </div>
              </div>
            </dl>
          </section>

          {/* Linked Remediation History */}
          <section
            aria-label="Linked remediation executions"
            className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
                Linked Remediations
              </h2>
              <div className="flex items-center gap-2">
                <span className="font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                  {remediations.length} recorded
                </span>
                {remediations.length > 0 ? (
                  <Link
                    to={`/remediations?incident=${incident._id}`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    <span>View Remediations</span>
                    <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            </div>

            {remediations.length === 0 ? (
              <p className="text-[12px] text-[var(--text-muted)]">
                No remediation executions recorded for this escalated incident.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {remediations.map((rem) => (
                  <div
                    key={rem._id}
                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-[12px]"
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
                    {rem.rejectionReason ? (
                      <p className="mt-1 text-[11px] text-[var(--status-danger)]">
                        Rejected: {rem.rejectionReason}
                      </p>
                    ) : null}
                    {rem.errorSummary ? (
                      <p className="mt-1 text-[11px] text-[var(--status-danger)]">
                        Error: {rem.errorSummary}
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
