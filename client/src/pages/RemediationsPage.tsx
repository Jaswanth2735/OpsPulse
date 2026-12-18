import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Eye,
  Play,
  RefreshCw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { getApiErrorMessage } from '../lib/api';
import {
  approveRemediation,
  executeSafeRemediation,
  fetchRemediationById,
  fetchRemediations,
  isSafeExecutionEligible,
  isSelfRequestedRemediation,
  rejectRemediation,
  REMEDIATION_ACTION_TYPES,
} from '../lib/remediationsApi';
import { fetchServices } from '../lib/servicesApi';
import type {
  RemediationExecutionRecord,
  RemediationRiskLevel,
  RemediationStatus,
  ServiceRecord,
} from '../types/api';
import { RejectRemediationModal } from '../components/remediations/RejectRemediationModal';
import { RemediationDetailDrawer } from '../components/remediations/RemediationDetailDrawer';
import { Button } from '../components/ui/Button';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { Input, Select } from '../components/ui/FormControls';
import { OperationalTable, type TableColumn } from '../components/ui/OperationalTable';
import { ErrorBanner } from '../components/ui/StateFeedback';
import { StatusBadge } from '../components/ui/StatusBadge';

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getApprovalLabel(rem: RemediationExecutionRecord): {
  label: string;
  tone: 'success' | 'danger' | 'warning' | 'neutral';
} {
  if (rem.approvedBy) {
    return { label: `Approved (${rem.approvedBy.name})`, tone: 'success' };
  }
  if (rem.rejectedBy || rem.status === 'rejected') {
    return {
      label: rem.rejectedBy ? `Rejected (${rem.rejectedBy.name})` : 'Rejected',
      tone: 'danger',
    };
  }
  if (rem.status === 'pending_approval') {
    return { label: 'Pending Review', tone: 'warning' };
  }
  return { label: 'Auto-Eligible', tone: 'neutral' };
}

function getVerificationLabel(rem: RemediationExecutionRecord): {
  label: string;
  tone: 'success' | 'danger' | 'neutral';
} {
  if (rem.verificationResult?.verified === true) {
    return { label: 'Verified Healthy', tone: 'success' };
  }
  if (rem.verificationResult?.verified === false) {
    return { label: 'Verification Failed', tone: 'danger' };
  }
  return { label: 'Pending', tone: 'neutral' };
}

