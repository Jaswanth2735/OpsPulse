import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { getApiErrorMessage } from '../lib/api';
import {
  createService,
  deleteService,
  fetchServiceById,
  fetchServices,
  updateService,
  type ServiceInputPayload,
} from '../lib/servicesApi';
import type {
  ServiceCriticality,
  ServiceEnvironment,
  ServiceRecord,
  ServiceStatus,
} from '../types/api';
import { ServiceFormModal } from '../components/services/ServiceFormModal';
import { Button } from '../components/ui/Button';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { DetailDrawer } from '../components/ui/DetailDrawer';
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

export function ServicesPage() {
  const { user } = useAuth();
  const canWrite = user?.role === 'admin' || user?.role === 'operator';
  const canDelete = user?.role === 'admin';

  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [environmentFilter, setEnvironmentFilter] = useState<ServiceEnvironment | ''>('');
  const [statusFilter, setStatusFilter] = useState<ServiceStatus | ''>('');
  const [criticalityFilter, setCriticalityFilter] = useState<ServiceCriticality | ''>('');

  // Mutation feedback
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Modals & drawer
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [editingService, setEditingService] = useState<ServiceRecord | null>(null);
  const [selectedService, setSelectedService] = useState<ServiceRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ServiceRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadServices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchServices({
        environment: environmentFilter,
        status: statusFilter,
        criticality: criticalityFilter,
      });
      setServices(list);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load services'));
    } finally {
      setLoading(false);
    }
  }, [environmentFilter, statusFilter, criticalityFilter]);

  useEffect(() => {
    void loadServices();
  }, [loadServices]);

  const filteredServices = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return services;
    return services.filter(
      (svc) =>
        svc.name.toLowerCase().includes(query) ||
        (svc.description && svc.description.toLowerCase().includes(query))
    );
  }, [services, searchTerm]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() || environmentFilter || statusFilter || criticalityFilter
  );

  const clearFilters = () => {
    setSearchTerm('');
    setEnvironmentFilter('');
    setStatusFilter('');
    setCriticalityFilter('');
  };

  const openDetails = async (service: ServiceRecord) => {
    setSelectedService(service);
    setDetailLoading(true);
    try {
      const fresh = await fetchServiceById(service._id);
      setSelectedService(fresh);
    } catch {
      // Keep row snapshot if detail refresh fails transiently
    } finally {
      setDetailLoading(false);
    }
  };

  const openCreateModal = () => {
    setActionError(null);
    setEditingService(null);
    setFormMode('create');
  };

  const openEditModal = (service: ServiceRecord) => {
    setActionError(null);
    setEditingService(service);
    setFormMode('edit');
  };

  const handleFormSubmit = async (payload: ServiceInputPayload) => {
    if (formMode === 'create') {
      const created = await createService(payload);
      setFormMode(null);
      setFeedbackMessage(`Service "${created.name}" registered.`);
      await loadServices();
      return;
    }

    if (formMode === 'edit' && editingService) {
      const updated = await updateService(editingService._id, payload);
      setFormMode(null);
      setEditingService(null);
      if (selectedService?._id === updated._id) {
        setSelectedService(updated);
      }
      setFeedbackMessage(`Service "${updated.name}" updated.`);
      await loadServices();
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteService(deleteTarget._id);
      const deletedName = deleteTarget.name;
      if (selectedService?._id === deleteTarget._id) {
        setSelectedService(null);
      }
      setDeleteTarget(null);
      setFeedbackMessage(`Service "${deletedName}" deleted.`);
      await loadServices();
    } catch (err) {
      setDeleteTarget(null);
      setActionError(getApiErrorMessage(err, 'Failed to delete service'));
    } finally {
      setDeleting(false);
    }
  };

  const columns: Array<TableColumn<ServiceRecord>> = [
    {
      key: 'name',
      header: 'Name',
      render: (row) => (
        <button
          type="button"
          onClick={() => void openDetails(row)}
          className="max-w-[220px] truncate text-left font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)] hover:underline"
        >
          {row.name}
        </button>
      ),
    },
    {
      key: 'environment',
      header: 'Environment',
      render: (row) => <StatusBadge value={row.environment} showDot={false} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge value={row.status} />,
    },
    {
      key: 'criticality',
      header: 'Criticality',
      render: (row) => <StatusBadge value={row.criticality} />,
    },
    {
      key: 'description',
      header: 'Description',
      render: (row) => (
        <span
          title={row.description || undefined}
          className="block max-w-[260px] truncate text-[var(--text-secondary)]"
        >
          {row.description || '—'}
        </span>
      ),
    },
    {
      key: 'updatedAt',
      header: 'Updated',
      align: 'right',
      render: (row) => (
        <span className="font-mono-telemetry text-[12px] text-[var(--text-secondary)] whitespace-nowrap">
          {formatTimestamp(row.updatedAt || row.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Inspect ${row.name}`}
            onClick={() => void openDetails(row)}
            icon={<Eye size={14} strokeWidth={1.75} aria-hidden="true" />}
          >
            Details
          </Button>
          {canWrite ? (
            <Button
              size="sm"
              variant="secondary"
              aria-label={`Edit ${row.name}`}
              onClick={() => openEditModal(row)}
              icon={<Pencil size={13} strokeWidth={1.75} aria-hidden="true" />}
            >
              Edit
            </Button>
          ) : null}
          {canDelete ? (
            <Button
              size="sm"
              variant="danger"
              aria-label={`Delete ${row.name}`}
              onClick={() => {
                setActionError(null);
                setDeleteTarget(row);
              }}
              icon={<Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />}
            >
              Delete
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            id="services-heading"
            tabIndex={-1}
            className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
          >
            Service Registry
          </h1>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
            {canDelete
              ? 'Manage monitored services, operational status, and criticality (Admin: create, edit, delete).'
              : canWrite
                ? 'Manage monitored services and operational posture (Operator: create and edit).'
                : 'Inspect monitored services and operational status (Viewer: read-only access).'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            loading={loading}
            onClick={() => void loadServices()}
            icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </Button>
          {canWrite ? (
            <Button
              variant="primary"
              onClick={openCreateModal}
              icon={<Plus size={15} strokeWidth={1.75} aria-hidden="true" />}
            >
              Register Service
            </Button>
          ) : null}
        </div>
      </div>

      {/* Feedback banners */}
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
        <ErrorBanner title="Action failed" message={actionError} />
      ) : null}

      {/* Search & Filter Toolbar */}
      <search aria-label="Filter services">
        <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <Input
              id="services-search"
              name="search"
              aria-label="Search services by name or description"
              type="search"
              autoComplete="off"
              spellCheck={false}
              placeholder="Search services by name or description..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:items-center">
            <Select
              id="services-filter-environment"
              name="environment"
              aria-label="Filter by environment"
              value={environmentFilter}
              onChange={(e) =>
                setEnvironmentFilter(e.target.value as ServiceEnvironment | '')
              }
              className="lg:w-[150px]"
            >
              <option value="">All environments</option>
              <option value="development">Development</option>
              <option value="staging">Staging</option>
              <option value="production">Production</option>
            </Select>

            <Select
              id="services-filter-status"
              name="status"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ServiceStatus | '')}
              className="lg:w-[140px]"
            >
              <option value="">All statuses</option>
              <option value="healthy">Healthy</option>
              <option value="degraded">Degraded</option>
              <option value="down">Down</option>
              <option value="unknown">Unknown</option>
            </Select>

            <Select
              id="services-filter-criticality"
              name="criticality"
              aria-label="Filter by criticality"
              value={criticalityFilter}
              onChange={(e) =>
                setCriticalityFilter(e.target.value as ServiceCriticality | '')
              }
              className="lg:w-[145px]"
            >
              <option value="">All criticalities</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </Select>

            {hasActiveFilters ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Clear Filters
              </Button>
            ) : null}
          </div>
        </div>
      </search>

      {/* Operational Count */}
      <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
        <span className="font-mono-telemetry">
          Showing {filteredServices.length} of {services.length} services
        </span>
      </div>

      {/* Table */}
      <OperationalTable
        caption="Monitored services"
        columns={columns}
        rows={filteredServices}
        getRowKey={(row) => row._id}
        loading={loading}
        error={error}
        onRetry={() => void loadServices()}
        emptyTitle={
          hasActiveFilters ? 'No matching services' : 'No services registered'
        }
        emptyDescription={
          hasActiveFilters
            ? 'Adjust or clear your search and environment/status/criticality filters.'
            : canWrite
              ? 'Register your first monitored service to begin tracking health and incidents.'
              : 'No monitored services are currently registered in OpsPulse.'
        }
        emptyAction={
          hasActiveFilters ? (
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Clear Filters
            </Button>
          ) : canWrite ? (
            <Button
              variant="primary"
              size="sm"
              onClick={openCreateModal}
              icon={<Plus size={14} strokeWidth={1.75} aria-hidden="true" />}
            >
              Register Service
            </Button>
          ) : undefined
        }
        onRowInspect={(row) => void openDetails(row)}
      />

      {/* Create / Edit Modal */}
      <ServiceFormModal
        open={formMode !== null}
        mode={formMode ?? 'create'}
        initialService={editingService}
        onClose={() => {
          setFormMode(null);
          setEditingService(null);
        }}
        onSubmit={handleFormSubmit}
      />

      {/* Detail Drawer */}
      <DetailDrawer
        open={Boolean(selectedService)}
        title={selectedService?.name ?? 'Service Detail'}
        subtitle={selectedService ? `ID: ${selectedService._id}` : undefined}
        onClose={() => setSelectedService(null)}
        footer={
          selectedService && (canWrite || canDelete) ? (
            <div className="flex items-center justify-end gap-2">
              {canWrite ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openEditModal(selectedService)}
                  icon={<Pencil size={13} strokeWidth={1.75} aria-hidden="true" />}
                >
                  Edit Service
                </Button>
              ) : null}
              {canDelete ? (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setActionError(null);
                    setDeleteTarget(selectedService);
                  }}
                  icon={<Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />}
                >
                  Delete Service
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      >
        {selectedService ? (
          <div className="flex flex-col gap-4 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={selectedService.environment} showDot={false} />
              <StatusBadge value={selectedService.status} />
              <StatusBadge value={selectedService.criticality} />
              {detailLoading ? (
                <span className="text-[11px] text-[var(--text-muted)]">
                  Syncing...
                </span>
              ) : null}
            </div>

            <dl className="grid grid-cols-1 gap-3.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Description
                </dt>
                <dd className="mt-1 whitespace-pre-wrap text-[var(--text-secondary)]">
                  {selectedService.description || 'No description provided.'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                  Registered By
                </dt>
                <dd className="mt-1 text-[var(--text-primary)]">
                  {selectedService.createdBy ? (
                    <span>
                      {selectedService.createdBy.name}{' '}
                      <span className="font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
                        ({selectedService.createdBy.email} · {selectedService.createdBy.role})
                      </span>
                    </span>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                    Created At
                  </dt>
                  <dd className="mt-1 font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
                    {new Date(selectedService.createdAt).toLocaleString()}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
                    Last Updated
                  </dt>
                  <dd className="mt-1 font-mono-telemetry text-[12px] text-[var(--text-secondary)]">
                    {new Date(selectedService.updatedAt).toLocaleString()}
                  </dd>
                </div>
              </div>
            </dl>
          </div>
        ) : null}
      </DetailDrawer>

      {/* Delete Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Service"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.name}" (${deleteTarget.environment}) from the OpsPulse service registry? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Service"
        variant="danger"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
