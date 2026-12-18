# OpsPulse Frontend Design System

This document indexes the project-level frontend design system and UI engineering workflow for **OpsPulse — Intelligent DevOps Monitoring & Adaptive Self-Healing Platform**.

## Canonical Workspace Skill

The complete, Antigravity-discoverable design workflow lives in the workspace skill:

- [SKILL.md](../.agents/skills/opspulse-frontend-design/SKILL.md) — Workflow, visual identity, influences (Grafana, Linear, Vercel, Datadog), and verification checklist.
- [design-tokens.md](../.agents/skills/opspulse-frontend-design/references/design-tokens.md) — Color palette (dark charcoal/slate surfaces, restrained electric-blue accent, semantic status tokens), typography scale (`Inter` + `JetBrains Mono` with `tabular-nums`), `4px` spacing system, radii, and motion tokens.
- [components-tables-charts.md](../.agents/skills/opspulse-frontend-design/references/components-tables-charts.md) — App shell, RBAC-aware UI rules (including two-person approval guard), operational table density, and real-data chart conventions.
- [accessibility-and-guardrails.md](../.agents/skills/opspulse-frontend-design/references/accessibility-and-guardrails.md) — Required interaction states, WCAG 2.1 AA standards, responsive breakpoints, and explicit rules against generic AI-generated UI.

## How This Applies During Frontend Implementation

1. Activate `opspulse-frontend-design` before scaffolding `client/` or building any page/component.
2. Implement CSS design tokens first so every component consumes CSS variables rather than hardcoded hex values.
3. Map every interactive control strictly to implemented backend `/api/v1/*` capabilities (`auth`, `services`, `incidents`, `remediations`, `escalations`).
4. Audit every screen against the accessibility and anti-pattern checklist before marking a feature complete.
