import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { getApiErrorMessage } from '../lib/api';
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_TARGET_TYPES,
  fetchAuditLogs,
  formatActivityActionLabel,
  getActivityActionTone,
  getAuditTargetRoute,
  sanitizeAuditMetadata,
} from '../lib/auditLogsApi';
import { fetchUserDirectory } from '../lib/escalationsApi';
import type {
  ActivityAction,
  ActivityLogRecord,
  ActivityTargetType,
  PaginationMeta,
  UserDirectoryItem,
} from '../types/api';
import { Button } from '../components/ui/Button';
import { DetailDrawer } from '../components/ui/DetailDrawer';
import { Input, Select } from '../components/ui/FormControls';
import { OperationalTable, type TableColumn } from '../components/ui/OperationalTable';
import { ErrorBanner } from '../components/ui/StateFeedback';
import { StatusBadge } from '../components/ui/StatusBadge';

function formatShortTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatFullTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
}

function renderMetadataPreview(metadata: Record<string, unknown> | undefined): string {
  const clean = sanitizeAuditMetadata(metadata ?? {});
  if (!clean || typeof clean !== 'object') return '—';
  const entries = Object.entries(clean as Record<string, unknown>);
  if (entries.length === 0) return '—';
  return entries
    .map(([key, value]) => {
      const formatted =
        value !== null && typeof value === 'object'
          ? JSON.stringify(value)
          : String(value);
      return `${key}: ${formatted}`;
    })
    .join(' · ');
}

const COMPLETE_DATE_REGEX = /^(19|20)\d{2}-\d{2}-\d{2}$/;

const DEFAULT_PAGINATION: PaginationMeta = {
  page: 1,
  limit: 25,
  total: 0,
  totalPages: 0,
  hasNextPage: false,
  hasPrevPage: false,
};

