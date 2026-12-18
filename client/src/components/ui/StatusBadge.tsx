type BadgeTone = 'success' | 'warning' | 'danger' | 'orange' | 'info' | 'neutral';

interface ToneStyle {
  color: string;
  bg: string;
  border: string;
}

const TONE_MAP: Record<BadgeTone, ToneStyle> = {
  success: {
    color: 'var(--status-success)',
    bg: 'var(--status-success-bg)',
    border: 'var(--status-success-border)',
  },
  warning: {
    color: 'var(--status-warning)',
    bg: 'var(--status-warning-bg)',
    border: 'var(--status-warning-border)',
  },
  danger: {
    color: 'var(--status-danger)',
    bg: 'var(--status-danger-bg)',
    border: 'var(--status-danger-border)',
  },
  orange: {
    color: 'var(--status-orange)',
    bg: 'var(--status-orange-bg)',
    border: 'var(--status-orange-border)',
  },
  info: {
    color: 'var(--status-info)',
    bg: 'var(--status-info-bg)',
    border: 'var(--status-info-border)',
  },
  neutral: {
    color: 'var(--status-neutral)',
    bg: 'var(--status-neutral-bg)',
    border: 'var(--status-neutral-border)',
  },
};

const VALUE_TONE_MAP: Record<string, BadgeTone> = {
  // Service statuses
  healthy: 'success',
  degraded: 'warning',
  down: 'danger',
  unknown: 'neutral',
  // Incident severities
  low: 'neutral',
  medium: 'warning',
  high: 'orange',
  critical: 'danger',
  // Incident statuses
  open: 'info',
  investigating: 'warning',
  escalated: 'orange',
  resolved: 'success',
  // Remediation statuses & risk levels
  pending_approval: 'warning',
  running: 'info',
  succeeded: 'success',
  failed: 'danger',
  rejected: 'danger',
  safe: 'success',
  risky: 'danger',
  // User roles & environments
  admin: 'info',
  operator: 'warning',
  viewer: 'neutral',
  production: 'orange',
  staging: 'info',
  development: 'neutral',
};

function formatBadgeLabel(value: string): string {
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

interface StatusBadgeProps {
  value: string;
  label?: string;
  tone?: BadgeTone;
  showDot?: boolean;
}

export function StatusBadge({
  value,
  label,
  tone,
  showDot = true,
}: StatusBadgeProps) {
  const resolvedTone = tone ?? VALUE_TONE_MAP[value.toLowerCase()] ?? 'neutral';
  const style = TONE_MAP[resolvedTone];

  return (
    <span
      className="inline-flex h-[22px] items-center gap-1.5 rounded-[var(--radius-sm)] border px-2 text-[12px] font-medium whitespace-nowrap"
      style={{
        color: style.color,
        backgroundColor: style.bg,
        borderColor: style.border,
      }}
    >
      {showDot ? (
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full shrink-0"
          style={{ backgroundColor: style.color }}
        />
      ) : null}
      <span>{label ?? formatBadgeLabel(value)}</span>
    </span>
  );
}
