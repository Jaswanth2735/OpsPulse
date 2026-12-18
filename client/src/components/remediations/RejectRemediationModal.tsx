import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { getApiErrorMessage } from '../../lib/api';
import type { RemediationExecutionRecord, User } from '../../types/api';
import { Button } from '../ui/Button';
import { FormField, Textarea } from '../ui/FormControls';
import { StatusBadge } from '../ui/StatusBadge';

interface RejectRemediationModalProps {
  open: boolean;
  remediation: RemediationExecutionRecord | null;
  currentUser: User | null;
  onClose: () => void;
  onReject: (id: string, reason: string) => Promise<void>;
}

export function RejectRemediationModal({
  open,
  remediation,
  currentUser,
  onClose,
  onReject,
}: RejectRemediationModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();

  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setReason('');
      setReasonError(null);
      setSubmitError(null);
      setSubmitting(false);
    }
  }, [open, remediation?._id]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      reasonRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const validateReason = (value: string): string | null => {
    const trimmed = value.trim();
    if (!trimmed) return 'Rejection reason is required';
    if (trimmed.length > 500) return 'Rejection reason must not exceed 500 characters';
    return null;
  };

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = '';
    }
    if (open && !submitting) {
      onClose();
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!remediation || submitting) return;

    setSubmitError(null);
    const err = validateReason(reason);
    setReasonError(err);
    if (err) {
      reasonRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await onReject(remediation._id, reason.trim());
    } catch (apiErr) {
      setSubmitError(getApiErrorMessage(apiErr, 'Failed to reject remediation'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleClose}
      onCancel={(event) => {
        if (submitting) event.preventDefault();
      }}
      onClick={(event) => {
        const dialog = dialogRef.current;
        if (!dialog || submitting) return;
        const rect = dialog.getBoundingClientRect();
        const outside =
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom;
        if (outside) {
          onClose();
        }
      }}
      className="m-auto w-[min(500px,calc(100vw-32px))] rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-0 text-[var(--text-primary)] shadow-[var(--shadow-overlay)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
        <div className="flex items-center gap-2">
          <ShieldAlert
            size={16}
            strokeWidth={1.75}
            aria-hidden="true"
            className="text-[var(--status-danger)]"
          />
          <h1 id={titleId} className="text-[16px] font-semibold text-[var(--text-primary)]">
            Reject Remediation Execution
          </h1>
        </div>
        <button
          type="button"
          aria-label="Close rejection dialog"
          disabled={submitting}
          onClick={onClose}
          className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-45"
        >
          <X size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} aria-labelledby={titleId} noValidate>
        <div className="flex flex-col gap-4 px-5 py-4 text-[13px]">
          {submitError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[13px] text-[var(--status-danger)]"
            >
              {submitError}
            </div>
          ) : null}

          {remediation ? (
            <dl className="grid grid-cols-1 gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-[12px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Action &amp; Risk</dt>
                <dd className="flex items-center gap-1.5">
                  <span className="font-mono-telemetry text-[var(--text-primary)]">
                    {remediation.actionType}
                  </span>
                  <StatusBadge value={remediation.riskLevel} showDot={false} />
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Target Service</dt>
                <dd className="text-[var(--text-primary)]">
                  {remediation.service?.name ?? '—'}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Original Requester</dt>
                <dd className="text-[var(--text-secondary)]">
                  {remediation.triggeredBy
                    ? `${remediation.triggeredBy.name} (${remediation.triggeredBy.role})`
                    : '—'}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Reviewer</dt>
                <dd className="text-[var(--text-primary)]">
                  {currentUser ? `${currentUser.name} (${currentUser.role})` : '—'}
                </dd>
              </div>
            </dl>
          ) : null}

          <p className="text-[12px] text-[var(--text-secondary)]">
            Rejecting prevents this remediation from executing and escalates any
            investigating incident for human review.
          </p>

          <FormField
            label="Rejection reason *"
            hint={`${reason.trim().length} / 500 characters`}
            error={reasonError}
          >
            {(controlProps) => (
              <Textarea
                {...controlProps}
                ref={reasonRef}
                name="reason"
                maxLength={500}
                placeholder="Explain why this remediation is rejected (e.g., change freeze active during peak load)"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) {
                    setReasonError(validateReason(e.target.value));
                  }
                }}
                onBlur={() => setReasonError(validateReason(reason))}
                required
              />
            )}
          </FormField>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
          <Button variant="secondary" disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" loading={submitting}>
            {submitting ? 'Rejecting...' : 'Confirm Rejection'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
