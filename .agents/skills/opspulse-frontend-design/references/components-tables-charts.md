# OpsPulse Component, Table & Chart Conventions

## 1. Application Shell & Layout Architecture

- **Navigation Rail**: Fixed left sidebar (`224px` expanded, `56px` collapsed) on `--bg-surface` with `1px solid var(--border-subtle)` right border.
  - Sections aligned to backend domains: Overview, Services, Incidents, Escalations, Remediations & Approvals.
- **Top Operational Bar (`52px`)**: Displays page breadcrumb, active API health status indicator (`GET /api/v1/health`), and authenticated user identity + role badge (`admin`, `operator`, `viewer`) + Sign Out action.
- **Main Content Area**: Max container width `1440px`, `24px` padding, consistent vertical rhythm (`16px`–`24px` gaps).
- **Detail Inspection**: Prefer a right-hand slide-over drawer (`480px`–`560px` wide) or master-detail split view for inspecting Incident details, Diagnosis evaluations, Verification results, and Audit history without losing list/filter context.

## 2. Component Conventions

- **Icons**: Use a single crisp stroke icon library (`lucide-react`), `16px` (`strokeWidth={1.75}`) inside buttons/tables and `18px` in navigation. Never use emoji characters as UI icons.
- **Buttons**:
  - **Primary** (`--accent-primary`): Max one primary CTA per toolbar/modal (e.g., `Simulate Failure`, `Run Diagnosis`, `Approve & Execute`).
  - **Secondary** (`--bg-elevated` + `--border-default`): Filters, refresh, cancel, inspect.
  - **Danger** (`--status-danger` tint/border): Destructive or rejection actions (`Delete Service`, `Reject Remediation`), always gated by confirmation or required reason input.
- **RBAC Enforcement in UI**:
  - Mirror backend RBAC without replacing backend security:
    - `viewer`: Hide or explicitly disable mutation triggers (`Create Service`, `Delete`, `Simulate Failure`, `Diagnose`, `Approve`, `Reject`, `Update Escalation`) with clear read-only cues.
    - `operator`: Enable service create/update, incident simulation, diagnosis, safe execution, approval/rejection, and escalation updates; hide/disable `Delete Service` (`admin` only).
    - **Self-Approval Guard**: When `remediation.triggeredBy._id === currentUser.id`, disable `Approve` and `Reject` buttons and show an inline explanation (`"Original requester cannot approve or reject their own execution"`), matching the backend `403` rule.
- **Status & Severity Badges**:
  - Compact `22px` height, `4px` radius, `12px` medium text, `1px` semantic border + subtle tinted background.
  - Display exact backend enum values formatted cleanly (`pending_approval` → `Pending Approval`).

## 3. Operational Table Conventions

- **Density**: `36px` sticky header row (`12px` uppercase or semibold `--text-secondary`, `letter-spacing: 0.03em`), `42px`–`44px` body rows.
- **Cell Alignment**: Left-align text/names/titles; right-align numeric metrics (`count`, `confidenceScore`, `evidenceCount`) with `tabular-nums`; display IDs and timestamps in `--font-mono`.
- **Truncation**: Truncate long descriptions in table cells (`text-overflow: ellipsis`) and show full text inside the detail drawer.
- **Toolbar**: Place search/enum filters (`status`, `severity`, `environment`, `riskLevel`, `service`) in a single `40px` filter bar directly above the table.
- **States**: Every table must explicitly implement:
  - **Loading**: Fixed-height skeleton rows (avoid layout jump).
  - **Empty**: Concise message explaining why no rows match (with a `Clear Filters` button if filters are active).
  - **Error**: Inline alert banner with `Retry` button—never fail silently.

## 4. Data Visualization & Telemetry Conventions

- **Data Integrity Rule**: Only render charts derived directly from real backend API payloads (e.g., Incident distribution by severity/status, Service health breakdown, Remediation rule `confidenceScore` vs `confidenceThreshold` and `evidenceCount` vs `minEvidenceCount`). Never invent mock time-series lines or decorative sparklines.
- **Chart Restraint**:
  - Clean `1px` gridlines (`--border-subtle`), no gradient area fills that obscure gridlines, no 3D effects or glowing strokes.
  - Show explicit axis labels, units, and exact tooltip values in `--font-mono` (`tabular-nums`).
  - Use semantic tokens for status series; never rely on color alone (include legend labels and values).
- **Confidence & Evidence Visualization**:
  - For diagnosis evaluations and remediation records, display `confidenceScore` as a percentage alongside `evidenceCount` (`e.g. 80.0% · 5 runs`) and a clear threshold marker (`min 75% · ≥3 runs`) rather than opaque scores.
