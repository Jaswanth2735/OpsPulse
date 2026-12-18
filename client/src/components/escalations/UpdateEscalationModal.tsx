import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { RefreshCw, ShieldAlert, X } from 'lucide-react';
import { getApiErrorMessage } from '../../lib/api';
import {
  fetchUserDirectory,
  type UpdateEscalationPayload,
} from '../../lib/escalationsApi';
import type { IncidentRecord, User, UserDirectoryItem } from '../../types/api';
import { Button } from '../ui/Button';
import { FormField, Input, Select, Textarea } from '../ui/FormControls';
import { StatusBadge } from '../ui/StatusBadge';

interface UpdateEscalationModalProps {
  open: boolean;
  incident: IncidentRecord | null;
  currentUser: User | null;
  onClose: () => void;
  onSave: (incidentId: string, payload: UpdateEscalationPayload) => Promise<void>;
}

const ASSIGNEE_KEEP = '__keep__';
const ASSIGNEE_UNASSIGN = '__unassign__';

export function UpdateEscalationModal({
  open,
  incident,
  currentUser,
  onClose,
  onSave,
}: UpdateEscalationModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const assigneeSelectRef = useRef<HTMLSelectElement>(null);
  const reasonInputRef = useRef<HTMLInputElement>(null);
  const notesInputRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();

  const [users, setUsers] = useState<UserDirectoryItem[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);

  const [assigneeChoice, setAssigneeChoice] = useState<string>(ASSIGNEE_UNASSIGN);
  const [escalationReason, setEscalationReason] = useState('');
  const [escalationNotes, setEscalationNotes] = useState('');

  const [reasonError, setReasonError] = useState<string | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadDirectoryUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError(null);
    try {
      const response = await fetchUserDirectory({ limit: 100 });
      setUsers(response.users);
    } catch (err) {
      setUsers([]);
      setUsersError(getApiErrorMessage(err, 'Failed to load eligible users'));
    } finally {
      setUsersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && incident) {
      const initialAssigneeId = incident.assignedTo?._id || '';
      setAssigneeChoice(initialAssigneeId || ASSIGNEE_UNASSIGN);
      setEscalationReason(incident.escalationReason ?? '');
      setEscalationNotes(incident.escalationNotes ?? '');
      setReasonError(null);
      setNotesError(null);
      setSubmitError(null);
      setSubmitting(false);
      void loadDirectoryUsers();
    }
  }, [open, incident, loadDirectoryUsers]);

  // Keep existing assignee selected safely if not in first directory page
  useEffect(() => {
    if (!open || !incident || usersLoading) return;
    const initialAssigneeId = incident.assignedTo?._id || '';
    if (!initialAssigneeId) return;
    const inList = users.some((u) => u.id === initialAssigneeId);
    if (!inList && assigneeChoice === initialAssigneeId) {
      setAssigneeChoice(ASSIGNEE_KEEP);
    }
  }, [open, incident, users, usersLoading, assigneeChoice]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      assigneeSelectRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const validateReason = (value: string, hadInitialReason: boolean): string | null => {
    const trimmed = value.trim();
    if (hadInitialReason && trimmed.length === 0) {
      return 'Escalation reason cannot be cleared to empty; keep or update it.';
    }
    if (trimmed.length > 500) {
      return 'Escalation reason must not exceed 500 characters.';
    }
    return null;
  };

  const validateNotes = (value: string): string | null => {
    if (value.trim().length > 1000) {
      return 'Escalation notes must not exceed 1000 characters.';
    }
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
    if (!incident || submitting) return;

    setSubmitError(null);

    const hadInitialReason = Boolean(incident.escalationReason?.trim());
    const nextReasonError = validateReason(escalationReason, hadInitialReason);
    const nextNotesError = validateNotes(escalationNotes);

    setReasonError(nextReasonError);
    setNotesError(nextNotesError);

    if (nextReasonError) {
      reasonInputRef.current?.focus();
      return;
    }
    if (nextNotesError) {
      notesInputRef.current?.focus();
      return;
    }

    const payload: UpdateEscalationPayload = {};
    const initialAssigneeId = incident.assignedTo?._id || null;

    if (assigneeChoice === ASSIGNEE_UNASSIGN) {
      if (initialAssigneeId !== null) {
        payload.assignedTo = null;
      }
    } else if (assigneeChoice !== ASSIGNEE_KEEP) {
      if (assigneeChoice !== initialAssigneeId) {
        payload.assignedTo = assigneeChoice;
      }
    }

    const trimmedReason = escalationReason.trim();
    const initialReason = (incident.escalationReason ?? '').trim();
    if (trimmedReason && trimmedReason !== initialReason) {
      payload.escalationReason = trimmedReason;
    }

    const trimmedNotes = escalationNotes.trim();
    const initialNotes = (incident.escalationNotes ?? '').trim();
    if (trimmedNotes !== initialNotes) {
      payload.escalationNotes = trimmedNotes;
    }

    if (
      payload.assignedTo === undefined &&
      payload.escalationReason === undefined &&
      payload.escalationNotes === undefined
    ) {
      setSubmitError(
        'Modify assignee, escalation reason, or operator notes before saving.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await onSave(incident._id, payload);
    } catch (apiErr) {
      setSubmitError(getApiErrorMessage(apiErr, 'Failed to update escalation'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleClose}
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
      className="m-auto w-[min(520px,calc(100vw-32px))] rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-0 text-[var(--text-primary)] shadow-[var(--shadow-overlay)]"
    >
      <form onSubmit={handleSubmit} noValidate aria-labelledby={titleId}>
        <header className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-5 py-4">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] text-[var(--status-orange)]">
              <ShieldAlert size={15} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div>
              <h1 id={titleId} className="text-[16px] font-semibold text-[var(--text-primary)]">
                Update Escalation &amp; Assignment
              </h1>
              <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                Assign responder and record escalation context for triage.
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close escalation update dialog"
            disabled={submitting}
            onClick={handleClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-45"
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </header>

        <div className="flex flex-col gap-4 px-5 py-4 text-[13px]">
          {submitError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[12px] text-[var(--status-danger)]"
            >
              {submitError}
            </div>
          ) : null}

          {incident ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-[12px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[var(--text-primary)]">
                  {incident.title}
                </span>
                <div className="flex items-center gap-1.5">
                  <StatusBadge value={incident.severity} />
                  <StatusBadge value={incident.status} />
                </div>
              </div>
              <p className="mt-1 text-[var(--text-secondary)]">
                Service: {incident.service?.name ?? '—'} · Current Assignee:{' '}
                {incident.assignedTo
                  ? `${incident.assignedTo.name} (${incident.assignedTo.role})`
                  : 'Unassigned'}
              </p>
            </div>
          ) : null}

          <FormField
            label="Assigned Responder"
            hint={
              usersLoading
                ? 'Loading user directory...'
                : users.length === 0 && !usersError
                  ? 'No directory users returned; you may unassign or keep the current responder.'
                  : 'Select an active user from the directory or unassign.'
            }
          >
            {(controlProps) => (
              <Select
                {...controlProps}
                ref={assigneeSelectRef}
                name="assignedTo"
                value={assigneeChoice}
                disabled={submitting || usersLoading}
                onChange={(event) => {
                  setAssigneeChoice(event.target.value);
                  setSubmitError(null);
                }}
              >
                {incident?.assignedTo &&
                !users.some((u) => u.id === incident.assignedTo?._id) ? (
                  <option value={ASSIGNEE_KEEP}>
                    Keep current ({incident.assignedTo.name} · {incident.assignedTo.role})
                  </option>
                ) : null}
                <option value={ASSIGNEE_UNASSIGN}>Unassigned (clear assignee)</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role})
                    {u.id === currentUser?.id ? ' — You' : ''} · {u.email}
                  </option>
                ))}
              </Select>
            )}
          </FormField>

          {usersError ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[12px] text-[var(--status-danger)]"
            >
              <span>{usersError}</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void loadDirectoryUsers()}
                icon={<RefreshCw size={12} strokeWidth={1.75} aria-hidden="true" />}
              >
                Retry
              </Button>
            </div>
          ) : null}

          <FormField
            label="Escalation Reason"
            hint="Optional unless updating why the incident was escalated (1–500 characters)."
            error={reasonError}
          >
            {(controlProps) => (
              <Input
                {...controlProps}
                ref={reasonInputRef}
                name="escalationReason"
                maxLength={500}
                value={escalationReason}
                disabled={submitting}
                placeholder="e.g. Requires database primary failover review"
                onChange={(event) => {
                  setEscalationReason(event.target.value);
                  if (reasonError) {
                    setReasonError(
                      validateReason(
                        event.target.value,
                        Boolean(incident?.escalationReason?.trim())
                      )
                    );
                  }
                }}
                onBlur={() => {
                  setReasonError(
                    validateReason(
                      escalationReason,
                      Boolean(incident?.escalationReason?.trim())
                    )
                  );
                }}
              />
            )}
          </FormField>

          <FormField
            label="Escalation Notes"
            hint={`Operator handoff context or triage findings (max 1000 chars · ${escalationNotes.trim().length}/1000).`}
            error={notesError}
          >
            {(controlProps) => (
              <Textarea
                {...controlProps}
                ref={notesInputRef}
                name="escalationNotes"
                maxLength={1000}
                value={escalationNotes}
                disabled={submitting}
                placeholder="Record replication lag checks, impacted shards, or handoff notes..."
                onChange={(event) => {
                  setEscalationNotes(event.target.value);
                  if (notesError) {
                    setNotesError(validateNotes(event.target.value));
                  }
                }}
                onBlur={() => setNotesError(validateNotes(escalationNotes))}
              />
            )}
          </FormField>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-5 py-3">
          <Button
            variant="ghost"
            size="sm"
            type="button"
            disabled={submitting}
            onClick={handleClose}
          >
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit" loading={submitting}>
            {submitting ? 'Saving...' : 'Save Escalation'}
          </Button>
        </footer>
      </form>
    </dialog>
  );
}
