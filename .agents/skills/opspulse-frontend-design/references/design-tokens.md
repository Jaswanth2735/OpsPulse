# OpsPulse Design Tokens, Color Palette, Typography & Spacing

Define all tokens in a central CSS variables file (e.g., `client/src/styles/tokens.css`) and reference tokens exclusively in components and stylesheets.

## 1. Color Palette

### Surface & Border Hierarchy
Use subtle luminance steps and `1px` borders instead of drop shadows or glowing frames.

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#0B0E14` | Root viewport and app shell canvas |
| `--bg-surface` | `#11161F` | Primary panels, sidebars, data tables |
| `--bg-elevated` | `#171D29` | Drawers, modals, popovers, sticky table headers |
| `--bg-muted` | `#1C2331` | Row hover state, form input fill, subtle wells |
| `--border-subtle` | `#1F2735` | Table row dividers, internal panel separators |
| `--border-default` | `#2A3446` | Panel frames, inputs, secondary button borders |
| `--border-strong` | `#3B4861` | Active borders, hovered controls |

### Text Hierarchy
All foreground/background pairs must satisfy WCAG 2.1 AA (`>= 4.5:1` for normal text).

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--text-primary` | `#E6EDF6` | Primary headings, table values, active nav items |
| `--text-secondary` | `#9AA8BE` | Table column headers, secondary labels, timestamps |
| `--text-muted` | `#8A99B2` | Input placeholders, helper captions (keep AA-compliant on `#11161F`) |
| `--text-inverse` | `#FFFFFF` | Text on solid electric-blue primary buttons |

### Brand Accent (Restrained Electric Blue)
Reserve `--accent-primary` for primary actions, active navigation indicators, selected tabs, and keyboard focus rings. Never flood large backgrounds with blue.

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--accent-primary` | `#3B82F6` | Primary action fill, active border indicator |
| `--accent-hover` | `#2563EB` | Primary button hover |
| `--accent-active` | `#1D4ED8` | Primary button pressed |
| `--accent-subtle` | `rgba(59, 130, 246, 0.14)` | Active nav row tint, selected filter pill fill |
| `--focus-ring` | `#60A5FA` | `2px` solid `:focus-visible` outline (`2px` offset) |

### Semantic Status Tokens
Status colors communicate operational state only—never use them decoratively. Always pair color with an explicit text label or SVG icon.

| Semantic State | Foreground | Surface Tint | Border | Domain Mapping |
| :--- | :--- | :--- | :--- | :--- |
| Healthy / Success | `--status-success: #22C55E` | `rgba(34, 197, 94, 0.12)` | `rgba(34, 197, 94, 0.30)` | `healthy`, `resolved`, `succeeded`, `safe` |
| Warning / Attention | `--status-warning: #F59E0B` | `rgba(245, 158, 11, 0.12)` | `rgba(245, 158, 11, 0.30)` | `degraded`, `investigating`, `pending_approval`, `medium` |
| Critical / Failure | `--status-danger: #EF4444` | `rgba(239, 68, 68, 0.12)` | `rgba(239, 68, 68, 0.30)` | `down`, `critical`, `failed`, `rejected`, `risky` |
| Escalated / High | `--status-orange: #F97316` | `rgba(249, 115, 22, 0.12)` | `rgba(249, 115, 22, 0.30)` | `escalated`, `high`, `open` (high-priority) |
| Info / Active | `--status-info: #38BDF8` | `rgba(56, 189, 248, 0.12)` | `rgba(56, 189, 248, 0.30)` | `running`, `open` (standard) |
| Neutral / Unknown | `--status-neutral: #94A3B8` | `rgba(148, 163, 184, 0.12)` | `rgba(148, 163, 184, 0.28)` | `unknown`, `low` |

---

## 2. Typography Scale

- **UI Font**: `--font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`
- **Telemetry / Code Font**: `--font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`
- **Numeric Discipline**: Apply `font-variant-numeric: tabular-nums` to all counts, latencies, confidence scores, timestamps, and table columns so numbers align vertically.

| Token | Size / Line-Height | Weight | Usage |
| :--- | :--- | :--- | :--- |
| `--text-xs` | `12px / 16px` | `500` | Table headers, status badges, timestamps, mono IDs |
| `--text-sm` | `13px / 18px` | `400` / `500` | Dense table cells, filter inputs, secondary metadata |
| `--text-base` | `14px / 20px` | `400` / `500` | Standard body text, form labels, drawer details |
| `--text-md` | `16px / 24px` | `600` | Section headers, drawer/modal titles |
| `--text-lg` | `20px / 28px` | `600` | Page header titles (`letter-spacing: -0.01em`) |
| `--text-metric` | `24px / 30px` | `600` | Operational KPI summary values (`tabular-nums`) |

---

## 3. Spacing, Layout & Radii System (`4px` Base)

| Token | Value | Typical Usage |
| :--- | :--- | :--- |
| `--space-1` | `4px` | Badge internal gap, icon-to-label tight gap |
| `--space-2` | `8px` | Button icon gap, inline badge spacing, compact cell padding |
| `--space-3` | `12px` | Table cell horizontal padding, form field stack gap |
| `--space-4` | `16px` | Panel internal padding, filter toolbar gap |
| `--space-5` | `20px` | Drawer/modal body padding |
| `--space-6` | `24px` | Page outer padding, section vertical rhythm |
| `--space-8` | `32px` | Major layout group separation |

### Border Radius & Elevation
- `--radius-sm`: `4px` (badges, compact tags, inputs)
- `--radius-md`: `6px` (buttons, panels, cards, table containers)
- `--radius-lg`: `8px` (modals, slide-over drawers)
- **Elevation**: Prefer `1px solid var(--border-subtle)` / `var(--border-default)`. Reserve `--shadow-overlay: 0 12px 32px rgba(0, 0, 0, 0.55)` exclusively for floating modals, dropdowns, and slide-over drawers.

### Motion Tokens
- `--transition-fast`: `120ms cubic-bezier(0.2, 0, 0, 1)` (hover, focus, row selection)
- `--transition-panel`: `180ms cubic-bezier(0.2, 0, 0, 1)` (slide-over drawer / modal mount)
- Wrap transitions in `@media (prefers-reduced-motion: reduce)` overrides (`0ms`).
