import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import type { UserRole } from '../../types/api';
import { Button } from '../ui/Button';
import { ErrorBanner, LoadingState } from '../ui/StateFeedback';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, loading, sessionError, retrySession, logout } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6">
        <div className="w-full max-w-md">
          <LoadingState rows={3} label="Verifying operator session..." />
        </div>
      </div>
    );
  }

  if (!user && sessionError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6">
        <div className="flex w-full max-w-md flex-col gap-3">
          <ErrorBanner
            title="Session verification unavailable"
            message={sessionError}
            onRetry={retrySession}
          />
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={logout}>
              Return to Sign In
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6">
        <div className="w-full max-w-md rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6">
          <h1 className="text-[16px] font-semibold text-[var(--text-primary)]">
            Access Restricted
          </h1>
          <p className="mt-2 text-[13px] text-[var(--text-secondary)]">
            Your current role (<span className="font-mono-telemetry">{user.role}</span>) does
            not have permission to access this view.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
