import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Menu, Radio, X } from 'lucide-react';
import type { User } from '../../types/api';
import { StatusBadge } from '../ui/StatusBadge';

interface LandingNavbarProps {
  isAuthenticated: boolean;
  user: User | null;
}

const NAV_LINKS = [
  { label: 'Platform', href: '#platform' },
  { label: 'Workflow', href: '#workflow' },
  { label: 'Capabilities', href: '#capabilities' },
];

export function LandingNavbar({ isAuthenticated, user }: LandingNavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mobileTitleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (mobileOpen && !dialog.open) {
      dialog.showModal();
    } else if (!mobileOpen && dialog.open) {
      dialog.close();
    }
  }, [mobileOpen]);

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[rgba(11,14,20,0.92)] backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 text-[var(--text-primary)] no-underline"
        >
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border border-[rgba(59,130,246,0.45)] bg-[var(--accent-subtle)] text-[var(--accent-primary)]"
          >
            <Radio size={15} strokeWidth={2} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight">OpsPulse</span>
        </Link>

        <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-[var(--radius-md)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--transition-fast)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          {isAuthenticated && user ? (
            <>
              <span className="hidden sm:inline-flex">
                <StatusBadge value={user.role} showDot={false} />
              </span>
              <Link
                to="/dashboard"
                className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--accent-primary)] px-3 text-[13px] font-medium text-[var(--text-inverse)] transition-colors duration-[var(--transition-fast)] hover:bg-[var(--accent-hover)]"
              >
                <span>Open Dashboard</span>
                <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </>
          ) : (
            <Link
              to="/login"
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--accent-primary)] px-3.5 text-[13px] font-medium text-[var(--text-inverse)] transition-colors duration-[var(--transition-fast)] hover:bg-[var(--accent-hover)]"
            >
              <span>Sign In</span>
              <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          )}

          <button
            type="button"
            aria-label="Open site navigation"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] md:hidden"
          >
            <Menu size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby={mobileTitleId}
        onClose={() => {
          if (dialogRef.current) {
            dialogRef.current.returnValue = '';
          }
          setMobileOpen(false);
        }}
        onClick={(event) => {
          const dialog = dialogRef.current;
          if (!dialog) return;
          const rect = dialog.getBoundingClientRect();
          const outside =
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom;
          if (outside) {
            setMobileOpen(false);
          }
        }}
        className="ml-auto mr-0 my-0 h-dvh max-h-none w-[min(280px,84vw)] max-w-none border-l border-[var(--border-default)] bg-[var(--bg-surface)] p-0 text-[var(--text-primary)] shadow-[var(--shadow-overlay)]"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-14 items-center justify-between border-b border-[var(--border-subtle)] px-4">
            <h1 id={mobileTitleId} className="text-[14px] font-semibold">
              OpsPulse Menu
            </h1>
            <button
              type="button"
              autoFocus
              aria-label="Close site navigation"
              onClick={() => setMobileOpen(false)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Mobile" className="flex flex-1 flex-col gap-1 p-3">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-[var(--radius-md)] px-3 py-2.5 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="border-t border-[var(--border-subtle)] p-4">
            <Link
              to={isAuthenticated ? '/dashboard' : '/login'}
              onClick={() => setMobileOpen(false)}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--accent-primary)] px-3 text-[13px] font-medium text-[var(--text-inverse)] hover:bg-[var(--accent-hover)]"
            >
              <span>{isAuthenticated ? 'Open Dashboard' : 'Sign In'}</span>
              <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </dialog>
    </header>
  );
}
