import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { getApiErrorMessage } from '../../lib/api';
import type { ServiceInputPayload } from '../../lib/servicesApi';
import type {
  ServiceCriticality,
  ServiceEnvironment,
  ServiceRecord,
  ServiceStatus,
} from '../../types/api';
import { Button } from '../ui/Button';
import { FormField, Input, Select, Textarea } from '../ui/FormControls';

interface ServiceFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialService?: ServiceRecord | null;
  onClose: () => void;
  onSubmit: (payload: ServiceInputPayload) => Promise<void>;
}

const ENVIRONMENTS: ServiceEnvironment[] = ['development', 'staging', 'production'];
const STATUSES: ServiceStatus[] = ['healthy', 'degraded', 'down', 'unknown'];
const CRITICALITIES: ServiceCriticality[] = ['low', 'medium', 'high', 'critical'];

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function ServiceFormModal({
  open,
  mode,
  initialService,
  onClose,
  onSubmit,
}: ServiceFormModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [environment, setEnvironment] = useState<ServiceEnvironment>('development');
  const [status, setStatus] = useState<ServiceStatus>('unknown');
  const [criticality, setCriticality] = useState<ServiceCriticality>('medium');

  const [nameError, setNameError] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setName(initialService?.name ?? '');
      setDescription(initialService?.description ?? '');
      setEnvironment(initialService?.environment ?? 'development');
      setStatus(initialService?.status ?? 'unknown');
      setCriticality(initialService?.criticality ?? 'medium');
      setNameError(null);
      setDescriptionError(null);
      setSubmitError(null);
      setSubmitting(false);
    }
  }, [open, initialService]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      nameInputRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const validateName = (value: string): string | null => {
    const trimmed = value.trim();
    if (!trimmed) return 'Service name is required';
    if (trimmed.length > 100) return 'Service name must not exceed 100 characters';
    return null;
  };

  const validateDescription = (value: string): string | null => {
    if (value.trim().length > 500) return 'Description must not exceed 500 characters';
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
    setSubmitError(null);

    const nErr = validateName(name);
    const dErr = validateDescription(description);
    setNameError(nErr);
    setDescriptionError(dErr);

    if (nErr) {
      nameInputRef.current?.focus();
      return;
    }
    if (dErr) {
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        environment,
        status,
        criticality,
      });
    } catch (err) {
      setSubmitError(getApiErrorMessage(err, 'Failed to save service'));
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
        if (submitting) {
          event.preventDefault();
        }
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
      className="m-auto w-[min(520px,calc(100vw-32px))] rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-0 text-[var(--text-primary)] shadow-[var(--shadow-overlay)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
        <h1 id={titleId} className="text-[16px] font-semibold text-[var(--text-primary)]">
          {mode === 'create' ? 'Register Service' : 'Edit Service'}
        </h1>
        <button
          type="button"
          aria-label="Close service dialog"
          disabled={submitting}
          onClick={onClose}
          className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-45"
        >
          <X size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} aria-labelledby={titleId} noValidate>
        <div className="flex flex-col gap-4 px-5 py-4">
          {submitError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[13px] text-[var(--status-danger)]"
            >
              {submitError}
            </div>
          ) : null}

          <FormField
            label="Service name *"
            hint="Unique service identifier (1–100 characters)"
            error={nameError}
          >
            {(controlProps) => (
              <Input
                {...controlProps}
                ref={nameInputRef}
                name="name"
                type="text"
                autoFocus
                maxLength={100}
                placeholder="e.g. Payment Gateway"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) {
                    setNameError(validateName(e.target.value));
                  }
                }}
                onBlur={() => setNameError(validateName(name))}
                required
              />
            )}
          </FormField>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="Environment">
              {(controlProps) => (
                <Select
                  {...controlProps}
                  name="environment"
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as ServiceEnvironment)}
                >
                  {ENVIRONMENTS.map((env) => (
                    <option key={env} value={env}>
                      {capitalize(env)}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>

            <FormField label="Status">
              {(controlProps) => (
                <Select
                  {...controlProps}
                  name="status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ServiceStatus)}
                >
                  {STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {capitalize(st)}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>

            <FormField label="Criticality">
              {(controlProps) => (
                <Select
                  {...controlProps}
                  name="criticality"
                  value={criticality}
                  onChange={(e) => setCriticality(e.target.value as ServiceCriticality)}
                >
                  {CRITICALITIES.map((crit) => (
                    <option key={crit} value={crit}>
                      {capitalize(crit)}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
          </div>

          <FormField
            label="Description"
            hint={`${description.trim().length} / 500 characters`}
            error={descriptionError}
          >
            {(controlProps) => (
              <Textarea
                {...controlProps}
                name="description"
                maxLength={500}
                placeholder="Operational purpose, dependencies, or ownership notes"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (descriptionError) {
                    setDescriptionError(validateDescription(e.target.value));
                  }
                }}
                onBlur={() => setDescriptionError(validateDescription(description))}
              />
            )}
          </FormField>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
          <Button
            variant="secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            {submitting
              ? mode === 'create'
                ? 'Creating...'
                : 'Saving...'
              : mode === 'create'
                ? 'Create Service'
                : 'Save Changes'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
