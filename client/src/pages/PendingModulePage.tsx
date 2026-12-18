import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { StatusBadge } from '../components/ui/StatusBadge';

interface PendingModulePageProps {
  title: string;
  endpointSummary: string;
  description: string;
}

export function PendingModulePage({
  title,
  endpointSummary,
  description,
}: PendingModulePageProps) {
  const { user } = useAuth();

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            {title}
          </h1>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">{description}</p>
        </div>
        {user ? <StatusBadge value={user.role} showDot={false} /> : null}
      </div>

      <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <p className="text-[13px] font-medium text-[var(--text-primary)]">
          Module Workspace Scheduled
        </p>
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
          This route is wired into the OpsPulse navigation shell and RBAC guard. Full
          interactive tables and controls for{' '}
          <code className="font-mono-telemetry text-[12px] text-[var(--text-primary)]">
            {endpointSummary}
          </code>{' '}
          will be implemented in the next frontend phase.
        </p>
        <div className="mt-4">
          <Link
            to="/dashboard"
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
          >
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Back to Overview</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
