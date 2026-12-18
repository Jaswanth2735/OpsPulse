import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './Button';

interface LoadingStateProps {
  rows?: number;
  label?: string;
}

export function LoadingState({
  rows = 5,
  label = 'Loading operational data...',
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="h-3.5 w-40 animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-muted)]" />
        <span className="text-[12px] text-[var(--text-muted)]">{label}</span>
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="h-10 w-full animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-elevated)]"
          />
        ))}
      </div>
    </div>
  );
}

interface ErrorBannerProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorBanner({
  title = 'Unable to load data',
  message,
  onRetry,
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle
          size={16}
          strokeWidth={1.75}
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-[var(--status-danger)]"
        />
        <div>
          <p className="text-[13px] font-medium text-[var(--text-primary)]">{title}</p>
          <p className="text-[12px] text-[var(--text-secondary)]">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={onRetry}
          icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
        >
          Retry
        </Button>
      ) : null}
    </div>
  );
}
