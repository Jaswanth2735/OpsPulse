import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  Play,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  isSafeExecutionEligible,
  isSelfRequestedRemediation,
} from '../../lib/remediationsApi';
import type { RemediationExecutionRecord, User } from '../../types/api';
import { Button } from '../ui/Button';
import { DetailDrawer } from '../ui/DetailDrawer';
import { StatusBadge } from '../ui/StatusBadge';

interface RemediationDetailDrawerProps {
  remediation: RemediationExecutionRecord | null;
  currentUser: User | null;
  canWrite: boolean;
  syncing: boolean;
  busy: boolean;
  actionError: string | null;
  onClose: () => void;
  onRequestApprove: (rem: RemediationExecutionRecord) => void;
  onRequestReject: (rem: RemediationExecutionRecord) => void;
  onRequestExecute: (rem: RemediationExecutionRecord) => void;
}

function formatPercent(score: number): string {
  return `${(score * 100).toFixed(1)}%`;
}

export function RemediationDetailDrawer({
  remediation,
  currentUser,
  canWrite,
  syncing,
  busy,
  actionError,
  onClose,
  onRequestApprove,
  onRequestReject,
  onRequestExecute,
}: RemediationDetailDrawerProps) {
  const isSelfRequest = remediation
    ? isSelfRequestedRemediation(remediation, currentUser)
    : false;
  const isPendingApproval = remediation?.status === 'pending_approval';
  const canSafeExecute = remediation ? isSafeExecutionEligible(remediation) : false;

  return (
    <DetailDrawer
      open={Boolean(remediation)}
      title={remediation?.rule?.name ?? remediation?.actionType ?? 'Remediation Details'}
      subtitle={remediation ? `ID: ${remediation._id}` : undefined}
      onClose={onClose}
      footer={
        remediation && canWrite ? (
          <div className="flex flex-col gap-2">
            {isPendingApproval && isSelfRequest ? (
              <p className="text-[12px] text-[var(--status-warning)]">
                Original requester cannot approve or reject their own execution.
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {canSafeExecute ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => onRequestExecute(remediation)}
                  icon={<Play size={13} strokeWidth={1.75} aria-hidden="true" />}
                >
                  Execute Safe Action
                </Button>
              ) : null}

              {isPendingApproval ? (
                <>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy || isSelfRequest}
                    onClick={() => onRequestReject(remediation)}
                    icon={<XCircle size={13} strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Reject
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy || isSelfRequest}
                    onClick={() => onRequestApprove(remediation)}
                    icon={
                      <CheckCircle2 size={13} strokeWidth={1.75} aria-hidden="true" />
                    }
                  >
                    Approve &amp; Execute
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        ) : undefined
      }
    >
      {remediation ? (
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
            <StatusBadge value={remediation.riskLevel} showDot={false} />
            <StatusBadge value={remediation.status} />
            <span className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono-telemetry text-[11px] text-[var(--text-primary)]">
              {remediation.actionType}
            </span>
            {syncing ? (
              <span className="text-[11px] text-[var(--text-muted)]">Syncing...</span>
            ) : null}
          </div>

          {/* Associated Incident & Service */}
          <dl className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <div>
              <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                Associated Incident
              </dt>
              <dd className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-[var(--text-primary)]">
                    {remediation.incident?.title ?? '—'}
                  </p>
                  {remediation.incident ? (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <StatusBadge value={remediation.incident.severity} />
                      <StatusBadge value={remediation.incident.status} />
                    </div>
                  ) : null}
                </div>
                {remediation.incident?._id ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                      to={`/incidents?id=${remediation.incident._id}`}
                      onClick={onClose}
                      className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                    >
                      <span>View Incident</span>
                      <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                    {remediation.incident.status === 'escalated' ? (
                      <Link
                        to={`/escalations?id=${remediation.incident._id}`}
                        onClick={onClose}
                        className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] px-2.5 text-[12px] font-medium text-[var(--status-orange)] hover:underline"
                      >
                        <span>Open Escalation</span>
                        <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
                      </Link>
                    ) : null}
                  </div>
                ) : null}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                Affected Service
              </dt>
              <dd className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="font-medium text-[var(--text-primary)]">
                  {remediation.service?.name ?? '—'}
                </span>
                {remediation.service?.environment ? (
                  <StatusBadge value={remediation.service.environment} showDot={false} />
                ) : null}
                {remediation.service?.status ? (
                  <StatusBadge value={remediation.service.status} />
                ) : null}
                {remediation.service?.criticality ? (
                  <StatusBadge value={remediation.service.criticality} />
                ) : null}
              </dd>
            </div>
          </dl>

          {/* Rule & Confidence/Evidence */}
          <dl className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Matched Rule
                </dt>
                <dd className="mt-1 text-[var(--text-primary)]">
                  {remediation.rule?.name ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Recommended Action
                </dt>
                <dd className="mt-1 font-mono-telemetry text-[12px] text-[var(--text-primary)]">
                  {remediation.actionType}
                </dd>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Confidence Score
                </dt>
                <dd className="mt-1 font-mono-telemetry text-[var(--text-primary)]">
                  {formatPercent(remediation.confidenceScore)}
                  {remediation.rule?.confidenceThreshold !== undefined
                    ? ` (min ${formatPercent(remediation.rule.confidenceThreshold)})`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Historical Evidence
                </dt>
                <dd className="mt-1 font-mono-telemetry text-[var(--text-primary)]">
                  {remediation.evidenceCount} runs
                  {remediation.rule?.minEvidenceCount !== undefined
                    ? ` (min ${remediation.rule.minEvidenceCount})`
                    : ''}
                </dd>
              </div>
            </div>
          </dl>

          {/* Governance: Requester, Reviewer & Approval/Rejection */}
          <dl className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Requested / Triggered By
                </dt>
                <dd className="mt-1 text-[var(--text-primary)]">
                  {remediation.triggeredBy
                    ? `${remediation.triggeredBy.name} (${remediation.triggeredBy.role})`
                    : 'System / Unknown'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Current Reviewer
                </dt>
                <dd className="mt-1 text-[var(--text-primary)]">
                  {currentUser ? `${currentUser.name} (${currentUser.role})` : '—'}
                </dd>
              </div>
            </div>

            {remediation.approvedBy ? (
              <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-2.5 sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                    Approved By
                  </dt>
                  <dd className="mt-1 text-[var(--status-success)]">
                    {remediation.approvedBy.name} ({remediation.approvedBy.role})
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                    Approved At
                  </dt>
                  <dd className="mt-1 font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
                    {remediation.approvedAt
                      ? new Date(remediation.approvedAt).toLocaleString()
                      : '—'}
                  </dd>
                </div>
              </div>
            ) : null}

            {remediation.rejectedBy ? (
              <div className="border-t border-[var(--border-subtle)] pt-2.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                      Rejected By
                    </dt>
                    <dd className="mt-1 text-[var(--status-danger)]">
                      {remediation.rejectedBy.name} ({remediation.rejectedBy.role})
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                      Rejected At
                    </dt>
                    <dd className="mt-1 font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
                      {remediation.rejectedAt
                        ? new Date(remediation.rejectedAt).toLocaleString()
                        : '—'}
                    </dd>
                  </div>
                </div>
                {remediation.rejectionReason ? (
                  <div className="mt-2">
                    <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                      Rejection Reason
                    </dt>
                    <dd className="mt-0.5 text-[var(--text-primary)]">
                      {remediation.rejectionReason}
                    </dd>
                  </div>
                ) : null}
              </div>
            ) : null}
          </dl>

          {/* Execution Timestamps & Verification Outcome */}
          <dl className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Triggered
                </dt>
                <dd className="mt-1 font-mono-telemetry text-[11px] text-[var(--text-secondary)]">
                  {new Date(remediation.createdAt).toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Started
                </dt>
                <dd className="mt-1 font-mono-telemetry text-[11px] text-[var(--text-secondary)]">
                  {remediation.startedAt
                    ? new Date(remediation.startedAt).toLocaleString()
                    : 'Not started'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Completed
                </dt>
                <dd className="mt-1 font-mono-telemetry text-[11px] text-[var(--text-secondary)]">
                  {remediation.completedAt
                    ? new Date(remediation.completedAt).toLocaleString()
                    : '—'}
                </dd>
              </div>
            </div>

            {remediation.verificationResult &&
            remediation.verificationResult.verified !== null ? (
              <div className="border-t border-[var(--border-subtle)] pt-2.5">
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Verification Result
                </dt>
                <dd className="mt-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge
                      value={
                        remediation.verificationResult.verified ? 'verified' : 'failed'
                      }
                      label={
                        remediation.verificationResult.verified
                          ? 'Health Verified'
                          : 'Verification Failed'
                      }
                      tone={
                        remediation.verificationResult.verified ? 'success' : 'danger'
                      }
                    />
                    <span className="font-mono-telemetry text-[11px] text-[var(--text-secondary)]">
                      {remediation.verificationResult.previousServiceStatus ?? '—'} →{' '}
                      {remediation.verificationResult.observedServiceStatus ?? '—'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] text-[var(--text-secondary)]">
                    {remediation.verificationResult.message}
                  </p>
                </dd>
              </div>
            ) : null}

            {remediation.errorSummary ? (
              <div className="border-t border-[var(--border-subtle)] pt-2.5">
                <dt className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.03em] text-[var(--status-danger)]">
                  <ShieldAlert size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Failure Details</span>
                </dt>
                <dd className="mt-1 rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-2 text-[12px] text-[var(--status-danger)]">
                  {remediation.errorSummary}
                </dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : null}
    </DetailDrawer>
  );
}
