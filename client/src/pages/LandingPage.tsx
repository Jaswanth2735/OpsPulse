import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Cpu,
  GitBranch,
  Radar,
  Server,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { api } from '../lib/api';
import type { HealthResponse } from '../types/api';
import { LandingNavbar } from '../components/landing/LandingNavbar';
import {
  OperationalPreview,
  type LiveWorkspaceSummary,
} from '../components/landing/OperationalPreview';
import { StatusBadge } from '../components/ui/StatusBadge';

interface WorkflowStage {
  step: string;
  key: 'detect' | 'diagnose' | 'remediate' | 'verify' | 'escalate';
  title: string;
  summary: string;
  badgeValue: string;
  contractLine: string;
  icon: LucideIcon;
}

const WORKFLOW_STAGES: WorkflowStage[] = [
  {
    step: '01',
    key: 'detect',
    title: 'Detect',
    summary:
      'Ingests monitoring failures or controlled simulations against registered services and opens tracked incident records.',
    badgeValue: 'open',
    contractLine: 'POST /api/v1/incidents/simulate → Incident(open) + Service(degraded|down)',
    icon: Radar,
  },
  {
    step: '02',
    key: 'diagnose',
    title: 'Diagnose',
    summary:
      'Matches open incidents deterministically against enabled rules and scores historical execution confidence and evidence.',
    badgeValue: 'investigating',
    contractLine: 'POST /api/v1/incidents/:id/diagnose → confidence & evidence gate',
    icon: Cpu,
  },
  {
    step: '03',
    key: 'remediate',
    title: 'Remediate',
    summary:
      'Executes safe, threshold-verified actions automatically through a controlled adapter while holding risky actions for approval.',
    badgeValue: 'pending_approval',
    contractLine: 'riskLevel: safe → auto-execute | risky → two-person approval required',
    icon: ShieldCheck,
  },
  {
    step: '04',
    key: 'verify',
    title: 'Verify',
    summary:
      'Re-reads target service health after execution to confirm healthy recovery before closing the incident lifecycle.',
    badgeValue: 'succeeded',
    contractLine: 'verifyServiceHealth() → Service(healthy) + Incident(resolved)',
    icon: CheckCircle2,
  },
  {
    step: '05',
    key: 'escalate',
    title: 'Escalate',
    summary:
      'Escalates unknown, low-confidence, rejected, or failed recoveries for human assignment, triage notes, and audit tracking.',
    badgeValue: 'escalated',
    contractLine: 'PATCH /api/v1/incidents/:id/escalation → assignedTo + ActivityLog',
    icon: ShieldAlert,
  },
];

interface CapabilityItem {
  title: string;
  description: string;
  meta: string;
  icon: LucideIcon;
}

const CAPABILITIES: CapabilityItem[] = [
  {
    title: 'Service Monitoring',
    description:
      'Centralize monitored services across development, staging, and production with explicit health status and criticality tiers.',
    meta: 'Registry & RBAC',
    icon: Server,
  },
  {
    title: 'Deterministic Incident Diagnosis',
    description:
      'Evaluate open incidents using explicit severity, source, environment, and keyword rules backed by historical execution evidence.',
    meta: 'Rule Engine',
    icon: Activity,
  },
  {
    title: 'Controlled Self-Healing',
    description:
      'Run approved recovery adapters without unrestricted shell access, verifying post-execution service health before resolving incidents.',
    meta: 'Safe Execution',
    icon: GitBranch,
  },
  {
    title: 'Human Approval for Risky Actions',
    description:
      'Enforce policy gates on high-impact actions regardless of confidence score, with two-person separation preventing self-approval.',
    meta: 'Approval Gate',
    icon: UserCheck,
  },
  {
    title: 'Incident Escalation',
    description:
      'Route unrecognized, low-evidence, or failed incidents into a dedicated escalation queue with operator assignment and notes.',
    meta: 'Human Triage',
    icon: ShieldAlert,
  },
  {
    title: 'Auditable Activity History',
    description:
      'Record approvals, rejections, executions, escalations, and assignments in a persistent, secret-redacted ActivityLog.',
    meta: 'Audit Trail',
    icon: ClipboardList,
  },
];

