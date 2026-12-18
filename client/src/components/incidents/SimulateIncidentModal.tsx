import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, FlaskConical, X } from 'lucide-react';
import { getApiErrorMessage } from '../../lib/api';
import type { SimulateIncidentPayload } from '../../lib/incidentsApi';
import type { IncidentSeverity, ServiceRecord } from '../../types/api';
import { Button } from '../ui/Button';
import { FormField, Input, Select, Textarea } from '../ui/FormControls';
import { StatusBadge } from '../ui/StatusBadge';

interface SimulateIncidentModalProps {
  open: boolean;
  services: ServiceRecord[];
  onClose: () => void;
  onSimulate: (payload: SimulateIncidentPayload) => Promise<void>;
}

const SEVERITIES: IncidentSeverity[] = ['low', 'medium', 'high', 'critical'];

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function SimulateIncidentModal({
  open,
  services,
  onClose,
  onSimulate,
}: SimulateIncidentModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const serviceSelectRef = useRef<HTMLSelectElement>(null);
  const titleId = useId();

  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [serviceId, setServiceId] = useState('');
  const [severity, setSeverity] = useState<IncidentSeverity>('high');
  const [targetStatus, setTargetStatus] = useState<'degraded' | 'down'>('degraded');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const [serviceError, setServiceError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedService = useMemo(
    () => services.find((svc) => svc._id === serviceId) ?? null,
    [services, serviceId]
  );

  useEffect(() => {
    if (open) {
      const firstService = services[0];
      setStep('form');
      setServiceId(firstService?._id ?? '');
      setSeverity('high');
      setTargetStatus(firstService?.status === 'down' ? 'down' : 'degraded');
      setTitle('');
      setDescription('');
      setServiceError(null);
      setTitleError(null);
      setDescriptionError(null);
      setSubmitError(null);
      setSubmitting(false);
    }
  }, [open, services]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      serviceSelectRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleSeverityChange = (nextSeverity: IncidentSeverity) => {
    setSeverity(nextSeverity);
    if (nextSeverity === 'critical' || selectedService?.status === 'down') {
      setTargetStatus('down');
    } else {
      setTargetStatus('degraded');
    }
  };

  const handleServiceChange = (nextId: string) => {
    setServiceId(nextId);
    setServiceError(null);
    const svc = services.find((s) => s._id === nextId);
    if (svc?.status === 'down' || severity === 'critical') {
      setTargetStatus('down');
    }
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

  const handleReviewSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    if (!serviceId) {
      setServiceError('Select a target service to simulate');
      serviceSelectRef.current?.focus();
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    if (trimmedTitle.length > 150) {
      setTitleError('Incident title must not exceed 150 characters');
      return;
    }
    if (trimmedDesc.length > 1000) {
      setDescriptionError('Description must not exceed 1000 characters');
      return;
    }

    if (severity === 'critical' && targetStatus === 'degraded') {
      setSubmitError('Critical severity simulation requires target status "down".');
      return;
    }

    if (selectedService?.status === 'down' && targetStatus === 'degraded') {
      setSubmitError(
        'Cannot simulate a degraded failure on a service that is already down.'
      );
      return;
    }

    setStep('confirm');
  };

  const handleConfirmSimulate = async () => {
    if (!serviceId || submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const payload: SimulateIncidentPayload = {
        serviceId,
        severity,
        targetStatus,
      };
      if (title.trim()) {
        payload.title = title.trim();
      }
      if (description.trim()) {
        payload.description = description.trim();
      }

      await onSimulate(payload);
    } catch (err) {
      setSubmitError(getApiErrorMessage(err, 'Failed to simulate incident'));
      setStep('form');
    } finally {
      setSubmitting(false);
    }
  };

  const effectiveTitle =
    title.trim() ||
    `Simulated ${severity} failure on ${selectedService?.name ?? 'selected service'}`;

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
      className="m-auto w-[min(540px,calc(100vw-32px))] rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-0 text-[var(--text-primary)] shadow-[var(--shadow-overlay)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
        <div className="flex items-center gap-2">
          <FlaskConical
            size={16}
            strokeWidth={1.75}
            aria-hidden="true"
            className="text-[var(--status-warning)]"
          />
          <h1 id={titleId} className="text-[16px] font-semibold text-[var(--text-primary)]">
            {step === 'form' ? 'Simulate Service Failure' : 'Confirm Failure Simulation'}
          </h1>
        </div>
        <button
          type="button"
          aria-label="Close simulation dialog"
          disabled={submitting}
          onClick={onClose}
          className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-45"
        >
          <X size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {/* Explicit Simulation Notice */}
      <div className="flex items-start gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--status-warning-bg)] px-5 py-2.5 text-[12px] text-[var(--text-primary)]">
        <AlertTriangle
          size={15}
          strokeWidth={1.75}
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-[var(--status-warning)]"
        />
        <span>
          <strong>Simulated Failure Only:</strong> Creates a synthetic{' '}
          <code className="font-mono-telemetry">simulation</code> incident and updates the
          service status in MongoDB. No shell commands or real infrastructure changes run.
        </span>
      </div>

      {step === 'form' ? (
        <form onSubmit={handleReviewSubmit} aria-labelledby={titleId} noValidate>
          <div className="flex flex-col gap-4 px-5 py-4">
            {submitError ? (
              <div
                role="alert"
                className="rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[13px] text-[var(--status-danger)]"
              >
                {submitError}
              </div>
            ) : null}

            {services.length === 0 ? (
              <div
                role="alert"
                className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] text-[var(--text-secondary)]"
              >
                No services are registered yet. Register a service on the Services page
                before simulating an incident.
              </div>
            ) : null}

            <FormField label="Target service *" error={serviceError}>
              {(controlProps) => (
                <Select
                  {...controlProps}
                  ref={serviceSelectRef}
                  name="serviceId"
                  value={serviceId}
                  onChange={(e) => handleServiceChange(e.target.value)}
                  disabled={services.length === 0}
                  required
                >
                  {services.length === 0 ? (
                    <option value="">No services available</option>
                  ) : null}
                  {services.map((svc) => (
                    <option key={svc._id} value={svc._id}>
                      {svc.name} ({svc.environment} · {svc.status})
                    </option>
                  ))}
                </Select>
              )}
            </FormField>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Incident severity">
                {(controlProps) => (
                  <Select
                    {...controlProps}
                    name="severity"
                    value={severity}
                    onChange={(e) =>
                      handleSeverityChange(e.target.value as IncidentSeverity)
                    }
                  >
                    {SEVERITIES.map((sev) => (
                      <option key={sev} value={sev}>
                        {capitalize(sev)}
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>

              <FormField
                label="Simulated service status"
                hint={
                  severity === 'critical'
                    ? 'Critical severity requires "down"'
                    : selectedService?.status === 'down'
                      ? 'Already "down" — cannot downgrade to degraded'
                      : undefined
                }
              >
                {(controlProps) => (
                  <Select
                    {...controlProps}
                    name="targetStatus"
                    value={targetStatus}
                    onChange={(e) =>
                      setTargetStatus(e.target.value as 'degraded' | 'down')
                    }
                  >
                    <option
                      value="degraded"
                      disabled={
                        severity === 'critical' || selectedService?.status === 'down'
                      }
                    >
                      Degraded
                    </option>
                    <option value="down">Down</option>
                  </Select>
                )}
              </FormField>
            </div>

            <FormField
              label="Incident title (optional)"
              hint="Leave blank to auto-generate from service and severity"
              error={titleError}
            >
              {(controlProps) => (
                <Input
                  {...controlProps}
                  name="title"
                  type="text"
                  maxLength={150}
                  placeholder={`Simulated ${severity} failure on ${selectedService?.name ?? 'service'}`}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (titleError && e.target.value.trim().length <= 150) {
                      setTitleError(null);
                    }
                  }}
                />
              )}
            </FormField>

            <FormField
              label="Description (optional)"
              hint={`${description.trim().length} / 1000 characters`}
              error={descriptionError}
            >
              {(controlProps) => (
                <Textarea
                  {...controlProps}
                  name="description"
                  maxLength={1000}
                  placeholder="Optional failure context (e.g., cache saturation, memory spike, deployment regression)"
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    if (descriptionError && e.target.value.trim().length <= 1000) {
                      setDescriptionError(null);
                    }
                  }}
                />
              )}
            </FormField>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={services.length === 0}
            >
              Review Simulation
            </Button>
          </div>
        </form>
      ) : (
        <div>
          <div className="flex flex-col gap-3 px-5 py-4 text-[13px]">
            <p className="text-[var(--text-secondary)]">
              Confirm that you want to record this simulated failure against the selected
              service:
            </p>
            <dl className="grid grid-cols-1 gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[12px] text-[var(--text-muted)]">Target Service</dt>
                <dd className="font-medium text-[var(--text-primary)]">
                  {selectedService?.name} ({selectedService?.environment})
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[12px] text-[var(--text-muted)]">Status Change</dt>
                <dd className="flex items-center gap-1.5">
                  <StatusBadge value={selectedService?.status ?? 'unknown'} />
                  <span aria-hidden="true" className="text-[var(--text-muted)]">
                    →
                  </span>
                  <StatusBadge value={targetStatus} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[12px] text-[var(--text-muted)]">Severity / Source</dt>
                <dd className="flex items-center gap-1.5">
                  <StatusBadge value={severity} />
                  <StatusBadge value="simulation" tone="neutral" showDot={false} />
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-[var(--text-muted)]">Incident Title</dt>
                <dd className="mt-0.5 text-[var(--text-primary)]">{effectiveTitle}</dd>
              </div>
            </dl>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
            <Button
              variant="secondary"
              disabled={submitting}
              onClick={() => setStep('form')}
            >
              Back
            </Button>
            <Button
              variant="danger"
              loading={submitting}
              onClick={() => void handleConfirmSimulate()}
            >
              {submitting ? 'Simulating...' : 'Confirm & Simulate Failure'}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
