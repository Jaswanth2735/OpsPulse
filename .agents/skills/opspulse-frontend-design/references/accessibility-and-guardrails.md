# Accessibility, Interaction States & Anti-Pattern Guardrails

## 1. Interaction States (Required for Every Interactive Element)

Every button, link, table row trigger, input, select, modal, and drawer must define:
1. **Default**: Clear affordance and `1px` border contrast against its parent surface.
2. **Hover**: Subtle surface step (`--bg-muted` or `--accent-hover`) within `120ms`.
3. **Focus-Visible**: `2px solid var(--focus-ring)` with `2px` offset. Never strip `outline` without replacing it.
4. **Active / Selected**: Distinct `--accent-subtle` background or left `2px` accent bar.
5. **Disabled**: Reduced opacity (`0.45`), `cursor: not-allowed`, and non-interactive (`aria-disabled` / `disabled`), paired with reason text when gated by RBAC or self-approval rules.
6. **Loading / Submitting**: Disable repeat clicks during API requests and display inline label feedback (e.g., `Diagnosing...`, `Approving...`).
7. **Error / Validation**: Inline field-level error messages mapped from Zod `details` (`400`) or server `error` message (`403`/`404`/`409`), never swallowed in console logs.

## 2. Accessibility Standards (WCAG 2.1 AA)

- **Contrast**: Maintain `>= 4.5:1` contrast for all body/table text and `>= 3:1` for UI borders, icons, and large headings.
- **Semantic HTML**:
  - Use `<nav>`, `<main>`, `<header>`, `<table>` (`<thead>`, `<th scope="col">`, `<tbody>`), `<button type="button|submit">`, and `<a href>`. Never attach click handlers to `<div>` or `<span>` for primary actions.
- **Keyboard & Focus Management**:
  - All workflows (login, filtering, opening drawers, simulating failures, diagnosing, approving/rejecting, assigning escalations) must be 100% operable via keyboard alone.
  - Modals and slide-over drawers must trap or move focus on open, close on `Escape`, and return focus to the triggering control on close.
- **ARIA & Screen Readers**:
  - Provide `aria-label` on all icon-only buttons (collapse sidebar, close drawer, copy ID).
  - Use `role="status"` / `aria-live="polite"` for async mutation banners (e.g., remediation executed, incident escalated) and `role="alert"` for error banners.
  - Never communicate status solely by color—always include text or icon + text.

## 3. Responsive Behavior

| Breakpoint | Layout Rules |
| :--- | :--- |
| **Desktop (`>= 1280px`)** | Persistent `224px` left rail (collapsible to `56px`), multi-column summary strip (`max 4` KPI cards), full tables, `520px` right slide-over detail drawer. |
| **Tablet (`768px–1279px`)** | Default collapsed `56px` rail (expandable overlay), `2`-column summary grid, horizontal scroll wrapper on wide tables, full-height overlay detail drawer. |
| **Mobile (`< 768px`)** | Top bar with slide-out navigation menu, single-column summary cards, horizontal-scroll tables keeping primary identifier + status columns visible first, full-width bottom/full-screen detail sheets. |

## 4. Forbidden Anti-Patterns (Anti-AI-Slop Rules)

Reject any PR or generated UI containing:
1. **Generic SaaS templates**: Hero marketing gradients, floating glassmorphism cards, or excessive whitespace that hides operational data.
2. **Excessive gradients & glowing borders**: No neon outer glows (`box-shadow: 0 0 15px ...`), animated rainbow borders, or purple/cyan gradient backdrops.
3. **Over-rounded cards**: No `16px`–`24px` pill/bubble cards everywhere; cap containers at `4px`–`8px` radius.
4. **Meaningless decorative charts**: No fake random data, unlabelled sparklines, or vanity gauges not backed by `/api/v1/*`.
5. **Emoji as UI icons**: Never use `🔥`, `🚨`, `✅`, `⚠️`, `🤖`, etc. in place of crisp SVG icons + semantic badges.
6. **Non-functional controls**: Never render buttons, tabs, or menu items without working backend actions or real routes.
7. **Inconsistent spacing & typography**: Never mix arbitrary pixel margins/font sizes outside the design token scale.