export function AuditLogsPage() {
  const { user } = useAuth();
  const canQueryDirectory = user?.role === 'admin' || user?.role === 'operator';
  const filterIdPrefix = useId();

  const [auditLogs, setAuditLogs] = useState<ActivityLogRecord[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(DEFAULT_PAGINATION);
  const [directoryUsers, setDirectoryUsers] = useState<UserDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Pagination
  const [actionFilter, setActionFilter] = useState<ActivityAction | ''>('');
  const [targetTypeFilter, setTargetTypeFilter] = useState<ActivityTargetType | ''>('');
  const [actorFilter, setActorFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  // Inspection drawer
  const [selectedEntry, setSelectedEntry] = useState<ActivityLogRecord | null>(null);

  const datesReady = useMemo(() => {
    const fromOk = !fromDate || COMPLETE_DATE_REGEX.test(fromDate);
    const toOk = !toDate || COMPLETE_DATE_REGEX.test(toDate);
    return fromOk && toOk;
  }, [fromDate, toDate]);

  const dateRangeError = useMemo(() => {
    if (!datesReady) return null;
    if (fromDate && toDate && Date.parse(fromDate) > Date.parse(toDate)) {
      return '"From" date must not be later than "To" date.';
    }
    return null;
  }, [fromDate, toDate, datesReady]);

  useEffect(() => {
    if (!canQueryDirectory) {
      setDirectoryUsers([]);
      return;
    }

    let active = true;
    void fetchUserDirectory({ limit: 100 })
      .then((res) => {
        if (active) {
          setDirectoryUsers(res.users);
        }
      })
      .catch(() => {
        // Keep actor options resilient using actors present in loaded audit entries
      });

    return () => {
      active = false;
    };
  }, [canQueryDirectory]);

  const loadAuditLogs = useCallback(async () => {
    if (!datesReady || dateRangeError) {
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await fetchAuditLogs({
        action: actionFilter,
        targetType: targetTypeFilter,
        actor: actorFilter,
        from: fromDate,
        to: toDate,
        page,
        limit,
      });
      setAuditLogs(response.auditLogs);
      setPagination(response.pagination);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to fetch audit logs'));
    } finally {
      setLoading(false);
    }
  }, [
    actionFilter,
    targetTypeFilter,
    actorFilter,
    fromDate,
    toDate,
    page,
    limit,
    datesReady,
    dateRangeError,
  ]);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  // Build actor filter options from /api/v1/users (Admin/Operator) or loaded records (Viewer)
  const actorOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();

    for (const u of directoryUsers) {
      map.set(u.id, {
        id: u.id,
        label: `${u.name} (${u.role}) · ${u.email}`,
      });
    }

    for (const entry of auditLogs) {
      const actorId = entry.actor?._id;
      if (actorId && !map.has(actorId)) {
        map.set(actorId, {
          id: actorId,
          label: `${entry.actor!.name} (${entry.actor!.role}) · ${entry.actor!.email}`,
        });
      }
    }

    if (user && !map.has(user.id)) {
      map.set(user.id, {
        id: user.id,
        label: `${user.name} (${user.role}) — You`,
      });
    }

    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [directoryUsers, auditLogs, user]);

  const hasActiveFilters = Boolean(
    actionFilter || targetTypeFilter || actorFilter || fromDate || toDate
  );

  const clearFilters = () => {
    setActionFilter('');
    setTargetTypeFilter('');
    setActorFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const columns = useMemo<Array<TableColumn<ActivityLogRecord>>>(() => {
    return [
      {
        key: 'createdAt',
        header: 'Timestamp',
        render: (entry) => (
          <span
            title={formatFullTimestamp(entry.createdAt)}
            className="font-mono-telemetry text-[12px] text-[var(--text-secondary)] whitespace-nowrap"
          >
            {formatShortTimestamp(entry.createdAt)}
          </span>
        ),
      },
      {
        key: 'actor',
        header: 'Actor',
        render: (entry) =>
          entry.actor ? (
            <div className="flex flex-col gap-0.5 whitespace-nowrap">
              <div className="flex items-center gap-1.5">
                <span className="font-medium text-[var(--text-primary)]">
                  {entry.actor.name}
                </span>
                <StatusBadge value={entry.actor.role} showDot={false} />
              </div>
              <span className="font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                {entry.actor.email}
              </span>
            </div>
          ) : (
            <StatusBadge
              value="system"
              label="Automated System"
              tone="neutral"
              showDot={false}
            />
          ),
      },
      {
        key: 'action',
        header: 'Action',
        render: (entry) => (
          <StatusBadge
            value={entry.action}
            label={formatActivityActionLabel(entry.action)}
            tone={getActivityActionTone(entry.action)}
          />
        ),
      },
      {
        key: 'target',
        header: 'Target',
        render: (entry) => {
          const route = getAuditTargetRoute(entry);
          return (
            <div className="flex flex-col gap-0.5 whitespace-nowrap">
              <span className="text-[12px] font-medium text-[var(--text-primary)]">
                {entry.targetType}
              </span>
              {route ? (
                <Link
                  to={route}
                  className="inline-flex items-center gap-1 font-mono-telemetry text-[11px] text-[var(--accent-primary)] hover:underline"
                >
                  <span>{entry.targetId}</span>
                  <ExternalLink size={11} strokeWidth={1.75} aria-hidden="true" />
                </Link>
              ) : (
                <span className="font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                  {entry.targetId}
                </span>
              )}
            </div>
          );
        },
      },
      {
        key: 'summary',
        header: 'Summary & Metadata',
        render: (entry) => {
          const metaPreview = renderMetadataPreview(entry.metadata);
          return (
            <div className="min-w-[200px] max-w-[340px]">
              <p className="truncate text-[13px] text-[var(--text-primary)]">
                {entry.summary}
              </p>
              {metaPreview !== '—' ? (
                <p className="mt-0.5 truncate font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                  {metaPreview}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        key: 'inspect',
        header: 'Inspect',
        align: 'right',
        render: (entry) => (
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Inspect audit entry ${entry._id}`}
            onClick={() => setSelectedEntry(entry)}
            icon={<Eye size={14} strokeWidth={1.75} aria-hidden="true" />}
          >
            Details
          </Button>
        ),
      },
    ];
  }, []);

  const sanitizedSelectedMetadata = useMemo(() => {
    if (!selectedEntry) return null;
    const clean = sanitizeAuditMetadata(selectedEntry.metadata ?? {});
    if (!clean || typeof clean !== 'object') return {};
    return clean as Record<string, unknown>;
  }, [selectedEntry]);

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Audit Log
            </h1>
            <StatusBadge
              value="read_only"
              label="Read-Only"
              tone="neutral"
              showDot={false}
            />
          </div>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Chronological sanitized audit trail of approvals, rejections, remediation executions, and incident escalations.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => void loadAuditLogs()}
          disabled={loading}
          icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
        >
          Refresh
        </Button>
      </div>

      {/* Filters */}
      <section aria-label="Audit log filters" className="flex flex-col gap-3">
        <search>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-3">
              <label
                htmlFor={`${filterIdPrefix}-action`}
                className="mb-1 block text-[11px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]"
              >
                Action Type
              </label>
              <Select
                id={`${filterIdPrefix}-action`}
                name="action"
                value={actionFilter}
                onChange={(event) => {
                  setActionFilter(event.target.value as ActivityAction | '');
                  setPage(1);
                }}
              >
                <option value="">All Actions</option>
                {ACTIVITY_ACTIONS.map((action) => (
                  <option key={action} value={action}>
                    {formatActivityActionLabel(action)}
                  </option>
                ))}
              </Select>
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor={`${filterIdPrefix}-targetType`}
                className="mb-1 block text-[11px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]"
              >
                Target Type
              </label>
              <Select
                id={`${filterIdPrefix}-targetType`}
                name="targetType"
                value={targetTypeFilter}
                onChange={(event) => {
                  setTargetTypeFilter(event.target.value as ActivityTargetType | '');
                  setPage(1);
                }}
              >
                <option value="">All Targets</option>
                {ACTIVITY_TARGET_TYPES.map((targetType) => (
                  <option key={targetType} value={targetType}>
                    {targetType}
                  </option>
                ))}
              </Select>
            </div>

            <div className="lg:col-span-3">
              <label
                htmlFor={`${filterIdPrefix}-actor`}
                className="mb-1 block text-[11px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]"
              >
                Actor
              </label>
              <Select
                id={`${filterIdPrefix}-actor`}
                name="actor"
                value={actorFilter}
                onChange={(event) => {
                  setActorFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Actors</option>
                {actorOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor={`${filterIdPrefix}-from`}
                className="mb-1 block text-[11px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]"
              >
                From Date
              </label>
              <Input
                id={`${filterIdPrefix}-from`}
                name="from"
                type="date"
                value={fromDate}
                aria-invalid={dateRangeError ? true : undefined}
                onChange={(event) => {
                  setFromDate(event.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor={`${filterIdPrefix}-to`}
                className="mb-1 block text-[11px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]"
              >
                To Date
              </label>
              <Input
                id={`${filterIdPrefix}-to`}
                name="to"
                type="date"
                value={toDate}
                aria-invalid={dateRangeError ? true : undefined}
                onChange={(event) => {
                  setToDate(event.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>
        </search>

        {dateRangeError ? (
          <ErrorBanner
            title="Invalid date range"
            message={dateRangeError}
          />
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
          <span className="font-mono-telemetry tabular-nums">
            Showing {auditLogs.length} of {pagination.total} audit events
          </span>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor={`${filterIdPrefix}-limit`}
                className="text-[12px] text-[var(--text-muted)]"
              >
                Per page
              </label>
              <Select
                id={`${filterIdPrefix}-limit`}
                name="limit"
                value={String(limit)}
                className="h-8 w-20"
                onChange={(event) => {
                  setLimit(Number(event.target.value));
                  setPage(1);
                }}
              >
                <option value="10">10</option>
                <option value="25">25</option>
                <option value="50">50</option>
              </Select>
            </div>

            {hasActiveFilters ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Clear Filters
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Audit Log Table */}
      <OperationalTable
        caption="Audit Log Events"
        columns={columns}
        rows={auditLogs}
        getRowKey={(entry) => entry._id}
        loading={loading}
        error={error}
        onRetry={() => void loadAuditLogs()}
        onRowInspect={(entry) => setSelectedEntry(entry)}
        emptyTitle={
          hasActiveFilters ? 'No audit events match filters' : 'No audit events recorded'
        }
        emptyDescription={
          hasActiveFilters
            ? 'Clear or widen filters to inspect persisted audit events.'
            : 'Audit entries are recorded when remediation executions, approvals, rejections, or escalations occur.'
        }
        emptyAction={
          hasActiveFilters ? (
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Clear Filters
            </Button>
          ) : undefined
        }
      />

      {/* Pagination Bar */}
      {pagination.total > 0 ? (
        <nav
          aria-label="Audit log pagination"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-[12px]"
        >
          <span className="font-mono-telemetry tabular-nums text-[var(--text-secondary)]">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!pagination.hasPrevPage || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              icon={<ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" />}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!pagination.hasNextPage || loading}
              onClick={() => setPage((p) => p + 1)}
              icon={<ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />}
            >
              Next
            </Button>
          </div>
        </nav>
      ) : null}

      {/* Audit Detail Drawer */}
      <DetailDrawer
        open={Boolean(selectedEntry)}
        title={
          selectedEntry
            ? formatActivityActionLabel(selectedEntry.action)
            : 'Audit Event Details'
        }
        subtitle={selectedEntry ? `Event ID: ${selectedEntry._id}` : undefined}
        onClose={() => setSelectedEntry(null)}
      >
        {selectedEntry ? (
          <div className="flex flex-col gap-4 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                value={selectedEntry.action}
                label={formatActivityActionLabel(selectedEntry.action)}
                tone={getActivityActionTone(selectedEntry.action)}
              />
              <StatusBadge
                value={selectedEntry.targetType}
                tone="neutral"
                showDot={false}
              />
            </div>

            <dl className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-[12px]">
              <div>
                <dt className="text-[var(--text-muted)]">Summary</dt>
                <dd className="mt-1 text-[13px] text-[var(--text-primary)]">
                  {selectedEntry.summary}
                </dd>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-[var(--text-muted)]">Timestamp</dt>
                  <dd className="mt-0.5 font-mono-telemetry text-[var(--text-secondary)]">
                    {formatFullTimestamp(selectedEntry.createdAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Actor</dt>
                  <dd className="mt-0.5 text-[var(--text-primary)]">
                    {selectedEntry.actor ? (
                      <>
                        {selectedEntry.actor.name} ({selectedEntry.actor.role})
                        <span className="block font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                          {selectedEntry.actor.email}
                        </span>
                      </>
                    ) : (
                      'Automated System'
                    )}
                  </dd>
                </div>
              </div>

              <div>
                <dt className="text-[var(--text-muted)]">Target Entity</dt>
                <dd className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-telemetry text-[var(--text-secondary)]">
                    {selectedEntry.targetType} · {selectedEntry.targetId}
                  </span>
                  {getAuditTargetRoute(selectedEntry) ? (
                    <Link
                      to={getAuditTargetRoute(selectedEntry)!}
                      onClick={() => setSelectedEntry(null)}
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
                    >
                      <span>Open Target</span>
                      <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  ) : null}
                </dd>
              </div>
            </dl>

            <section
              aria-label="Sanitized audit metadata"
              className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
            >
              <h2 className="mb-2 text-[13px] font-semibold text-[var(--text-primary)]">
                Sanitized Metadata
              </h2>
              {sanitizedSelectedMetadata &&
              Object.keys(sanitizedSelectedMetadata).length > 0 ? (
                <pre className="overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
                  {JSON.stringify(sanitizedSelectedMetadata, null, 2)}
                </pre>
              ) : (
                <p className="text-[12px] text-[var(--text-muted)]">
                  No additional metadata recorded for this event.
                </p>
              )}
            </section>
          </div>
        ) : null}
      </DetailDrawer>
    </div>
  );
}