export function LandingPage() {
  const { isAuthenticated, user } = useAuth();
  const [selectedStageKey, setSelectedStageKey] = useState<WorkflowStage['key']>('diagnose');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthState, setHealthState] = useState<'checking' | 'healthy' | 'offline'>('checking');
  const [liveSummary, setLiveSummary] = useState<LiveWorkspaceSummary | null>(null);

  useEffect(() => {
    document.title = 'OpsPulse — DevOps Monitoring & Self-Healing Platform';
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get<HealthResponse>('/health')
      .then((res) => {
        if (active) {
          setHealth(res.data);
          setHealthState(res.data.status === 'OK' ? 'healthy' : 'offline');
        }
      })
      .catch(() => {
        if (active) {
          setHealthState('offline');
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setLiveSummary(null);
      return;
    }

    let active = true;
    Promise.all([
      api.get<{ services: Array<{ status: string }> }>('/services'),
      api.get<{ count: number }>('/incidents'),
      api.get<{ count: number }>('/remediations'),
    ])
      .then(([servicesRes, incidentsRes, remediationsRes]) => {
        if (!active) return;
        const services = servicesRes.data.services;
        setLiveSummary({
          servicesCount: services.length,
          healthyServices: services.filter((s) => s.status === 'healthy').length,
          incidentsCount: incidentsRes.data.count,
          remediationsCount: remediationsRes.data.count,
        });
      })
      .catch(() => {
        // Leave summary null if rate-limited or transient failure
      });

    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const activeStage =
    WORKFLOW_STAGES.find((stage) => stage.key === selectedStageKey) ?? WORKFLOW_STAGES[0]!;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <LandingNavbar isAuthenticated={isAuthenticated} user={user} />

      <main id="main-content">
        {/* Hero Section */}
        <section className="bg-ops-grid border-b border-[var(--border-subtle)]">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-8 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono-telemetry text-[11px] uppercase tracking-[0.05em] text-[var(--text-secondary)]">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]"
                />
                <span>Operational Resilience &amp; Controlled Self-Healing</span>
              </div>

              <h1 className="mt-4 text-[30px] font-semibold leading-[1.15] tracking-[-0.02em] text-[var(--text-primary)] sm:text-[38px]">
                Deterministic incident diagnosis and policy-gated recovery.
              </h1>

              <p className="mt-4 max-w-[54ch] text-[15px] leading-relaxed text-[var(--text-secondary)]">
                OpsPulse monitors infrastructure services, diagnoses open incidents using
                deterministic rules and historical execution evidence, executes safe
                recoveries with post-action verification, and routes risky or unknown
                failures to human operators.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="#platform"
                  className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] bg-[var(--accent-primary)] px-4 text-[13px] font-medium text-[var(--text-inverse)] transition-colors duration-[var(--transition-fast)] hover:bg-[var(--accent-hover)]"
                >
                  <span>Explore Platform</span>
                  <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
                </a>

                <Link
                  to={isAuthenticated ? '/dashboard' : '/login'}
                  className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-[var(--transition-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-muted)]"
                >
                  <span>{isAuthenticated ? 'Open Dashboard' : 'Sign In'}</span>
                </Link>
              </div>

              <div className="mt-8 grid grid-cols-3 gap-3 border-t border-[var(--border-subtle)] pt-5">
                <div>
                  <p className="font-mono-telemetry text-[12px] font-medium text-[var(--text-primary)]">
                    RBAC Enforced
                  </p>
                  <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                    Admin · Operator · Viewer
                  </p>
                </div>
                <div>
                  <p className="font-mono-telemetry text-[12px] font-medium text-[var(--text-primary)]">
                    Two-Person Gate
                  </p>
                  <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                    No self-approval on risky runs
                  </p>
                </div>
                <div>
                  <p className="font-mono-telemetry text-[12px] font-medium text-[var(--text-primary)]">
                    Verified Health
                  </p>
                  <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                    Post-remediation checks
                  </p>
                </div>
              </div>
            </div>

            {/* Interactive Command-Center Console Frame */}
            <div className="lg:col-span-6">
              <div className="rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)]">
                <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-telemetry text-[12px] font-medium text-[var(--text-primary)]">
                      self-healing-pipeline
                    </span>
                    <span className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono-telemetry text-[10px] text-[var(--text-muted)]">
                      INTERACTIVE SPEC
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-1.5 font-mono-telemetry text-[11px] text-[var(--text-secondary)]">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor:
                          healthState === 'healthy'
                            ? 'var(--status-success)'
                            : healthState === 'offline'
                              ? 'var(--status-danger)'
                              : 'var(--status-warning)',
                      }}
                    />
                    <span>
                      {healthState === 'healthy'
                        ? 'Backend Reachable'
                        : healthState === 'offline'
                          ? 'Backend Offline'
                          : 'Checking API'}
                    </span>
                  </div>
                </div>

                {/* Stage Selector Tabs */}
                <div
                  role="tablist"
                  aria-label="Inspect pipeline stage"
                  className="grid grid-cols-5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                >
                  {WORKFLOW_STAGES.map((stage) => {
                    const selected = stage.key === activeStage.key;
                    return (
                      <button
                        key={stage.key}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setSelectedStageKey(stage.key)}
                        className={[
                          'flex flex-col items-center gap-0.5 border-b-2 px-2 py-2.5 text-center transition-colors duration-[var(--transition-fast)]',
                          selected
                            ? 'border-[var(--accent-primary)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                            : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-secondary)]',
                        ].join(' ')}
                      >
                        <span className="font-mono-telemetry text-[10px]">{stage.step}</span>
                        <span className="text-[12px] font-medium">{stage.title}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Active Stage Detail */}
                <div role="tabpanel" className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <activeStage.icon
                        size={16}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="text-[var(--accent-primary)]"
                      />
                      <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Stage {activeStage.step}: {activeStage.title}
                      </h2>
                    </div>
                    <StatusBadge value={activeStage.badgeValue} />
                  </div>

                  <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                    {activeStage.summary}
                  </p>

                  <div className="mt-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-telemetry text-[11px] text-[var(--text-secondary)]">
                    {activeStage.contractLine}
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--border-subtle)] pt-3 text-[12px]">
                    <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Confidence Gate
                      </span>
                      <p className="mt-0.5 font-mono-telemetry text-[12px] text-[var(--text-primary)]">
                        succeeded / (succeeded + failed)
                      </p>
                    </div>
                    <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Policy Separation
                      </span>
                      <p className="mt-0.5 font-mono-telemetry text-[12px] text-[var(--text-primary)]">
                        Confidence never overrides risk
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Operational Preview Section */}
        <section
          id="platform"
          aria-labelledby="platform-heading"
          className="border-b border-[var(--border-subtle)] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-mono-telemetry text-[11px] uppercase tracking-[0.05em] text-[var(--accent-primary)]">
                  Command Plane Architecture
                </p>
                <h2
                  id="platform-heading"
                  className="mt-1 text-[22px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
                >
                  Unified service health, diagnosis, and governance
                </h2>
              </div>
              <p className="max-w-[46ch] text-[13px] text-[var(--text-secondary)]">
                Built around transparent operational state transitions—from initial service
                degradation through controlled recovery and audit logging.
              </p>
            </div>

            <OperationalPreview
              health={health}
              healthState={healthState}
              liveSummary={liveSummary}
            />
          </div>
        </section>

        {/* How It Works Section */}
        <section
          id="workflow"
          aria-labelledby="workflow-heading"
          className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
            <div className="mb-8">
              <p className="font-mono-telemetry text-[11px] uppercase tracking-[0.05em] text-[var(--accent-primary)]">
                Operational Lifecycle
              </p>
              <h2
                id="workflow-heading"
                className="mt-1 text-[22px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
              >
                Detect → Diagnose → Remediate → Verify → Escalate
              </h2>
            </div>

            <ol className="grid grid-cols-1 gap-3 md:grid-cols-5">
              {WORKFLOW_STAGES.map((stage) => {
                const Icon = stage.icon;
                return (
                  <li
                    key={stage.key}
                    className="flex flex-col justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-telemetry text-[12px] font-medium text-[var(--accent-primary)]">
                          {stage.step}
                        </span>
                        <Icon
                          size={16}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          className="text-[var(--text-secondary)]"
                        />
                      </div>
                      <h3 className="mt-3 text-[15px] font-semibold text-[var(--text-primary)]">
                        {stage.title}
                      </h3>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                        {stage.summary}
                      </p>
                    </div>
                    <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
                      <StatusBadge value={stage.badgeValue} />
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Core Capabilities Section */}
        <section
          id="capabilities"
          aria-labelledby="capabilities-heading"
          className="border-b border-[var(--border-subtle)] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-mono-telemetry text-[11px] uppercase tracking-[0.05em] text-[var(--accent-primary)]">
                  Platform Capabilities
                </p>
                <h2
                  id="capabilities-heading"
                  className="mt-1 text-[22px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
                >
                  Engineered for accountable production operations
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <article
                    key={cap.title}
                    className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--accent-primary)]">
                        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <span className="font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                        {cap.meta}
                      </span>
                    </div>
                    <h3 className="mt-4 text-[15px] font-semibold text-[var(--text-primary)]">
                      {cap.title}
                    </h3>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                      {cap.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section aria-labelledby="cta-heading" className="py-14">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
            <div className="flex flex-col items-start justify-between gap-6 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 sm:flex-row sm:items-center sm:p-8">
              <div>
                <h2
                  id="cta-heading"
                  className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
                >
                  Enter the OpsPulse operational workspace
                </h2>
                <p className="mt-1.5 max-w-[56ch] text-[13px] text-[var(--text-secondary)]">
                  Authenticate with your assigned Admin, Operator, or Viewer role to manage
                  services, simulate incidents, and govern automated recovery.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <Link
                  to={isAuthenticated ? '/dashboard' : '/login'}
                  className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] bg-[var(--accent-primary)] px-4 text-[13px] font-medium text-[var(--text-inverse)] transition-colors duration-[var(--transition-fast)] hover:bg-[var(--accent-hover)]"
                >
                  <span>{isAuthenticated ? 'Go to Dashboard' : 'Sign In to Console'}</span>
                  <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-6">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-4 px-4 text-[12px] text-[var(--text-muted)] sm:flex-row sm:items-center sm:px-6">
          <div>
            <span className="font-semibold text-[var(--text-primary)]">OpsPulse</span>
            <span className="mx-2 text-[var(--border-strong)]">·</span>
            <span>Intelligent DevOps Monitoring &amp; Adaptive Self-Healing Platform</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a href="#platform" className="hover:text-[var(--text-primary)]">
              Platform
            </a>
            <a href="#workflow" className="hover:text-[var(--text-primary)]">
              Workflow
            </a>
            <a href="#capabilities" className="hover:text-[var(--text-primary)]">
              Capabilities
            </a>
            <Link
              to={isAuthenticated ? '/dashboard' : '/login'}
              className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {isAuthenticated ? 'Dashboard' : 'Sign In'}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
