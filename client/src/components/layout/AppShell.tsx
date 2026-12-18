import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Radio,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { api } from '../../lib/api';
import type { HealthResponse } from '../../types/api';
import { Button } from '../ui/Button';
import { StatusBadge } from '../ui/StatusBadge';
import { NAV_ITEMS, ROLE_CAPABILITIES } from './navigation';

const SIDEBAR_STORAGE_KEY = 'opspulse_sidebar_collapsed';

function readInitialCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [apiHealth, setApiHealth] = useState<'checking' | 'healthy' | 'unreachable'>('checking');
  const mobileDialogRef = useRef<HTMLDialogElement>(null);
  const navHeadingId = useId();

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    const dialog = mobileDialogRef.current;
    if (!dialog) return;
    if (mobileMenuOpen && !dialog.open) {
      dialog.showModal();
    } else if (!mobileMenuOpen && dialog.open) {
      dialog.close();
    }
  }, [mobileMenuOpen]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    const checkHealth = () => {
      api
        .get<HealthResponse>('/health')
        .then((res) => {
          if (active) {
            setApiHealth(res.data.status === 'OK' ? 'healthy' : 'unreachable');
          }
        })
        .catch(() => {
          if (active) {
            setApiHealth('unreachable');
          }
        });
    };

    checkHealth();
    const timer = window.setInterval(checkHealth, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const visibleItems = user
    ? NAV_ITEMS.filter((item) => item.roles.includes(user.role))
    : [];

  const activeItem = visibleItems.find((item) =>
    location.pathname.startsWith(item.path)
  );

  useEffect(() => {
    const label = activeItem?.label ?? 'Workspace';
    document.title = `${label} | OpsPulse`;
  }, [activeItem]);

  const renderNavLinks = (isCollapsed: boolean) => (
    <ul className="flex flex-col gap-1 px-2">
      {visibleItems.map((item) => {
        const Icon = item.icon;
        const hint = user ? item.scopeHint[user.role] : '';
        return (
          <li key={item.id}>
            <NavLink
              to={item.path}
              title={isCollapsed ? `${item.label} (${hint})` : undefined}
              className={({ isActive }) =>
                [
                  'group flex items-center gap-2.5 rounded-[var(--radius-md)] border px-2.5 py-2 text-[13px] font-medium transition-colors duration-[var(--transition-fast)]',
                  isActive
                    ? 'border-[rgba(59,130,246,0.35)] bg-[var(--accent-subtle)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]',
                  isCollapsed ? 'justify-center px-0' : '',
                ].join(' ')
              }
            >
              <Icon
                size={18}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0"
              />
              {!isCollapsed ? (
                <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                  <span className="truncate">{item.label}</span>
                  <span className="text-[11px] font-normal text-[var(--text-muted)]">
                    {hint}
                  </span>
                </span>
              ) : null}
            </NavLink>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Workspace sidebar"
        style={{
          width: collapsed
            ? 'var(--sidebar-collapsed-width)'
            : 'var(--sidebar-width)',
        }}
        className="hidden lg:flex shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-[width] duration-[var(--transition-panel)]"
      >
        <div className="flex h-[var(--topbar-height)] items-center justify-between border-b border-[var(--border-subtle)] px-3">
          {!collapsed ? (
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] border border-[rgba(59,130,246,0.4)] bg-[var(--accent-subtle)] text-[var(--accent-primary)]"
              >
                <Radio size={14} strokeWidth={2} />
              </span>
              <span className="text-[14px] font-semibold tracking-tight text-[var(--text-primary)]">
                OpsPulse
              </span>
            </div>
          ) : (
            <span
              aria-hidden="true"
              className="mx-auto flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] border border-[rgba(59,130,246,0.4)] bg-[var(--accent-subtle)] text-[var(--accent-primary)]"
            >
              <Radio size={14} strokeWidth={2} />
            </span>
          )}
        </div>

        <nav aria-label="Primary" className="flex-1 overflow-y-auto py-3">
          {renderNavLinks(collapsed)}
        </nav>

        {!collapsed && user ? (
          <div className="border-t border-[var(--border-subtle)] px-3 py-3">
            <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Access Scope
            </p>
            <p className="mt-1 text-[12px] leading-snug text-[var(--text-secondary)]">
              {ROLE_CAPABILITIES[user.role]}
            </p>
          </div>
        ) : null}

        <div className="border-t border-[var(--border-subtle)] p-2">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-8 w-full items-center justify-center gap-2 rounded-[var(--radius-md)] border border-transparent text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            {collapsed ? (
              <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <>
                <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Collapse rail</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Navigation Drawer */}
      <dialog
        ref={mobileDialogRef}
        aria-labelledby={navHeadingId}
        onClose={() => {
          if (mobileDialogRef.current) {
            mobileDialogRef.current.returnValue = '';
          }
          setMobileMenuOpen(false);
        }}
        onClick={(event) => {
          const dialog = mobileDialogRef.current;
          if (!dialog) return;
          const rect = dialog.getBoundingClientRect();
          const outside =
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom;
          if (outside) {
            setMobileMenuOpen(false);
          }
        }}
        className="ml-0 mr-auto my-0 h-dvh max-h-none w-[min(280px,84vw)] max-w-none border-r border-[var(--border-default)] bg-[var(--bg-surface)] p-0 text-[var(--text-primary)] shadow-[var(--shadow-overlay)]"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-[var(--topbar-height)] items-center justify-between border-b border-[var(--border-subtle)] px-4">
            <h1 id={navHeadingId} className="text-[14px] font-semibold text-[var(--text-primary)]">
              OpsPulse Navigation
            </h1>
            <button
              type="button"
              autoFocus
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <nav aria-label="Mobile" className="flex-1 overflow-y-auto py-3">
            {renderNavLinks(false)}
          </nav>
          {user ? (
            <div className="border-t border-[var(--border-subtle)] px-4 py-3 text-[12px] text-[var(--text-secondary)]">
              {ROLE_CAPABILITIES[user.role]}
            </div>
          ) : null}
        </div>
      </dialog>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[var(--topbar-height)] shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:hidden"
            >
              <Menu size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>

            <div className="flex min-w-0 items-center gap-2 text-[13px]">
              <span className="hidden sm:inline text-[var(--text-muted)]">
                OpsPulse
              </span>
              <span className="hidden sm:inline text-[var(--border-strong)]">/</span>
              <span className="truncate font-medium text-[var(--text-primary)]">
                {activeItem?.label ?? 'Workspace'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[12px]">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor:
                    apiHealth === 'healthy'
                      ? 'var(--status-success)'
                      : apiHealth === 'unreachable'
                        ? 'var(--status-danger)'
                        : 'var(--status-warning)',
                }}
              />
              <span className="font-mono-telemetry text-[var(--text-secondary)]">
                {apiHealth === 'healthy'
                  ? 'API Healthy'
                  : apiHealth === 'unreachable'
                    ? 'API Unreachable'
                    : 'Checking API'}
              </span>
            </div>

            {user ? (
              <div className="flex items-center gap-2.5 border-l border-[var(--border-subtle)] pl-3">
                <div className="hidden md:flex flex-col items-end leading-tight">
                  <span className="text-[12px] font-medium text-[var(--text-primary)]">
                    {user.name}
                  </span>
                  <span className="font-mono-telemetry text-[11px] text-[var(--text-muted)]">
                    {user.email}
                  </span>
                </div>
                <StatusBadge value={user.role} showDot={false} />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={logout}
                  aria-label="Sign out"
                  icon={<LogOut size={14} strokeWidth={1.75} aria-hidden="true" />}
                >
                  <span className="hidden sm:inline">Sign Out</span>
                </Button>
              </div>
            ) : null}
          </div>
        </header>

        <main id="main-content" className="flex-1 overflow-x-hidden">
          <div className="mx-auto w-full max-w-[1440px] p-4 sm:p-6">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
