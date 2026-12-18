import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, House, Radio } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { getApiErrorMessage } from '../lib/api';
import { Button } from '../components/ui/Button';
import { FormField, Input } from '../components/ui/FormControls';

interface LocationState {
  from?: { pathname?: string };
}

export function LoginPage() {
  const { isAuthenticated, loading: authLoading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Sign In | OpsPulse';
  }, []);

  if (!authLoading && isAuthenticated) {
    const target = (location.state as LocationState | null)?.from?.pathname || '/dashboard';
    return <Navigate to={target} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await login(email.trim(), password);
      const target = (location.state as LocationState | null)?.from?.pathname || '/dashboard';
      navigate(target, { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Invalid email or password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <div className="px-4 pt-4 sm:px-6 sm:pt-5">
        <Link
          to="/"
          aria-label="Back to home"
          className="inline-flex h-8 items-center gap-2 rounded-[var(--radius-md)] border border-transparent px-2.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--transition-fast)] hover:border-[var(--border-default)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <House size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to home</span>
        </Link>
      </div>

      <div className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-[400px] rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6">
        <div className="mb-6 flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-[rgba(59,130,246,0.4)] bg-[var(--accent-subtle)] text-[var(--accent-primary)]"
          >
            <Radio size={18} strokeWidth={1.75} />
          </span>
          <div>
            <h1 className="text-[18px] font-semibold tracking-tight text-[var(--text-primary)]">
              OpsPulse Console
            </h1>
            <p className="text-[12px] text-[var(--text-secondary)]">
              DevOps Monitoring &amp; Self-Healing Platform
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {error ? (
            <div
              role="alert"
              className="rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[13px] text-[var(--status-danger)]"
            >
              {error}
            </div>
          ) : null}

          <FormField label="Work email">
            {(controlProps) => (
              <Input
                {...controlProps}
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                placeholder="operator@opspulse.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            )}
          </FormField>

          <FormField label="Password">
            {(controlProps) => (
              <div className="relative">
                <Input
                  {...controlProps}
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-10"
                  required
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  {showPassword ? (
                    <EyeOff size={15} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Eye size={15} strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
          </FormField>

          <Button
            type="submit"
            variant="primary"
            loading={submitting}
            className="mt-1 h-9 w-full"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>

        <p className="mt-5 border-t border-[var(--border-subtle)] pt-4 text-[12px] text-[var(--text-muted)]">
          Authenticated session enforced by JWT and backend role policies (Admin,
          Operator, Viewer).
        </p>
        </div>
      </div>
    </main>
  );
}