export function RemediationsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canWrite = user?.role === 'admin' || user?.role === 'operator';

  const incidentFilter = searchParams.get('incident') || '';
  const initialSelectedId = searchParams.get('id') || '';

  const [remediations, setRemediations] = useState<RemediationExecutionRecord[]>([]);
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<RemediationStatus | ''>('');
  const [riskFilter, setRiskFilter] = useState<RemediationRiskLevel | ''>('');
  const [actionFilter, setActionFilter] = useState('');
  const [serviceFilter, setServiceFilter] = useState('');

  // Mutation / drawer states
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [selectedRemediation, setSelectedRemediation] =
    useState<RemediationExecutionRecord | null>(null);
  const [syncingDetail, setSyncingDetail] = useState(false);

  const [approveTarget, setApproveTarget] = useState<RemediationExecutionRecord | null>(
    null
  );
  const [rejectTarget, setRejectTarget] = useState<RemediationExecutionRecord | null>(
    null
  );
  const [executeTarget, setExecuteTarget] = useState<RemediationExecutionRecord | null>(
    null
  );
  const [submittingAction, setSubmittingAction] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [remList, svcList] = await Promise.all([
        fetchRemediations({
          status: statusFilter,
          riskLevel: riskFilter,
          actionType: actionFilter,
          service: serviceFilter,
          incident: incidentFilter,
        }),
        fetchServices(),
      ]);
      setRemediations(remList);
      setServices(svcList);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load remediation executions'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, riskFilter, actionFilter, serviceFilter, incidentFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openDetails = useCallback(async (rem: RemediationExecutionRecord) => {
    setSelectedRemediation(rem);
    setDrawerError(null);
    setSyncingDetail(true);
    try {
      const fresh = await fetchRemediationById(rem._id);
      setSelectedRemediation(fresh);
    } catch {
      // Keep list snapshot if detail sync fails transiently
    } finally {
      setSyncingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (!initialSelectedId) return;
    const match = remediations.find((r) => r._id === initialSelectedId);
    if (match) {
      void openDetails(match);
    }
  }, [initialSelectedId, remediations, openDetails]);

  const filteredRemediations = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return remediations;
    return remediations.filter(
      (rem) =>
        rem.actionType.toLowerCase().includes(query) ||
        (rem.incident?.title && rem.incident.title.toLowerCase().includes(query)) ||
        (rem.service?.name && rem.service.name.toLowerCase().includes(query)) ||
        (rem.rule?.name && rem.rule.name.toLowerCase().includes(query))
    );
  }, [remediations, searchTerm]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      statusFilter ||
      riskFilter ||
      actionFilter ||
      serviceFilter ||
      incidentFilter
  );

  const clearFilters = () => {
    setSearchTerm('');
    setStatusFilter('');
    setRiskFilter('');
    setActionFilter('');
    setServiceFilter('');
    if (incidentFilter || initialSelectedId) {
      setSearchParams({});
    }
  };

  const handleConfirmApprove = async () => {
    if (!approveTarget || submittingAction) return;
    setSubmittingAction(true);
    setActionError(null);
    setDrawerError(null);

    try {
      const res = await approveRemediation(approveTarget._id);
      setApproveTarget(null);
      if (selectedRemediation?._id === res.remediation._id) {
        setSelectedRemediation(res.remediation);
      }
      setFeedbackMessage(
        res.remediation.status === 'succeeded'
          ? `Remediation ${res.remediation.actionType} approved, executed, and verified healthy.`
          : `Remediation ${res.remediation.actionType} approved, but execution failed: ${res.remediation.errorSummary || 'verification failed'}.`
      );
      await loadData();
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to approve remediation');
      setApproveTarget(null);
      if (selectedRemediation?._id === approveTarget._id) {
        setDrawerError(msg);
      } else {
        setActionError(msg);
      }
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleRejectSubmit = async (id: string, reason: string) => {
    const res = await rejectRemediation(id, reason);
    setRejectTarget(null);
    setActionError(null);
    setDrawerError(null);
    if (selectedRemediation?._id === res.remediation._id) {
      setSelectedRemediation(res.remediation);
    }
    setFeedbackMessage(
      `Remediation ${res.remediation.actionType} rejected (${reason}).`
    );
    await loadData();
  };

  const handleConfirmExecute = async () => {
    if (!executeTarget || submittingAction) return;
    setSubmittingAction(true);
    setActionError(null);
    setDrawerError(null);

    try {
      const res = await executeSafeRemediation(executeTarget._id);
      setExecuteTarget(null);
      if (selectedRemediation?._id === res.remediation._id) {
        setSelectedRemediation(res.remediation);
      }
      setFeedbackMessage(
        res.remediation.status === 'succeeded'
          ? `Safe remediation ${res.remediation.actionType} executed and verified healthy.`
          : `Safe remediation ${res.remediation.actionType} failed: ${res.remediation.errorSummary || 'verification failed'}.`
      );
      await loadData();
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to execute remediation');
      setExecuteTarget(null);
      if (selectedRemediation?._id === executeTarget._id) {
        setDrawerError(msg);
      } else {
        setActionError(msg);
      }
    } finally {
      setSubmittingAction(false);
    }
  };

  const columns: Array<TableColumn<RemediationExecutionRecord>> = [
    {
      key: 'incidentService',
      header: 'Incident / Service',
      render: (row) => (
        <div className="min-w-0 max-w-[230px]">
          {row.incident?._id ? (
            <Link
              to={`/incidents?id=${row.incident._id}`}
              className="block truncate font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)] hover:underline"
            >
              {row.incident.title}
            </Link>
          ) : (
            <p className="truncate font-medium text-[var(--text-primary)]">—</p>
          )}
          <p className="truncate text-[12px] text-[var(--text-secondary)]">
            {row.service?.name ?? 'Unknown service'}
            {row.service?.environment ? ` · ${row.service.environment}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (row) => (
        <div className="min-w-0 max-w-[180px]">
          <p className="truncate font-mono-telemetry text-[12px] font-medium text-[var(--text-primary)]">
            {row.actionType}
          </p>
          <p className="truncate text-[11px] text-[var(--text-muted)]">
            {row.rule?.name ?? '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'risk',
      header: 'Risk',
      render: (row) => <StatusBadge value={row.riskLevel} showDot={false} />,
    },
    {
      key: 'status',
      header: 'Execution Status',
      render: (row) => <StatusBadge value={row.status} />,
    },
    {
      key: 'triggered',
      header: 'Triggered',
      render: (row) => (
        <div className="whitespace-nowrap">
          <p className="font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
            {formatTimestamp(row.createdAt)}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {row.triggeredBy?.name ?? 'System'}
          </p>
        </div>
      ),
    },
    {
      key: 'approval',
      header: 'Approval Status',
      render: (row) => {
        const meta = getApprovalLabel(row);
        return <StatusBadge value={meta.label} label={meta.label} tone={meta.tone} showDot={false} />;
      },
    },
    {
      key: 'verification',
      header: 'Verification',
      render: (row) => {
        const meta = getVerificationLabel(row);
        return <StatusBadge value={meta.label} label={meta.label} tone={meta.tone} />;
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => {
        const isPending = row.status === 'pending_approval';
        const isSelf = isSelfRequestedRemediation(row, user);
        const canExecuteSafe = isSafeExecutionEligible(row);

        return (
          <div className="inline-flex items-center justify-end gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Inspect remediation ${row.actionType}`}
              onClick={() => void openDetails(row)}
              icon={<Eye size={14} strokeWidth={1.75} aria-hidden="true" />}
            >
              Details
            </Button>

            {canWrite && canExecuteSafe ? (
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Execute safe remediation ${row.actionType}`}
                disabled={submittingAction}
                onClick={() => setExecuteTarget(row)}
                icon={<Play size={13} strokeWidth={1.75} aria-hidden="true" />}
              >
                Execute
              </Button>
            ) : null}

            {canWrite && isPending ? (
              isSelf ? (
                <span className="px-1.5 font-mono-telemetry text-[11px] text-[var(--status-warning)]">
                  Self-review blocked
                </span>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="primary"
                    aria-label={`Approve remediation ${row.actionType}`}
                    disabled={submittingAction}
                    onClick={() => setApproveTarget(row)}
                    icon={<CheckCircle2 size={13} strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    aria-label={`Reject remediation ${row.actionType}`}
                    disabled={submittingAction}
                    onClick={() => setRejectTarget(row)}
                    icon={<XCircle size={13} strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Reject
                  </Button>
                </>
              )
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            id="remediations-heading"
            tabIndex={-1}
            className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
          >
            Remediation &amp; Approvals
          </h1>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
            {canWrite
              ? 'Review pending risky remediations, trigger eligible safe executions, and inspect post-execution verification.'
              : 'Inspect remediation executions, approval governance, and post-execution verification outcomes (Viewer: read-only).'}
          </p>
        </div>

        <Button
          variant="secondary"
          loading={loading}
          onClick={() => void loadData()}
          icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </Button>
      </div>

      {/* Feedback Banners */}
      {feedbackMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-4 py-2.5 text-[13px] text-[var(--text-primary)]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0 text-[var(--status-success)]"
            />
            <span>{feedbackMessage}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setFeedbackMessage(null)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            <X size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {actionError ? (
        <ErrorBanner title="Remediation action failed" message={actionError} />
      ) : null}

      {/* Search & Filters */}
      <search aria-label="Filter remediations">
        <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 xl:flex-row xl:items-center">
          <div className="relative flex-1">
            <Search
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <Input
              id="remediations-search"
              name="search"
              aria-label="Search remediations by incident, service, rule, or action"
              type="search"
              autoComplete="off"
              spellCheck={false}
              placeholder="Search by incident, service, rule, or action..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:flex xl:items-center">
            <Select
              id="remediations-filter-status"
              name="status"
              aria-label="Filter by execution status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as RemediationStatus | '')
              }
              className="xl:w-[155px]"
            >
              <option value="">All statuses</option>
              <option value="pending_approval">Pending Approval</option>
              <option value="running">Running</option>
              <option value="succeeded">Succeeded</option>
              <option value="failed">Failed</option>
              <option value="rejected">Rejected</option>
            </Select>

            <Select
              id="remediations-filter-risk"
              name="riskLevel"
              aria-label="Filter by risk level"
              value={riskFilter}
              onChange={(e) =>
                setRiskFilter(e.target.value as RemediationRiskLevel | '')
              }
              className="xl:w-[130px]"
            >
              <option value="">All risks</option>
              <option value="safe">Safe</option>
              <option value="risky">Risky</option>
            </Select>

            <Select
              id="remediations-filter-action"
              name="actionType"
              aria-label="Filter by action type"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="xl:w-[165px]"
            >
              <option value="">All actions</option>
              {REMEDIATION_ACTION_TYPES.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </Select>

            <Select
              id="remediations-filter-service"
              name="service"
              aria-label="Filter by service"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="xl:w-[165px]"
            >
              <option value="">All services</option>
              {services.map((svc) => (
                <option key={svc._id} value={svc._id}>
                  {svc.name}
                </option>
              ))}
            </Select>

            {hasActiveFilters ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Clear Filters
              </Button>
            ) : null}
          </div>
        </div>
      </search>

      {/* Active incident filter badge + count */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
        <span className="font-mono-telemetry">
          Showing {filteredRemediations.length} of {remediations.length} remediations
          {incidentFilter ? ` · filtered to incident ${incidentFilter}` : ''}
        </span>
      </div>

      {/* Table */}
      <OperationalTable
        caption="Remediation executions"
        columns={columns}
        rows={filteredRemediations}
        getRowKey={(row) => row._id}
        loading={loading}
        error={error}
        onRetry={() => void loadData()}
        emptyTitle={
          hasActiveFilters ? 'No matching remediations' : 'No remediation executions'
        }
        emptyDescription={
          hasActiveFilters
            ? 'Adjust or clear your search and status/risk/action/service filters.'
            : 'Remediation executions appear when open incidents are diagnosed against enabled remediation rules.'
        }
        emptyAction={
          hasActiveFilters ? (
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Clear Filters
            </Button>
          ) : undefined
        }
        onRowInspect={(row) => void openDetails(row)}
      />

      {/* Detail Drawer */}
      <RemediationDetailDrawer
        remediation={selectedRemediation}
        currentUser={user}
        canWrite={canWrite}
        syncing={syncingDetail}
        busy={submittingAction}
        actionError={drawerError}
        onClose={() => {
          setSelectedRemediation(null);
          setDrawerError(null);
          if (initialSelectedId) {
            const next = new URLSearchParams(searchParams);
            next.delete('id');
            setSearchParams(next);
          }
        }}
        onRequestApprove={(rem) => setApproveTarget(rem)}
        onRequestReject={(rem) => setRejectTarget(rem)}
        onRequestExecute={(rem) => setExecuteTarget(rem)}
      />

      {/* Approve Confirmation Modal */}
      <ConfirmModal
        open={Boolean(approveTarget)}
        title="Approve & Execute Remediation"
        description={
          approveTarget
            ? `Approve ${approveTarget.actionType} (${approveTarget.riskLevel} risk) on "${approveTarget.service?.name ?? 'target service'}"? Requested by ${approveTarget.triggeredBy?.name ?? 'System'}; reviewing as ${user?.name ?? 'Reviewer'}. Approving executes the controlled remediation adapter immediately and verifies service health.`
            : ''
        }
        confirmLabel="Approve & Execute"
        variant="primary"
        loading={submittingAction}
        onConfirm={() => void handleConfirmApprove()}
        onCancel={() => {
          if (!submittingAction) setApproveTarget(null);
        }}
      />

      {/* Safe Execute Confirmation Modal */}
      <ConfirmModal
        open={Boolean(executeTarget)}
        title="Execute Safe Remediation"
        description={
          executeTarget
            ? `Execute safe action ${executeTarget.actionType} on "${executeTarget.service?.name ?? 'target service'}" (${(executeTarget.confidenceScore * 100).toFixed(1)}% confidence across ${executeTarget.evidenceCount} runs)? Service health will be verified after execution.`
            : ''
        }
        confirmLabel="Execute Remediation"
        variant="primary"
        loading={submittingAction}
        onConfirm={() => void handleConfirmExecute()}
        onCancel={() => {
          if (!submittingAction) setExecuteTarget(null);
        }}
      />

      {/* Reject Modal with Mandatory Reason */}
      <RejectRemediationModal
        open={Boolean(rejectTarget)}
        remediation={rejectTarget}
        currentUser={user}
        onClose={() => setRejectTarget(null)}
        onReject={handleRejectSubmit}
      />
    </div>
  );
}
