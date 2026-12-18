---
name: opspulse-frontend-design
description: >-
  Project-specific frontend design system and UI engineering workflow for OpsPulse.
  Use before creating, reviewing, or modifying any React components, pages, styles,
  tables, charts, or layout code in client/ to enforce dark operational aesthetics,
  design tokens, accessibility, and domain alignment.
---

# OpsPulse Frontend Design & UI Engineering

Use this skill for all frontend planning, component authoring, styling, data visualization, and UX/accessibility reviews in OpsPulse.

## Visual Identity & Influences

- **Product**: OpsPulse — Intelligent DevOps Monitoring & Adaptive Self-Healing Platform.
- **Direction**: Enterprise operational software on a dark charcoal/slate canvas with a restrained electric-blue accent, crisp `1px` borders, tabular typography, and information-dense, scannable layouts.
- **Influences**:
  - **Grafana**: Dense telemetry readability, monospace identifiers/timestamps, semantic status discipline.
  - **Linear**: Clean typographic hierarchy, restrained surface layering, crisp keyboard-first interactions.
  - **Vercel**: Sharp operational borders (`4px`–`8px`), uncluttered headers, clear async feedback.
  - **Datadog**: Incident triage split views, severity/status badges, audit timelines, explicit approval flows.

## Mandatory Workflow

1. **Load tokens and rules before coding**:
   - Read [Design Tokens & Typography](./references/design-tokens.md) for exact CSS custom properties, color palette, typography scale, spacing, radii, and motion rules.
   - Read [Components, Tables & Charts](./references/components-tables-charts.md) for layout shell, RBAC UI rules, table density, chart data integrity, and OpsPulse domain patterns.
   - Read [Accessibility & Anti-Pattern Guardrails](./references/accessibility-and-guardrails.md) for WCAG 2.1 AA requirements, interaction states, and forbidden UI anti-patterns.
2. **Verify backend alignment**:
   - Every UI control, badge, filter, and action button must map directly to implemented `/api/v1/*` endpoints and RBAC rules (`admin`, `operator`, `viewer`). Never render dead or placeholder action buttons.
3. **Verify before completing any frontend task**:
   - Confirm zero hardcoded hex colors outside token definitions, zero emoji icons, zero non-functional buttons, full keyboard focus visibility, and valid empty/loading/error states for every view.
   - Confirm responsive behavior across desktop (`>= 1280px`), tablet (`768px–1279px`), and mobile (`< 768px`).
