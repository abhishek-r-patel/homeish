# Homeish — Design System and UX Specification (DESIGN.md)

| Field               | Value                                                         |
| ------------------- | ------------------------------------------------------------- |
| Product             | Homeish (PRD D-01 approved 2026-11-09)                        |
| Version             | 0.1 (Draft for approval)                                      |
| Date                | 2026-11-09                                                    |
| Source of truth for | Visual design, UX patterns, components, states, accessibility |
| Depends on          | [PRD.md](./PRD.md) (features, roles, screen IDs, states)      |

**Conventions**

- **[DA-nn]** = Design assumption. **[DD-nn]** = Design decision needing your approval (Section 20).
- Screen IDs (S-, D-, A-, G-, R-) and requirement IDs (VIS-, BIL-, LOG-...) are those defined in the PRD.
- Values here are **tokens**. Implementation must reference tokens by name, never raw values. A new value requires a new token in this document first.
- Where this file and the PRD disagree on behavior, the PRD wins; where they disagree on appearance or interaction, this file wins.
- Contrast ratios below are design targets calculated at token-selection time. They must be re-verified in the rendered UI (Section 15).

---

## 1. Visual Direction and Design Principles

### 1.1 Direction: "Holo" (DD-13, replaces "The Gate Register")

Homeish should feel like a premium consumer app, not a paper register. The page stays light and calm; one slowly shifting holographic card carries the screen's headline (for example, the resident's dues), each module has its own coloured icon tile, primary pills are dark ink, and live items pulse gently. A matching dark theme (2.6) glows instead of shining. Status, money and records stay as exact and plain as before.

| Do                                                                                | Do not                                                                   |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Light page, ink-dark text, soft-shadowed cards with generous corners              | More than one holographic surface per screen, or holo behind long text   |
| One module accent colour per module (2.5), always on a tint tile with a line icon | Solid bright tile backgrounds, accents used to show status               |
| Stamp-style status labels (text + icon + tint)                                    | Colour-only status; a live dot is always next to text that says the same |
| Short spring entrances and gentle hover lift (8)                                  | Fading text in or out, bouncing, animated amounts or counts              |
| Dense, scannable lists for staff; spacious, single-task screens for residents     | Card-in-card-in-card nesting                                             |
| Plain language ("Allow", "Deny", "Pay Now") and real data with real empty states  | Jargon, marketing copy, placeholder stats, fake charts, emoji as UI      |

### 1.2 Principles

1. **Task first.** Each screen has one primary job and one primary action. Secondary actions are visibly quieter.
2. **Role-shaped.** Guards get large, fast, low-reading screens. Residents get short, calm flows. Admins get dense, filterable tables. Developers get a clearly different console (Section 12.5).
3. **Gate speed.** Anything on the guard path (VIS-1, VIS-6, DEL-1) must be completable one-handed, in sunlight, on a low-end Android phone.
4. **Never ambiguous status.** Every entity status is shown as text + icon + colour, identically everywhere (Section 4.4).
5. **Money is exact.** Amounts are always tabular, right-aligned in tables, always with currency symbol, never abbreviated or rounded on screen.
6. **Consequences before commitment.** Destructive, financial and gate-override actions state what will happen before they happen.
7. **Modules are invisible when off.** A disabled module leaves no gap, tab, card or link (MOD-2). Layout must reflow with no empty placeholders.
8. **Errors are owned.** Every unexpected error shows a reference ID (LOG-2) and a way to retry or reach support.
9. **Consistency over cleverness.** Reuse a component before creating one. One pattern per problem across all modules.

### 1.3 Brand Voice (UI copy)

- Plain, short, active. Use Title Case for English UI labels: navigation items, buttons, page and section headings, tabs, field and detail labels, table headers, options, action links, metadata titles, badges and status chips (e.g., "Pay Now", "Generate Bills", "Payment Settings", "Awaiting Owner Consent").
- Keep body copy, helper text, validation messages, confirmation descriptions, user-created content and complete sentences in sentence case. Preserve existing uppercase text, acronyms, proper names, interpolation placeholders and configured society wording. Do not use CSS or automatic casing on dynamic values.
- Address the user directly ("Your dues", "Allow this visitor?").
- No exclamation marks, no emoji, no humour in errors.
- Dates: `Sat, 9 Nov 2026`. Times: `6:30 PM` (12-hour), always India Standard Time. If a zone label is needed, show **IST**, not the device timezone or a GMT offset. Date-only values keep their recorded calendar day. **[DA-01]**
- Currency: `₹12,500.00` (Indian digit grouping `₹1,25,000.00`). Minor units never leak into UI (DAT-2).

---

## 2. Color

Light theme is the default. A dark theme (2.6) is defined under DD-13 by redefining the same tokens under `[data-theme='dark']`, so components need no changes. Each person chooses **Light**, **Dark** or **Same as my phone** on their profile page (PRD CORE-51, IMPLEMENTATION_PLAN P62.6); the preview `/fixtures/home?theme=dark` also turns it on.

### 2.1 Core palette

| Token            | Hex       | Use                                                                               |
| ---------------- | --------- | --------------------------------------------------------------------------------- |
| `ink`            | `#0F172A` | Primary text, headings                                                            |
| `ink-muted`      | `#526077` | Secondary text, captions, helper text                                             |
| `ink-disabled`   | `#8A94A6` | Disabled text only (not for essential content)                                    |
| `paper`          | `#F8FAFC` | App background                                                                    |
| `surface`        | `#FFFFFF` | Cards, inputs, sheets, table bodies                                               |
| `surface-sunken` | `#F1F5F9` | Table headers, read-only fields, code blocks, unit chip                           |
| `rule`           | `#E6EBF2` | Decorative dividers, card outlines                                                |
| `rule-strong`    | `#7A8597` | Essential control borders (inputs, checkboxes, secondary buttons), 3:1 on surface |
| `brand`          | `#4338CA` | Primary buttons, links, selected state, focus accent (indigo)                     |
| `brand-hover`    | `#3730A3` | Hover/pressed brand                                                               |
| `brand-tint`     | `#EEF2FF` | Selected row/option background, info backgrounds                                  |
| `on-brand`       | `#FFFFFF` | Text/icons on `brand`                                                             |
| `focus`          | `#4F46E5` | Focus ring (2px, 2px offset; distinct from `brand` fills)                         |
| `on-holo`        | `#0F172A` | Text on the holographic surface (both themes)                                     |
| `holo-action`    | `#0F172A` | Dark ink pill button on the holographic surface; text uses `on-holo-action` white |

### 2.2 Semantic palette

| Token     | Text/Icon | Tint (backgrounds) | Meaning                                   |
| --------- | --------- | ------------------ | ----------------------------------------- |
| `success` | `#047857` | `#ECFDF5`          | Approved, paid, resolved, active          |
| `warning` | `#B45309` | `#FFFBEB`          | Pending attention, expiring, overdue soon |
| `danger`  | `#BE123C` | `#FFF1F2`          | Denied, failed, overdue, destructive      |
| `info`    | `#4338CA` | `#EEF2FF`          | Neutral information, in progress          |
| `neutral` | `#526077` | `#F1F5F9`          | Draft, closed, inactive, cancelled        |

### 2.3 Colour rules

- **Colour is never the only signal.** Pair with icon and text label (WCAG 1.4.1).
- Tints are used for backgrounds of chips and banners; text on a tint uses the matching full-strength token.
- Brand colour is reserved for: primary action, links, selection, active navigation item. It is not used for decoration or status.
- Maximum one `brand` filled button per visible view region (Section 6.1).
- Text on `paper`/`surface` uses `ink` or `ink-muted` only. Do not use `ink-disabled` for information the user needs.
- Do not introduce hues beyond the semantic and module accent palettes (2.5). Charts (reports, P2) reuse semantic tokens plus `ink-muted`; never rely on hue alone to separate series.
- **Accents on dashboards (DD-10, amended by DD-13):** a stat tile may carry a 3px left bar and an icon square in one semantic tint matching what the number means. Module icons (quick actions, activity, coming up, pending rows) use that module's accent tile from 2.5. No solid-colour tile backgrounds.
- Developer console accent (DD-13, owner option B 2026-11-27): a teal (`accent-teal`) 4px top edge on the top bar and a teal "Developer Console" badge, plus the teal holographic surface (2.7), see Section 12.5.

### 2.4 Target contrast (to verify)

| Pair                                         | Target  |
| -------------------------------------------- | ------- |
| `ink` / `paper`, `ink` / `surface`           | ≥ 12:1  |
| `ink-muted` / `paper`                        | ≥ 4.5:1 |
| `brand` / `surface` and `on-brand` / `brand` | ≥ 7:1   |
| Semantic text / its tint                     | ≥ 4.5:1 |
| `rule-strong` / `surface` (control boundary) | ≥ 3:1   |
| `focus` ring / adjacent surfaces             | ≥ 3:1   |
| Module accent / its tint (2.5), both themes  | ≥ 4.5:1 |
| `on-holo` / every holographic gradient stop  | ≥ 4.5:1 |

### 2.5 Module accents (DD-13)

Each module has one line icon and one accent, mapped in `src/components/ui/module-icon.tsx` (`MODULE_VISUALS`). Accents identify a module; they never carry status. Each accent is used as `accent-{name}` (icon) on `accent-{name}-tint` (tile).

| Accent    | Light icon / tint     | Dark icon / tint      |
| --------- | --------------------- | --------------------- |
| `indigo`  | `#4338CA` / `#EEF2FF` | `#A5B4FC` / `#1E2142` |
| `orange`  | `#C2410C` / `#FFF1E6` | `#FDBA74` / `#2B1A10` |
| `emerald` | `#047857` / `#ECFDF5` | `#6EE7B7` / `#0F2A22` |
| `pink`    | `#BE185D` / `#FDF2F8` | `#F9A8D4` / `#2D1324` |
| `sky`     | `#0369A1` / `#E0F2FE` | `#7DD3FC` / `#0C2333` |
| `violet`  | `#6D28D9` / `#F5F3FF` | `#C4B5FD` / `#221A3D` |
| `teal`    | `#0F766E` / `#F0FDFA` | `#5EEAD4` / `#0B2A28` |
| `amber`   | `#B45309` / `#FEF3C7` | `#FCD34D` / `#2A2110` |

### 2.6 Dark theme (DD-13)

`[data-theme='dark']` redefines every colour token: page `#0A0C14`, surface `#131726`, sunken `#0F1320`, rule `#1F2537`, ink `#F1F5F9`, muted ink `#A0AABB`, brand `#A5B4FC` with `on-brand` `#0A0C14`, and lightened semantic colours on deep tints. The holographic surface keeps its light gradient and `on-holo` text and gains a soft violet glow (`shadow-float`). The values live in `src/styles/globals.css`.

