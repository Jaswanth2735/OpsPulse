import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { LandingPage } from './pages/LandingPage';
import { DashboardPage } from './pages/DashboardPage';
import { ServicesPage } from './pages/ServicesPage';
import { IncidentPage } from './pages/IncidentPage';
import { EscalationsPage } from './pages/EscalationsPage';
import { RemediationsPage } from './pages/RemediationsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';

function ShellRoute({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/dashboard"
            element={
              <ShellRoute>
                <DashboardPage />
              </ShellRoute>
            }
          />
          <Route
            path="/services"
            element={
              <ShellRoute>
                <ServicesPage />
              </ShellRoute>
            }
          />
          <Route
            path="/incidents"
            element={
              <ShellRoute>
                <IncidentPage />
              </ShellRoute>
            }
          />
          <Route
            path="/escalations"
            element={
              <ShellRoute>
                <EscalationsPage />
              </ShellRoute>
            }
          />
          <Route
            path="/remediations"
            element={
              <ShellRoute>
                <RemediationsPage />
              </ShellRoute>
            }
          />
          <Route
            path="/audit-logs"
            element={
              <ShellRoute>
                <AuditLogsPage />
              </ShellRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