**Choosing the theme (CORE-51, P62.6):** a labelled three-option select (**Light**, **Dark**, **Same as my phone**) on the profile page. The public homepage also has a two-option **Light / Dark** switch under [D-101](./PRD.md#d-101); it saves an explicit choice in the same first-party `homeish-theme` cookie and does not offer **Same as my phone**. To return to following the device theme after using the homepage switch, choose **Same as my phone** on the profile page. The choice is kept on the device (no database row). The server reads explicit Light/Dark choices while rendering; a nonce-allowed inline script reads the same cookie and resolves Same as my phone before paint. A small controller follows later phone colour changes and cookie changes across tabs. With no saved choice, guard and housekeeping screens render Light and every other screen renders Same as my phone.

### 2.7 Holographic surface (DD-13)

The `holo-surface` utility is a cyan → lilac → pink → yellow gradient that drifts over 10 seconds, with a white sheen sweeping across every 5 seconds. Use it for **one** headline card per screen, only on: resident home dues, the resident Bills page total and the admin home collections figure; plus small identity marks (the avatar). Content inside sits above the sheen (`relative z-10`) in solid `on-holo` ink; never put translucent text on it. Not used on guard or housekeeping screens. The developer console uses a teal → mint → sky variant (`holo-surface-dev`) with the same motion and ink rules, so console screens never look like a society's admin area.

---

## 3. Typography

### 3.1 Typeface

- **Default families:** Nunito for body text and Quicksand for headings, bundled with the app so browsers do not request fonts from another site. Users may choose these or their device-default font; the preference is saved to their account. The existing `manrope_sora` saved value continues to mean Homeish typography. **[DD-02 — amended 2026-11-20]**
- **Indic scripts (P33, D-66):** locally bundled Noto Sans Devanagari supports Hindi; the variable font and SIL Open Font License 1.1 are in [public/fonts/](../public/fonts/) and [OFL.txt](../public/fonts/OFL.txt). Line-height tokens below accommodate taller glyphs. Matching Noto Sans assets for Gujarati, Kannada, Tamil, Telugu and Bengali (Bangla) are staged under D-90 with their licences for a possible future Pro version. They are not wired to the interface, selectors or production typography while those languages remain deferred.
- **Numerals:** Enable tabular numerals on all amounts, counts, dates in tables, codes and OTP.
- **Monospace (log viewer, reference IDs, stack traces only):** system monospace stack.

### 3.2 Type scale (mobile / desktop)

| Token          | Mobile | Desktop | Weight | Line height | Use                                            |
| -------------- | ------ | ------- | ------ | ----------- | ---------------------------------------------- |
| `display`      | 28px   | 32px    | 700    | 1.25        | Login/onboarding headline, amount due hero     |
| `title`        | 22px   | 26px    | 600    | 1.3         | Page title (one per page)                      |
| `heading`      | 18px   | 20px    | 600    | 1.35        | Section headings, card titles                  |
| `subheading`   | 16px   | 16px    | 600    | 1.4         | Group labels, table section rows               |
| `body`         | 16px   | 16px    | 400    | 1.5         | Default text, inputs                           |
| `body-strong`  | 16px   | 16px    | 600    | 1.5         | Emphasis inside body                           |
| `caption`      | 14px   | 14px    | 400    | 1.4         | Helper text, metadata, timestamps              |
| `micro`        | 12px   | 12px    | 500    | 1.3         | Chips and badges only (never for instructions) |
| `code`         | 14px   | 14px    | 500    | 1.4         | Codes, IDs, logs                               |
| `guard-action` | 20px   | 20px    | 600    | 1.3         | Guard-console buttons and list titles          |

### 3.3 Rules

- One `title` (single H1) per page. Heading levels follow document structure, not appearance.
- Inputs and body text never below 16px (prevents mobile zoom and aids older residents).
- Line length for paragraphs ≤ 70 characters; forms are constrained to the form width in Section 5.
- No all-caps passages. Where a label is deliberately rendered as uppercase (for example navigation section dividers), preserve the uppercase rendering and treat it as an exception rather than changing the source text.
- Letter spacing is default everywhere.
- Truncate with ellipsis only for secondary text (e.g., a long email in a list). Never truncate amounts, names in confirmation dialogs, unit numbers, status text or codes.
- Visitor/pre-approval codes: `display` size, `code` family, tabular, grouped (`482 915`) for readability and verbal reading.

---

## 4. Spacing, Layout and Surface System

### 4.1 Spacing scale (4px base)

`space-1` 4 · `space-2` 8 · `space-3` 12 · `space-4` 16 · `space-5` 24 · `space-6` 32 · `space-7` 48 · `space-8` 64

| Context               | Token                                       |
| --------------------- | ------------------------------------------- |
| Icon-to-label gap     | `space-2`                                   |
| Label to control      | `space-1`                                   |
| Between form fields   | `space-4`                                   |
| Inside card/list item | `space-4` (mobile) / `space-5` (desktop)    |
| Between sections      | `space-6`                                   |
| Page gutter           | `space-4` mobile · `space-5` tablet/desktop |

### 4.2 Radius, borders, elevation

| Token            | Value              | Use                                              |
| ---------------- | ------------------ | ------------------------------------------------ |
| `radius-sm`      | 8px                | Chips, badges, small buttons                     |
| `radius-md`      | 14px               | Inputs, buttons, icon tiles, tables              |
| `radius-lg`      | 24px               | Cards, home hero, bottom sheets, modals          |
| `border`         | 1px `rule`         | Cards, dividers, table lines                     |
| `border-control` | 1px `rule-strong`  | Inputs, checkboxes, secondary buttons            |
| `shadow-card`    | two soft shadows   | Cards and list containers (DD-13)                |
| `shadow-float`   | soft violet glow   | The holographic surface only                     |
| `shadow-overlay` | single soft shadow | Modals, bottom sheets, popovers, toasts **only** |

Cards and sections have a 1px `rule` border plus `shadow-card`. Do not stack heavier shadows on cards; `shadow-overlay` stays reserved for things that float above content.

### 4.3 Touch targets

- Minimum interactive size: **48 × 48px**, with ≥ 8px between adjacent targets.
- Guard console: **56px minimum height** for all primary controls, **64px** for the four home-screen action tiles (Section 12.2).
- Targets are minimums, not fixed sizes: wrapped or enlarged text grows the control; never clip.

### 4.4 Status chip system (single mapping for the whole product)

A chip = icon + sentence-case label + tint background + full-strength text. 6px radius, `micro` size, minimum chip height 24px (chips are display-only unless inside a 48px interactive row).

| Domain status                                                  | Tone                                        | Icon (concept)                                |
| -------------------------------------------------------------- | ------------------------------------------- | --------------------------------------------- |
| Visitor: Pending                                               | warning                                     | clock                                         |
| Visitor: Approved                                              | success                                     | check                                         |
| Visitor: Denied                                                | danger                                      | cross                                         |
| Visitor: Expired / No response                                 | neutral                                     | clock-off                                     |
| Visitor: Checked in                                            | info                                        | arrow-in                                      |
| Visitor: Checked out                                           | neutral                                     | arrow-out                                     |
| Visitor: Still inside (overdue, VIS-9)                         | warning                                     | alert                                         |
| Delivery: Pending response                                     | warning                                     | clock                                         |
| Delivery: No response                                          | neutral                                     | clock-off                                     |
| Delivery: Allowed / Left at gate                               | info                                        | check / package                               |
| Delivery: Denied                                               | danger                                      | cross                                         |
| Delivery: Collected / Closed                                   | success / neutral                           | check                                         |
| Bill: Due                                                      | info                                        | receipt                                       |
| Bill: Overdue                                                  | danger                                      | alert                                         |
| Bill: Paid                                                     | success                                     | check                                         |
| Bill: Partially paid                                           | warning                                     | half-circle                                   |
| Vendor bill: Pending / Partly paid / Paid / Due Soon / Overdue | info / warning / success / warning / danger | receipt / half-circle / check / clock / alert |
| Bill / fine: Waived / Cancelled                                | neutral                                     | slash                                         |
| Payment: Awaiting confirmation                                 | warning                                     | clock                                         |
| Payment: Confirmed                                             | success                                     | check                                         |
| Payment: Rejected                                              | danger                                      | cross                                         |
| Request: Open / Assigned / In progress                         | info                                        | dot / user / progress                         |
| Request: Resolved / Closed                                     | success / neutral                           | check                                         |
| Request: Rejected                                              | danger                                      | cross                                         |
| Request: Reopened / Overdue (SLA)                              | warning / danger                            | refresh / alert                               |
| AMC/contract: Upcoming / Active / Due Soon / Urgent / Expired  | info / success / warning / danger           | calendar / check / clock / alert              |
| Stock: Low                                                     | warning                                     | alert                                         |
| Society: Trial / Active / Suspended / Archived                 | info / success / danger / neutral           |                                               |
| Error log: Open / Resolved / Ignored                           | danger / success / neutral                  |                                               |
| Severity: Critical / Error / Warning / Info                    | danger / danger / warning / info            |                                               |

Rule: a status keeps the same tone, icon and wording in lists, details, notifications and exports.

### 4.5 Layout grid and breakpoints

| Breakpoint | Range      | Columns | Notes                                                    |
| ---------- | ---------- | ------- | -------------------------------------------------------- |
| `compact`  | < 600px    | 4       | Phones; single column; bottom navigation                 |
| `medium`   | 600–1023px | 8       | Tablets; single/two columns; admin uses collapsible rail |
| `expanded` | ≥ 1024px   | 12      | Desktop; persistent sidebar for admin and developer      |

Test widths: 320, 360, 390, 430, 768, 1024, 1280, 1440, plus 200% text zoom.

| Container         | Max width               | Used for                                                   |
| ----------------- | ----------------------- | ---------------------------------------------------------- |
| `content-narrow`  | 560px                   | Forms, login/OTP, detail panels, resident pages on desktop |
| `content-default` | 960px                   | Resident dashboards, resident lists                        |
| `content-wide`    | full width within shell | Admin tables, logs, reports                                |

- Resident app on desktop: centred `content-default` column over `paper`; it is mobile-first and not stretched.
- Admin and developer: tables and filter bars use `content-wide`; forms and detail drawers still use `content-narrow`.
- Never produce page-level horizontal scroll at any width. Wide tables scroll inside their own labelled container (Section 6.12).

---

## 5. Application Shell and Navigation

### 5.1 Shells per role

| Role                              | `compact`                                                                     | `medium`                 | `expanded`                         |
| --------------------------------- | ----------------------------------------------------------------------------- | ------------------------ | ---------------------------------- |
| Resident (owner/tenant/family)    | Top bar + **bottom tab bar**                                                  | Top bar + bottom tab bar | Top bar + left rail (labels shown) |
| Guard                             | Top bar (society name, shift info, account) + big-action home; **no tab bar** | Same                     | Same, centred `content-narrow`     |
| Admin / Committee / HK supervisor | Top bar + bottom tab bar (4 + More)                                           | Collapsible rail         | Persistent sidebar (grouped)       |
| Developer                         | Top bar (dark) + drawer menu                                                  | Collapsible rail         | Persistent sidebar (dark)          |

### 5.2 Top bar

Contents left to right: back button or logo, page title (compact) / society name (expanded), **place picker** (DD-10), search (DD-10, P55), **+** quick-create (DD-10, P55; on compact, roles with a tab bar find it in the tab bar instead, CORE-50, P60.5), notification bell with unread count, account menu. Height 56px compact, 64px expanded. On expanded (owner, 2026-12-06), every role except the developer console shows the compact Homeish lockup linking home (on deeper pages the back button stays leftmost, before the lockup, owner 2026-12-06), with the active society's name in `caption` `ink-muted` under the wordmark in place of the tagline (truncated with the full name on hover; the link is spoken as what it shows, "Homeish {Society}"); the separate society-name text and the text "Homeish" home link are hidden there. Compact keeps the back button or text link and the page title. The developer console keeps its "Platform" label and badge. There is no separate society switcher: for people in several societies (CORE-3, S-03), the societies are listed in the place picker (P54).

**Place picker (CORE-35, CORE-36):** one control reading, for example, "B-402 · My home ▾". Its list has one section per society the person belongs to. Each section holds their linked flats (P56), an **All my flats together** entry when they have more than one flat, and, for someone who is also an admin or committee member there, an entry named with that society's managing-body name (CORE-40, default "Association"). Choosing a flat switches the whole shell (menu, tabs and home page) and announces the change. The Profile page sets the account default; one linked flat means the flat list is not shown. After sign-in the app opens the last place used on that device (the first time: the work area for people with a work role), unless the person set a starting place in their profile (12.6). On compact it sits in the More screen; on laptop it is in the top bar.

**Search (CORE-41, P55):** a field on expanded, an icon opening a full-screen search on compact. Results are grouped **Pages**, **Actions** and, for roles allowed to search records, **People**, **Flats** and **Vehicles**. Each result shows its group label as text, and the keyboard reaches every result. Guards' flat and vehicle results never show phone numbers.

### 5.3 Navigation rules

- **Navigation items are generated from enabled modules + the user's permissions.** A disabled module or an unpermitted role produces no item, no heading and no gap (PERM-2, MOD-2).
- **Bottom tab bar:** maximum 5 items: up to 4 module/primary destinations + **More**. Each tab shows icon + label (labels are never hidden). Order by frequency of use per role (below). Active tab uses `brand` icon + label with a top indicator bar (non-colour cue).
- **"+" in the tab bar (CORE-50, P60.5, DD-11):** on compact, residents, admins and committee members get the quick-create **+** as the fourth tab-bar slot, with visible "New" text, a 48px target and the same action sheet as the expanded top-bar **+**. The first three fixed role tabs remain direct; the former fourth tab moves into More. The bar stays at five slots at 320px, and New is never shown as the active tab. Guards and housekeeping supervisors keep the top-bar **+**.
- **More** opens a full-screen list (not a popover) with the remaining destinations **in the same topic groups as the sidebar** (each group a heading with its links, or on admin a row per group with a count of items needing action), then profile, switch place (opens the place picker), sign out. From P62.19 (CORE-54, on beta/testdb from 2026-12-03; owner UAT pending) the society contact block, Privacy policy link and credit line follow at the end of the list; Help stays in its topic group and is not repeated.
- **App footer (CORE-54, P62.19, on beta/testdb from 2026-12-03; owner UAT pending):** wherever the bottom tab bar is hidden (`expanded`, ≥1024px), residents, admins, committee members and housekeeping supervisors get a footer under the content inside the shell. Same idea as the public footer (18): first the current society's contact block (name, then address and city, then phone as a `tel:` link and email as a `mailto:` link, each with a Remix icon and visible text, showing only saved values); then **Help** and **Privacy policy** in one centred row (a navigation landmark named `Information`, no visible heading; owner, 2026-12-06); then a `rule` divider and the centred credit line "Homeish by Abhishek Patel" in `caption` `ink-muted`. `border-t border-rule`, the shell's content width, token spacing, 48px link targets, no holographic surface and no entrance motion. On compact and medium the footer is not shown, because the tab bar owns the bottom edge there; the same block sits at the end of More. Guard screens and the developer console have no footer. If the society read fails, the links and credit still show and the contact block is left out. Labels go through the Hindi catalogue; society values are shown as saved.
- **Sidebar (all roles with a rail):** each group has one header row. Where a group page exists (admin/committee), its label is a link to that page; do not repeat it in an "Open..." row. Where no group page exists, the label is plain text. Only a separate, labelled 48px arrow button expands or hides the group's links; keyboard Enter/Space works on that button, while Enter on the label link navigates. Groups start open. The current page's group opens on navigation, but the user may then collapse it manually; its header retains the selected tint, text and left indicator while collapsed so the page's group remains identifiable (owner approved 2026-12-05). Other groups retain their open/closed state when navigating. Active items use `brand-tint`, a 3px `brand` left bar and `brand` text; the developer rail uses its existing teal equivalents. The icon-only rail keeps destination icons visible, with tooltips and accessible names, even for closed groups. The full-screen More list retains its existing single plain heading per group.
- **Topic groups (CORE-34):** headings say what the pages are about, not who does the work. Admin: **Today** (Dashboard, Communication, Action plans, Analytics) · **Gate & security** (Visitors, Deliveries, Gate & Guards, Staff, Patrol, Parking, Emergency) · **Money** (Billing, Accounts, Vendors, Meters) · **Residents & homes** (People, Registration, Structure, Directory, Move-in / Move-out, Documents) · **Upkeep** (Requests, Housekeeping, AMC, Assets, Home services, Major works) · **Community & meetings** (Notices, Events, Amenities, Polls, Meetings, Community, Letters, Contact log, Compliance register) · **Settings & help** (Society profile, Language, Adoption tracker, Jobs, Help). Resident, after the four tabs: **My home** (Household, My tasks, Deliveries, Staff, Parking, Meters, Documents, Move-in / Move-out) · **Get help** (Home services, Emergency, Help) · **Society** (Notices, Events, Amenities, Community, Directory, Budget, Major works) · **Have your say** (Polls, Meetings). A new page joins exactly one group; a group with no enabled pages is hidden. Each admin group also has a small group page listing its pages with one-line descriptions; a count appears only when something waits for action (P54). From P58.1 each page row may also show one short status line in `muted` text under its description (CORE-44), for example "Last notice 2 days ago"; a figure that cannot be read leaves the line out. The P58 local build starts with Billing, Notices and Visitors; more tiles remain future release work.
- **Tabs inside a feature (P55.4):** five admin features that today spread over several menu items become one page with tabs (6.9), each tab keeping its own address: **Accounts** (Bills, Payments, Expenses, Funds, Reports) · **People** (Residents, Households, Staff, Vehicles) · **Gate** (Visitors, Deliveries, Pre-approvals) · **Meetings & notices** (Notices, Polls, Meetings) · **Upkeep** (Requests, Assets, AMC, Housekeeping). Only switched-on and permitted tabs show; a page with one tab shows no tab bar. Old addresses keep working.
- **Calendar (CORE-42, P55.7):** one read-only calendar page in both My home and the work area (month grid on expanded, agenda list on compact), each entry labelled with its source (Meeting, Event, Booking, Bill due) as text and icon. [P69 Duties](./IMPLEMENTATION_PLAN.md#p69) adds its separate shift lists, assignment and evidence review on beta/TestDB while remaining off until per-society activation.
- **Tabs are chosen, not taken from list order.** The four bottom tabs are the role's destinations in 5.4, not the first four menu entries.
- Badges on nav items: count of items needing the user's action (e.g., pending visitor approvals, open requests). Cap display at `99+`. Badge always has an accessible text equivalent ("3 pending approvals").
- **Breadcrumbs** are shown on `expanded` for pages deeper than 2 levels (admin/developer only). On compact, a back button replaces breadcrumbs.
- Every screen beyond a top-level destination has a visible Back (or Cancel for forms). Back returns to the previous list with its filters, sort, page and scroll position preserved.
- Deep links from push notifications open directly on the relevant item, then Back goes to that module's list, not to the previous app state. **[DA-02]**

### 5.4 Default destinations per role (module-dependent)

| Role      | Tab/side order (shown only if module enabled)                                                                                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resident  | Home · Visitors · Bills · Requests · More (everything else in the resident topic groups of 5.3; Deliveries moves to a tab if Visitors is off)                                                                 |
| Guard     | Single home screen with action tiles (no navigation); lists reachable from tiles. P54 adds the greeting band, the guard's quick-action tiles and Coming up around the same big gate buttons, which stay first |
| Admin     | Dashboard · Visitors · Billing · Requests · More (everything else in the admin topic groups of 5.3)                                                                                                           |
| Committee | Dashboard · Billing · Requests · More (read-only views)                                                                                                                                                       |
| Developer | Societies · Modules (inside a society) · Error Logs · Audit Logs · Health                                                                                                                                     |

---

## 6. Component Library

Each component has: anatomy, states (default, hover, pressed, focus, disabled, loading, error where relevant), and rules. All states use tokens only.

**Component kit (DD-15, P62.14):** the shared controls in `src/components/ui/` use BoardUI's free patterns with `react-aria-components`, styled with the Holo tokens, fonts and dark theme; BoardUI's blue, Inter font and setup command are not used. Component names and props stay the same where possible. Native selects, checks and switches stay native where that preserves reliable browser form behaviour. Every rule in this section still applies, including 48px targets, visible labels, Hindi text, "Unavailable" states and the guard rules in 1.2. **Quick jump (CORE-53, P62.16, on beta/testdb from 2026-12-03):** a centred dialog on laptops and a tall sheet on phones, with results grouped as Pages, Actions, Residents and Units (resident result: name and unit only, no phone or email), arrow keys and Enter to go, Escape to close, a live result state, and a "No results" message. Unit and resident results currently may open general list pages rather than the selected record; direct selected-record navigation remains an acceptance gap.

### 6.1 Buttons

| Variant                                   | Style                                             | Use                                                     |
| ----------------------------------------- | ------------------------------------------------- | ------------------------------------------------------- |
| Primary                                   | `brand` fill, `on-brand` text                     | The single main action of a region                      |
| Secondary                                 | `surface` fill, `border-control`, `ink` text      | Alternatives, Cancel, Back                              |
| Tertiary / text                           | no border, `brand` text, underline on hover/focus | Low-emphasis links as actions                           |
| Destructive                               | `danger` fill, white text                         | Irreversible/negative action; always via confirm dialog |
| Success-affirm (guard/resident decisions) | `success` fill, white text                        | "Allow" in approval pairs only                          |
| Icon-only                                 | 48×48 target, visible icon 24px                   | Toolbars; always has accessible name + tooltip          |

Rules:

- Height 48px (guard 56px). Radius `radius-md`. Label is Title Case, verb-first ("Pay Now", "Record Payment"), matching the shared UI-label rule in Section 1.3.
- Full width on `compact`; auto width (min 120px) on larger screens. Button groups: primary on the right on desktop; stacked with primary on top on `compact`.
- **Decision pairs** (Allow / Deny for visitor and delivery) are equal size side by side, Deny as secondary-danger outline (danger border + text) and Allow as success fill. Never place the destructive choice where the accidental tap is likely. Pair spacing ≥ 16px.
- **Loading:** label stays, a spinner replaces the leading icon, button is `aria-busy` and disabled for repeat taps (prevents double submission, especially payments and entries). Width must not change.
- **Disabled:** reduced contrast and `aria-disabled`; if the reason is not obvious, show helper text near the button. Never explain via hover alone.
- No more than one Primary per visible region (page, dialog, sheet).

### 6.2 Text input

- Persistent visible label above the control (never placeholder-only). Optional helper text below in `caption` `ink-muted`.
- Required fields are marked "(required)" in the label text; optional fields marked "(optional)" only when most fields in the form are required, otherwise unmarked. **[DA-03]** The shared input components add "(required)" themselves when the field is set as required, so never also write it into the label — it must appear once.
- 48px height, `border-control`, `radius-md`, `surface` fill; focus: 2px `focus` ring plus `brand` border; error: `danger` border, error icon, and message below with `danger` text.
- Read-only: `surface-sunken` fill, no border emphasis, not focusable as an input but selectable text.
- Specialised inputs: **Email** (email keyboard, `autocomplete=email`, trimmed and lower-cased before submit), **Code** (6 digits in six boxes grouped 3 + 3 from P62.14, one-time-code autofill and paste fill every box, typing moves on and Backspace steps back, numeric keypad, tabular; a wrong code marks all six boxes with a message), **Phone** (optional profile field; fixed +91 prefix, numeric keypad, 10 digits), **Amount** (₹ prefix, numeric keypad, tabular, right-aligned in tables), **Search** (leading icon, clear button, 48px).
- Multi-line: min 3 rows, character counter only when a limit exists.
- Help beyond one line goes in helper text or a "Why we ask" disclosure. No hover-only help.

### 6.3 Select, combobox, multi-select

- Native selects on `compact` where the list ≤ 10 options (best mobile UX). For long lists (blocks, units, categories) use a searchable combobox that opens as a **bottom sheet** on `compact` and an anchored popover (same width as trigger) on larger screens.
- Write fixed English choices in Title Case (for example, "In Progress" and "1st of Each Month"). Keep the submitted value separate from the display label. When a choice includes a name, date, identifier or society-configured wording, use Title Case only for the app-written label and leave the data as supplied.
- Combobox: type-to-filter, arrow keys, Enter, Escape, announces result count politely. From P62.14 (DD-15) the list shows group headings (for example the block), a visible match count and a check on the chosen item.
- **Unit picker** is a specialised combobox: block first, then unit; shows "No matching unit" with the CSV-import hint for admins.

### 6.4 Checkbox, radio, switch

- 24px visible control within a 48px row (label is part of the target). Native inputs with custom skin; selected state uses `brand` plus checkmark/dot (shape, not colour only).
- **Option cards** (e.g., delivery preference, purpose): full-width radio rows ≥ 56px, selected = `brand` 2px border + `brand-tint` + check icon.
- **Switch** only for immediate-effect settings (e.g., module toggle), always with a visible "On/Off" text label. Settings that need Save use checkboxes.

### 6.5 Date and time pickers

- Date: native date input on `compact`; custom calendar popover on `expanded`. Show the selected date in text form beside the control. **From P62.14 (DD-15, owner 2026-12-02):** one calendar on every screen size, opening as a bottom sheet on `compact`; the date can still be typed with the keyboard; date ranges (reports, filters) are picked in one calendar with quick ranges (Today, Last week, This month and others) and Cancel/Apply, replacing the preset chips plus two fields.
- Time: 12-hour with AM/PM. Time zone shown as helper text when it matters (dues, visitor windows).
- Hour, minute and AM/PM controls wrap to the available component width, including nested forms. Preserve readable selected values and full-size targets; page-level no-overflow alone is not sufficient.
- Visitor pre-approval window: two paired fields (From, To) with inline validation that To is after From.

### 6.6 File and photo upload

- Large dashed-rule drop area on desktop; "Take Photo" and "Choose File" buttons on `compact`.
- Keep pickers disabled until browser handlers are attached; mark the upload region busy during that preparation.
- Constraints shown up front (JPG/PNG/PDF, max 5 MB, DAT-5). Thumbnails with remove buttons; per-file progress; per-file retry on failure.
- Guard photo capture opens the camera directly; photo is optional unless society setting requires it, then it is validated before submit.

### 6.7 Cards, list items, stat tiles

- **Card:** `surface`, `border`, `radius-lg`, `shadow-card`, `space-4/5` padding. No nested cards; use dividers and headings inside.
- **List item (default pattern for entries):** one row = primary line (name / title), secondary line (unit · time), trailing status chip and chevron when tappable. Whole row is the target (≥ 56px). Rows separated by `rule` lines, not cards, to keep lists compact.
- **Stat tile (dashboards):** label (`caption`), value (`display`, tabular), optional delta/context line, and the optional accent bar and icon square from 2.3. Tiles are links when they drill down (visible chevron or underline on hover). No sparkline decoration.
- **Dashboard and resident Home layout (DD-10):** a `brand-tint` greeting band (name, date, society or flat, one line of what needs attention), stat tiles, then **Quick actions** beside **Needs attention**, then one small graph and **Coming up**, and the activity feed last. The greeting band carries no buttons; the tiles replace them. Admin stat tiles are exactly four: Visitors today, Open requests, Collected this month, Outstanding (CORE-37). New societies show the **Getting started** card (CORE-39) above Quick actions until it is done or hidden. Guard and supervisor homes use the same band, tiles and Coming up, with the guard's big gate buttons kept first (5.4).
- **Quick-action tile (CORE-37):** `surface` card with a 34px `brand-tint` square, `brand` icon and a short label below (whole tile is the target, ≥ 56px). Up to 8 tiles; compact shows the first 4 with a "More actions" link. Defaults come from the developer portal (12.5). The same list feeds the **+** quick-create menu. An **Edit** link lets each person pin (up to 8), remove and reorder their own tiles or reset to the default (P55; P54 ships the defaults only).
- **Coming up:** the next 7 days, at most 5 rows (list item pattern), each with date, source label (Meeting, Event, Bill due, Booking, AMC renewal, Poll closes) and a link to its record; "See calendar →" when the calendar exists (P55). Empty state: "Nothing in the next 7 days."
- **Dashboard graph:** one small bar graph per dashboard (admin: maintenance collected, last 6 months; resident: water use when metering is on, otherwise their own bill amounts, last 6 months; none when neither applies). Where a resident has more than one graph available, a segmented control (6.9) on the card switches between them and is remembered for that person. Current period `brand`, earlier periods `rule-strong`, each bar labelled with its value, plus a one-line text summary for screen readers. A "See Analytics →" link leads to the full charts; no other graphs on the dashboard. **Chart cards (DD-14, P62.13):** the admin graph becomes a collection ring (percent collected, billed vs collected, change vs last month) beside the six-month trend, still counting as the one dashboard graph; Billing → Monthly collection adds a billed-vs-collected bar chart above its unchanged table; service-request status shows labelled stage bars in plain CSS. These cards are styled with the tokens above. The six-month trend and the billed-vs-collected bars start from BoardUI's free Revenue and Orders chart cards (MIT, built on Recharts; verified free 2026-12-02); the collection ring and the stage bars are Homeish's own, because BoardUI's ring and stage-bar cards are Pro and none of their code is copied. All of them keep the text summary, show each value on tap or focus, never rely on colour alone and stop moving under reduced-motion settings.
- **Detail page structure:** header (title + status chip + primary action), key facts as a labelled definition list, then sections (timeline, comments, attachments).

### 6.8 Chips, badges, counts

- Status chip per Section 4.4. Count badge: 20px minimum, `danger`-tint only for "needs your action", otherwise `neutral`.
- Filter chips (applied filters) show the filter text and a remove button (48px target via padding); there is always a "Clear all".

### 6.9 Tabs and segmented controls

- Tabs switch views of the same entity (e.g., Details / History). Segmented control switches the filter of a list (e.g., Today / Upcoming). Max 5 segments; use select beyond that.
- Selected state: `brand` text + 2px underline (tabs) or `brand-tint` fill + border (segmented). Keyboard: arrow keys move, Enter/Space activates (roving tabindex).
- Tabs scroll horizontally inside their own container on `compact` with a visible clipped-edge cue; labels never truncate.

### 6.10 Modal, bottom sheet, confirm dialog, popover

| Component                                  | Use                                         | Rules                                                                                                                                                                                                  |
| ------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Bottom sheet (`compact`) / dialog (larger) | Short forms and pickers                     | Max height 90dvh, internal scroll, grabber handle, close button, Escape closes                                                                                                                         |
| Confirm dialog                             | Destructive, financial and override actions | Title states the action ("Waive ₹2,500 fine?"), body states the consequence and whether it can be undone, buttons: Cancel (secondary, **initial focus**) and the explicit action (destructive/primary) |
| Popover                                    | Filter panels, small menus                  | Anchored to trigger, never wider than viewport minus 16px                                                                                                                                              |

- Focus is trapped, returns to the trigger on close; background is inert; page scroll locked.
- Required-reason actions (waive bill/fine, guard override, reject request, cancel booking) include a mandatory reason field inside the confirm dialog (BIL-4, VIS-4).
- Never stack dialogs. If a dialog needs a sub-choice, use inline steps within it.
- Dialogs never auto-dismiss.

### 6.11 Feedback components

| Component                      | When                                                                              | Behavior                                                                                                                                                                                                                                                                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Inline field error**         | Validation                                                                        | Below field; linked via `aria-describedby`; plain language ("Enter a 10-digit mobile number")                                                                                                                                                                                                                                |
| **Error summary**              | Long forms / multi-error submit                                                   | Banner at form top listing errors as links to fields; receives focus once after failed submit                                                                                                                                                                                                                                |
| **Banner**                     | Persistent page-level info (suspended society, module notice, offline, read-only) | Full width within content, icon + text + optional action, not dismissible when it describes a state; dismissible when advisory                                                                                                                                                                                               |
| **Toast**                      | Low-risk success only ("Request raised", "Link copied")                           | Bottom (compact) / bottom-left (expanded), 5 seconds, pause on hover/focus, announced politely, has Undo only if undo is real. **Never for errors or money.**                                                                                                                                                                |
| **Result screen**              | Money, entry outcomes, long processes                                             | Full-region confirmation with outcome, reference/receipt, next action. P58.2 uses it after publishing a notice and generating bills (CORE-45): a success icon with text, a one-line outcome, a short summary (audience and reach, or bill count, month and total) and 2–3 next-step buttons, with focus moved to the heading |
| **Notification (in-app item)** | Notification inbox                                                                | Title, one-line body, relative time, unread indicator (dot + "Unread" text for assistive tech)                                                                                                                                                                                                                               |

Important outcomes (payment, approvals, errors) are persistent until acknowledged and are never toasts.

### 6.12 Data table

- Semantic table with headers; numeric columns right-aligned and tabular; first column is the identifier (e.g., unit, name) and is sticky horizontally when scrolled.
- Header: `surface-sunken`, `subheading` weight; sortable headers are buttons with direction icon and `aria-sort`.
- Row hover `brand-tint` at low emphasis; selected rows `brand-tint` plus a visible left marker.
- **Responsive:** on `compact`, rows collapse into stacked list items (primary line, secondary line, chip) with the same reading order. Tables with genuine 2D comparison (ledger, stock transactions) keep table form inside a labelled, keyboard-focusable, internally scrolling region.
- Row actions: one primary row click (open detail); additional actions in an overflow menu (48px) with accessible name "Actions for {row name}".
- Toolbar above table: search, filter button (with applied-count), column chooser (expanded only), export (only if permitted), bulk actions bar when rows selected (count on left, actions on right).
- Sorting and filtering are server-side across the full dataset with an exact total. Never sort only the visible page.
- Never truncate decision-relevant text; wrap it.

### 6.13 Pagination

`Page X of Y · N results` text, First/Previous/Next/Last as icon buttons with accessible names, per-page selector (10/25/50/100, default 25). Always shown on paginated lists, including 1 page / 0 results (disabled controls). Page size and filters persist when navigating back. Infinite scroll is not used.

### 6.14 Filter bar

- Search always visible. Other filters behind a single **Filters** button (with applied count) that opens a popover (expanded) or bottom sheet (compact).
- Date range uses preset segmented choices (Today, 7 days, This month, Custom).
- Applied filters appear as removable chips below the bar. "Clear all" resets and returns to page 1.
- Filter state lives in the URL so it survives refresh and sharing.

### 6.15 Timeline / activity

Vertical list with timestamp, actor, action and optional reason. Used for visitor lifecycle, request history, payment/ledger events, audit entries. Times are relative within 24 hours with absolute time on focus/hover and in text for assistive tech.

### 6.16 Avatar and identity

Circular 40px with initials (no randomised colours; always `neutral` tint) or uploaded photo. Name and unit shown beside it. Guards see the visitor photo at ≥ 96px when available.

### 6.17 Code display (pre-approval, receipts, reference IDs)

- Pre-approval pass: show the QR and its matching `display`-size, grouped, tabular 6-digit code together. Keep **Copy** and **Share** actions (48px), with the validity window and single-use note beneath. The code remains readable if scanning is unavailable.
- Reference IDs and request IDs: `code` style in a `surface-sunken` chip with a Copy button. Copy confirms via toast.

### 6.18 Stepper / progress

- Multi-step processes (bill generation, CSV import): horizontal numbered steps on `expanded`, a "Step X of Y" text on `compact`. Long processes show a progress bar with percent text and a status line; they run as background jobs and remain visible after navigation (see 11.3).

### 6.19 Skeleton and spinner

Defined in Section 9.

### 6.20 Module-specific composites

| Composite               | Used in               | Anatomy                                                                                                                                                                                                                                                                                       |
| ----------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visitor approval card   | R-02 (push deep link) | Visitor photo or placeholder, name, purpose, vehicle, time, large Allow / Deny pair                                                                                                                                                                                                           |
| Guard waiting panel     | G-02                  | Visitor summary, live status chip, elapsed timer, fallback actions after timeout (Call Resident, Allow By Guard)                                                                                                                                                                              |
| Gate action tile        | G-01                  | 64px+ tile, 28px icon, `guard-action` label, pending-count badge                                                                                                                                                                                                                              |
| Amount due hero         | R-04                  | Label, `display` amount, due date chip, primary Pay Now                                                                                                                                                                                                                                       |
| UPI pay panel           | R-04                  | Payee name, UPI ID with Copy, QR, Pay with UPI App button, "last changed" line                                                                                                                                                                                                                |
| Payment review row      | A-07                  | Unit, amount, reference with Copy, screenshot thumbnail, submitted time, Confirm / Reject                                                                                                                                                                                                     |
| Ledger row              | R-04, A-07            | Date, description, debit, credit, running balance (table)                                                                                                                                                                                                                                     |
| Staff profile editor    | R-06, A-13            | Name, phone, role, photo upload, optional ID type + last four, verification flag, linked units and society status                                                                                                                                                                             |
| Staff gate card         | G-01                  | Name, photo, role, destination-unit block warning and one explicit Check in or Check out action; no phone or ID                                                                                                                                                                               |
| Society shift row       | A-13                  | Staff name, date and Present / Absent / Leave; existing dates remain editable                                                                                                                                                                                                                 |
| Module toggle row       | D-03                  | Module name, description, On/Off switch with text, last changed by/at, settings link                                                                                                                                                                                                          |
| Log detail panel        | D-05                  | Header (severity, reference ID, status), context list, stack trace (monospace, wrap + copy), actions (Resolve, Ignore)                                                                                                                                                                        |
| Rating input            | R-05                  | Five 48px star buttons as radio group with text value, labelled "1 of 5" etc.                                                                                                                                                                                                                 |
| Poll ballot             | P22                   | Names the unit being represented; PRIVATE ballots require a review step and never echo choices in the submission confirmation                                                                                                                                                                 |
| Poll results            | P22                   | Reads turnout and permitted totals as text, distinguishes ties/no-votes/no-winner, and keeps private aggregate results separate from the completed voter roster                                                                                                                               |
| Meeting quorum          | P23                   | Shows present / invited and the required percentage as text under a "Quorum met" or "Quorum not met" banner title; it is an indicator and never blocks an action                                                                                                                              |
| Meeting notice banner   | P23                   | Warning banner when the start is sooner than the society's notice days; it states given vs required days and does not block scheduling                                                                                                                                                        |
| Minutes copy failed     | P23                   | After publish, an error banner says the minutes are published but the Documents copy failed, with a Retry button; publishing is never undone                                                                                                                                                  |
| Analytics card          | P27                   | Metric name, module tag, short description, range caption and a "View in" link to the module; trends are a scrollable table with CSS bars, breakdowns a ranked list, today's figures big-number tiles                                                                                         |
| Analytics range         | P27                   | 3 / 6 / 12 months as links with the current one marked; money metrics can switch to "This financial year"; money in ₹ with Indian grouping, missing values "—"                                                                                                                                |
| Event RSVP form         | P30                   | Per flat: Going (with "How many people are coming?") or Not going as a labelled radio group; a live line states "₹X will be added to your flat's bill" or "₹X will be credited back"; full, closed and cancelled states replace the form with text; event list answers name each invited flat |
| Event editor            | P30                   | Contribution type and amount are read-only once published, with a note why; a warning shows when the event has a contribution and `billing` is off; times in IST                                                                                                                              |
| Community item status   | P29                   | Text chips "Awaiting review", "Hidden", "Removed", "Closed" and "Expired" on the author's and admin's views; other residents only ever see approved items; a muted resident sees a banner with the end time and a reason when an action is unavailable                                        |
| Community photos        | P29                   | Up to 3 JPG/PNG photos per post or listing, with help text saying who can see them and "Remove one to add another" at the limit; numbered alt text ("Photo 1 of 3"); links expire after 5 minutes and reload on the next page view                                                            |
| Community mute settings | P29                   | Admin-only controls on the Muted residents page separately allow pending edits, reports and listing renewals while muted; all are off by default and save success or stale-save errors are announced                                                                                          |

---

## 7. Forms

### 7.1 Structure

- Single column everywhere. Group related fields under a `heading` with `space-6` between groups. Use a divider, not a nested card, to separate groups.
- Order fields by the user's mental sequence. Required fields first; optional fields collapsed under "More details" when there are more than 3.
- Forms ≤ 7 fields appear on one screen; longer forms are sectioned with in-page anchor headings (not multi-page wizards) except Bill Generation and CSV Import which are steppers (6.18).
- Field width matches expected content (e.g., amount and pincode are short; descriptions are full-width). Desktop form width ≤ `content-narrow`.

### 7.2 Validation

- Validate on blur for format errors; validate on submit for the entire form. Never show errors for untouched fields while the user is typing.
- Errors are specific and actionable: "Enter a mobile number with 10 digits", not "Invalid input".
- After a failed submit: show the error summary (long forms) and move focus to it once, otherwise to the first invalid field. Preserve everything the user entered.
- Server-side errors that map to a field display on that field; others go to a form-level banner with the reference ID when unexpected.
- Prevent double-submit: submit button loading state plus idempotency on the server (BIL-2, NFR-8).

### 7.3 Specific form guidance

| Form                                 | Guidance                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Login / code (S-01, S-02)            | Email field autofocus; code single field with autofill; resend button shows a cooldown in readable text ("Resend in 0:30", announced at start and end only); generic wording "If this email is registered, a code has been sent. Check your inbox and spam folder."; lockout message shows when to try again; "Use a different email" link |
| New visitor (G-02)                   | Fields in this order: unit, visitor name, mobile (optional if society allows), purpose, people count, vehicle (optional), photo (optional). The photo uploads privately and its path is re-verified on submit. Unit picker remembers the last block. Target: complete in < 30 seconds                                                      |
| Pre-approve (R-02)                   | Name, from/to window (defaults: now → end of day, interpreted in the society time zone), optional vehicle; on success show the **result screen** with the QR and matching code, Copy and Share. Guards can scan with a supported device camera or enter the same code manually                                                             |
| New delivery (G-05)                  | Company (option chips with "Other"), type, unit, photo optional                                                                                                                                                                                                                                                                            |
| Service request (R-05)               | Category (option cards/list), location type segmented (My Unit / Common Area), description (required), photos up to 3, priority (Normal/Urgent switch with text label)                                                                                                                                                                     |
| Charge type / bill generation (A-07) | Stepper: 1 Choose period and charges → 2 Select units → 3 Preview totals (table + count + grand total) → 4 Confirm. Idempotency message in step 3 if bills already exist for the period                                                                                                                                                    |
| Record offline payment (A-07)        | Unit, amount, mode (segmented), reference (required for cheque/bank transfer), date; receipt shown on success                                                                                                                                                                                                                              |
| Submit payment details (R-04)        | UPI reference number (required, letters/digits only, duplicate gives "This reference was already submitted"), optional screenshot (JPG/PNG, 5 MB); amount is read-only and shown above                                                                                                                                                     |
| Payment settings (A-07)              | UPI ID (format check with a clear example), payee name, optional QR; confirm dialog before save; after save shows who changed it and when                                                                                                                                                                                                  |
| Waive / fine / cancel                | Always in confirm dialog with required reason                                                                                                                                                                                                                                                                                              |
| CSV import (A-02, A-03)              | Download template → choose file → validate → preview table with per-row status → confirm → results with downloadable error report. No data is written until confirm                                                                                                                                                                        |
| Society config (D-02, D-03)          | Developer-only; autosave is **not** used. Explicit Save with a dirty-state indicator and a "Discard changes" action; save confirms what changed                                                                                                                                                                                            |

### 7.4 Unsaved changes

Leaving a dirty form (Back, nav, close) prompts a confirm dialog: "Leave without saving?" with Cancel (initial focus) and Leave. Forms for guard entry do not prompt (they are short); they preserve their values only for an in-session resume after an error.

---

## 8. Interaction and Motion

### 8.1 Motion principles

- Motion gives the app life but never hides information. No bouncing, parallax or celebratory effects. No animated numbers for amounts or counts.
- Durations: `motion-fast` 120ms (hover, focus, switch), `motion-base` 200ms (expand/collapse, tab change), `motion-slow` 280ms (sheets, dialogs). Easing: ease-out for entering, ease-in for leaving.
- **Allowed ambient motion (DD-13):** the holographic surface drifts (10s) and its sheen sweeps (5s); a `live-dot` pulses (1.8s) beside text that already states the pending item. Nothing else loops.
- **Entrances (DD-13):** page sections rise into place with a short spring and a 50ms stagger (the `motion` library, `motion/react`) on every page except guard and housekeeping screens, which have no entrance animation. Entrances move and scale only; they never fade, so text contrast is correct at every frame.
- **Hover and press (DD-13):** cards lift by 2px on hover and scale to 97–98% while pressed.
- Animate opacity and transform only. Do not animate layout properties that cause reflow.
- **Reduced motion:** when the user prefers reduced motion, replace transitions with instant state changes (keep focus and state indicators). The holo drift and sheen, live-dot pulse and entrances stop (`MotionConfig reducedMotion="user"` plus CSS rules). Skeleton shimmer becomes a static placeholder.

### 8.2 Specific behaviors

| Interaction                         | Behavior                                                                                                                                              |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Press feedback                      | Immediate pressed state (`brand-hover` or tint) within 100ms of touch                                                                                 |
| Real-time status (visitor approval) | Chip and text update in place; polite live-region announcement ("Visitor approved"); a subtle `motion-base` fade on the chip only                     |
| Guard waiting panel                 | Elapsed timer updates each second visually but is announced only at start, at timeout and on resolution                                               |
| Pull-to-refresh                     | Allowed on resident and guard lists; also always provide a visible **Refresh** button (not gesture-only)                                              |
| Swipe actions                       | Not used in MVP (not discoverable, not accessible)                                                                                                    |
| Long-press                          | Not used for any essential action                                                                                                                     |
| Hover                               | Enhances only (tooltip, row highlight); no instruction or action depends on hover                                                                     |
| Copy                                | Copy button → toast "Copied" and button label briefly "Copied" (text, not colour)                                                                     |
| Optimistic updates                  | Not used for money, entry decisions, approvals or role/module changes (wait for server confirmation). Allowed for read-state (mark notification read) |
| Auto-refresh                        | Guard lists and waiting panels refresh via real-time updates; dashboards refresh on focus; show "Updated 10:42 AM" text                               |
| Scroll restoration                  | Preserve scroll and filters when returning to lists                                                                                                   |
| Haptics / sound                     | Guard console only: a short distinct alert when a resident decision arrives, with a global mute setting. **[DD-03 — Approved 2026-11-09]**            |

### 8.3 Notification (push) UX

- Visitor and delivery pushes are **actionable**: title "Visitor at gate: {name}", body "{purpose} · {unit}", with Allow / Deny actions where the platform supports it and a tap that deep-links to the approval card (R-02).
- Pushes never expose more personal data than needed on the lock screen (name + purpose only; no phone, no photo).
- A stale push (already decided or expired) opens the item showing its **final status**, not an error.

---

## 9. Loading, Empty and Error States

These implement PRD Section 12 visually. Every list, detail and form region must define all three.

### 9.1 Loading

| Situation                                          | Pattern                                                                                                                                                                      |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First load of a list/detail                        | **Skeleton** matching the final layout (rows for lists, blocks for details, tiles for dashboards). Show after 300ms delay to avoid flicker; minimum display 400ms once shown |
| Refresh with existing data                         | Keep content visible, show a thin top progress indicator and a "Refreshing…" text for assistive tech; do not blank the list                                                  |
| Button action                                      | Button loading state (6.1); the rest of the screen stays interactive unless the action blocks it                                                                             |
| Long process (bill generation, CSV import, export) | Progress bar with percent and status text, runs in the background; user can navigate away and return to see status (11.3)                                                    |
| Payment submission                                 | Submit button loading state, then the **Awaiting confirmation** result screen (never shown as Paid until an admin confirms)                                                  |
| Images                                             | Reserved aspect-ratio box with `surface-sunken` placeholder; no layout shift                                                                                                 |
| Whole app / route                                  | Skeleton shell (top bar + content skeleton); no full-screen spinner                                                                                                          |

Rules: skeletons never contain fake numbers or zero counts; spinners always have an accessible name ("Loading visitors"); a request not complete after 10 seconds adds a "Still working…" line with a Cancel/Retry option.

### 9.2 Empty

Anatomy: small line icon (32px, `ink-muted`), one-line heading, one-sentence explanation, optional primary action if the role may perform it. Unframed (no card border), centred in the region.

| Context                     | Heading                      | Support line                                     | Action              |
| --------------------------- | ---------------------------- | ------------------------------------------------ | ------------------- |
| No visitors today (guard)   | No visitors today            | New entries will appear here.                    | New Visitor         |
| Resident visitor history    | No visitors yet              | Pre-approve a guest to get started.              | Pre-Approve Visitor |
| Dues all paid               | You're all paid up           | No dues right now.                               | View Receipts       |
| No requests                 | No requests yet              | Report a problem with your unit or common areas. | New Request         |
| No notifications            | You're all caught up         |                                                  |                     |
| Filtered results empty      | No results for these filters | Try changing or clearing filters.                | Clear Filters       |
| Admin: no units             | No units yet                 | Add units or import a CSV to begin.              | Import Units        |
| Developer: no errors        | No errors for this filter    |                                                  |                     |
| No permission for an action | Hidden, not empty            |                                                  |                     |

Rules: distinguish **empty** (nothing exists) from **filtered-empty** (exists but filtered) from **no access**. Never show an empty state with a button the user's role cannot use.

### 9.3 Error

| Error type                                     | Pattern                                                                                                                                                                                              |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Field validation                               | Inline (6.2, 7.2)                                                                                                                                                                                    |
| Recoverable request failure (network, timeout) | Inline region error: icon, "Couldn't load {thing}", reason in plain words, **Retry** button; previously loaded content stays visible if present                                                      |
| Unexpected server error (5xx)                  | **Error panel** with heading "Something went wrong", sentence "We've recorded this", **Reference ID** (`code` chip + Copy), Retry, and Back; logged per LOG-1/LOG-2                                  |
| Offline                                        | Persistent banner "No connection. Changes can't be saved." Actions needing the network are disabled with the reason stated; auto-retry on reconnect with a polite announcement                       |
| Session expired                                | Full-page notice "Your session has ended" and **Sign In**; returns the user to the original destination after sign-in                                                                                |
| Permission denied                              | Page: "You don't have access to this", Back to Home. No details about what exists                                                                                                                    |
| Not found (404)                                | "We can't find that page", Back to Home                                                                                                                                                              |
| Module disabled                                | Page: "This feature isn't enabled for your society", contact-admin text; reached only via stale links/bookmarks                                                                                      |
| Society suspended                              | Banner on every page: "{Society} is suspended. You can view but not change data." with contact; actions disabled with reason (PRD D-07)                                                              |
| Payment rejected                               | Status chip **Rejected** with the admin's reason in plain words and a **Resubmit** button; the bill stays Due                                                                                        |
| Payment awaiting confirmation                  | Result screen: "Submitted. Your admin will confirm after checking the bank statement." with the submitted reference, date and a link back to Dues                                                    |
| UPI details missing                            | "Payment details are not set up yet. Please contact your admin." Pay Now is hidden; admin sees a banner with a link to Payment Settings                                                              |
| Gate-critical failure (guard)                  | High-contrast banner: "Can't reach server" with Retry and a persistent instruction to call the resident; **never** silently drops a logged visitor entry; unsent entries remain on screen until sent |
| Bulk/job partial failure                       | Result list: succeeded count, failed rows with reasons, downloadable error report, safe Re-run                                                                                                       |
| Upload failure                                 | Per-file error with Retry/Remove; other files unaffected                                                                                                                                             |

Error copy rules: say what happened, what it means for the user's data, what to do next. No codes or stack traces for non-developers. The reference ID is the only technical detail shown. Errors are never auto-dismissed.

### 9.4 Stale and conflict states

- Decision already made by another approver: show final status with "Already {approved} by {name}".
- Expired pre-approval code: distinct messages for Invalid, Expired, Already used (VIS-6).
- Concurrent edit: "This was changed by someone else. Reload to see the latest." with Reload; form input is preserved to copy.

---

## 10. Responsive Behavior

### 10.1 Principles

Mobile-first. Build for 320px and enhance upward. Every journey is complete on a phone, including admin tasks (generate bills, assign requests, record payments).

### 10.2 Adaptation rules

| Element      | `compact`                                                               | `medium`                             | `expanded`                                         |
| ------------ | ----------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------- |
| Navigation   | Bottom tabs + More                                                      | Bottom tabs or rail                  | Sidebar (admin/dev), left rail (resident)          |
| Page header  | Title only; actions below title as full-width buttons or in an overflow | Title + actions inline               | Title + actions inline; breadcrumbs for deep pages |
| Lists        | Stacked list items                                                      | Stacked or two-column for dashboards | Table (admin) / centred list (resident)            |
| Dashboards   | Single column of stat tiles (2-across for small tiles)                  | 2–3 columns                          | 3–4 columns                                        |
| Forms        | Full width, single column                                               | Constrained to `content-narrow`      | Constrained to `content-narrow`                    |
| Filters      | Bottom sheet                                                            | Popover                              | Popover; applied chips visible                     |
| Detail pages | Single column; sections stacked                                         | Single column                        | Main + side panel (facts/actions) at ≥ 1280px      |
| Dialogs      | Bottom sheet (full width, 90dvh max)                                    | Centred dialog, 560px                | Centred dialog, 560px                              |
| Tables       | Stacked rows; 2D tables scroll inside container                         | Table                                | Table                                              |

### 10.3 Rules

- Sticky bottom action bars (e.g., guard submit, bill pay) respect safe-area insets and the on-screen keyboard; if space is insufficient, revert to inline flow. They never cover the last field, an error, or the focused control.
- Layout reflows at 200% text and 320px width with no loss of content or function and no page-level horizontal scroll.
- Orientation: both supported; guard console works in landscape tablets mounted at the gate.
- Print: bills and receipts print via a dedicated light, ink-saving layout (logo, society, unit, line items, total, payment info). Chrome (nav, buttons) is not printed.
- Low-end devices: no layout depends on blur, shadows or large images; images are size-constrained and lazy-loaded; no animation required to understand state.
- Browsers per PRD NFR-14.

---

## 11. Cross-Cutting UX Patterns

### 11.1 Permissions in the UI

- Authorisation is enforced server-side; the UI additionally **hides** actions the role cannot perform. Do not show disabled controls to explain missing permission, except for the read-only **committee** and **suspended society** states, where controls are visible but disabled with a banner stating why.
- Role/permission changes take effect on next navigation; a user whose access was removed sees the session-expired or no-access state, not a broken screen.

### 11.2 Multi-society

The society switcher (top bar / More) lists societies with the user's role in each. Switching reloads the shell, navigation and data for that society and announces the change ("Now viewing {Society}").

### 11.3 Background jobs and exports

Bill generation, CSV import and exports run as jobs. A "Jobs" indicator (admin top bar, expanded; More menu, compact) lists recent jobs with status chips, progress and results. Completion produces an in-app notification. Results persist until dismissed.

### 11.4 Confirmation levels

| Level          | Use                                                                                                               | Pattern                                                                                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| None           | Reversible, low-risk (mark read, filter)                                                                          | Immediate                                                                                                                      |
| Toast          | Low-risk creates (raise request, copy)                                                                            | Toast                                                                                                                          |
| Confirm dialog | Irreversible or consequential (waive, cancel, deactivate resident, publish bills, guard override, record payment) | Dialog with consequence and explicit action label                                                                              |
| Confirm dialog | Developer-only high-impact actions (suspend/archive society, disable module with active users or pending items)   | Standard confirmation states the consequence and explicit action; no text entry is required. **[DD-09 — Approved 2026-11-09]** |

### 11.5 Developer-visible diagnostics

- Every page has a discoverable, non-intrusive way to obtain the current **request/session ID** (More → Help, copyable) so a user can report an issue even without an error screen. **[DD-04 — Approved 2026-11-09]**
- Error panels always show the Reference ID (Section 9.3).
- **Released (P65, [DD-17](#dd-17)):** error panels gain a Copy button and **Report this problem**; Help shows the copyable ID, **Contact support** (12.26) and a link to the public Help Centre. Owner walkthrough and live support enablement remain separate.

### 11.6 Content and data display

- Names: as entered, never uppercased. Phone numbers: masked (`+91 98••• ••210`) in lists visible to roles not needing the full number; full number where an action needs it (e.g., guard "Call Resident").
- Relative time ≤ 24h ("12 min ago"), absolute afterwards; absolute time always available in text.
- Units are shown as `Block A · 101` consistently. Money as `₹` with grouping and always two decimals in billing contexts.
- Do not show internal IDs except reference IDs, receipt numbers and codes meant for users.

---

## 12. Page-Level Layout Guidance

Screens use PRD IDs. Layouts describe structure and priority, not pixel specs.

### 12.1 Public and Auth (S-01 – S-05)

- Single centred `content-narrow` column on `paper`; logo and product name at top; no marketing content.
- **S-01 Login:** title, email field, Primary "Send Code", short privacy/terms text with links. **S-02 Code verification:** masked email, single code field, Primary "Verify", resend with cooldown, "Use a different email" link, hint to check spam. **S-03 Society picker:** list of societies (name, role) as option rows; remembers last choice. **S-04 Self-registration:** society and unit pickers, name, relationship; on submit a result screen "Waiting for approval" with what happens next. **S-05 Developer login:** visually distinct (dark header, "Developer Console" label), email, password, MFA code step.

### 12.2 Guard (G-01 – G-06)

- **G-01 Gate home:** top bar with society and guard name; four large action tiles in a 2×2 grid (New Visitor, New Delivery, Validate Code, Staff Entry [P2, shown only if enabled]; tiles reflow when modules are disabled, remaining tiles grow to fill the row); beneath: "Waiting for response" list (live), then "Inside now" count linking to G-04. Tiles show pending counts.
- **Shared gate account (when the society chooses it):** the top bar shows a **Handled by** control. The guard picks their name from the admin-maintained guard list when starting a shift, or enters their personal PIN if the society chose PIN mode (4–6 digits, numeric keypad, masked, wrong-attempt lockout message). The current guard's name is shown on every entry screen so it is always clear whose name will be recorded. Switching guard takes one tap.
- **G-02 New visitor:** one screen form (7.3), sticky Primary "Notify Resident" bar. After submit → waiting panel (6.20): status chip, elapsed time, resident unit/name, fallback actions after timeout. Result states: Approved (big success banner, **Let In** primary → marks check-in), Denied (big danger banner, **Done**), No response (warning banner, **Call Resident** and **Allow By Guard** with required reason if enabled).
- **G-03 Validate code:** allow the guard to scan the QR or enter its 6-digit code manually; Primary "Check Code" for manual entry. Show the result with visitor details and **Check In**, or a specific failure message (Invalid / Expired / Already used).
- **G-04 Inside now / today:** segmented (Inside Now, Today, All); list items with name, unit, time in, duration, "Still inside" chip when overdue; trailing **Check Out** button (56px).
- **G-05 Deliveries:** form as 7.3; list of waiting responses and **Uncollected parcels** section with Mark Collected. MVP+ (A-14): a read-only **Expected deliveries** card above the waiting list shows unit, platform and time window of resident pre-announcements.
- Guard UI uses `guard-action` text and 56–64px targets, high-contrast status banners with large icons, minimal reading, and never relies on small text. Pending-count badges and live updates are central.
- **G-06 Staff entry (P12):** select a destination unit, find linked domestic staff or enter a staff code, then use an explicit Check in / Check out action. Show the unit-only or society-wide blocked warning without exposing phone or ID details. Keep entry as the primary action and targets at least 56px.

### 12.3 Resident (R-01 – R-08)

- **R-01 Home:** greeting line (name, unit), then an **Action needed** region (pending visitor/delivery approvals, amount due) only if non-empty, then module shortcuts (large icon buttons, max 2 columns on `compact`) generated from enabled modules, then recent activity. Dues hero appears first when `billing` is enabled and there are dues. The amount is the exact total of open bills across the resident's active units, not a limited bill page; a submitted payment is not deducted before confirmation. Visitor and delivery actions appear only for the resident's approver units while the response is still open. The latest five activity items are the most recently changed visitor and delivery entries for the household, household bills, and service requests the resident created, with module labels and current status. Include only enabled modules and the active society, even for people who also have a staff role. Show a clear no-unit state rather than suggesting an unknown balance is paid. **[Option C — approved for implementation 2026-11-20]**
- **R-02 Visitors:** segmented (Today, Upcoming, History); primary action "Pre-Approve Visitor" (floating on compact is **not** used; button sits in the page header/top of the list). Approval deep link opens the Visitor approval card: Allow/Deny pair at the bottom within thumb reach. MVP+ (A-10): a **Frequent visitors** card saves a name (and optional vehicle) per unit; each saved visitor has a one-step **Pre-approve** form (from/until) and a **Remove** button with the visitor's name in its accessible label.
- **R-03 Deliveries:** list with response buttons on pending items; **Delivery preference** setting shown as option cards on a settings sub-page. MVP+ (A-14): an **Expected deliveries** card lets a resident pick unit, platform and window (society timezone shown as help text) and lists upcoming announcements with **Cancel**.
- **R-04 Dues:** Amount due hero → Pay Now (Primary) → bills list (Due, Overdue, Paid chips) → ledger and receipts under tabs (Bills / Ledger / Receipts). Bill detail shows line items as a definition list with a total row, due date, status and PDF download. **UPI payment screen** (opened by Pay Now): exact amount; society payee name and UPI ID with a Copy button; QR code; "Pay with UPI App" button on phones; a visible line "UPI details last changed on {date}"; then a short form for the UPI reference number (required) and an optional screenshot, with Primary "Submit Payment Details". After submitting, a result screen shows Awaiting confirmation. Rejected submissions show the admin's reason with Resubmit.
- **R-05 Requests:** list (status chips, category, last update) with "New Request" at top; detail shows summary, status timeline, comment thread (chat-like but left-aligned list, newest at bottom), attachments, and the rating/reopen prompt after resolution. Show the comment composer only to the requester, admin or assignee; other residents viewing a common-area request can read the thread but cannot comment. MVP+ (D-17): common-area requests show an upvote count and a toggle button (**Upvote** / **Remove upvote**, `aria-pressed`) on the list and detail; voting is hidden once a request is closed or rejected.
- **Notices (P11):** the resident board lists pinned notices first. Each `NoticeItem` shows the title, a two-line body preview, the author and time, and chips for **Pinned**, **Edited** and **New** (unread). A pinned notice has a brand-coloured border. Opening a notice shows the full body, an attachment link and the expiry, and records the read. Managers use `/admin/notices` with Current and Archive tabs (P53 adds Planned; Section 12.21), where each item also shows the audience and "Read by N". The detail page shows "Read by X of Y", Edit, Pin/Unpin and Withdraw (with confirmation). The compose form has the title, body, audience radios (all, chosen blocks, owners), the DatePicker for an optional expiry with **Remove expiry**, an optional attachment and, when creating, **Pin to the top as important**. Withdrawn and expired notices show **Withdrawn** or **Expired** chips in the archive.
- **R-08 Household:** members list with relationship, approver toggle (switch with text), and Invite action (owner/primary only).
- **Guest pass share (VIS-11, P62.7):** each active pre-approval card and the post-create confirmation show **Share** (opens the phone's share sheet with the message and, where supported, the QR image) and **Copy**; where the share sheet is missing, **WhatsApp** and **Email** links open the person's own app with the message filled in. A short status line confirms "Copied" or "Share opened"; it never says "Sent".
- **Call gate (CORE-52, P62.8):** a Secondary button with a phone icon on resident Home and Visitors and on admin, committee and housekeeping Home, shown only when the society has saved a gate number. One number dials directly (`tel:`); two or three open a small list of named gates. Admins edit up to three named numbers in the gate settings on the Guards page.

### 12.4 Admin and Committee (A-01 – A-12)

- **Society Structure (P36):** the **Building layout** card sits above the existing block and unit management cards. Admins draw each building; committee members open the same screen from **Building layout** in their menu and see the drawing read-only, without the management cards. Unit numbers in the management list open the admin-only Unit 360 workspace. Unit 360 shows Core occupancy, live permitted Billing/Parking/Documents records, measured-area history, private vacancy follow-ups and the unit's layout spot. In the measured-area form, group the short decimal fields side by side when space permits and stack them on narrow screens. Disabled or denied sources show Unavailable; read-only societies hide edit controls.
  - **Building drawing:** choose **Building** to show one building as a front view: a roof, floors from the top floor down to Ground, basements below, then a foundation. Each floor row has its name on the left and one box per spot: unit spots show the placed unit number or a dash when free; parking, amenity, shop/commercial and service-room spots show their name; blank gaps are dashed. A whole-floor use (for example stilt parking) is one wide box. A duplex unit is one box spanning its two floors. A summary line counts floors, basements, placed units and free spots, and a legend explains the box styles. The drawing scrolls sideways inside its card on narrow screens; the page itself never does.
  - **Editing (admins):** **Edit layout** turns on editing. **+** on the roof adds a floor on top, **+** at the end of a floor adds an empty unit spot, and **+** under the building adds a basement; each **+** names its action on hover and focus. Selecting a floor name or any box opens a popup; there are no separate edit icons. The floor popup sets an optional floor name, the floor use (separate spaces or one whole-floor use), the whole-floor name, copying this floor's layout to a range of floors, and removing the floor (top floor or lowest basement only; never Ground). The spot popup sets the space type, an optional display name, duplex on/off, move left/right and remove. Without a name, a box shows its translated space type; a whole-floor box shows “Type · Name” only when the name adds something beyond the type. Floors or spots holding placed units or duplexes cannot be overwritten, retyped or removed; the popup explains why. **Add building** asks for a name, ground-floor use, floors (0–99), spots per floor (1–20) and basements (0–5), then drafts a regular shape to adjust. Nothing is saved until **Save building**; **Cancel** discards the draft. **Archive building** is refused while units are placed in it. New spots are empty positions, never unit records.
  - **Placing a unit (Unit 360):** the **Place in building layout** card shows the current spot, a **Building** choice and the same drawing in pick mode where only free unit spots (and the unit's own spot) can be selected. Choosing a spot asks for confirmation because placing also sets the unit's building and floor. **Remove from spot** clears the placement. Changing a unit's block or floor elsewhere removes its placement.

- **A-01 Dashboard (`/admin`, P43.1):** for admins and committee only; housekeeping supervisors use `/housekeeping` as their home and have no Dashboard link. Stat tiles (only for enabled modules) in a grid: Visitors today, Still inside, Open requests, Overdue requests, Collected this month, Outstanding. Below, a **Next meeting** card, then two columns on `expanded`: **Needs attention** (units with overdue bills as a count, payments to confirm, AMC contracts in the urgent band, low stock with the out-of-stock count, tenancy follow-ups, pending registrations) and **Society activity** (recent requests, notices, meetings and registrations from the last 30 days, each linking to its record). Admins also see **Admin actions**: allow-listed admin and committee actions from the last 7 days showing the action, role and time only, never names or details. Tiles and rows are links to pre-filtered lists. A section whose module is off is omitted; a section that fails shows **Unavailable** with **Retry**, never zero. Suspended societies show a read-only banner. No decorative charts in MVP.
- **List pages (A-03, A-05–A-08, etc.):** page header (title, primary action, secondary actions in overflow), toolbar (search, Filters, Export if permitted), table (6.12), pagination (6.13).
- **A-07 Billing:** page uses tabs: Bills, Charge Types, Payments (with a **Review queue** of UPI submissions showing reference, amount, screenshot and Confirm / Reject with a required reason; submissions waiting beyond the alert days are flagged), Fines, Reports, Payment Settings (UPI ID, payee name, QR image; saving needs a confirm dialog stating that admins and committee will be notified). Bill generation is a stepper opened from the Bills tab (7.3). Unit ledger opens in a side panel (`expanded`) or full page (`compact`). Record Payment and Add Fine open in a dialog/sheet.
  - P7A exposes only Charge Types and Payment Settings, with a read-only summary of developer-managed billing rules. Unimplemented bill/payment/report tabs and resident payment actions stay hidden. QR upload failures must be retried or removed before saving; abandoned uploads can be removed explicitly. Payment-detail saves require a focused confirmation showing the proposed UPI ID and payee, retain entered values on failure, and show one persistent outcome after success.
  - P37: Charge Types shows the occupancy rule and asks for a base and rate only for Percentage of Maintenance. The bill stepper lists omitted lines with reasons and tells admins when a move-in date must be confirmed before billing. Estimate is a read-only tab for admins and committee with area, occupancy and optional custom amounts; show a clearly marked estimate and list exclusions separately. Reports adds payment-mode, wing and bill-status aggregates and labels unapplied credit with its current as-of date. Use the existing loading, empty, error, permission and export patterns.
- **A-08 Requests:** table with status, category, unit, assignee, SLA due (overdue highlighted with danger chip), detail with assign control (select + "Assign" Primary), status change segmented control, internal comment thread. MVP+ (D-17): a **Sort** select (Overdue first, then newest / Most upvoted) and an upvote count caption on common-area rows.
- **Settings pages:** two-column on `expanded` (section nav left, form right); single column on compact.
- **Language availability (P33, D-67):** show the Hindi control in Society settings only after the developer enables Language Support. Admins can change it; committee members see a read-only status. English is always available. If either the module or society setting is off, signed-in society screens use English and saved preferences remain unchanged. When the module is off, tell admins to ask the platform developer to enable it.
- **Managing-body name (CORE-40, P54.13):** Society settings → Society profile offers Association (default), Committee, Managing committee, Board or "Other" with a text field (1–24 letters or spaces). Saving shows where the name appears (the place picker and headings). Committee members see it read-only.
- **Module settings opened to admins (MOD-8):** each appears in the society's admin Settings under its module; settings the developer has not opened never appear there.
- **Feature list (CORE-38, P55.6):** under Settings & help, one row per module with its description and On/Off text; off rows show "Ask for this feature" (admins only) opening a sheet with an optional note (500 characters) and, once sent, the request's status chip (New, Agreed, Declined).
- **Bulk import (CORE-43, P56):** one stepper (7.3) for every list: 1 Download template, 2 Upload CSV, 3 Check (table of rows with errors named by row and column; Save is disabled until there are none), 4 Save all. Files stay at most 512 KiB and 2,000 rows. The result names the count saved and links to the completed job/audit entry. One database conflict cancels all rows. Units, residents, opening dues, vehicles, staff and assets use the same component. Opening dues show the date they apply from and warn that this import can run once.
- Committee: same layouts, with action controls absent (read-only) and a persistent "Read-only access" banner where the role has partial write.
- **Notice reach (NTC-6, P58.3):** under the audience choice on the notice form, a polite live text line "Will reach N people in M flats" that updates with the audience; scheduled notices add "as of now".
- **Change history (LOG-9, CORE-46, P59):** under Settings & help. A filterable list (date range and module category) with one row per current society audit action: action, category, actor name/role and time. Operational rows show no `before`/`after` payload; settings rows show only redacted values, with sensitive fields reading "Hidden". Admin-editable settings from the last 30 days show **Undo** only when the current stored value still matches that event, no later admin/developer settings write occurred, all changed keys remain admin-editable and an existing module-specific save function supports the restore. Undo opens a confirmation dialog (11.4) and writes a normal settings audit event, so an undo can itself be undone. UPI/payment details never show Undo. Committee members (when switched on) see the same list with no Undo.
- **Role preview (CORE-47, P59.5):** under Settings & help, a role picker (Guard, Resident, Committee member, Housekeeping supervisor) above a framed, phone-sized picture of that role's Home, tabs and menu groups, with a persistent "Preview only — nothing here can be opened" banner. Inside the frame, nothing is focusable except the frame's own scroll region; a text list beside it names the visible menu items and actions for screen-reader users.
- **Reports hub (CORE-48, P60.1):** under Today, one page of cards grouped by topic (Money, Gate, Upkeep, Community), each with the report name, one-line description and a link to the existing page.
- **What's new (CORE-49, P60.3):** a list of the developer's published posts, newest first, for admins and committee members. Each has title, date and body, optional local page link, and "New" text until marked read. It is reached from the account menu and Settings & help; there is no email or push.

### 12.5 Developer Console (D-01 – D-09)

- Distinct shell (DD-13, owner option B 2026-11-27): the console uses the Holo look and follows the person's Light/Dark choice, but its top bar carries a 4px teal top edge and a teal "Developer Console" badge, and its one headline card uses the teal holographic variant (2.7), so it is never confused with a society's admin view in either theme. Selected society is always shown in the bar with its status chip.
- **Developer and admin settings are separate (PRD MOD-7, D-92):** the console holds only what the developer agrees offline with a society (onboarding, module switches, developer-only module settings). It may reuse the app's components and tokens, but never admin screens or admin actions. Admin Settings pages hold only what the society decides for itself and never show a developer control; admins may see a module's On/Off state as plain text.
- **Feature requests (CORE-38, P55.6):** requests sent by admins from the feature list appear in a console list with a count badge of New requests; each row shows society, feature, note, who asked and when, and a status control (New, Agreed, Declined) whose value the admin sees on their feature list.
- **Onboarding record (CORE-39, P55.8):** per society, the stage chip (Agreed, Setting up, Live, Paused), agreed modules, go-live date, contact person (name, phone, email), private notes (up to 1,000 characters), the Getting started steps read-only, and the residents-joined percentage for that society (default 75%). These details never appear on admin screens.
- **Default quick-action tiles (CORE-37, P54.12):** one list per role (admin, committee, resident) for all societies, plus an optional per-society override on the society page, each with "Reset to all-society default". People who pinned their own tiles are unaffected.
- **Admin-editable settings (MOD-8, P54.14):** on each society's Modules page, every module setting has an "Admins can edit" switch (with On/Off text), confirmed and audit-logged like a module toggle.
- **Import (CORE-43, P56):** the society page offers the same CSV import flow as admins (template, preview, all-or-nothing save), run through console actions and recorded as the developer's. There is no source-app picker or switching wizard ([D-107: Competitor-specific migration](./PRD.md#d-107)).
- **Committee change-history switch (LOG-9, P59.2):** on the society page, a "Committee can see change history" switch with On/Off text (default Off), audit-logged.
- **Audit viewer (D-06, P59.3):** opens with a society picker and no "All societies" option; entries appear only after a society is chosen.
- **Residents can see (MOD-9, P60.2):** on each society's Modules page, every optional module gets a "Residents can see" switch (default On) next to the module toggle. Core stays available. The developer controls each module independently; no package is forced. Changes are audit-logged, remove every resident entry immediately and refuse resident server reads/actions.
- **Usage overview (LOG-10, D-08, P60.4):** a table of this copy's societies with count columns only, sortable, with a stacked layout on compact and a note that figures cover this copy only. A figure that fails shows **Unavailable**, never zero.
- **What's new posts (CORE-49, D-09, P60.3):** a list with New post, Edit and Withdraw; each post has title, body, optional in-app link and publish date.
- **D-01 Societies:** table (name, city, status chip, plan, enabled-module count, last error time). Primary action "Create Society".
- **D-03 Modules (Society Config):** list of module toggle rows (6.20), grouped "Core (always on)" and "Modules". Each row: name, one-line description, switch with On/Off text, last changed by/at, "Settings" link when the module has settings. Changing a switch opens a confirm dialog stating the effect ("Residents and guards will stop seeing Visitors immediately. Data is kept."); active users or pending items do not change the standard confirmation pattern (11.4). Save is per toggle, not batched.
- **D-05 Error Log Viewer:** filter bar (society, module, severity, status, date range, user, text) and a **reference ID lookup** field prominently at top; table (time, severity chip, society, module, route, message, status) with monospace message; detail opens as a side panel (`expanded`) or page (`compact`) per 6.20; actions Resolve / Ignore with optional note; bulk resolve for same-message groups is out of MVP.
- **D-06 Audit Logs:** same pattern, columns: time, society, actor, action, entity, summary; before/after values in the detail as a two-column diff list.
- **D-07 Health:** stat tiles (errors last 24h by severity, top 5 failing routes, society error counts) linking to pre-filtered D-05.
- **D-10 Demo data (PRD DEMO-6, P61; verified locally 2026-12-03, demo portals only):** a single card that never appears on real society hosts or the live console. It appears in the developer portal of `demo-homeish` (public demo) and of `beta-homeish` (beta demo), each acting on its own database. It shows a "Reset on schedule" switch with On/Off text, weekday checkboxes (default Monday), the fixed time "about 5:00 AM IST" as plain text, a **Reset now** button and the last run (time, result chip, short message). The card title names which demo it controls ("Public demo" or "Beta demo"). **Reset now** uses the standard confirmation (11.4): "This deletes every demo record and file and signs out everyone using the demo. Real societies are not affected." While a reset runs, the button is disabled with a spinner; a failure shows the error panel with its reference ID and keeps queued file cleanup for retry.
- **D-11 Environments (PRD DEMO-10, P61; verified locally 2026-12-03, every developer portal):** a read-only card on the portal home with four rows: Live, Public demo, Beta and Beta demo. Each row shows the name, the address as a link that opens in a new tab, the branch and database name in caption text, and a status chip with text ("Up" / "Not responding" / "Checking"). The row for the portal you are in is marked "You are here". No buttons other than the links; nothing here changes another environment.

### 12.6 Cross-module pages

- **Notification inbox (S-11):** list items grouped Today / Earlier; unread indicator dot plus visible text for assistive tech; tapping opens the deep link and marks read; "Mark all read" in header.
- **Profile (S-12):** read-only facts (name, mobile, society, role, unit) and editable name/photo, font preference (Homeish fonts or device default) and account language (English or Hindi); for people with more than one place, a **Starting place** choice (last used on this device, the default, or a fixed place; CORE-35) and, for residents with several flats, "Show all my flats together" (CORE-36, P56); sign out at the bottom; "Help and support" with copyable session ID (11.5).
- **Error / no-access / module-disabled (S-13):** full-region states per 9.3.

### 12.7 Staff management (P12)

- **R-06 My staff:** unit-linked staff, pending registration state, same-month entry/exit history and an explicitly confirmed unit-only block for today. Registration asks for a photo, name, phone, role and optional ID type/last four; it never asks for a full ID document.
- **A-13 Staff:** add/edit staff, assign domestic staff to units, block profiles society-wide, review pending unit links (including duplicate matches), configure the default-on approval requirement and record or correct one society-staff shift status per date.
- The guard screen is deliberately minimal: staff name, portrait, role and access warning only. Avoid showing contact or ID data in guard cards and action responses.
- **Employment and notes (P48, D-68):** society-staff edit forms add an **Employment** fieldset (department, designation, type, joining date, weekly off, status; exit date appears and is required only for **Left**). Lists show **On notice** and **Left** as word chips; Left also shows the blocked state. A society-staff detail panel adds **Performance notes**, newest first, with category, rating as text ("4 out of 5"), follow-up date and Open/Closed. Admins add, edit their own and delete with confirmation; committee members see the same panels under a single page-level **View only** banner, with phone and job role but no photo or ID details. Domestic staff show no employment or notes controls.

### 12.8 Housekeeping inventory, AMC, amenities and tenancy (P13–P15, P18)

- Inventory cards show exact current/minimum stock, low-stock state, append-only entry controls and dated reports. Admin/supervisor controls include optional receipt costs; committee views are read-only. Corrections are signed adjustments, never edits.
- AMC cards show expiry state, private contract details, linked renewals and visit history. Admin corrections are versioned/audited; committee controls are absent. Documents use short-lived private links. Service-request detail gives residents only an asset label.
- Amenity definitions use repeatable weekday/time fieldsets and exact fee inputs. The date picker shows exclusive slots, the 24-hour lead and guest limit. Each booking explicitly acknowledges current rules. Household booking cards retain original time, fee and accepted rules after schedule edits. Administrator cancellation asks for a reason and confirmation; any fee receives a full ledger credit.
- **P35.8–P35.9 deposits (D-84 implemented and verified locally 2026-11-23):** Society Settings → Amenities offers the default `per_amenity` payment-before-confirmation policy or `immediate`; each amenity can opt in and set a standard deposit. The booking shows its snapshotted terms. In the default mode, the reserved slot is labelled **Awaiting deposit** with received and remaining amounts; a resident sees **Confirmed** only after full receipts. In immediate mode it confirms as usual and shows the outstanding deposit. An admin may override the amount only before confirmation and before any receipt. The deposit and usage fee appear as separate amounts.
- Admins record external partial receipts and refunds against a P16 account, and record a post-booking deduction with a reason and private evidence. The detail shows the append-only event history and the remaining held amount. Cancelling either a pending or confirmed booking requires refunding all received deposit money; it cannot be deducted, and the existing usage-fee credit stays separate. Admins manage, committee members read and active residents of the booking's unit read their own breakdown and evidence; other residents and guards see none.
- P16/P41 views show held-deposit receipts/refunds separately from income and expenses; retained deductions appear as a non-cash Other income reclassification, outside cash totals. P42.5 budget actuals include that retained amount under Other income. The booking, receipt, refund, evidence and report views retain distinct loading, empty, error, denied and success states; saving or retrying never suggests payment happened unless an admin recorded it.
- Navigation comes from current membership roles and enabled modules. Read-only committee shells omit write permissions. Edit controls remount when their optimistic version changes; booking acknowledgement resets when the date, rules version or slot changes.
- Tenancy (P18) uses the existing role shells: resident/owner requests and private detail, administrator/committee schedule and administrator private detail, and a status-only guard schedule. Lists use shared responsive tables, status filters and exact-total pagination. Committee and guard views load no tenant selectors or private details. Disabled, denied, suspended/read-only, loading, empty, filtered-empty and error states remain distinct.
- P36 summarizes the effect at completion, recorded agreement expiry, required proof and retained NOC availability on existing private move details. Missing retained files do not establish noncompliance. Committee and guard schedules remain unchanged.
- Move forms choose an existing tenant/invitation, configured unit label, society-local future window, agreement expiry and optional existing amenity booking. Proofs are private, immutable PDF/JPG/PNG up to 5 MiB; rental agreement is mandatory, police proof only when enabled, and government ID copies are prohibited. The detail page separates owner consent, scheduling approval and confirmed actual completion; access changes only on completion. Consequential decisions require confirmation, rejection/cancellation requires a reason, dues states never describe disabled Billing as cleared, and issued NOCs and immutable history remain available to authorised readers.
- Proof controls show upload and attachment as separate states, retain recoverable errors and reference IDs, allow retry/removal before attachment, and ignore cancelled or superseded upload results. Private links are requested on demand and removed after their returned lifetime, never embedded permanently in list data.
- Development-only fixtures exercise these controls with synthetic in-memory state. Tenancy injects all actions and keeps default file transport in memory; automated tests explicitly opt into intercepted HTTP and block unmatched hosted requests or real Server Actions. Browser checks cover 320/390/768/1280-pixel reflow, accessibility, lost-response retries, exact pagination, stale-proof recovery, consent/completion separation, dues/NOC failures, preserved AMC history and amenity fee/rules/time snapshots.
- **P51 and P35.10–P35.12 (D-78; on beta/testdb 2026-11-22, owner UAT and legal review pending):** Admin Tenancy has a **Transfers** tab beside moves. Before first use, an admin sees a warning that this is a tracker, not legal or title advice, and acknowledges it once for the society. A case page shows a stage stepper (Received → Documents checked → Committee decision → Dues cleared/handover agreed → Completed, or Rejected/Withdrawn), the seller and buyer parties, the committee decision with conditions and follow-up dates, and the edit history. A dues panel on move-outs and cases always shows "as of" time and one of three states: no dues, dues owed (bills or total), or not checked because Billing is off. When dues are owed, the admin can start a handover: review the snapshot, choose the responsible party, add the note, files or consent the settings require, and approve with confirmation. Certificate issue shows the kind, full wording and number preview before confirmation; issued certificates show number, kind and a "superseded by" link where relevant. Committee sees the same screens read-only without buyer contact details; parties see only their own case and certificate in their resident Tenancy view. Loading, empty, filtered-empty, denied, disabled, error and suspended/read-only states stay distinct.
- **P52 (D-79; on beta/testdb, owner UAT pending):** Existing Tenancy pages show move progress from P18/Core, with optional verification and limited agreement metadata in the private move detail; no duplicate identity fields or ID copies. The admin parking page has the three slot condition states and vacancy/vehicle counts; committee is read-only and no vehicle numbers are shown. The Amenities pages have a society-local month calendar of confirmed bookings. All active residents can view availability; an admin setting under **Society Settings → Amenities** defaults to anonymous availability and lets admins choose name or name plus unit. Each identity field follows P17 Directory visibility, and hidden/unavailable fields remain hidden. The existing date picker stays anonymous for other units. Same-amenity overlap is a data-integrity warning only. A source-linked Facilities section on `/admin/amenities` lets admins record activity against existing P15/P28/P14/P13 sources; admin/committee report access follows each source's permissions and retention. Disabled, denied, loading, empty, filtered-empty and error states remain distinct.

### 12.9 Documents, parking and emergency SOS (P19–P21)

- **Documents (P19):** residents open `/documents` to browse folders they may see and their unit's documents, including read-only tenancy NOCs when Tenancy is on. Each P19 download is requested on demand, audited and opened through a short-lived link; NOCs use the existing private Tenancy download. Residents see only the current P19 version. Admins use `/admin/documents` to add, rename and archive folders, set each folder's audience (all residents, owners only, committee and admins), publish folder or unit documents (all occupants or owners only), add versions and archive or restore documents and versions; committee members get the same view read-only with version history. Files are PDF/JPG/PNG up to 5 MB; P19 files are archived, while P18 NOC files follow their own deletion schedule.
- **P64 Documents pilot (DOC-10, [DD-16](#dd-16); on beta/testdb 2026-12-05):** Writable admins open add/edit folder, edit document details, publish document and publish new version in a dialog (bottom sheet on phones). Keep private file selection and progress, the chosen audience and existing publish notice visible where relevant. A confirmed save closes the form and returns focus; an error leaves it open with the entered details and any usable upload. Escape or Close on a changed form uses an inline discard step, not a second dialog. Keep long governance and official-case forms in their existing context and all read-only views unchanged.
- **P44 on beta/testdb — owner UAT pending:** The existing Documents workspace has sections for document validity, governing-document/register entries, amendment milestones and house-rule drafts; no Governance route was added. Admins have create, edit, verify, archive/restore and private history controls; committee sees authorized ordinary details without custody/location, correction reasons or history. Drafts with no linked evidence are visibly shared between administrators and committee. Source pickers are paginated and use authorized P19 versions or available P18 NOCs, except house rules require society-folder sources. NOC-linked visibility and module-off hiding follow Tenancy access; unknown, perpetual, upcoming, due-today and past dates are distinct. **Needs review** marks changed or unavailable sources, and publication remains visibly locked.
- **P44 reminders and publication:** Admin settings separately switch document-expiry and case reminders on; both start off. On-screen dates are visible to authorized readers; in-app alerts go only to admins. An unavailable NOC cannot trigger a reminder. The beta/testdb build shows why house-rule publishing is locked; no control can open the legal-review gate. Once separately unlocked after qualified review, an admin explicitly publishes only with the verified society-folder source, approving body, passed decision and recorded approval/effective dates; only the source-document audience sees the rule. Restricted evidence is never exposed, and withdrawn and superseded states remain distinguishable. The private case section and durable admin-only folder audience are implemented under D-86 (section 12.25); the folder and its files stay hidden from committee, residents and other societies.
- **P44 implemented states:** Loading, empty and filtered-empty, permission-denied, module-disabled, error/retry, saved and stale-edit states use the shared controls and tokens. Typed input remains after errors; incomplete draft, verified source, needs-review and archived states are distinct. A save, source check or notification failure does not show success.
- **Parking (P20/P52):** residents see allocated slots, linked directory vehicles, their waitlist position, visitor passes and wrong-parking reports at `/parking`. Vehicle links and passes appear only when Directory or Visitor is enabled. Admins manage slots, allocate in queue order (skipping requires a written reason), end allocations, resolve reports and set photo retention at `/admin/parking`; committee is read-only. Guards search a slot or vehicle number, see upcoming visitor passes and report wrong parking with an optional photo at `/guard/parking`. A reporter outside the matched unit never sees which unit matched. P52 adds condition states Available, Needs attention and Out of service; admin/committee summaries show vacancy and vehicle counts, never vehicle numbers.
- **Emergency SOS (P21):** `/sos` (labelled "Emergency" for residents), `/admin/sos` and `/guard/sos`. Every SOS screen starts with a warning banner titled **Not a replacement for emergency services** and a "Call 112" link, followed by the society's emergency contacts as call links. Raising is one large action with a category choice, the unit attached automatically and an optional short note, confirmed in a dialog. The raiser can cancel before acknowledgement. Responders acknowledge, post timestamped updates and close with a reason (a note is required for False alarm and Other). Read-only societies say to call an emergency number instead.
- **SOS alert banner:** a sticky red banner at the top of every app-shell screen while an alert addressed to the user is open, announced through a `role="alert"` heading. Each alert shows its title, status ("Waiting for a responder" or "A responder is on it"), time and note, with a visible **Respond** link for responders and **Seen — stop alert** (responders) or **Dismiss** (residents) buttons. Guard devices repeat a short alarm every 30 seconds with a visible **Mute/Unmute alert sound** toggle; if the browser blocks sound a **Turn on alert sound** button appears, and devices without audio show "Keep this screen in view". Sound is never the only signal.
- Development-only fixtures at `/fixtures/document`, `/fixtures/parking` and `/fixtures/sos` use synthetic in-memory data for browser and accessibility checks.

### 12.10 Vendors and purchase approvals (P24)

- **Workspace:** `/admin/vendors` (admins and committee; residents and guards never see it) lists purchase requests first, each with a status chip (Draft, Submitted, Approved, Rejected, Cancelled), the amount and the quote rule status such as "2 of 3 quotes", then a "New purchase request" form (title, description, estimated amount in rupees, optional category). The vendor list shows category, active state and the average rating with its count. Admins also see "Add a vendor" (name, category, contact person, phone, email, optional GSTIN checked against the Indian format, notes) and an "Approval settings" form for the quote threshold, quotes needed at or above it and approvals required (0–5); committee members see neither.
- **Vendor detail** (`/admin/vendors/[vendorId]`): contact details, an edit form and Active/Inactive toggle for admins, private documents (PDF/JPG/PNG up to 5 MB, opened through an audited short-lived link), ratings with the average, count and each comment, a 1–5 star form that updates the viewer's own rating, and "Quotes from this vendor".
- **Request detail** (`/admin/vendors/requests/[requestId]`): the quote rule panel says whether the rule is met ("1 of 3 quotes", "Quote rule overridden" with the reason) and offers admins an override form with a required reason. Changing the estimate, quotes or selection clears an override, and the panel shows the rule as unmet again. Drafts let the requester or an admin edit, add or remove quotes (vendor, amount, note, optional private file), select one quote, submit and cancel. Submitted requests lock their quotes and show approvals ("1 of 2 approvals"), **Approve** and **Reject** (a reason is required). When the viewer raised, submitted or overrode the request, the actions are replaced by the reason they cannot decide it; with 0 approvals required the panel says a different administrator must approve. Approved requests show an expense draft card (created, or the skip reason with **Retry the expense draft** for admins), and every request shows its history.
- Route states: loading skeleton, error with retry, module disabled, access denied and not found. Development-only fixture `/fixtures/vendor` covers each role, screen and scenario with synthetic in-memory data.

### 12.11 Guard patrol and incident log (P25)

- **Guard (`/guard/patrol`, phone-first, 56px targets):** sections in order are **Current round** (each due round with its finish time and the checkpoints still to scan; "No round is due right now" or, without schedules, "No patrol rounds are scheduled" while scanning still works), **Scan a checkpoint**, **Recent scans** (all guards, last 24 hours, "You" for the viewer), **Report an incident**, **Your recent incidents** and **Shift handover**. Guards never see checkpoint codes, schedule management, other guards' incidents or settings.
- **Scanning:** the camera starts only when the guard taps **Scan** and stops with **Stop camera** or after a successful read. When `BarcodeDetector` is unsupported or the camera is refused, a message says so and points to **Or type the checkpoint code**, which is always visible (six characters, case and spaces ignored). Success names the checkpoint; an unknown or inactive code says to check the code; a repeat scan in the same round is accepted without warning.
- **Incident form:** category, severity (Low, Medium, High, Critical, always shown as words), description, optional location and up to 3 JPG/PNG photos (5 MB each) with help text saying who can see them and when they are deleted. Saving High or Critical alerts administrators at once. Incidents show status chips (Open, Closed), and closed ones show the resolution.
- **Handover:** a note form and notes from the last 7 days with writer and time; another guard sees **Acknowledge** on notes that are not yet acknowledged, and acknowledged notes show who acknowledged them and when.
- **Admin (`/admin/patrol`):** **Missed checkpoints** first (checkpoint, schedule, round window and deadline; "No missed checkpoints." or a prompt to add a schedule), then **Rounds in progress**, **Incidents** (open first; photos through short-lived links, follow-up notes, **Add note** and **Close incident** with a required resolution), **Checkpoints** (name, location note, typed code in monospace, Active/Inactive, edit and a confirmed turn-off), **Schedules** (name, shift start and end, "a round every" N minutes or hours, grace minutes, checkpoint multi-select, Active/Inactive), **Recent scans**, **Shift handover notes** and **Photo retention** (30–365 days). Committee members see the same page with a **View only** banner and no forms or buttons.
- **QR sheet (`/admin/patrol/print`, admin only):** an A4 print layout of active checkpoints, one QR code (`homeish-patrol:<code>`, generated locally with `qrcode`) per tile with the checkpoint name and the typed code underneath; a **Print checkpoint sheet** button and the page controls are hidden when printing, and tiles never split across pages. With no active checkpoints it says there is nothing to print.
- Route states: loading skeleton, error with retry, module disabled and access denied. Development-only fixture `/fixtures/patrol` covers the guard, admin and committee views in ready, empty and each route state with synthetic in-memory data.

### 12.12 Utility metering (P26)

- **Resident (`/metering`):** **My meters** (each of the user's units' active meters with type, label, last approved reading and date, and "Waiting for review" when a reading is pending), **Send a reading** (meter, reading with up to 3 decimals, date defaulting to today, never in the future and after the last approved reading's day, a required JPG/PNG meter photo up to 5 MB (an upload older than 24 hours must be taken again), and a reason field that becomes required when the value is lower than the last reading, for example meter replaced), **Waiting for review**, **Reading history** (approved readings with consumption, "meter reset" with the reason for a lower reading, the billed amount with a **See your bills** link when billed, and "Not accepted" with the administrator's reason) and **Current rates**. When Billing is off a banner says usage is not billed right now. Without a linked unit the page shows "No unit linked to you yet".
- **Guard (`/guard/metering`, phone-first, 56px targets):** **Find a meter** by unit, label or serial, then **Meters** with the last reading and a quick entry form per meter (reading, date, optional photo, reason when lower); success says "Reading saved." and the guard's own **Recent readings** follow. Guards never see rates, charges or residents' photos.
- **Admin (`/admin/metering`):** **Readings to review** first (meter, unit, submitted value against the previous reading, the photo through a short-lived link, the resident's reason, **Approve** and **Reject** with a required reason), then **Record a reading**, **Meters** (add or edit type, unit or common area, label, serial, initial reading and Active/Inactive; type, scope and unit are fixed after creation), **Rates** (rupees per kWh, kL or SCM per type with recent history; changes apply to readings not yet billed), **Utility billing** (waiting-to-bill count with how many need a rate, billed count and total, no-charge count, last billed time, and the manual catch-up **Add usage to bills** with a bill date, explaining that monthly bill generation already adds a separate utility bill per unit; a "Billing is turned off" banner when Billing is disabled), **Usage by month** (last 6 months per meter with flags **Unusually high**, more than twice the previous 3-month average, and **No usage**, an occupied unit's meter that used nothing) and **Recent readings**. Committee members see the same page with a **View only** banner and no forms or buttons.
- Statuses are always words (Waiting for review, Approved, Rejected; To be billed, Billed, No charge), never colour alone. Route states: loading skeleton, error with retry, module disabled and access denied. Development-only fixture `/fixtures/metering` covers the resident, guard, admin and committee views in ready, empty and each route state with synthetic in-memory data.

### 12.13 Asset register (P28)

- **Workspace (`/admin/assets`, admin and committee):** **Asset Register** lists assets with category, location, status (Active, Under repair, Retired, always words) and the warranty state ("Under warranty until …", "Warranty ends soon, on …", "Warranty ended …"), with search and category, status and warranty filters; a note appears when only the first 1,000 assets are loaded. Admins see **Add an asset** and **Asset categories**; committee members see the same lists with no forms or buttons.
- **Detail (`/admin/assets/[assetId]`):** **Details**, **Annual maintenance contract** (shown only when AMC is enabled and linked) and **Maintenance history**, which merges manual entries and AMC visits newest first; admins also get **Record maintenance** and a confirmed **Remove entry** on manual entries.
- **Form (`/admin/assets/new`, `/admin/assets/[assetId]/edit`):** category, name, location, make, model, serial, supplier, purchase date and cost in rupees, warranty end, status, notes and, when AMC is enabled, the contract picker. With no categories the form says **Add a category first**. If the AMC setting changed after the form opened, saving asks the admin to reload.
- **Categories (`/admin/assets/categories`, admin):** add, rename and turn categories on or off.
- Route states: loading skeleton, error with retry, module disabled, access denied and not found. Development-only fixture `/fixtures/asset` covers admin and committee views with synthetic data.

### 12.14 Home-services directory (P31)

- **Resident (`/home-services`):** **Home services** lists approved providers by service type with the average stars as text ("4.5 out of 5 from 12 ratings"), search by name, area or notes and a type filter, and a tap-to-call phone link. A provider page shows **Contact**, the resident's own rating form (1–5 stars, optional comment, editable) and **Comments** without names. If an admin hid the resident's comment, **Your comment is hidden** explains that the stars still count. A note appears when the list was cut at 500.
- **Admin and committee (`/admin/home-services`):** **Awaiting approval** (committee suggestions, with **Approve** and **Reject** with a reason for admins), **Listed providers**, **Archived and not approved** and **Recent comments** with the rater's name. Admins see **Add a provider**, edit, archive and **Hide comment**/**Show comment**; committee members see **Suggest a provider** and a **Committee view** banner. A hidden comment shows "Comment hidden by an admin." to committee members.
- Route states: loading skeleton, error with retry, module disabled, access denied and not found. Development-only fixture `/fixtures/home-services` covers the resident, admin and committee views with synthetic data.

### 12.15 Service-request SLA escalation (P32)

- Request lists and details show an **Escalated to admins** or **Escalated to committee** chip (words, not colour alone) next to the overdue state, and the timeline shows the escalation entry. The requester never sees who was notified.
- The admin **Categories** tab adds "Escalate to committee after (days)" (1–30, default 2) to each category and an **SLA escalation** card ("Send escalations by": **In-app** or **In-app + email**) explaining that recipients always get an in-app notification and residents see only that the request was escalated.

### 12.16 Helpdesk additions (P49)

- **Priority:** the create form offers Critical, High, Medium and Low as a radio group with a one-line hint each (Medium preselected). Lists and detail show the priority as a word chip; admins get **Change priority** with a required reason.
- **Targets:** the admin **Categories** tab replaces "SLA hours" with four "days" inputs per category (empty means no target), and the **SLA escalation** card adds "Committee wait is set" **Per category** / **Per priority** with four day inputs when per priority is chosen.
- **On Hold:** admins see **Put on hold** (reason required, shown to the requester) and **Release hold**. Held requests show an **On hold · N days** chip instead of the overdue state, and the requester sees the reason on the detail page and timeline.
- **Feedback:** after closing, the rating form asks for Resolution quality, Response speed and Staff behaviour (1–5 each, optional as a set) and the overall rating. Admins see a follow-up control (Not needed/Needed/Done).
- **Logging for a unit:** admins and housekeeping supervisors get **Log a request** with unit or common area and **How it arrived** (Walk-in, Phone, WhatsApp, Email, Helpdesk app, Daily rounds). The form has no photo upload. Supervisors stay on the form after saving because they cannot open request detail. The source shows on admin lists and detail only.
- **Escalation responses:** escalated requests show an **Escalation response** card to admins (and committee for committee-level escalations) with status, note, responder and days to respond.
- **Vendor picker:** when Vendors is enabled, the assign form adds **Choose a vendor** above the free-text name and phone fields. The blacklist warning follows P47.1.
- **Report tab:** tables first, with simple bars as an addition, for resolution %, on-time %, average days by category, priority and month, open load per assignee, monthly volume with closing backlog and repeat issues. Committee members do not see unit-level repeats or written comments.
- **Daily checks:** `/guard/rounds` and `/housekeeping/rounds` are phone-first lists of today's points with **OK** and **Issue** buttons (56px targets); Issue asks for a note and offers raising a new request, linking an open common-area request, or only recording the issue. Done points show who checked them and when. Admins manage points and see the OK rate under **Daily checks**.
- Route states follow 9.3. The development fixtures `/fixtures/service-requests` and `/fixtures/service-requests-admin` cover the priority radio group and the new escalation settings with synthetic data; hold, feedback, report and daily-check states are covered by unit and database tests.

### 12.17 Accounts additions (P39)

**P39.5/P39.7/P40 additions (D-73, D-74; approved scope on beta/testdb):** `/admin/expenses/funds`, linked from Accounts and Society Settings, presents fund setup/activation, exact allocations and corrections, review flags, mapping suggestions, fund transfers, fixed deposits/maturity, interest/TDS, corpus, sanctioned work and the partial report. Admins manage; committee members read without change controls or deposit references. Warnings explain that allocations are not separate cash, fund transfers do not move bank money and corpus records do not establish debt. Missing/unreconciled values stay unknown or explicit, never zero. Suggested splits have per-entry and bulk "Confirm selected" controls; closed-month skips remain visible. The Accounts page adds deposit accounts and paired "Transfer between accounts" with pair reversal. Transfer rows say "Transfer" and explain that they are neither income nor expense. The existing Billing estimate keeps its original output and adds the optional 1–12 month fund breakdown. The shared loading, feedback, empty, denied and accessibility patterns apply. Full reconciliation/target health and P40.9 remain future work.

**P41 additions (D-77; on beta/testdb 2026-11-22, owner UAT and main/live release pending):**

- **Statements tab:** new Accounts tabs add `/admin/expenses/statements`. It shows a date-range picker (default: the current financial year to date) and the receipts-and-payments statement as a two-sided list with totals that add up. The month-by-head table scrolls horizontally inside its own region, with a sticky head column, at 320px. The tab also shows the five-year comparison and the four figure cards, the position summary with an as-at date, and CSV/PDF buttons.
- **Labels and unavailable values:** "Not available" and "part year" are shown as text, not colour only. The position summary carries a persistent "Financial position summary — not a balance sheet" heading. Deposits sit in a separate group with "Not added to totals".
- **Audit tab:** `/admin/expenses/audit` first shows the warning acknowledgement. After that it shows a year selector, an appointment card, queries and objections tables with derived status badges, a report-and-opinion card, a year-end checks list with pass, attention and not-available states, and a history disclosure per record.
- **AGM draft tab:** `/admin/expenses/agm-report` shows a year selector, a preview of the enabled sections with source captions, an editor for up to 10 sections with counters, and a "Download PDF" button. A "Draft — not a statutory report" banner stays visible.
- **Settings:** section switches appear in the Accounts settings form.
- **Roles and states:** committee members see the same screens without change controls. Shared loading, empty, error, denied and accessibility patterns apply.

**P42 additions (D-80; released to `main` on 2026-12-06):**

- **Category details:** the category list shows group, cost nature, owner (with a "no longer an admin or committee member" note when needed) and description. Admins edit them in a dialog with a group field that suggests existing groups, plus a history disclosure.
- **Vendor spend tab (`/admin/expenses/vendor-spend`):** a range picker (current financial year by default, up to 24 months) with category, group and cost-nature filters. A ranked list shows vendor or payee, total, share, active months and average. A "High share" text badge with "a reporting signal, not a finding" appears at 40% or more. Payees without a vendor are labelled "Not linked to a vendor". Expanding a row shows its month table and category breakdown, which scroll inside their own region at 320px. A reconciliation line matches the Accounts expense total. The separate "Approved quotes — not payments" column is never totalled. Admins see "Link to vendor" and suggestion chips; removing a mapping asks for a reason. CSV and PDF buttons are included. When the Vendor module is off, vendor columns and mappings are hidden.
- **Savings tab (`/admin/expenses/savings`):** a list of initiatives with status chips and expected versus realised-to-date shown side by side, never combined. The detail view has the initiative form, a status control with reason prompts for Dropped and returning to Idea, a status history, evidence records with an optional link and file, and void with a reason. Voided evidence stays visible and struck through, with its reason. A note says estimates create no Accounts entry. There are no downloads.
- **Roles and states:** committee members see both tabs read-only. Loading, empty, filtered-empty, error and denied states stay distinct.

**P40.9 repair forecast (D-82, EXP-30; released to `main` on 2026-12-06):** `/admin/expenses/funds/forecast`, linked from Accounts → Funds as **Repair forecast**. An item list shows name, category, cycle, next due year (with an **Overdue** chip), today's cost and inflation %, and **Project started** when a P50 project links to it. Below it a 10-year table (financial years across, items down, scrolling in its own region at 320px) shows every figure with an **Estimate** label and a yearly and cumulative total. A **Fund for the gap** picker shows the chosen fund's current balance and an **Estimated gap** row; without fund tracking it reads "Fund balance not available". A note says the forecast creates no levy, bill, budget or approval. Admins add, edit and archive (with reason) items and see **Start a project** when Major repairs & redevelopment is on; committee members read without controls.

- **Cash and bank book:** when one account is selected, rows show the **Balance** after each entry; every row shows its **Voucher** (`RV/2026-27/12`). Reversals stay as their own rows. CSV and PDF exports include the voucher.
- **Reconciliation (`/admin/expenses/reconciliation`):** choose a bank account, then **Statement items** (date, reference, party, in/out, amount, status chip Unmatched/Matched/Cancelled, an **Older than 30 days** chip) and **Book entries not yet matched**. Admins add items, match an item to an entry with the same amount and direction, or cancel with a reason; committee members get a **View only** banner. A note says differences are never posted automatically.
- **Petty cash:** setup (admin) marks the cash account as petty cash and picks the custodian from active members; changing the custodian asks for the handover count. `/petty-cash` shows the book amount, **Record a count** (date, counted amount in rupees, note), counts with the difference as signed words ("₹120 short", "₹40 over") and custodian history. A non-admin custodian sees only this page, reached from a **Petty cash** link in their navigation (a tile on the guard home); admins and committee use the Accounts tabs, and committee members read without recording.
- **Report:** the period report adds **Net surplus or deficit** per month and **Financial year to date (not a balance)**.

### 12.18 Vendor, contract and AMC additions (P47; D-71 approved for Batch 2 implementation)

- `/admin/vendors` adds **Contracts**, **Agency checks**, **Work orders** and **Bills owed** views. Admins manage the records; committee members get read-only views. The existing P24 purchase-request and approval behavior is unchanged.
- Vendor details add optional PAN in the standard 10-character Indian format (stored uppercase), payment terms from 0 to 365 days (0 means due immediately; blank uses the five-day bill default) and onboarded date. Blacklisted status requires a reason and is audited; a clear warning appears for new purchase requests and service-request assignments, but the action is not blocked. PAN is visible only to admins.
- General contracts remain separate from AMCs. Contract and AMC lists show Upcoming, Active, Due Soon, Urgent or Expired using admin-editable 60-day and 30-day windows by default; a terminated contract shows **Terminated**. Contracts show **Auto-renews** as a label, the notice deadline when notice days are set, and **Renew** and **End early** actions for admins. Admins edit the windows on the AMC page; committee members can view but not change them. Existing 60/30/7 reminder behavior remains unchanged.
- `/admin/amc` includes an admin-only expiry-window form showing Due Soon (default 60 days) and Urgent (default 30 days). Save rejects zero, out-of-range values and any Urgent value that is not shorter than Due Soon; committee members see the current values without edit controls.
- AMC service schedules allow 1–12 visits per year, spaced by `round(365 / services per year)` days from the latest logged visit, and an optional asset category picked from the asset register. Before the first visit, show the schedule as unscheduled rather than implying it is overdue.
- Agency checks show sanctioned and actual staff-days, shortfall, contracted amount, deduction, payable and bill-raised variance. The deduction uses the contract's per-missing-day rate, capped at contracted amount; when no rate is configured, an admin enters a deduction and reason, still capped at contracted amount. The contract's defaults pre-fill a new check. Editing a saved check asks for a reason. Label the check as a record only; it creates no bill or payment.
- Work orders require an approved P24 purchase request and show the per-society yearly number, status, optional due date, completion date and derived delay/days open (delay shows "—" without a due date). Only the allowed next statuses are offered (Issued also offers Completed); cancelling asks for a reason.
- Bills owed show invoice date, due date, effective terms, linked P16 payments, partial balance and separate payment-status and due-state chips. Use saved vendor terms or a five-day fallback at creation and retain the effective terms with the bill. **Due Soon** appears in the seven days through the due date; **Overdue** begins the next day. A partly paid overdue bill shows **Partly paid** and **Overdue**. There is no manual Paid action. **Link payment** lists eligible cash-book entries with their payee and unlinked amount; a reversed payment stays listed as **Reversed – not counted**. **Unlink** on a counting payment asks for a reason, and the payment stays listed as **Unlinked – not counted** with that reason. Edit is offered only before a payment counts; **Cancel bill** asks for a reason.
- The vendor list shows a summary strip with society totals; each vendor page shows the same figures for that vendor. Every figure links to its source view.
- Empty, disabled, denied, loading and error states follow Section 9.3. All amounts use existing rupee/paise input and display patterns.

### 12.19 Dues and arrears additions (P38; D-71 approved for P38.2–P38.4)

- Existing admin Billing pages add **Payment plans**, **Recovery follow-ups** and **Collection efficiency**. Admins manage the records; committee members view them.
- **Monthly collection (P43.2)** sits in the Billing **Reports** tab: period links (Last 6 months, Last 12 months, This financial year), three stat tiles (net billed, collected, collection %) and a month table (billed, waived, net billed, collected, %), with "—" when nothing was billed (the % tile shows "Not available"). Admins see **Download monthly collection CSV**; downloads are audited.
- **Dues follow-up (P43.3)** is an admin-only Billing tab: a purpose banner, then units with unpaid dues, largest first, with contact, outstanding, oldest due, months overdue, last payment and a "payment to confirm" marker; each row opens the unit ledger. **Download follow-up list CSV** opens a confirmation dialog warning that the file contains contact details. Committee members opening the URL see a no-permission banner; an empty list shows "No unpaid dues".
- **Meeting summary (P43.5)** at `/admin/meetings/summary`, linked from the meeting pages: period links, stat tiles (Meetings held, Quorum met, Attendance, Minutes not published), **Resolutions** and **Action items** cards (open, overdue, done) and an **Open action items by person** table with open and overdue counts and the next due date — no scores or ranking. Analytics shows a headline tile linking to it when the meeting module is on.
- **Meeting agenda enhancements (P45.1, on beta/testdb; owner UAT pending):** In the existing admin meeting form, agenda durations are optional and estimated item start/end times show only when the meeting start and prior durations make them knowable. A missing duration shows the known start, if any, but no end; later item times remain unknown. Selecting a matching AGM/SGM/committee template copies its ordered titles, descriptions and suggested durations into the draft. If the draft already has agenda items, confirmation is required before replacing them. Admins manage shared templates, including archive and restore; editing or archiving a template never changes copied meeting agendas. Loading, empty, error and denied states follow the shared rules, and the screen labels these estimates as advisory rather than legal or statutory guidance.
- Payment plans show the selected bills and their remaining-balance snapshot, down-payment and equal monthly installment terms, and progress derived from confirmed allocations for payments dated on or after the plan date and confirmed after plan creation. Apply confirmed amounts to the down payment and then installments in order; the final installment absorbs paise rounding. A bill can belong to only one non-cancelled plan. Admins can edit terms and remarks, but must cancel a plan with a required reason to change its bill set; cancelled records remain visible and their bills can be replanned. A visible note says a plan is an estimate, has no in-app approval step, and does not change bills, fees, reminders, allocations or balances. Show the authoritative unit-ledger due separately.
- Recovery actions use fixed action and outcome choices, with an optional active same-society admin assignee, next-action date and open/closed state. Follow-up status is derived from the next-action date. They are never presented as proof of legal service; the screen does not record legal notices or send messages.
- The as-of report shows its date, confirmed payments allocated to bills due by then, and billed amount after approved waivers. Payments count only when both `paid_on` and `confirmed_at` are on or before the as-of date; advance or unallocated credit is excluded. The report is read-only and separate from the existing BIL-11/P27 collection metric.
- Interest is not shown or calculated until separate accountant/legal review approves the rate and rules.

### 12.20 Core toolkit additions (P35; D-71 approved 2026-11-20)

- A **Society profile** page (`/admin/society-profile`) holds the reference profile. Name, address, city, contact email and contact phone appear from the existing society details (edited where they are today, not on this page); the profile adds the new reference fields and chairman, secretary and treasurer names and mobiles. Empty values show **Not added**, never 0. Admins can edit; committee members see ordinary fields, including office-bearer names. Society PAN, bank identifiers and office-bearer mobile numbers are not shown to committee. Bank details show bank name, last four account digits and IFSC only.
- An advisory **Setup checklist** shows Filled, Missing, Optional or Not applicable per field and per-section completion. Required fields: name, society type, registration number and date, address, city, state, PIN, official email, phone and financial-year start; registration authority, statutory members and auditor are required only for a Co-operative housing society. It never blocks any action.
- The **Capability adoption** view (`/admin/adoption`) lists one row per Homeish module with status (Not started, Exploring, In use, Mastered), priority (High, Medium, Low), responsible owner, review date and notes, plus the module's On/Off state as read-only text (MOD-7). It clearly says that entries do not enable modules or track product usage; admins edit and committee members view.
- **Action plans** (`/admin/action-plans`) are separate from meeting action items. A society can have many named plans; admins and committee members create, edit and see all of them, and a new plan may start from the editable sample plan (Foundation, Systems, Growth). Task owners can be any active member; an owner who is not an admin or committee member sees only their own assigned tasks, read-only, on **My tasks** (`/action-plans`; admins and committee opening it go to `/admin/action-plans`). Assigning a task sends the owner an in-app notification that opens `/action-plans`; there are no overdue alerts. A task linked to a meeting action cannot be marked done here; it is completed from the meeting. The weekly timeline and status summaries use the approved date/status rules.
- Task labels use **Responsible person** and **Work held up** with contextual Hindi, not property ownership or denied-entry wording. Admins alone see **Remove task**: enter a reason and confirm that history stays saved and linked meeting actions stay unchanged. Removed tasks disappear from lists/timeline/summaries; there is no restoration UI. Plan/task create and edit forms leave an accessible success banner outside the closed form.
- **Help** (`/help`, every signed-in role) has about 25 app-authored articles, searchable and filtered by role and enabled module. Articles are shown in Hindi only when Hindi is available to the society, otherwise in English. It contains no personal notes and never describes unavailable functions as active.
- **Letters** (`/admin/letters`, admins and committee members) offer the 11 P35.13 types. A letter opens pre-filled from records the user can already see, its text can be edited, and the user previews it and then downloads an English PDF; the screen says the letter is not sent or saved. Dues reminders and final notices use neutral, factual wording with no penalties or legal threats. Other statutory or rights-affecting wording stays unavailable until separately approved.
- Route states follow Section 9.3. Private source files retain their existing download and access rules.

### 12.21 Communication additions (P53; D-71 approved 2026-11-20)

- **Notice drafts and scheduling:** **When to post** offers **Publish now**, **Save as a draft** and **Schedule for a date and time**. Schedule uses required **Posting day** and **Posting time** shared controls in India time, allowing later today. A missing date shows inline feedback and a form alert; future-time and expiry-after-posting rules are checked by the form and server, never saving an incomplete schedule as a draft. The hint explains automatic publication on access after the chosen time and daily catch-up/possibly delayed alerts. Scheduled labels show date and time. `/admin/notices` has a **Planned** tab listing drafts and schedules. A planned detail shows **Publish now**, **Edit notice** and **Withdraw notice** ("It will not be posted."); withdrawn drafts move to the archive. Late already-expired schedules retain their original times in the archive without an alert. Published editing offers no posting choices.
- **Planning details:** admin/committee notice detail shows Draft, Scheduled, Posted or Removed and the official fields (prepared by, notice board location, optional priority, next action/date). Admins alone edit/save them; committee members see the official read-only plan and a **Propose planning details** form on any notice. A hint says an admin must accept before official fields change. **Planning proposals** lists the latest 100 submissions with proposer, fields and Pending review/Accepted/Rejected. Admins confirm **Accept proposal** or **Reject proposal**; acceptance refuses a changed official baseline rather than overwriting it. Pending/rejected proposals leave official fields unchanged. Neither official fields nor proposals reach residents. A next action date without an action shows validation feedback.
- **Contact log** (`/admin/contact-log`, admins and committee members) explains its purpose and privacy/three-year retention rules. Filter links (All, Open, Closed; Open includes follow-ups) sit above the latest 200 entries, with an empty state ("No contacts logged"). Admin-only **Add contact** opens the inline date/type/channel/direction/unit/summary/handler/status/follow-up/linked-request form; **Update** edits an entry in place. Committee members have neither control and see a read-only banner. Entries retain the existing labels and **Follow-up overdue** chip. A successful save closes the form but keeps an accessible **Contact saved.** banner at screen level.
- **Communication dashboard** (`/admin/communication`, admins and committee members) shows one month with **Previous month**, a month picker with **Show**, and **Next month** (hidden for the current month). Sections: Notices (Posted, Removed, Planned now), Meetings, Events, SOS, Service requests (Received, Resolved, Average days to resolve) and Contact log (Contacts logged, Contacts closed, Open now, Follow-up overdue). Each figure has a one-line definition, and a banner says figures count Homeish records only and sections for switched-off modules are hidden.
- Route states follow Section 9.3. Fixtures: `/fixtures/notices` (drafts, scheduling and planning) and `/fixtures/communication` (contact log and dashboard).

### 12.22 Official elections (P46; D-81 released to `main` on 2026-12-06)

- **Switch-on:** Polls settings add an **Official elections** card. Turning it on asks for the legal type (Apartment association or Housing co-operative) and a confirmation checkbox that the society's rules allow online voting, with a plain note that Homeish does not check legal validity. Switching off is disabled, with the reason, while an election is active.
- **Elections tab:** `/polls` and `/admin/polls` add an **Elections** tab beside everyday polls; official elections always carry an "Official election" label and the legal type. Admin detail shows a stage stepper (Planning → Nominations → Scrutiny → Candidates published → Voting → Counted → Declared → Closed) with the next action, posts and seats, advisory schedule ("Planned dates — not legal deadlines"), linked notices, meetings and documents, the returning officer card and costs.
- **Voter list:** a table of units, voter and source ("Earliest owner" or "Named by admin") with **Change voter** and **Remove** (reason). A lock banner appears once nominations open. Tenants and family never appear.
- **Nominations:** listed owners see **Nominate yourself** with post checkboxes and, when supporters are on, optional proposer and seconder pickers from the voter list with pending/confirmed chips. Supporters get an in-app request with **Confirm** and **Decline**. The returning officer sees each nomination with **Accept** and **Reject** (reason). Published candidates show to every resident; unopposed posts show "Elected unopposed".
- **Ballot:** reuses the P22 private ballot: names the unit, shows each post with its seat limit and NOTA, a review step, and a confirmation that never echoes choices. After voting the page shows "Your unit has voted".
- **Officer workspace (`/elections/{electionId}/officer`):** the only screen an outside returning officer sees, with the conflict confirmation first, then scrutiny, voting controls (extend with reason), the count, tie resolution (method and reason), post choices and **Declare results** with a final confirmation that says declarations cannot be edited. A banner shows when access ends.
- **Results:** per-post totals, winners, NOTA and turnout as text; outside-app results carry the "Recorded result — held outside the app" label and document link. Admins and the returning officer also see **Units that voted**; committee members see totals only.
- **Disputes:** listed voters see **Raise a dispute** until the window closes ("Open until …"), with text and an optional file; raisers see their own; admins and the returning officer see a status list; committee members see counts only with resolution notes required to close.
- **Summary:** admins, committee and the returning officer get the on-screen summary and **Download PDF**; no voter names or choices.
- Shared loading, empty, error, denied and accessibility patterns apply; outside officers see a denied state for every other route.

### 12.23 Major repairs & redevelopment (P50; D-82 released to `main` on 2026-12-06)

- **Navigation:** admins and committee get **Major repairs** (`/admin/major-works`) with tabs **Projects**, **Audits**, **Redevelopment** and **Summary**; residents get **Repair projects** (`/major-works`). Guards and housekeeping supervisors see nothing. Committee members see every screen without change controls, except their own quote scores.
- **Projects:** a list with title, category, priority, status chip, progress bar with %, planned dates, budget and spend. Project detail sections: details and status (only the allowed next statuses, with reason prompts for On hold and Cancelled, and an **Approval given elsewhere** dialog for body, date and optional passed resolution); **Budget and spend** (source switch with the previous amount kept in history, tagged entries with **Tag an entry** and **Remove tag** with a reason, "Not available" when Accounts is off, and an overspend warning that blocks nothing); **Quotes and scoring**; **What-if funding**; and history.
- **Quotes and scoring:** up to three quote cards (linked purchase-request quotes marked "From Vendors") with amount, **Like-for-like scope** tick, lowest/highest markers and "% above lowest" as text. Criteria and weights show a running total that must reach 100; they lock with a lock note when scoring opens. While open, each scorer sees only their own 0–10 inputs per criterion and quote, plus "Scores are private. Only averages are shown after scoring closes." After closing, each quote shows **Weighted average** (0–10) and "Scored by N"; there is no winner badge, ranking colour or sort by score. Excluded quotes stay visible with their reason. The admin's **Record the chosen quote** dialog asks for the quote, reason and optional resolution.
- **What-if funding:** scenario cards labelled "What-if only — not a levy", showing amount to raise, split method, per-unit share table (unit, area, share), rounding difference and an **Incomplete** banner listing units without an area. No action creates a bill.
- **Audits:** a list with date, auditor, rating chip (text plus colour), repair status, next due date and Due soon/Overdue chips; detail shows findings, the private report link and linked projects. Voided audits stay visible, struck through with the reason.
- **Redevelopment:** proposals list with developer, stage chip and decision due date; selecting two or more opens a side-by-side table of offer terms under the banner "As stated by the developer — not verified by Homeish", with blanks shown as "Not given". Proposal detail has stage changes (reasons for Rejected and Withdrawn), files, **Consent** and **Milestones** tabs and **Archive** once Selected, Rejected or Withdrawn, with a note that consent records, milestones and files are deleted 8 years later.
- **Consent:** counts and % of eligible units for Consents, Does not consent and Pending, with "Homeish does not decide whether any legal threshold is met". A unit table shows status, method, date and signed-form link, with **Record consent**. The consent-method card shows the current method and opens the one-time confirmation dialog with the exact PRD wording. **Create consent poll** opens the draft P22 vote. Under admin-recorded consent, poll answers appear in a separate column labelled "Indicative only".
- **Summary:** admins and committee see one row per active project (budget, spend, progress, **Delayed** chip) plus tiles for overdue audits and open proposals by stage; no consent figures and no download.
- **Residents:** `/major-works` lists projects with title, location, status, progress and planned dates only. Owners also see **Your consent** cards for their units (status and method, no files). An empty state reads "No repair projects yet".
- Shared loading, empty, error, denied, disabled-module and accessibility patterns apply; statuses and ratings always pair colour with text; amounts use the existing rupee input and display patterns.

### 12.24 Budgets (P41.3, P42.2, P42.5; D-83 approved for local coding 2026-11-23)

P42.5's draft, approval and change screens and P41.3's comparison, cash-flow, downloads and resident summary are on beta/testdb. P42.2's warnings and projections are implemented and verified locally.

- **Navigation:** Accounts gains a **Budget** tab (`/admin/expenses/budget`) for admins and committee members, with a financial-year picker. Residents get **Budget** (`/budget`) in their navigation only when Accounts is on. Guards and housekeeping supervisors see nothing.
- **No budget yet:** the empty state reads "No budget for this year". Admins see **Start a budget**, which offers **Blank** or **Copy last year** with an optional percentage field (no default) and a preview before saving.
- **Draft editor:** two groups, **Money in** (maintenance collections, donations, interest, other) and **Spending** (one row per category), each with a yearly amount, a **Spread** picker and a subtotal.
  - **Month by month** opens 12 month fields; the other options show the resulting months read-only.
  - A **Draft** chip and a **Save draft** button follow the existing form pattern.
  - **Approve budget** opens a dialog for who approved it (Committee or General body), the date, an optional meeting or document link and a note. It explains that approved figures cannot be edited and that Homeish does not check the approval.
  - **Discard draft** asks for a reason.
- **Approved view:**
  - An **Approved** chip shows who approved it and when.
  - **Record a change** opens a dialog with Increase, Decrease or Move between heads, amount, starting month, reason and approval details. It shows the head's current plan for those months.
  - A **Changes** list shows each change with its approval details and status. Cancelled changes are struck through with the reason; **Cancel change** asks for a reason.
- **Budget against actual:**
  - A summary table (original, changes, current, plan to date, actual to date, difference, % used, status) with Money in and Spending sections and totals.
  - Differences use words ("Better than budget", "Over budget", "Below budget"), never sign or colour alone. Heads with spending but no budget show "Not budgeted".
  - Status chips pair text with colour: **On track**, **Watch** and **Over plan**.
  - The projected year-end and any overrun appear with an **Estimate** label, or "Not available".
- **Month by head and Cash flow:** tables scroll horizontally inside their own region with a sticky first column at 320px.
  - Cash-flow rows: money held at the start, money in, money out, net and running net.
  - Under proposed D-84, held-deposit receipts and refunds have separate cash-flow lines and remain in actual cash movement; retained deposits appear as non-cash Other income, outside cash totals.
  - Forecast months are labelled **Estimate** and shaded with a pattern as well as a colour. A note names the method in use, for example "Estimates use the average of the last 2 complete months".
  - The cash-flow heading says it is cash flow, not the budget difference or a surplus.
- **Downloads:** **Download CSV** and **Download PDF** for admins and committee. Committee members see every view without edit controls.
- **Accounts settings:** a **Budget** group with the cash-flow forecast method, the Watch level (%) and **Share budget summary with residents**.
- **Resident page:** a read-only table of each head's current budget, actual to date and % used, with totals and the approval date. It has no warnings, changes, projections or download. When the summary is not shared or not approved, it shows "No budget has been shared yet".
- Shared loading, empty, error, denied, disabled-module and accessibility patterns apply; amounts use the existing rupee input and display patterns.

### 12.25 Previously blocked items (P36.7, P37.5, P38.1, P40.8, P43.4, P44.5; D-85–D-89 implemented locally)

- **Unit handover (D-85, approved for local coding 2026-11-23):** A **Handovers** tab on the unit record and a **Start handover** action on tenancy move-out and P51 cases. The checklist lists each item with Yes / No / N.A. segmented controls and an optional note; meter rows link an existing approved reading or open the normal reading form. Photos use the shared private upload. **Close handover** confirms first; a closed handover shows a **Closed** chip and its history. Parties see their own handovers read-only with an optional **Acknowledge** button. Completing a move-out or P51 case with an open handover shows a warning dialog with **Complete anyway**. Settings → Units gains a **Handover checklist** editor. Committee sees a summary without photos.
- **Compliance register and case log (D-86):** First use shows a one-time acknowledgement dialog: "These records are not legal advice or certification." The compliance register is a list with due-date chips (Upcoming, Due today, Overdue, Done, Not applicable) paired with text. The private case section in Documents is admin-only. **Settings → Data cleanup** lists each record kind with an off-by-default switch and a years field (1–20), and explains that deletion is permanent.
- **Reconciliation and targets (D-87, approved for local coding 2026-11-23):** The fund report shows a **Reconciled** or **Needs review** chip for the month and each bank account, with the reasons listed. **Statement balance** opens a dialog for the typed closing balance; the difference is shown in words. Fixed-deposit source checks remain part of the reconciliation but no statement row is shown for deposit accounts. Funds show target, progress, gap and an **Estimate** monthly amount, with **Negative balance**, **Below target**, **Target met** or **Behind schedule** chips; no score. Admins see **Download CSV**; committee sees the screen only.
- **Bill email and sharing (D-88, approved for local coding 2026-11-23):** Billing settings gain **Email bill PDF when published** (on); each email shows the society, unit, month, amount and due date, a **View bill** sign-in link and the attached PDF. Bill detail gains **Share**, which opens the phone's share menu; otherwise it offers WhatsApp or email links with text only. Copy says "Share started", never "Sent".
- **Interest (D-89, approved for local coding; in progress):** Billing settings gain an **Interest on overdue bills** group, off by default, behind an acknowledgement dialog that recommends accountant review. It has the mode (Late fee only, Interest only, Both), the yearly rate, the effective date and the rate history. Interest bills show "Interest – Mon YYYY" and a line explaining the calculation.
- Every new screen uses the shared loading, empty, error, denied, disabled-module and success states; chips pair colour with text.

### 12.26 Support tickets (P65; [DD-17](#dd-17) approved for build 2026-12-08, released)

- **Contact support form:** opens from Help (**Contact support**), from **Report this problem** on an error panel (Reference ID pre-filled), from **My support tickets** and from the society-profile "Contact Homeish support" banner. It also links to the publicly readable Zoho Help Centre for self-service articles. Fields: category (segmented or select: Something is not working, How do I…?, Account or access, Suggestion, Other), subject, description and up to 3 screenshots through the shared private upload, with the hint "Hide phone numbers, names and other personal details before attaching." A collapsible **Details we'll send** panel lists screen, module, app version, browser and the Reference ID in plain text. One line above **Send** states who can see the ticket for this society: "Only you and Homeish support", "Your society admin can see its number and status" or "Your society admin can see this ticket".
- **Building problems:** a short note above the form says "Problem in your building? Raise a service request instead" with a link, shown only when the Service Requests module is on.
- **Admin and committee on behalf:** admins and committee members see **Raise for** with **Myself** (default) or **Someone in this society** (a searchable picker of active residents and housekeeping supervisors, names and unit only) and a **Raised for a guard** checkbox under Myself. The **Myself** guard option stores no guard identity as a field, but the warning tells the creator not to put identifying names or photos in the ticket unless they are needed to solve the problem.
- **After sending:** a persistent success panel (not a toast) with the ticket number, "Replies come to {email}" and **View my tickets**. If sending failed it says "Saved, but not sent to support yet. We'll retry automatically" with the saved reference instead of a number.
- **My support tickets:** a list with number, subject, category, status chip and last update; on-behalf tickets show "Raised by {name}" or "For {name}". Status chips pair colour with text: **Sending**, **Not sent yet**, **Couldn't send**, **Open**, **On hold**, **Closed**. Detail shows what was sent, screenshots and "Updated {time}"; replies happen by email, so there is no reply box. Empty state: "No support tickets yet" with **Contact support**.
- **Admins under Summary or Full visibility** get a **Society tickets** tab in the same screen: Summary shows only number, category, status and date; Full also opens the detail.
- **Guards:** Help shows "Need help with the app? Ask your society admin or committee member to raise a support ticket for you." and no Contact support action.
- **Developer console:** a support ticket list filtered by society and status with failure reason codes, **Open in Zoho** and **Retry**; society settings gain **Support ticket visibility** (Private, Summary, Full; confirm on change); platform settings gain **Pause new support tickets**. When paused, forms show "Support tickets are paused. Please try again later."
- **Reference ID:** error panels gain a **Copy** button beside the Reference ID, and Help shows the current session ID with **Copy** (DD-04). Copy shows the toast "Copied".
- Uses the shared form, upload, chip, empty, error and denied states; works at 320px, with keyboard and in light and dark themes.

---

<a id="design-duties"></a>

### 12.27 Duties (P69; [D-108: planning choices](./PRD.md#d-108), on beta/TestDB, default off)

- **Find it.** Society Settings → Duties is admin-only and remains available when off. Explain the effect before switching off; show counts of unfinished work and the file expiry rule. When on, show one Duties entry on the existing admin/committee, guard and supervisor homes. No new bottom tab, resident calendar source, pricing badge or public page. A name-only guard cannot open it.
- **Set up.** Open a starter or blank form. Group fields under Work, People, When, Completion and Preview. Show relevant controls only: backup required for automatic cover, independent reviewer required unless simple finish. Label the two effects separately: "Who checks it?" and "Is a file needed?" Preview the next five dates, skips, moves, collisions and exception counts before saving. Show the effect on future work before an edit. Settings also provides working week, holidays, absence ranges, shared-device proof policy and three source cards with match counts, include-existing choice, lead/deadline controls and last successful check. Every connection starts off.
- **Do the work.** `/admin/duties` serves admins and committee; `/guard/duties` and `/housekeeping/duties` show own work. Today (default, overdue first), My shift (own named shifts starting today or still active from yesterday), Upcoming (next 29 days), Needs review (named reviewer queue), Exceptions (blocked, uncovered, overdue or held), History (closed, cancelled and waived). Hide actions and filters the viewer cannot use. Management filters by date range, status, worker, source and location. Sort by deadline then stable ID. Show the effective local time, owner, status, lateness and next action in text. Detail shows authorised instructions, permitted history and a single main action. No empty queue presented as a completed check.
- **Calendar.** Add a Duties filter to the work calendar only, initially visible when enabled. Show due dates by IST day, not by truncating a UTC timestamp. Preserve the existing four feeds. On busy days show the first three items and a keyboard-accessible "Show all" day list; compact agenda shows each item. A disabled or failed duty feed must not erase other dates. Distinguish out-of-horizon dates from a confirmed empty schedule.
- **Proof and review.** Use the existing controls and visible progress. Explain limits, audience and expiry before upload. Require a note and show which files still need attention. A failed upload does not submit a partial set. Keep unsaved text in page memory for retry while authorised. Show "Waiting for review" separately from "Completed". Require reasoned return, waiver, cancellation, reopening and reassignment. A replacement sees the rework instruction, not the previous submission. Show "Proof expired" rather than a broken link.
- **Shared gate.** No work details before PIN unlock. Show the current guard, a prominent Lock action and an idle warning. On hide, exit, identity change or timeout immediately clear sensitive screen state and previews, including on browser back. Discard unsaved drafts except for the picker case below. Default upload-only confirmation; optional viewing prompts for a fresh PIN for each file. Clear the viewer on close or lock. Do not offer save, print or share actions, or promise to prevent screenshots.
- **Camera or file picker.** When an intentional picker causes the page to hide, lock immediately. Hold the draft only in page memory, hidden for at most five minutes. Ask the same guard for their PIN and recheck the assignment before restoring. Another guard, timeout, manual lock, exit or sign-out discards it. Warn that the phone closing the browser can also lose the draft. Never restore a prior proof viewer. With an unlinked shared worker, require the reviewer or waiving admin to confirm "I did not perform this work" before proceeding.
- **States and accessibility.** Reuse Holo layout, existing tokens, 48px targets, visible focus, labelled errors, keyboard navigation, live status and reduced motion. Use translated English/Hindi interface and starter text, not machine translation of user entries. Provide loading, empty with permitted next step, unavailable, denied, stale/refresh, retry with reference, and persistent success. Keep other home content available on Duties failure. Check 320px, desktop, dark theme and 200% text.

---

<a id="design-custody"></a>

### 12.28 Gate and parcel custody (P70, on beta/TestDB)

[D-109: Gate and parcel planning choices](./PRD.md#d-109) extends existing pages, not navigation or guard sign-in. Apply Holo controls, translated English/Hindi labels, configured unit wording, society-local time, 48px targets, visible focus, live feedback, labelled errors, text alongside colour, dark mode, keyboard, 320px and 200% text. Never translate user-entered names.

**Beta/TestDB note, 2026-12-18:** Gate Home, guard Receive/Collect/Move/Count, resident package cards, admin location/case/report controls and aggregate CSV are on beta through PR #44 and use the applied TestDB schema. The P70 Playwright fixture covers 320px, leading-zero and success states with axe; real-device share, push and owner acceptance remain later evidence.

- **Gate Home.** Keep quick actions. After identification, show counts and links for Expected Now, Later Today, Parcels Waiting, Overdue and permitted Patrol incidents/notes. Hide disabled sections. No named rows on name-only gates. Verified guards see guest, unit, window and recorded purpose if available, or delivery company and window. Label expiring passes with their end time. Show “Check pass before entry”. Recheck on refresh, return and window change. Never display codes, contact lists or private incident text. Preserve the existing no-response call action.
- **G-05 Deliveries.** Keep log and waiting list. Show “Sign in with PIN to handle parcels” or setup guidance as appropriate. Default to Main Gate without a selector; multiple desks require explicit current desk. The three main actions are Receive, Collect and Count. Show desk and shelf on stock rows. A repeat package begins a fresh form with only flat and company retained. Distinguish Requested, With Courier, On Hold, Ready, Return Requested, Returned, Refused, Lost and Collected. Show age separately; a late package is not lost.
- **Damage.** A visible-damage choice requires one photo of the package, not faces, labels with addresses or IDs. Preview and replace before sending. Failure keeps the hold and offers retry, never an enabled approval without proof. Distinguish “Still with courier” from “Already at desk”. The second decision shows the photo and equally visible Keep for Pickup / Return to Courier. A cancelled damaged return needs explicit Keep confirmation. Default later disputes show findings before the resident chooses.
- **Collect.** Search by block and flat or pick a package from that flat. One labelled six-digit numeric input preserving leading zeroes, no number in URLs or form persistence. Wrong number never reveals people. Correct match shows the physical reference, location, two-minute limit, a required reference check and unselected radio choices. Others reveals a required name only while allowed. Confirm shows flat, reference and collector. Display “Hand over now” only on a newly saved confirmation; retry receipts say “Already recorded” with time, never instruct a second handover. Clear sensitive data on lock, change, hide or exit.
- **R-03 Deliveries.** Show desk and reference, shared number grouped 3+3 when ready, Replace Number with confirmation, and Allow Someone Else with local end time. Explain that opening, changing or ending a window replaces the number for everyone. Show expiry, Stop Sharing, Share Pickup Number and Copy fallback. Warn that forwarded copies work and cannot be recalled. Show “Share opened” or “Copied”, not “Delivered”. Never put numbers on Home or lock-screen alerts. Replace Mark Collected with receipt, return/cancel and Report a Problem. Present the recorded collector and time, not a claim of verified identity.
- **Count and move.** Check each shelf item as Found or Missing. Record extras separately. Show checked/expected, changed items to recheck and one final named sign-off. Show source and destination before a one-step Move; prompt “Move only once the package is there”. No transfer queue. Display the updated destination to the household.
- **Exceptions.** Show No Reference Supplied with a required reason and Homeish receipt when the courier gives none. For eligible food/grocery items, separate Request Disposal from Return and Pickup. Explain that disposal is irreversible, require a reason and confirmation, offer Cancel Request until the guard separately records actual disposal. Show Disposal Requested and Disposed distinctly. Never default to disposal. A failed return stays visible for follow-up.
- **A-06 Deliveries.** Admin settings and locations, unresolved cases by named reviewer, contact attempts, outcomes and return evidence. No household choice or number for managers. Committee sees aggregate reports and case category, state, desk, age band and dates only for the new data. Warn name-only gates about PIN setup. Show blocking counts before archiving, reverting to one desk or disabling Delivery. Include desk/date filters, a separate current stock snapshot and admin-only summary export. Label the start of custody reporting when filters include older history.
- **States.** Show loading, empty, filtered-empty, unavailable with retry, disabled, access denied, read-only, stale data, lockout with next action, expired verification and persistent success. Never turn a failed count into zero. Offline or unknown result: keep the parcel, reload the saved outcome and resolve any uncertainty before another attempt. Do not clear unrelated sections on a failed read.

---

<a id="design-staff-cover"></a>

### 12.29 Staff cover and inspection follow-up (P71, on beta/TestDB)

[D-110: Staff cover planning choices](./PRD.md#d-110) extends existing screens. Keep the common small-society path short. Advanced options stay collapsed until wanted. No Away Mode controls in this phase.

**Beta/TestDB note, 2026-12-18:** P71 adds helper arrangements and visit history to resident Staff, dated gate eligibility to the guard page, scoped rota/coverage/actuals/month review to admin and housekeeping Staff pages, agency comparison to Vendors and personal Staff push choices to Notifications. Daily Checks adds zones, expected times, missed flags, issue identity, repeatable rechecks, inspection alerts and Duty waiting/review states. PR #44 and the applied TestDB schema cover both P71A and P71B.

- **Domestic Staff.** Group by own flat and helper. Show active dates, usual visits, pause/resume, end and today's block separately. An end confirmation names this flat only. Add temporary help via normal registration with dates or link to Visitors when available. No contact search or suggestion of another household. Call Helper opens the phone dialler on a deliberate tap only for an approved contact.
- **Visit history.** Separate Gate Activity from Visits to My Flat. Display “Entered the society”, not “Arrived at your flat”. Show exit pending, multiple entries and local times. No daily prompt. A blank service day says Not Recorded. Mark Gate Days as Visited opens a month preview with flat, helper, distinct dates, already recorded rows, checkboxes and selected count. Confirm only selected blank dates. Show stale edits for review, never silently overwrite. Allow manual Visited / Did Not Visit, Report Incorrect Entry and own-flat monthly CSV.
- **Past arrangements.** Keep ended links in history only for continuously resident members. Within one year show only their eligible dates, flat corrections, gate queries and CSV. Hide Call Helper. Tell remaining occupants to register again on automatic closure; do not offer to restore former permissions.
- **G-06.** Keep the existing 56px gate actions. Require the stated destination flat, never “any flat”. Show Outside Usual Hours as a warning beside allowed entry. Distinguish unavailable for this flat from admin clearance required. Do not show phone, ID, police details, other flats or pause reasons. A checkout remains visible if eligibility changed after entry.
- **A-13 and Settings.** Keep registration and employment controls. Add usual weekdays, shift time, fixed weekday or flexible weekly off, team/area and optional contract or account link. Separate verification review dates from verification status. Show a preview of affected people before strict mode. Admin settings: delegation off, named supervisor assignments, scope chips All Teams / Selected Teams, editable Facility Manager title and three publication policies explained by example. Keep the scope visible even with a custom title. Show self-recheck under Daily Checks settings, not Staff delegation.
- **Today and Weekly Rota.** Admin Staff and `/housekeeping/staff` share the scoped view. Today shows uncovered times, unknown attendance, planned versus actual and next action before the full list. Name the proposed replacement and show both shifts, gaps and warnings before confirmation. Optional weekly view supports copy, edit, preview and publish; contrast usual, draft, published and actual. Use day cards on phones, week table on desktop. No drag-only operations. Show overnight end date and outstanding rest weeks. Committee and non-delegated supervisors see totals for new records, not personal exceptions.
- **Changeover.** Preview the automatic first-of-next-month date and list missing setups. Offer Usual Shifts or Relief Only. Show the current and next four weeks with overnight edges. An untouched day keeps its normal pattern; preview affected shifts and require explicit No Shifts to clear a date. Keep earlier rest balances visible for relief staff.
- **Monthly Review.** Show missing shifts, unconfigured dates, open queries and overnight finishes blocking sign-off; link to each permitted correction. Offer Record Relief or admin-only No Work Expected with reason for unconfigured dates. Display original and corrected facts, mandatory reason and known self-correction marker to admins. Distinguish Draft, Signed, Reopened and Earlier Version. Missing hours are Unknown, not zero. Show agency measure and both counts alongside the existing check with “Comparison only”. No payroll or automatic deduction.
- **Daily Checks (P71B).** Keep the existing point list and separate initial OK/Issue from Unresolved and Recheck History. Show optional area, due time, missed flag, Same Unresolved Issue / New Issue when applicable, fixer and pass/fail reason. Label who must act next: fix, recheck or named review. Keep the independent check on by default and explain the self-recheck exception. Hide unavailable task links without hiding the inspection record. Do not expose duty proof through this screen.
- **Awaiting Recheck (B only).** Admins and supervisors see the waiting list, submission time and deadline at that time on the next society working day. Distinguish a late check from a late fix. Show the worker a neutral waiting status, not source details. Keep named review unavailable until this attempt passes.
- **Notifications.** On the bell page under Device Alerts, show the current society and permitted topic switches labelled “Push only”. Introduce Staff topics in A and inspection topics in B. Explain that inbox messages continue. Show saved preferences separately from device off, unsupported or denied. Reset to Defaults previews the affected topics and confirms scope. No permission prompt from reset. No new bottom tab.
- **Every screen.** Use existing Holo controls, language catalogue, English/Hindi copy, society terminology and local dates. Include loading, empty, filtered-empty, retry with reference, denied, disabled, read-only, stale and persistent completion states. No unavailable figure becomes zero. Preserve unsaved input on recoverable errors. Check 320px, wide desktop, 200% text, dark theme, keyboard, focus restoration, live status and non-colour cues.

---

<a id="design-connected-plans"></a>

### 12.30 Important communications (implemented locally, [D-111](./PRD.md#d-111))

- **Notices.** In compose, keep the reach preview and add optional Hindi copy, Request acknowledgement (initially unchecked), preview in each supplied language and a warning before replacing an active version. Distinguish the estimated audience from the frozen count. On resident detail show version/date, “I acknowledge this notice” and “This is not consent”. After confirmation replace the button with the saved time. Show “Notice changed — review the latest version” on conflict. Late arrivals see the notice without a pending action.
- **Follow-up.** Keep Published, Delivery evidence, Opened (all versions) and Acknowledged (this version) separate. Say “Not available” when delivery is unknown. Show eligible outstanding, no longer eligible and closed totals separately. Only admins can open the current missing-name list. Show reminder dates, not a bulk send button. CORE-28 links totals back to permitted details.
- **Suggestions.** Put My suggestions beside the resident notice list and a private queue beside the management list. Before submission explain visibility and direct emergencies and repairs to their existing entry points. Separate private draft, released answer and blank public composer. Preview exactly what will be made public and to whom. On a completed advisory poll show the admin-published response under results as non-binding, with no extra access to votes.
- **Emergency.** Place check date and freshness beside existing numbers, even when stale. Keep calls and SOS above management controls. Show procedure history only to management. Do not display “Help is on the way”.

### 12.31 Preventive maintenance (implemented locally, [D-112](./PRD.md#d-112))

- **AMC.** Label the current mode “Estimated from visits” or “Unscheduled”. Offer “Set agreed dates” to admins. Preview contract dates, service dates, included assets, uncovered assets, warranty overlaps and notice deadline together. Require confirmation. Revisions show old/new dates, locked history and reason. No silent shift after lateness.
- **Round.** Show due date, accepted stops/required stops and next action. Expand into individual results, report, owner, follow-up, dispute and attempt history. Keep Record visit and Accept work distinct. Show missed and recovered-late labels independently. Renewal shows accepted/due, unresolved stops and deadline before linking to existing Renew; never imply automatic renewal.
- **Asset.** One chronological history with distinguishable manual entries, attributed visits, incidents and warranty returns. Separate open downtime, recorded costs and estimated replacement. Keep committee views read-only and private links gated.

### 12.32 Order, receipt and invoice checks (implemented locally, [D-113](./PRD.md#d-113))

- **Vendors.** Extend Work orders with an item/milestone breakdown, remaining amount while entering lines, and a receipt history. Show delivered, accepted, rejected, returned and pending review separately. Explain why the recorder cannot verify their service and why a second admin is needed. Unitemised is not zero.
- **Bills owed.** Choose same-vendor orders and lines, show previous billing, net accepted, this invoice, difference and unallocated balance before saving. Permit explicit non-order portions. Keep Match, Payment and Due as separate text labels: “Paid · 2 outstanding” is valid. Keep Link payment available under existing rules. Resolve requires reason and evidence; show what reopened a review. Link supplier ageing and on-time counts to the underlying records.
- **Major Works.** Admin/committee only: contrast budget, committed, certified, held, released, remaining commitment and funding gap with posted spend in its own section. On cancellation show certified work retained and unused commitment released separately from holdback releases. For pending certification or conflicting evidence replace available balance and gap with “Needs review”, the reason and a link to the affected order. Label external approval evidence and warranty dates. Never show project money to residents.

**All three P72–P74 screens.** P72 is implemented locally and verified at 320px, desktop and with automated accessibility checks. P73–P74 use the same Holo controls, existing list filters, local dates, rupee formatting and English/Hindi catalogues. Show loading, empty with first permitted action, filtered-empty with clear filters, denied, disabled, read-only, source unavailable, stale and retryable failures with a reference. Preserve unsaved input on recoverable errors. Confirm success persistently with the saved record; after a timeout verify before offering retry. Check 320px stacked rows, desktop, dark theme, 200% text, keyboard focus and return, announced errors/status and non-colour cues. No new navigation tab.

<a id="design-verified-repairs"></a>

### 12.33 Complaint to verified repair (implemented locally, [D-114](./PRD.md#d-114))

- **Requests → Repair.** Admin sees related reports, current responsibility, quote revisions, work done and next required check. Keep shared report threads separate. Show a pause and the remaining work needing agreement on payer change. Show each labour, stock and invoice source with its date and net amount, “Unknown” or “Not checked”; never imply a private quote will appear on a society bill.
- **Household timeline.** Show who can participate, who took the last step and what is next. Continuing owners and tenants can invite a new household member to future steps and separately grant or revoke family spending permission. Show the history boundary before inviting. Show changed amounts side by side, a personal responsibility confirmation and the extra adult declaration for family. On conflicting replies show the saved result and a way to report a problem.
- **Visit and check.** Confirm a window separately from creating a guest pass. Label a superseded pass unusable. Show promised checkpoints, each attempt, defects and final check. Give supervisors a limited common-work queue in Rounds, separate from inspection rechecks. Explain why self-verification is unavailable. Show reminder and attempted contact evidence for an unverified end, never a success badge. Show warranty dates and preserved private history only to authorised viewers.

<a id="design-payment-corrections"></a>

### 12.34 Payment investigation and decisions (implemented and verified locally, [D-115](./PRD.md#d-115))

- **A — Unit ledger.** Follow a receipt through original and later bills, unused credit, plan, books, periods and reconciliation. Separate actual from proposed effects. Show missing evidence and closed months explicitly. No save or posting control.
- **B — Correction preview.** Admin sees before/after amounts, flat, effective date, reversal, replacement, books and any blocked steps. Require reason, reference and confirmation. Mark the original receipt corrected without rewriting it. Each household sees only its side. Committee trace works with alerts off. Label the optional committee alert separately from approval.
- **C — Pay and review.** Separate Reported, Received, Deposited, Awaiting bank check, Cleared and ended-without-credit outcomes. Show cheque date, handover, each deposit, bank outcome and admin confirmation distinctly. “Deposit date unknown” needs follow-up, not a guessed date or a block on evidenced clearance. Display unpaid, temporarily protected and uncovered amounts, not a paid badge. Day seven says “Check bank statement”, not “Bounced”. Show duplicate warnings, overlapping payments and excess credit before clearance.
- **C — Return or retry ([D-117](./PRD.md#d-117)).** Show bank reason and date separately from who was responsible. Offer the admin a repeat deposit on the same cheque, a documented replacement deadline for bank/society delay, payer failure or review if unclear. Show the household the deadline, protected amount and earliest charge date without exposing internal evidence. A missed-charge preview shows each period, rule, charge already made and difference. Show “Charges need review” separately from the confirmed bank outcome.
- **C — Interest settings.** Require a society decision reference (for example “AGM resolution 4”) with the effective date for a new or changed interest rule. Show prior entries without a reference as “Not recorded”. Keep the existing warning and do not request accountant or lawyer approval.
- **D — Waiver or cancellation.** Show direct versus independent approval before submission, pending reviewer, changed balance and rejection reason. No eligible reviewer means waiting, not an override. Explain that forgiveness is not payment correction. Both admin switches start off; pending requests stay visible after switch-off.

<a id="design-maintenance-rates"></a>

### 12.35 Explainable maintenance (implemented and verified locally, [D-116](./PRD.md#d-116))

- **Budget → Compare.** Show the recoverable portion of each head, reserves, offsets, surplus already used and remaining months. Compare up to three named alternatives with current amounts, stacked by flat on phones. Show the impact of exemptions, available funding, largest-remainder adjustments and any unmatched amount. Label provisional occupancy, missing area and stale budget separately.
- **Billing → Future rates.** Separate “Record approval”, “Prepare rates”, “Inform households” and existing manual bill generation. Show affected charge types, first and last month, changed units and blockers. Offer in-app announcement or outside communication with coverage attestation. Neither says residents read it. Expiry compares the old setup, adopted rate and current ordinary setup; never preselect a return. For a partly billed month show the first safe revision month.
- **My bills.** Show the adopted explanation and own calculation with the bill, including basis, rounding, exemption and effective dates. Keep arrears, credits and usage separate. Outside communication needs no second announcement. Suppress other units, private references and unshared budget details; direct permitted readers to the existing budget actuals.

**12.33–12.35 shared states.** Use existing Holo controls, English/Hindi labels and local dates. Cover loading, empty, filtered-empty, invalid, disabled, read-only, permission loss, stale, timeout, error with reference and persistent success. Retain safe inputs on retry, reload the current decision before resubmitting and remove restricted content on lost access. Test 320px and desktop, 200% text, dark mode, keyboard, focus return, announced changes and non-colour labels.

<a id="design-bank-close"></a>

### 12.36 Bank entry and month close (verified locally, [D-118](./PRD.md#d-118))

- **Accounts → Reconciliation.** Choose one bank account and saved layout or map columns. Keep manual entry available. Show CSV sample, text-PDF limits and a local-only password field with retry and cancel. Do not echo a password. Show page/line, original and corrected fields, separate money in/out, balances and the exact fields to be saved. Explain encrypted, scan-only, oversized, incomplete or inconsistent files and recovery. Before allowing selection show the entire PDF's control totals. Show valid, excluded, duplicate, previously confirmed and pending counts with known amounts. Confirmation says “Added to statement”, never “Paid” or “Reconciled”.
- **Match.** Compare selected bank lines with book entries. Show original, allocated and remaining amounts on both sides. Label suggestions, competing candidates, partial amounts and age. Require explicit confirmation and explain blocked differences. Show reasoned undo, later links and separate shortcuts to existing forms. Never preselect a household for an unidentified credit.
- **Month and year.** Show all account exceptions with links, hard stops versus warnings, explanations and the existing close/reopen actions. Distinguish Closed, Closed with exceptions and Reconciled. Show year coverage, opening differences, cutoff, revision and Updated since close. Offer separate audited PDF and CSV downloads to admin. Committee gets the screened view. Preview the exact three resident totals before publishing to Budget; show withdrawal or disabled sharing clearly.

### 12.37 Household transition (implemented and verified locally, [D-119](./PRD.md#d-119))

- **Tenancy → Moves.** Separate arrival, renewal and departure. Show actual occupancy, move window, approval, keys, condition, readings, deposits, dues and source availability as dated checks. Distinguish action needed, not checked, failed, conditional and cleared. Only show permitted links. Explain that a future booking or parcel does not extend access. Collect reason, assignee and date for each override. Keep overdue and Needs reassignment visible after completion.
- **Transfers and Unit 360.** Separate society record, dues outcome, numbered NOC, actual owner access and internal checklist. Label “Record only” versus “Committee decision” and show the frozen choice. A missing buyer link is not proof of ownership. Highlight remaining seller access, affected tenants, other owners and changed dues. Prompt for the final document only under the applicable rule. Show each party only the selected handover items and their own acknowledgements.
- **Renew.** Show existing and proposed dates and private evidence version, tenant and owner confirmations, missing evidence and conflicting moves. Make clear approval does not create a new occupancy.

### 12.38 Applications and renovation (implemented and verified locally, [D-120](./PRD.md#d-120))

- **Tenancy → Applications.** Start with eligible purposes and who can read the evidence. Separate address verification, optional pre-sale status, standalone clearance and existing final move or transfer NOCs. Show missing items, reasoned refusal, review and resubmission on the same timeline. Preview exact wording, as-of date, designation and any expiry before private issue. Show expired, revoked and superseded records, replacement number and current status outside the immutable PDF.
- **Renovation.** Show scope and work permissions separately from cost shares, owner notification, payment consent, tenant schedule confirmation and pre-inspection. Display proposed dates against local restrictions, debris terms, exceptions and changes requiring confirmation. Explain what paused work and what must happen before resuming. Issuing a permit does not admit anyone.
- **Roster and gate.** Show one worker per row and a day-specific selection count out of 20. Separate approved roster, usable pass, used, checked out and invalidated. Never display a team code. State the reason a pass cannot be used without exposing payment or application details. Keep checkout available. When Visitor is off, show manual checks required.
- **Rounds and closure.** Assigned supervisors see only the check and relevant common-area evidence. Compare before/after, outstanding work and dispute outcome. Show permit validity, work closure and external deposit balance separately. Require an explanation for retained amounts; never imply Homeish moved funds.

**12.36–12.38 shared states.** Reuse existing Holo controls and role navigation, English/Hindi, local dates and Indian currency formatting. Test 320px stacked views, desktop, dark mode, 200% text, keyboard, focus return, announced non-colour statuses and errors. Include loading, empty, filtered-empty, invalid, disabled, denied, read-only, stale, offline, retry and persistent confirmation. Clear restricted data on access loss. Keep safe input on recoverable errors, never persist a statement draft or password. Reload saved outcomes before retrying an uncertain action.

## 13. Iconography and Imagery

- One icon library, **Remix Icon** (`@remixicon/react`, DD-15, implemented locally in P62.14 on 2026-12-02), line style, 24px default (20px in chips and small tiles, 28px on guard tiles). No filled/line mixing. Module icons come only from `MODULE_VISUALS` in `src/components/ui/module-icon.tsx`; `lucide-react` is removed. Remix Icon's licence allows app use but not logos or brand marks, so the DD-07 mark stays as is.
- Navigation uses distinct icons for different destinations within each role menu, including sidebar, bottom tabs and More. The same destination keeps its icon across roles and languages. Destination overrides live in `NAVIGATION_ICONS` beside `MODULE_VISUALS` in `src/components/ui/module-icon.tsx`; module tiles retain their existing icons and accents. Developer destinations keep their existing distinct mapping in `src/components/app-shells.tsx`. Guards have no sidebar; their shared menu uses the same destination rules.
- Icons accompany text; icon-only controls always have accessible names and tooltips (desktop). Decorative icons are hidden from assistive tech.
- No stock illustrations. Empty states use a single line icon. Photos appear only as user-provided content (visitor, parcel, request, society logo).
- Society logo: optional, shown in top bar (max 32px high) and on printed bills; default is the society's name as text in `heading` weight.
- Do not use emoji in the UI.

---

## 14. Accessibility Requirements

Target: **WCAG 2.2 AA** for all resident, guard, admin and developer journeys.

| Area           | Requirement                                                                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Structure      | Semantic landmarks (header, nav, main), skip-to-content link, one H1 per page, logical heading order                                                                                              |
| Keyboard       | Every function operable by keyboard; logical order; visible 2px focus ring never clipped or hidden under sticky bars; no keyboard traps except intentional modal containment                      |
| Targets        | 48×48px minimum (project standard), ≥ 8px spacing; guard 56px                                                                                                                                     |
| Contrast       | Section 2.4; verify rendered states including tints, selected rows, disabled-but-informational text, and focus ring                                                                               |
| Colour         | Never the only means of conveying state; each status has an icon and text (4.4)                                                                                                                   |
| Text           | 200% zoom and 320px reflow without loss; no information at < 12px; instructions never at `micro`                                                                                                  |
| Forms          | Programmatic labels; errors and help associated via `aria-describedby`; required state exposed; autocomplete attributes (`tel`, `one-time-code`, `name`); input types and `inputmode` appropriate |
| Live regions   | Polite for progress, success, visitor status updates; assertive only for blocking errors; do not announce timers every second; do not move focus unexpectedly                                     |
| Dialogs        | Accessible name and description; initial focus on Cancel for destructive dialogs; focus returns to trigger; Escape closes and cancels safely                                                      |
| Tables         | Real table semantics; `scope` headers; `aria-sort`; stacked mobile rows keep label-value association and reading order; scrollable regions are focusable and labelled                             |
| Images         | Meaningful alt text for visitor/parcel photos ("Photo of visitor"); decorative images empty alt; no text in images                                                                                |
| Motion         | Honour reduced motion (8.1); no flashing content                                                                                                                                                  |
| Time-based     | No timeouts without warning; session-expiry notice precedes loss of unsaved form data where feasible                                                                                              |
| Language       | `lang` attribute set; ready for Indic scripts (font fallback, no fixed-width text containers that clip longer strings)                                                                            |
| Plain language | Reading level suitable for non-technical and older users; avoid jargon and abbreviations on resident screens (spell out "Annual Maintenance Contract" on first use)                               |
| Guard context  | Test outdoors-brightness contrast, gloved/one-handed use, and low-end device performance                                                                                                          |

Process: automated checks (axe or equivalent) on every page in CI do **not** replace manual keyboard, screen-reader (TalkBack and VoiceOver) and zoom passes, which are part of module UAT (PRD NFR-16).

For P33, use the active interface language for shared controls, accessible labels, validation and action feedback, including feedback already visible when the language changes. Keep user-written content and identifiers untouched. The language switch preserves the current screen and drafts; confirm before switching an edited form, including an SOS draft. Prefilled controls are not edits merely because they appear after the page loads. Keep English-only stored messages and output documents explicitly identified. Automated Hindi fixture checks cover 320px reflow and a 200% zoom simulation at an effective 320px layout; physical-device, screen-reader and owner Hindi review remain separate acceptance work.

---

## 15. Design Acceptance Checklist (per module release)

- [ ] Uses only tokens defined here; no raw colours, sizes or ad-hoc components.
- [ ] Each screen has loading, empty (and filtered-empty), error and permission states implemented.
- [ ] Every status uses the Section 4.4 chip mapping.
- [ ] Module disabled → no nav item, no card, no layout gap, stale-link page shown.
- [ ] Verified at 320, 390, 768, 1280, 1440 and 200% text with no page-level horizontal scroll.
- [ ] Targets ≥ 48px (guard ≥ 56px); focus ring visible everywhere.
- [ ] Contrast verified on rendered pages (Section 2.4).
- [ ] Forms: labels, inline errors, error summary, preserved input, no double submit.
- [ ] Money and destructive actions use confirm dialog or result screen, never toast.
- [ ] Errors show a reference ID and are logged (LOG-1, LOG-2).
- [ ] Keyboard and screen-reader pass completed; reduced motion honoured.
- [ ] Tested on a low-end Android device and on iOS Safari.
- [ ] Copy reviewed for plain language and consistent terminology.

---

## 16. Terminology (UI vocabulary, use consistently)

| Use                                                    | Do not use                                                       |
| ------------------------------------------------------ | ---------------------------------------------------------------- |
| Visitor, Pre-Approve, Allow, Deny, Check In, Check Out | Guest pass, Admit, Reject (for visitors), Log in/out of visitors |
| Delivery, Leave at Gate                                | Courier, Drop                                                    |
| Dues, Bill, Pay Now, Receipt, Fine, Waive              | Invoice (resident side), Penalty, Forgive                        |
| Service request, Common area, My unit                  | Ticket, Complaint (in UI labels), Public area                    |
| Unit, Block                                            | Flat/Tower (unless the society config sets a label; see DD-05)   |
| Resident, Admin, Committee, Guard                      | User (in resident/guard UI), Operator                            |
| Society                                                | Community, Tenant (reserved for developer docs)                  |
| Reference ID                                           | Error code, Trace ID                                             |

---

## 17. Assumptions Register (Design)

| ID    | Assumption                                                                                                                   |
| ----- | ---------------------------------------------------------------------------------------------------------------------------- |
| DA-01 | All times are shown in the society timezone; zone label appears only for dues and deadlines when the device zone differs     |
| DA-02 | Deep links from notifications open the item, and Back returns to that module's list                                          |
| DA-03 | Required fields are labelled "(required)"; optional marked "(optional)" only in mostly-required forms                        |
| DA-04 | Residents understand "Awaiting confirmation" as "the admin has not yet checked the bank statement"; copy states this plainly |
| DA-05 | Guard devices are Android phones/tablets with a camera; guard console runs as the same web app (PRD D-23)                    |
| DA-06 | A single logo and default product name are acceptable until branding is decided (PRD D-01)                                   |
| DA-07 | The product serves English only in MVP, with UI strings externalised                                                         |
| DA-08 | Charts and graphs are not required in MVP; dashboards use stat tiles and lists                                               |

---

## 18. Public website and environment entries

Approved 2026-11-09: the bare product host is a marketing website, separate from society sign-in. It reuses the shared cool background, ink, blue, Nunito, Quicksand and selected logo direction. H1/H2 implementation was authorised on 2026-11-15 (PRD 4.0.1, D-49); the shared typography and palette were amended on 2026-11-20. Do not invent customer counts, testimonials, availability, contact details or paid pricing. The contact address for P57 is set by the developer in the portal, never written into copy or code.

Website-only tokens: `marketing-display` = 40px mobile / 64px expanded, weight 700, line height 1.1; `content-marketing` = 1200px. All other website values reuse existing tokens. Navigation wraps on phones; links and controls have 48px minimum targets; provide a skip link.

**Homepage composition:** the final P62.17 Holo alignment keeps every approved section, word, link and enquiry/demo rule:

1. an app-style top bar with the Homeish lockup and the tagline "A little more like home." in `ink-muted` under the wordmark (owner, 2026-12-06), main links, society access, sign-in and a device-local light/dark switch;
2. a committee-first hero with "A clearer day for your committee. A calmer day for everyone.", one holographic facts card, then one row of actions — **Try demo** (Primary), **Send an Enquiry** (Secondary, jumps to the form) and **Talk to us** only when a contact email is set — with the demo note directly under the row and no "email unavailable" or separate beta/onboarding status paragraph (owner, 2026-12-06); onboarding details remain in the FAQ. Beside it on expanded, the screenshot card stretches to the text column's height: the admin-desktop screenshot spans the top, the resident-phone screenshot overlaps its lower right and the "Sample preview" caption fills the space to its left;
3. boundaries, the before-and-after problem sliders, released module groups (following the admin sidebar groups; the always-on Core Platform is not listed, so a group holding only it, such as Today, is left out, and there is no "Released for Testing" eyebrow, owner 2026-12-06), the role gallery and the "One day in your society" story;
4. setup steps, fit checklist, society-address form and shared FAQ Accordion;
5. the enquiry form, closing actions and the shared public footer.

**Public footer (WEB-12, P62.18, on beta/testdb from 2026-12-03; owner UAT pending):** one footer component on the homepage, privacy policy, Help Centre, society landing, "not open yet" and demo/beta entry pages. `border-t border-rule`, the page's content width, token spacing. No logo or tagline (owner, 2026-12-06; the tagline now sits under the header logo). One centred, wrapping row of links in a navigation landmark named `Information` (**Privacy policy**, **Contact** to the homepage enquiry form, **Help Centre** to the public Homeish articles, **Sign in** where offered, **Demo** only once the working demo is on), 48px targets and underlined links. Below: a `rule` divider and the centred credit line "Homeish by Abhishek Patel". Off the main website, Privacy and Contact point to the website origin except inside the beta Help Centre, where they stay on beta. No holographic surface, no motion beyond the section rise already on the homepage, and nothing is tracked. "Not open for live society use." is no longer shown.

**Public Help Centre ([D-106](./PRD.md#d-106), P68.9):** use the public brand and enquiry link above a single readable column. The index starts with jump links to the six sections, then linked article titles and summaries. Articles show a link back to their section, title, summary and semantic headings, lists and tables. Keep tables scrollable by keyboard without widening the page. No sign-in prompt, search or ticket control. Navigation waits for the server-rendered page; an empty list explains there are no articles, unknown URLs use the usual not-found page, and unexpected errors use the usual error without a support-ticket action. No account permissions are required; host restrictions still apply.

The homepage uses the same Holo tokens, Nunito/Quicksand type, Remix line icons, module icon tiles, rounded surfaces, card shadow, section rise and button press-shrink as the app. The Holo facts card is the only holographic card. The two-option switch changes the page at once and stores an explicit Light or Dark choice in the device theme cookie; it does not change an account or database row. It does not offer Same as my phone; choose that option on the profile page to resume following the device setting. Guard and housekeeping screenshots keep their approved no-Holo/no-entrance treatment.

**Demo state (D-49, superseded locally by P61 on 2026-12-03):** P61 verified live links for both **Try demo** controls and the Demo footer link. The connected demo owns society and role selection, so the public website does not repeat role shortcuts. The browser-only illustration is removed. Hosted owner UAT and release remain separate.

**Homepage refresh 2 (P57, PRD WEB-1–WEB-8, D-95; locally implemented after P54–P56):** the composition is:

1. header;
2. hero with the five-fact list and the demo/contact actions: connected **Try demo**, a **Talk to us** email link (hidden when the developer has not set an address) and a link to the enquiry form;
3. boundaries summary;
4. released modules grouped under the app's topic headings (DESIGN 5.3), with a short planned list only for work really still planned;
5. role cards (resident, guard, committee, admin, housekeeping supervisor), each with one synthetic new-design screenshot;
6. a small static new-design gallery;
7. "How setup works" steps;
8. "Is Homeish right for you?";
9. FAQs;
10. the enquiry form;
11. closing actions and footer.

The enquiry form uses the shared form fields and error pattern (DESIGN 12). It has 48px targets, labelled fields with visible "required" text, and a visually hidden trap field that is removed from the keyboard order and hidden from screen readers. It shows a short purpose note with the privacy link, an announced success message after sending, and an announced error with the entered text kept on failure or when the limit is reached. The developer can set the valid submissions per network address per hour from 1–100; the default is 5. The role demo buttons appear only after the demo exists (D-49). The rules on screenshots, the screen gallery, embeds, tracking and invented numbers below still apply, and there is no price wording.

**Homepage plans (P68, PRD WEB-13 and WEB-7, D-105; implemented locally):** a "Plans" section sits after "How setup works" and has a **Plans** link in the header menu. It reuses the feature-card look: six cards in a grid (one column on compact, three on expanded) — one per plan with the plan name as a `heading`, the focus line as a `brand` caption, the one-line description in body text, "Best for:" (semibold `ink` label) with the audience in muted text, "Everything in X, plus" in muted text and the added features as icon-tile rows, then one add-ons card with a dashed `rule` border on `surface-sunken` and a plus icon per row. Below the grid, a closed shared `Accordion` titled "Compare Plans Feature by Feature" holds a horizontally scrollable table: one row per feature (a row header), one column per plan, a `brand` check icon or a muted dash in each cell, with "Included" or "Not included" for screen readers. No prices, badges or "most popular" highlight. The enquiry form gains an optional "Plan You're Interested In" dropdown (shared select field, "Not Sure Yet" by default) after Phone. On the feature list (CORE-38) the plan appears as muted text under the page introduction, and each optional module row shows "In your plan." or "Add-on: not in your plan." as muted caption text; there is no new colour or chip.

**Homepage additions (P58.4–P58.6, PRD WEB-9–WEB-11, D-96; implemented locally):** "Problems Homeish solves" sits after the boundaries summary. Under [D-102](./PRD.md#d-102) all five problems are listed (one per row, no Previous/Next or counter), with the hint "Drag a handle, or use the arrow keys, to compare." above the list. Each card is split by a 2px `brand` divider with a round handle: the left side (`surface-sunken`) shows a visible "Before" label and the problem in `muted` strikethrough text, the right side (`surface`) shows the module icon tile, a "With Homeish" label and the answer. Each divider starts in the middle and moves independently. A transparent native range input over each card moves it by drag, tap or arrow keys (step 5), has the accessible name "Compare Before and With Homeish: N of 5" and a spoken value, shows the focus ring on the card, and keeps vertical page scrolling on touch. Both texts stay in the page for screen readers, so meaning never depends on strikethrough, colour or the divider position. "One day in your society" sits after the role gallery: five time-labelled steps (morning to evening), each a card with its module icon tile and no screenshot ([D-102](./PRD.md#d-102)), laid out as a vertical list on compact and a two-column list on expanded; no carousel or animation. The new FAQ joins the existing FAQ list after "Will every society get every module?".

**Screenshots:** keep matched light and dark assets for each of the 11 unique scenes: eight resident and admin gallery screens plus one guard, one committee and one housekeeping screen. The hero reuses the gallery's Admin Dashboard and Resident Home as an overlapping pair (phone over the desktop's lower-right corner). Capture from `fixtures/role-previews` and the module pages. Exclude development chrome and focused input outlines. Use invented but realistic people and a fictional society (Green Meadows Residency), never real names, phones, vehicles or a resident directory. Never show the words "synthetic" or "fixture" on the public page. Use static image imports with Next Image, intrinsic dimensions, responsive sizes and meaningful alternative text. Only the active theme's component is mounted, only the two hero images load eagerly, and lower images load as they become visible. Do not add an external embed or tracking service.

**Role gallery and enlarged view ([D-102](./PRD.md#d-102)):** "One App. The Right View for Every Person." (`#roles`) holds the only screen gallery. A segmented choice offers five people: **Residents, Admins, Guards, Committee, Housekeeping**. It stays on one line and scrolls sideways on compact. Under it sits that person's one-line description. Residents and Admins have four slides each, and the other three have one. Phone captures (390px wide) sit in a narrow column, and desktop captures (1280px wide) are wider. The track is a horizontal scroll-snap row (swipeable, with its scroll bar hidden) with Previous/Next and Pause/Play controls (48px) and a "1 of 4" counter. Under the track, one dot per screen (32px target, "Show Screen N of 4", `aria-current` on the shown one) follows the current screen: the shown dot is a `brand` ring and the others are filled `rule-strong`. These controls and dots are hidden when a person has only one screen. The person row also hides its scroll bar. Autoplay advances every 6 seconds only while at least half the gallery is visible. It stops for good on any pointer, wheel, key or focus inside the gallery, except the Pause/Play control. It never starts when reduced motion is requested. The counter is announced politely only while paused. Every hero and gallery image has an Enlarge button (the hero's desktop image puts it bottom-left so the phone does not cover it) that opens the shared Dialog at `size="wide"`, with the same image and alternative text.

**States and access:** homepage copy is server-rendered and needs no authenticated data, loading spinner, empty-result state or permission request. Static image dimensions reserve space during loading; meaningful alt text and captions retain the explanation if an image cannot load. Unexpected page-render failures keep the existing app error boundary. FAQs use the shared Accordion with native keyboard interaction; the skip link focuses `main`. The existing society form keeps its validation/error state and exact-host destination rules. Automated checks cover 320/390/768/1280px reflow, axe, keyboard/visible focus, shared FAQ disclosure, theme persistence, reduced motion and actual image decoding in light and dark. Real-device TalkBack/VoiceOver, 200% zoom/enlarged text, low-end Android and iPhone Safari acceptance remain pending; these are not implied by owner copy/asset approval or automated evidence.

The old browser-memory illustration is removed. The demo host now shows the connected six-role picker, and signed-in demo screens use the real app plus the persistent notice banner. No real society entry is provisioned by this work. An active society host shows the society name and a sign-in link. The reserved Maplewood host shows only "Maplewood is not open yet" with a link back to the website, no form, button or sign-in. Unconfigured society hosts return 404. Beta stays testing-only, never production society data. Non-marketing hosts are not indexed.

Public marketing and enquiry copy uses customer-facing terms: **Homeish team** for platform operations, **features** for modules, **society administrator** for the society admin, and **the right view for each person** instead of role-based wording. Technical documents and authenticated platform screens may keep the internal terms.

**Working demo (PRD D-97, DEMO-1–DEMO-10, DD-12; P61):** this replaces the illustration and disabled demo state. Beta seed integrity and Admin/Resident smoke checks passed before TestDB was paused. The public demo opened on 2026-12-08; full owner acceptance testing remains open.

- **Beta website (DEMO-9):** the beta address shows the same marketing page as the live website, with a **Beta** chip next to the logo in the header (text, not colour alone). Its **Try demo** buttons open the beta demo. Everything else matches the live page.
- **Homepage:** both **Try demo** buttons become links to the demo host, and the **Demo coming soon** note is removed. The demo host owns the society and six-role picker; the public website does not repeat role shortcuts. The FAQ answer about the demo says the data is made up and resets on a schedule.
- **Demo host role picker:** the demo host's `/` shows a short heading ("Explore Homeish with made-up data"), a two-option society choice (Green Meadows Residency, English, every module; Gulmohar Apartments, Hindi, core modules) and six large role cards: Admin, Committee member, Resident (owner), Tenant, Guard and Housekeeping supervisor. Each card has a one-line "what you can try" text and is a 48px-plus target. Choosing a card signs in and opens that role's normal home screen. A small link offers developer sign-in for the owner.
- **Demo notice:** every signed-in screen on a demo host shows a slim info banner (6.11) above the content: "Demo — all data is made up and is reset on <next reset day>." with a **Switch role** link back to the picker. It is not dismissible, uses `info` colours with text, and does not cover the guard's gate actions (on the guard shell it sits under the top bar as one line).
- **Language:** Gulmohar opens in Hindi because Hindi is that society's default; the normal language switch still works. The picker itself follows the browser language rules of the public site.
- **No other changes:** demo screens are the real app screens. No demo-only layouts, watermarks or fake controls. Uploads work normally.
- **States:** if try-as fails, the picker shows the standard error panel with its reference ID. During a reset, the picker shows "The demo is being refreshed. Try again in a few minutes." and the role cards are disabled.

### 18.1 Out of Scope (Design)

- Per-society colour theming or white-labelling beyond logo and name
- Illustrations, mascots, onboarding carousels
- Swipe/long-press gesture actions, drag-and-drop interactions
- Animated charts beyond the short, reduced-motion-aware entrance of the P62.13 chart cards; data-visualisation libraries other than Recharts (approved for those cards only, DD-14)
- Native-app-specific design (platform widgets) unless PRD D-23 changes
- Regional-language translations, selectors and typographic tuning. Gujarati, Kannada, Tamil, Telugu and Bengali (Bangla) font assets are staged only under D-90; availability remains demand- and willingness-to-pay-gated.
- RTL support
- Design for hardware displays (gate kiosk, intercom)

---

## 19. Component and Token Inventory (for build tracking)

**Tokens:** colour (2.1, 2.2), typography (3.2), spacing (4.1), radius/border/elevation (4.2), motion (8.1), breakpoints (4.5), containers (4.5).

**Components (build order aligned to PRD module release):**

1. **Foundation (MVP-0):** Button, IconButton, TextInput (+Phone, OTP, Amount, Search), Select/Combobox/UnitPicker, Checkbox/Radio/OptionCard/Switch, Chip/Badge, Card, ListItem, StatTile, Table (+stacked mobile), Pagination, FilterBar, Tabs/Segmented, Dialog/Sheet/ConfirmDialog, Banner, Toast, ErrorSummary, ErrorPanel (reference ID), EmptyState, Skeleton, Spinner, TopBar, BottomTabs, Sidebar, SocietySwitcher, Timeline, Avatar, ModuleToggleRow, LogDetailPanel, FileUpload, DateTimePicker, Stepper/Progress.
2. **Visitor/Delivery (MVP-1/2):** GateActionTile, VisitorApprovalCard, GuardWaitingPanel, CodeDisplay.
3. **Billing (MVP-3):** AmountDueHero, LedgerRow, ReceiptView (print layout), BillGenerationStepper.
4. **Service Requests (MVP-4):** CommentThread/Composer, RatingInput.
5. **P2 modules:** Attendance calendar/list (staff), StockTransaction row (housekeeping), ExpiryStatusRow (AMC), NoticeItem, SlotPicker (amenity). Each reuses foundation components; new composites need an entry here first.

---

## 20. Decisions Requiring Your Approval

| ID    | Decision                                                                                                                                                                   | Recommendation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Priority |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| DD-01 | Light theme only in MVP (dark mode later)                                                                                                                                  | **Approved 2026-11-09:** light theme only; dark mode may be revisited after MVP. **Superseded by DD-13:** dark theme defined, not yet user-selectable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Closed   |
| DD-02 | Typeface and user preference                                                                                                                                               | **Amended 2026-11-20:** Nunito body + Quicksand headings; retain the account-saved device-default option                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Closed   |
| DD-03 | Guard alert sound/haptic on resident decision, with mute                                                                                                                   | **Approved 2026-11-09:** brief alert with a global mute setting                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed   |
| DD-04 | "Help" screen exposing a copyable session/request ID on every role                                                                                                         | **Approved 2026-11-09:** copyable ID available from Help throughout the app                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Closed   |
| DD-05 | Society-configurable unit terminology                                                                                                                                      | **Approved 2026-11-09:** custom text, 1–24 letters or spaces; defaults to "Unit"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Closed   |
| DD-06 | Brand colour (`#1E4E8C` blue) and the "Gate Register" direction                                                                                                            | **Amended 2026-11-20:** retain blue and clear records; use a cool background and softer corners. **Superseded by DD-13:** indigo brand and the "Holo" direction                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed   |
| DD-07 | Product logo/mark (product name Homeish confirmed in PRD D-01)                                                                                                             | **Approved 2026-11-09:** Homeish wordmark paired with the roof-and-entry mark from logo concept 15. **Amended 2026-12-06 (owner):** the app and website use a live Quicksand bold wordmark (replacing the unbundled Manrope) and a mark in the `brand` and `ink` tokens that matches the height of the wordmark and its optional second line. `public/homeish-logo.svg` remains available. **Added 2026-12-06 (owner):** use the standalone `homeish-{design}-{theme}.svg` files in `public/logos/` for light or dark backgrounds. Outlined Quicksand and Nunito text uses the theme's `brand`, `ink` and `ink-muted` values without requiring fonts to be installed. Designs: `icon`, `name`, `name-tagline`, `name-tagline-inline`, `icon-name`, `icon-name-tagline` (main lockup), `icon-name-large`, `icon-society` (with a placeholder society), `stacked-name`, `stacked-name-tagline`, `app-icon` (mark on a rounded brand square) and `tab-icon` (simplified for 16–32px). Options: [name-logo-options.svg](./proposals/name-logo-options.svg), [short-name-logo-options.svg](./proposals/short-name-logo-options.svg), [english-name-logo-options.svg](./proposals/english-name-logo-options.svg). | Closed   |
| DD-08 | Bottom tab bar for residents/admin on phones vs. hamburger drawer                                                                                                          | **Approved 2026-11-09:** bottom tabs on phones                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Closed   |
| DD-09 | Confirmation for developer high-impact actions (suspend/archive society, disabling module with pending items)                                                              | **Approved 2026-11-09:** standard dialog stating the consequence; no typed confirmation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Closed   |
| DD-10 | Navigation and dashboard consolidation (PRD D-91), compared with Multi School ERP and AcadLynk                                                                             | **Approved 2026-11-24:** topic groups (5.3), place picker (5.2), calm look with small accents, quick-action tiles and one graph (2.3, 6.7); built in IMPLEMENTATION_PLAN phases P54–P56, with every detail agreed in PRD D-93. Option sheets: [navigation-grouping-options.svg](./proposals/navigation-grouping-options.svg), [two-role-switch-options.svg](./proposals/two-role-switch-options.svg), [dashboard-look-options.svg](./proposals/dashboard-look-options.svg), [navigation-ideas-options.svg](./proposals/navigation-ideas-options.svg)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Closed   |
| DD-11 | Everyday polish, admin confidence and homepage additions (PRD D-96), from Multi School ERP, AcadLynk and MHM Studios                                                       | **Approved for planning 2026-11-25:** group-page status lines, done screens, notice reach, change history with undo, role preview, reports hub, What's new, phone **+** in the tab bar and three homepage sections (5.2, 5.3, 6.11, 12.4, 12.5, 18); built in IMPLEMENTATION_PLAN phases P58–P60. The compact tab bar is settled at five slots, with **New** in the fourth slot (5.3; P60.5). Samples: [sample-1-in-app-recommended.png](./proposals/sample-1-in-app-recommended.png), [sample-2-in-app-later.png](./proposals/sample-2-in-app-later.png), [sample-3-homepage-fits-rules.png](./proposals/sample-3-homepage-fits-rules.png)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Closed   |
| DD-12 | Working demo look (PRD D-97): connected homepage demo entry, demo-host role picker, demo notice banner, developer demo-data card, Environments card and beta website label | **Approved for planning 2026-11-25:** as in 12.5 (D-10, D-11) and 18 "Working demo"; real app screens only, no demo-only layouts; replaces the D-49 disabled demo and the browser-only illustration; built in IMPLEMENTATION_PLAN phase P61. The quoted screen text is a draft the owner checks during UAT (P61.9)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Closed   |
| DD-13 | "Holo" visual refresh to compete with premium consumer apps; supersedes the "Gate Register" direction (DD-06) and opens the dark theme (DD-01)                             | **In progress 2026-11:** owner chose concept R1 "Holo Classic" (light) with R5 for dark; added `lucide-react` and `motion` with owner approval; new palette, module accents, radii, card shadow, holographic surface and motion (1.1, 2, 4.2, 8, 13). Built first on the resident home. **2026-11-26:** rollout approved for planning under PRD D-98 as IMPLEMENTATION_PLAN P62, before the P61 demo seed and UAT. **2026-11-27:** kickoff answered for every approved screen, including the developer console, auth/profile and public homepage. **2026-12-01:** implemented and verified locally across app shells, homes, module pages, the device theme cookie, guest-pass sharing and Call gate; `npm run check`, 519 disposable-database tests (11 expected skips), 328 Playwright tests and the production build pass. **2026-12-02:** on beta/testdb at `a19ee507`; both migrations are applied, beta CI and CodeQL are green, and beta health/security-header checks pass. Released to `main` through PR #19 on 2026-12-06; owner visual/UAT remains open                                                                                                                                          | Open     |
| DD-14 | Chart cards for admin collection and request status, in the style of BoardUI's chart cards                                                                                 | **Approved for planning 2026-12-02 (owner option B2, amended the same day):** BoardUI's Revenue and Orders chart source is free (MIT), so P62.13 adapts it through Recharts while the collection ring and request-stage bars remain Homeish's own. The app keeps Remix Icon, its current fonts, exact tables and CSV downloads (6.7); no paid source is copied. On beta/testdb from 2026-12-03: admin ring/trend, Billing bars and service-request stages use existing report data, reduced-motion-safe charting and text/colour-independent values. Option sheet: [chart-card-options.svg](./proposals/chart-card-options.svg)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Open     |
| DD-15 | Replace the shared component kit with BoardUI's free components                                                                                                            | **Approved for planning 2026-12-02 (owner option B):** BoardUI's free (MIT) patterns adapted to the Holo tokens, fonts and dark theme; one calendar on phones too; reusable ranges with quick picks; a six-box sign-in code; and Remix Icon instead of Lucide (owner accepted the icon change). P62.14–P62.16 are on beta/testdb from 2026-12-03: React Aria handles complex controls, native selects/checks/switches retain reliable browser form behaviour, TanStack drives the shared Data Table, existing-screen blocks keep their data/actions, and quick jump uses the existing permission/module/society-filtered catalogue with Ctrl+K/⌘K and keyboard selection. Acceptance gaps remain: the compact date picker opens as a popover instead of the required bottom sheet; not every admin/committee list uses the Data Table; and unit/resident quick-jump results can open general lists instead of the selected record. BoardUI free remains the approved source for later needs (docs/AGENTS.md 06). Option sheet: [ui-kit-options.svg](./proposals/ui-kit-options.svg)                                                                                                                         | Open     |
| DD-16 | <a id="dd-16"></a>App interaction patterns; Documents dialog pilot                                                                                                         | **Approved for build 2026-12-05:** [D-100: App interaction polish](./PRD.md#d-100), [P64](./IMPLEMENTATION_PLAN.md#p64). Reuse Holo confirmations with action-specific emphasis and Cancel focused first (6.10, 11.4); one accessible menu per applicable row (6.12); unsaved-change warnings without stacked dialogs (7.4); a single toast for low-risk success instead of inline feedback (6.11); and skeletons only for routes that actually wait for server data (9.1). Documents is the only on-demand form pilot (12.9); successful saves close it, errors preserve input. Guard gate and SOS stay unchanged. Released to `main` through PR #19 after beta checks and CodeQL; owner UAT remains open.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Open     |
| DD-17 | <a id="dd-17"></a>Support tickets: Contact support form, My support tickets and copyable Reference ID                                                                      | **Approved for build 2026-12-08:** [D-103: Support tickets through Zoho Desk](./PRD.md#d-103), [P65](./IMPLEMENTATION_PLAN.md#p65). Homeish's own form, list and detail (12.26); no Zoho widget or third-party script; status chips paired with text; persistent result panel after sending; guards see guidance only; Copy on the error Reference ID and Help completes DD-04 (11.5). P65.1–P65.10 reached `main` through PRs #21–#23; owner beta walkthrough and live enablement remain open, with support still paused                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Open     |
