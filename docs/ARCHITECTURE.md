# Homeish — Architecture (ARCHITECTURE.md)

| Field      | Value                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------ |
| Product    | Homeish (PRD D-01 approved 2026-11-09)                                                     |
| Version    | 0.2 (living document)                                                                      |
| Date       | 2026-12-22 (first draft 2026-11-09)                                                        |
| Depends on | [PRD.md](./PRD.md) (scope, roles, requirements), [DESIGN.md](./DESIGN.md) (UX, components) |
| Governs    | Stack, boundaries, data flow, security, testing, deployment                                |

**Conventions**

- **[AA-nn]** = Architecture assumption. **[AD-nn]** = Architecture decision needing your approval (Section 22).
- PRD/DESIGN IDs (VIS-, BIL-, LOG-, D-nn, DD-nn) are referenced, not repeated.
- This file describes the implemented architecture and explicitly labelled proposals. The [implementation plan](./IMPLEMENTATION_PLAN.md) tracks delivery. A dated local check is not release evidence or owner approval.
- Where this file conflicts with the PRD on behavior, the PRD wins. Where the PRD is silent on a technical choice, this file wins.
- Library versions are intentionally not pinned here. Pin them in the manifest at project setup and record them in the README.

---

## 1. Architecture Summary

A **modular monolith**: one Next.js application (UI + server logic) in front of one managed PostgreSQL database with row-level security, plus a small set of managed services (auth, email, storage, realtime, push, error tracking). No microservices, no message queue, no separate API server, no Kubernetes.

```mermaid
flowchart LR
  subgraph Clients
    R[Resident PWA]
    G[Guard PWA]
    A[Admin / Committee]
    D[Developer Console]
  end
  subgraph Vercel[Hosting: Next.js app]
    UI[Server and Client Components]
    SA[Server Actions]
    RH[Route Handlers: jobs, health, push, files]
    SVC[Module services and permission layer]
  end
  subgraph Supabase[Managed backend]
    AUTH[Auth: email code, developer MFA]
    PG[(PostgreSQL + RLS + SQL functions)]
    RT[Realtime]
    ST[Storage]
  end
  R & G & A & D --> UI
  UI --> SA --> SVC --> PG
  RH --> SVC
  UI <-.-> RT
  SVC --> ST
  SVC --> AUTH
  SVC --> MAIL[Email provider: Brevo]
  SVC --> PUSH[Web Push]
  SVC -.-> SEN[Sentry]
```

**Why this shape**

- Solo-developer-friendly: one repo, one deploy unit, one database to reason about.
- Multi-tenancy and module toggles are enforced in the database (RLS) and the service layer, so a UI bug cannot leak another society's data.
- Modules are folders with a registration point, so enabling/disabling and building module-by-module (PRD Section 3) fits the structure directly.

---

## 2. Recommended Tech Stack and Reasoning

| Layer                    | Choice                                                                                                                                                                                                                     | Why                                                                                                                                 | Rejected alternative                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Language                 | **TypeScript (strict)** everywhere                                                                                                                                                                                         | One language across UI, server, tests; compile-time safety for permission and money code                                            | Separate backend language: two toolchains for one developer                          |
| Framework                | **Next.js (App Router)**                                                                                                                                                                                                   | Server Components + Server Actions remove the need for a hand-built REST layer; first-class PWA-friendly web app; one deploy        | Separate React SPA + Express/Nest API: more code, more surface, duplicate validation |
| Styling                  | **Tailwind CSS** with design tokens from DESIGN.md                                                                                                                                                                         | Tokens map 1:1 to Tailwind theme; no component-kit lock-in                                                                          | Paid/heavy UI kits (conflict with DESIGN.md custom components)                       |
| Headless a11y primitives | **React Aria Components** (via BoardUI's free components, DD-15, from P62.14); native controls where they suffice; **Recharts** for the P62.13 chart cards (DD-14) and **TanStack Table** for the shared P62.15 Data Table | Accessible focus trapping, keyboard handling, dates and data tables, styled with our tokens                                         | Hand-built modals (high a11y risk)                                                   |
| Icons                    | **Remix Icon** line icons (P62.14, DD-15); `lucide-react` is removed                                                                                                                                                       | Matches DESIGN.md line-icon rule                                                                                                    | Multiple icon sets                                                                   |
| Forms/validation         | **Zod** (shared schemas) with native controls and the existing React Aria form primitives                                                                                                                                  | Same schema validates on client and server; accessible platform controls already cover the approved interactions                    | Duplicate form libraries                                                             |
| Database                 | **PostgreSQL via Supabase**                                                                                                                                                                                                | Relational fit (units, ledgers, tenants); RLS for tenant isolation; managed backups; includes auth, storage, realtime in one vendor | Mongo/Firebase (weak relational/ledger integrity), self-hosted Postgres (ops burden) |
| Auth                     | **Supabase Auth**: email one-time code for society users (MVP); email + password + TOTP MFA for developers. Phone OTP, passwords and Google can be added later through the same service                                    | PRD D-03/D-04; avoids building session/code storage; JWT integrates with RLS; extra login methods are configuration, not a rebuild  | Custom auth (high security risk)                                                     |
| Realtime                 | **Supabase Realtime** (Postgres changes, RLS-filtered) with polling fallback                                                                                                                                               | Needed for visitor approval < 5s (VIS acceptance) without running a websocket server                                                | Self-hosted sockets                                                                  |
| File storage             | **Supabase Storage** (private buckets, signed URLs)                                                                                                                                                                        | DAT-5 signed expiring URLs, per-society path scoping                                                                                | Public buckets                                                                       |
| Payments                 | **No payment gateway in MVP.** The society's UPI ID/QR (set by the RWA admin) is shown to residents; the admin confirms payments                                                                                           | PRD D-14/D-15/D-32; no fees, no per-society merchant onboarding, no webhooks                                                        | Payment gateway (adds fees and KYC per society; revisit after pilot)                 |
| Email                    | **Brevo** via Supabase Auth custom email settings (login codes) and an app email adapter (receipts, alerts)                                                                                                                | PRD D-28; larger free allowance; swappable behind the adapter                                                                       | Resend (smaller free allowance)                                                      |
| Push                     | **Web Push (VAPID)** via a small server library; subscriptions stored in Postgres                                                                                                                                          | No third-party push vendor; works for installed PWAs (limits on iOS, PRD D-23)                                                      | FCM/OneSignal (extra vendor)                                                         |
| Error tracking           | **Sentry** + in-app `error_logs` table                                                                                                                                                                                     | PRD D-09/LOG-7; alerting without building an alert engine                                                                           | Custom alerting                                                                      |
| PDF                      | Server-side PDF library (pure JS, no headless browser)                                                                                                                                                                     | Receipts/invoices; no Chrome dependency                                                                                             | Headless Chromium (heavy, fragile on serverless)                                     |
| SMS / WhatsApp           | Not in MVP                                                                                                                                                                                                                 | Mobile OTP and critical alerts later (PRD D-06); India DLT registration needed at that point                                        | Building it now                                                                      |
| Testing                  | **Vitest** (unit/integration), **Playwright** (E2E + a11y via axe)                                                                                                                                                         | Standard, fast, one toolchain                                                                                                       | Multiple frameworks                                                                  |
| Hosting                  | **Vercel** (app) + **Supabase** (backend)                                                                                                                                                                                  | Zero server ops, preview deploys, managed TLS                                                                                       | Self-managed VMs                                                                     |
| Public website analytics | **Vercel Web Analytics on Beta public routes only**                                                                                                                                                                        | Built into Vercel; cookie-free aggregated public-page figures; no new backend                                                       | Tenant-aware or custom-event analytics not approved                                  |
| CI/CD                    | **GitHub Actions**                                                                                                                                                                                                         | Lint, typecheck, tests, migrations, deploy gating                                                                                   | Manual deploys                                                                       |

**[AD-01 — Approved 2026-11-09]** Stack: Next.js + Supabase + Vercel. If Supabase were ever replaced, RLS-based isolation (Section 8) must be re-implemented in an ORM-level tenant guard and Sections 7, 8, 14 change.

### 2.1 Dependency policy

- Add a dependency only if it replaces more than ~100 lines of hard-to-get-right code (auth, PDF, validation, accessibility primitives, payments SDK, web push).
- No state-management library, no GraphQL, no ORM in MVP (Section 7), no CSS-in-JS, no component kit, no job-queue system, no cache layer, no search engine.
- Each new dependency requires a one-line justification in the PR. Prefer platform features first.

---

## 3. MVP vs Future Scalability

| Concern              | MVP (build now)                                                                                | Future (only when triggered)                                                                                                  | Trigger                                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Deployment           | One Next.js app; Supabase projects for live, demo and shared non-production use (AD-13, AD-14) | Read replica, region pinning                                                                                                  | p95 latency or load issues                                                                                   |
| Tenancy              | Shared DB, `society_id` + RLS (PRD D-24)                                                       | Dedicated DB for a large/enterprise society                                                                                   | Contractual isolation request                                                                                |
| Jobs                 | Set-based SQL functions + one daily scheduled endpoint + lazy expiry                           | Queue (e.g., a managed queue)                                                                                                 | Jobs exceed function time limits or need retries at scale                                                    |
| Realtime             | Supabase Realtime + polling fallback                                                           | Dedicated pub/sub                                                                                                             | Connection limits reached                                                                                    |
| Search/reports       | SQL queries with indexes, CSV export                                                           | Materialised views, read replica, analytics store                                                                             | Reports > 2 s at target scale                                                                                |
| Notifications        | In-app + Web Push + email                                                                      | SMS/WhatsApp for alerts and mobile OTP, preference center (PRD D-06)                                                          | User demand                                                                                                  |
| Payments             | UPI direct to society + admin confirmation                                                     | Payment gateway with automatic confirmation                                                                                   | Admin confirmation workload becomes a burden                                                                 |
| Login methods        | Email code                                                                                     | Mobile OTP, email + password, mobile + password, Google (PRD A-35)                                                            | User demand                                                                                                  |
| Mobile               | Responsive PWA                                                                                 | Android app for residents and guards: TWA, then Capacitor, native only if needed (IMPLEMENTATION_PLAN "Future — Android App") | PRD D-23 changes (Play Store listing, push or SOS sound reliability, offline needs)                          |
| Offline              | None (clear offline state)                                                                     | Guard offline queue                                                                                                           | PRD D-25 changes                                                                                             |
| Files                | Supabase Storage                                                                               | CDN/image transformation                                                                                                      | Storage/bandwidth cost                                                                                       |
| Observability        | Sentry + `error_logs` + `audit_logs`                                                           | Metrics/tracing stack                                                                                                         | Multiple on-call needs                                                                                       |
| Subscription billing | Manual (PRD D-08)                                                                              | In-app plan billing                                                                                                           | PRD change                                                                                                   |
| Languages            | English in MVP; P33 adds gated English/Hindi (Section 5.4)                                     | Gujarati, Kannada, Tamil and Telugu, and Bengali (Bangla), as possible future Pro languages                                   | Sufficient society interest and willingness to pay, then a separate owner-approved scope and plan (PRD D-90) |

Scale target for MVP design (PRD NFR-4): 100 societies, 100k users, ≤ 1,500 units per society. This is comfortably within a single managed Postgres instance with proper indexes.

---

## 4. System Context and Trust Boundaries

| Zone                   | Contains                                                       | Trust                                                                   |
| ---------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Browser/PWA            | UI code, user session cookie                                   | **Untrusted.** Nothing here is authoritative                            |
| Next.js server         | Server Components, Server Actions, Route Handlers, services    | Trusted code; acts with the **user's session** by default               |
| Privileged server path | Service-role client used only by jobs, log writer, push sender | Highest privilege; isolated module, audited usage (Section 8.4)         |
| Supabase Postgres      | Tables, RLS, SQL functions                                     | **Final authority** on tenant isolation and invariants                  |
| Third parties          | Email provider, push services, Sentry                          | Untrusted inputs; responses validated and failures handled (Section 12) |

Principle: **the database enforces what must never happen; the service layer enforces what should not happen; the UI hides what the user cannot do.**

---

## 5. Frontend Architecture

### 5.1 Rendering model

- **Server Components by default** for data-bearing pages; **Client Components** only for interactivity (forms, dialogs, realtime widgets, pickers).
- Mutations use **Server Actions** calling module services. No client-side `fetch` to internal endpoints for ordinary reads/writes.
- Realtime subscriptions are client-side, scoped by society and RLS, and **only** for: visitor status (guard waiting panel, resident pending approvals), delivery response status, notification inbox count, and the P21 SOS alert banner (a hint from the user's own `notifications` inserts). Everything else uses fetch-on-navigation or refresh.
- No global client state library. State lives in the URL (filters, page, sort), server data, and local component state. Forms use native controls and the approved React Aria primitives, with Zod validation at the operation boundary.

### 5.2 App shells (DESIGN.md Section 5)

One Next.js app, role-specific route groups with distinct layouts:

| Route group  | Audience                        | Shell                                                        |
| ------------ | ------------------------------- | ------------------------------------------------------------ |
| `(auth)`     | Everyone unauthenticated        | Centred narrow column                                        |
| `(resident)` | Owners, tenants, family         | Top bar + bottom tabs / left rail                            |
| `(guard)`    | Guards                          | Big-action home, no tab bar                                  |
| `(admin)`    | Admin, committee, HK supervisor | Bottom tabs / sidebar                                        |
| `developer`  | Platform developer              | Dark top bar, separate login, separate cookie/session policy |

The shared shells accept the active society's enabled modules, roles, society switcher data, and notification count, then build navigation from the module registry and role permissions (DESIGN.md 5.3). Core navigation is always retained; disabled or unauthorized modules produce no item, heading, or gap. Resident and administrative route-group layouts load authenticated request context and pass its enabled modules; the administrative layout selects the admin or committee shell from the current roles. Shared shells retain a Core-only fallback for callers that omit enabled-module data. Layouts must not invent a user or society session. The host-aware marketing/environment entry page stays at the app root so it is not framed by the unauthenticated shell. A disabled module renders no nav item, and its routes return the module-disabled page.

The P57 public homepage keeps `core/website/marketing-page.tsx` as its server-rendered shell, with copy and synthetic image imports in `content.ts`. Module groups are derived from the existing registry. P57 public contact settings and enquiry submission stay on the existing root route: a small Server Action loads the public email independently after the static page renders, while the enquiry action validates, rate-limits by hashed network address, writes through a deny-direct-access RPC and sends through the existing transactional email boundary after save. Developer-only settings and enquiry controls live on `/developer`; no service-role client is exposed to components. Public PNG/JPEG assets live in `public/` and use static imports with Next Image's responsive delivery. The installed framework's internal optimiser requests omit the Host header, so string public-path sources remain forbidden. P61 connects **Try demo** to the branch's own flat demo address and keeps society and six-role selection on the demo picker. The connected beta and public demos are hosted; full owner UAT remains separate.

P18's optional move workflow lives in `src/core/tenancy/moves/`; the existing `core/tenancy/request-context.ts` and `session.ts` remain always-on platform code. The module registry imports only its pure settings/validation definitions. Authenticated screens call authorised operations, which validate inputs/results around transactional database RPCs; no screen queries tenancy tables. Approval schedules and admin-confirmed completion changes Core occupancy, preserving invitation privacy and P17 lifecycle. File handling reuses private Storage and the existing file-route boundary, never a developer-wide document bypass. The implemented scope is governed by D-50 and the current plan; owner UAT and live enablement remain separate.

**P51 and P35.10–P35.12 (D-78; implemented on beta/testdb 2026-11-22):** Transfer cases, clearance handovers and numbered certificates stay inside the `tenancy` module, in a new `src/core/tenancy/transfers/` folder beside `moves/`. They reuse the move-out dues check, the NOC rendering and the prepare–attest–issue pattern. Transfer cases never change Core ownership. The certificate attestation is the implemented privileged step in §8.4. Owner UAT, qualified legal wording review and live enablement remain pending.

**P52 (D-79; implemented on beta/testdb):** The existing `tenancy`, `parking` and `amenity` domains and current pages are extended without a new module or dependency. P18 progress uses existing move/Core sources, and the P15 month calendar applies P17 Directory visibility before returning identity fields. Facility activity remains in the existing amenity domain and requires an authorized same-society source. Cross-module reports use authorized Core/module read boundaries; domain modules do not import one another. All writes use caller-session RPCs and preserve module-off behavior. No privileged client is needed. Owner UAT and live enablement remain pending.

The resident, administrative and guard tenancy routes reuse role shells, loading boundaries and registry navigation. Page loaders first request target-free capabilities; only writable creation views fetch scoped tenant/unit/booking choices. Committee and guard screens receive status-only projections; administrative private detail requires admin capability even for a committee member who also owns a unit. Shared controls handle forms, status-only filters, exact pagination, versioned confirmations and file states. Client-safe file constraints are separate from server-only attachment verification. Upload/view URLs are bound to the exact Storage endpoint and parent path, and aborted/stale uploads cannot replace a newer selection. Synthetic tenancy fixtures inject all seven actions and use in-memory file transport by default; intercepted browser tests explicitly block real Server Actions and hosted requests.

P19 Document Repository (`document`), P20 Parking (`parking`) and P21 Emergency & SOS (`sos`) follow the same pattern, all disabled by default. Their services live in `src/modules/document/`, `src/modules/parking/` and `src/modules/sos/` (schemas, server operations, presentation and file helpers). The registry imports only their settings schemas; screens call authorised operations around security-definer RPCs, and no screen queries module tables. P19 file uploads and downloads are issued by the module's own Server Actions, so every P19 download is audited before a signed link exists; listed P18 NOCs use the existing private Tenancy download, and parking photos use the shared file routes. Each module has resident, administrative and (for parking and SOS) guard routes with loading boundaries, and a synthetic development-only fixture at `/fixtures/document`, `/fixtures/parking` and `/fixtures/sos`.

**P44 extension — on beta/testdb, owner UAT pending:** It reuses the `document` module, existing Documents screens, P19 society/unit files and permissions, P18 NOCs and P23 decisions; no module, route, external service or dependency was added. Caller-session operations and society-scoped functions own factual records, source checks and private correction history. P18 access is enforced independently of committee role; files are not copied or retained longer, and NOC-linked data is hidden while Tenancy is disabled. Source changes require review without blocking P19, P18 or P23 maintenance. Publishing and published reads are built behind a database invariant closed for every society. The Documents setting remains compatible with `{}` and the optional `expiry_reminders_enabled` value. P44.5's case records and files use the durable `admin_only` folder audience and the same P19 file/link protections. D-99 closes the former compatibility-reader gate: the redesign's first live release is the lowest rollback point, and later redesign releases keep reading both saved shapes.

P22 Polls & Voting (`poll`) is also disabled by default. Its `src/core/poll/` services validate and call transactional
database functions; resident and admin pages live under their existing role route groups, and the PDF/CSV export
Route Handler authorizes completed votes before returning a no-store download. Private ballot choices never enter
application results, logs, audit records or exports. A synthetic `/fixtures/poll` page supports accessibility and
journey checks without a live society.

P23 Meetings & AGM (`meeting`) is also disabled by default and follows the same pattern in `src/core/meeting/`. It
reuses other modules only through their public operations: when `poll` is enabled, a resolution can create a
pre-filled draft poll through the Polls operations; when `document` is enabled, publishing minutes renders a PDF with
the existing `pdf-lib` dependency and copies it into a Documents folder through the Documents upload operations. The
copy uses one stable request ID per meeting, so a retry cannot create a duplicate, and a failed copy never undoes the
publish. A synthetic `/fixtures/meeting` page supports accessibility and journey checks.

**P45 extension — on beta/testdb, owner UAT pending:** The existing `meeting` module adds optional per-agenda-item
durations and society-shared agenda templates without adding a route, module or dependency. Template reads and writes
stay admin-only through existing module authorization and tenant-scoped RPCs; committee roles have no template access.
Template application is a client-side editable copy into the existing meeting save flow, so no template link exists in
meeting records and later template changes cannot alter copied agendas. Calculated item times are advisory client data,
not legal or statutory facts, and a missing duration stops the remaining estimate chain. The forward-only migration
preserves old P23 update clients by retaining unchanged same-position durations when the new field is omitted.

P27 committee analytics is a product domain under `src/modules/analytics/`: the admin picks metrics from a closed
catalogue, and each metric shows only while its module is enabled. Each metric is a private SQL function reached only
through `analytics_dashboard`, which checks the caller once and runs the selected functions in catalogue order. The
figures are calculated live from the module tables on every page load (no summary or snapshot tables), and the
full 49-metric dashboard stays under 2 s at target scale in the opt-in performance test. Charts are accessible
tables with plain CSS bars (no chart library); the admin-only export reuses `pdf-lib` and the formula-safe CSV
pattern.

P30 Events & RSVPs (`event`) is disabled by default and follows the module pattern in `src/core/event/`. Contributions
reuse the amenity booking approach: the RSVP function itself appends adjustment debits and credits to the flat's
billing ledger in the same transaction, so a charge and its RSVP can never disagree. A synthetic `/fixtures/event`
page supports accessibility and journey checks.

When an organiser narrows a published event's audience, the event transaction withdraws excluded flats' answers,
refunds their remaining contribution in full and notifies their active residents; those flats no longer see the event.
The resident list presents each invited flat's answer separately.

P29 Community & Marketplace (`community`) is disabled by default and follows the same module pattern in
`src/modules/community/`. Posts and listings are pre-moderated by the admin; photos live in the private
`community-photos` bucket, uploaded through a community Server Action and viewed through five-minute links signed on
the server after `community_photo_access`. A synthetic `/fixtures/community` page supports accessibility and journey
checks.

Mute rules are enforced in the database: creating content remains blocked, while pending edits, reports and listing
renewals are individually admin-configurable and off by default; authors may always withdraw their own items or
close listings. Restoring hidden content notifies its author.

The SOS alert banner (`src/modules/sos/components/alert-banner.tsx`) is a client component rendered by the shared app shell for guards and for any user whose society has `sos` enabled. It loads `sos_my_alerts` on mount, rechecks every 30 seconds, and treats Realtime inserts on the user's own `notifications` rows as a hint to reload, so it adds no Realtime table. It stays on every screen while the alert is open until the recipient dismisses their own copy ("Seen — stop alert" for responders, who also get a Respond link; "Dismiss" for residents); acknowledging, updating and closing happen on the SOS screens. On guard devices it plays a short Web Audio alarm every 30 seconds, with visible mute/unmute and "turn on alert sound" controls when the browser blocks autoplay; a device that cannot play sound shows a "keep this screen in view" message. Delivery is in-app and Realtime only, with no push, SMS or calls (PRD D-41).

### 5.3 PWA scope (PRD D-23)

- `src/app/manifest.ts`, the square SVG mark and generated 192px/512px PNGs provide install metadata and icons. `public/service-worker.js` handles [optional Web Push](./PRD.md#d-127), not offline data caching or offline gate operation.
- The component foundation fixture is a development-only `page.fixture.tsx` route extension, included by `next.config.ts` outside production builds and covered by Playwright accessibility, responsive and interaction checks.
- Web app manifest (install to home screen), service worker for **Web Push only**. No offline data caching in MVP (NFR-15); an "offline" banner is shown by connectivity detection.
- Guard devices run the same app; a guard installs it to the home screen. **[AA-01]**
- iOS Web Push works only for installed PWAs on supported iOS versions; fallback is the guard calling the resident; SMS/WhatsApp alerts are post-MVP (PRD D-06). Flagged risk in PRD Section 15.

### 5.4 Design-system implementation

- Tokens (colour, type, spacing, radius, motion) defined once in the Tailwind theme per DESIGN.md Section 2–4. No raw hex or arbitrary values in components.
- Tailwind scans `src/` only, so database migrations, docs and other non-app files do not consume CSS build memory. Keep utility class names in app code or explicitly register an external source when needed.
- Nunito body text and Quicksand headings are bundled with the app by default; the signed-in user's `font_preference` may select the device-default font and follows the account across devices. The legacy `manrope_sora` value continues to select Homeish typography.
- P33 resolves the signed-in account language from `profiles.language_preference` and uses a separate device cookie before sign-in. For signed-in society screens, Hindi is available only when both the developer-enabled `language` module and the society's `hindi_available` setting are on; both default off. Turning either off selects English without changing the saved preference. Typed English/Hindi catalogs are shared by server and client UI; missing Hindi keys fail explicitly. Developer, public marketing, historical content and stored notifications/documents/exports remain English. Bundle the approved Noto Sans Devanagari assets locally, with no runtime font request to another site. Noto Sans assets for Gujarati, Kannada, Tamil, Telugu and Bengali (Bangla) are staged only for the D-90 deferred future Pro possibility; no runtime, schema or plan hook is added by staging them.
- `src/core/i18n/` owns the request-locale resolver, strict message catalogs, feedback translation and locale-aware display formatters. Shared Hindi messages and the authentication catalog each prefer exact English keys, then match case-insensitively so a casing-only label edit can reuse its translation. Authentication still looks only in its own catalog and the permitted shared common catalog; missing UI translations still fail explicitly. Client feedback is translated when rendered, including known validation and composed action messages; the server envelope and technical codes stay unchanged. Counts and rupee amounts retain their values, and already-formatted IST feedback dates are localized without a second time-zone conversion.
- Society-facing route-group error boundaries reuse the root error reporter inside their existing language providers. The analytics dashboard renders authorized aggregate view models as a client component to follow language changes; analytics calculations and English PDF/CSV formatting remain server-side or pure shared logic.
- Shared component library in `src/components/ui/` implements DESIGN.md Section 6; P64's `action-menu.tsx`, `dialog.tsx` form/confirm adapters, `forms.tsx` unsaved-change guard, `module-action-form.tsx` action shell and `feedback.tsx` toast/loading states are the common interaction boundary. Module-specific composites live inside their module (Section 9); P64's Documents-only form-dialog composite stays under `src/modules/document/components/`.
- Accessibility behaviours (focus return, trapping, live regions) are implemented once in the shared components, not per screen.

### 5.4.1 Client data rules

- Server returns **view models** shaped for the screen (no raw table rows); money is formatted from integer paise server-side or via one shared formatter.
- Never ship secrets or service-role capability to the client. Public env vars are limited to the Supabase URL and anon/publishable key, the VAPID public key.

---

## 6. Backend Architecture

### 6.1 Layers (inside each module)

```
UI (pages/components)
   ↓ calls
Server Action / Route Handler  — input parse (Zod), auth context, error mapping
   ↓ calls
Service  — business rules, permission check, module-enabled check, audit
   ↓ calls
Repository/queries — SQL via Supabase client or SQL functions
   ↓
PostgreSQL (RLS + constraints + functions)
```

- **Server Actions / Route Handlers** are thin: parse input, build the request context (user, active society, roles, request ID), call one service function, map the result/error.
- **Services** hold business rules and are the only code that coordinates multiple tables, notifications and audit writes. Services never import UI.
- **Queries** are the only code that talks to the database client. They never contain business rules beyond mapping.
- Atomic multi-step writes (bill generation, payment application, visitor decision, ledger posting) are **single SQL functions (RPC)** so they run in one transaction with row locks. The service calls the function; it does not stitch several client calls together.

### 6.2 Request context

Every server entry point constructs a **RequestContext** containing: request ID, authenticated user ID (from a verified session, not an unverified cookie), active society ID, the user's roles in that society (re-read from the database), enabled-modules snapshot, and a logger bound to the request ID. Services take the context as their first parameter. A service without a context is a defect.

### 6.3 Background and scheduled work

| Job                                                                                                           | Mechanism                                                                                                                          | Idempotency                                                                     |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Visitor/delivery expiry                                                                                       | **Lazy**: status is derived on read (`created_at + timeout`) and finalised when touched; no per-minute scheduler                   | N/A                                                                             |
| Late-fee calculation, reminder notifications, AMC expiry reminders, low-stock alerts, uncollected-parcel list | **One daily scheduled call** to a secured job endpoint (platform cron) that invokes SQL functions per enabled module/society       | Each function records a `(society, job, period)` run key; re-running is a no-op |
| Log retention purge (LOG-6, DAT-4)                                                                            | Same daily job                                                                                                                     | Date-bounded deletes                                                            |
| Bill generation (up to 1,500 units)                                                                           | Admin-triggered, **set-based SQL function** (a single insert-select, chunked if needed), well under function time limits           | Unique key on (unit, period, charge type) (BIL-2)                               |
| Stale payment alert                                                                                           | Daily job flags UPI submissions awaiting confirmation longer than N days and notifies admins (BIL-17)                              | Run key per (society, day)                                                      |
| CSV imports                                                                                                   | Validate in app, write in batches via function; results persisted in `jobs` table so progress survives navigation (DESIGN.md 11.3) | Row-level results; confirm step before write                                    |

**[AD-02]** Daily scheduler only (no minute-level cron) keeps this running on low-cost plans. If reminders must go out at a fixed time of day per society, a small per-hour schedule is added later. Confirm.

**Demo reset (PRD D-97, DEMO-6):** a second daily Vercel cron entry at about 5:00 AM IST calls `/api/jobs/demo-reset`. The shared route returns a skipped result on `homeish`; `demo-homeish` and `beta-homeish` act on their own database only when the schedule is on and today's IST weekday is selected. A private run key per IST date prevents a second scheduled reset. **Reset now** in the developer portal uses the same transactional database reset and the advisory lock, with no cooldown. Durable Storage cleanup batches keep physical-file retries idempotent.

### 6.3.1 `jobs` table use

Long-running admin actions write a job row (type, status, progress, result summary, society, created by). The UI shows it in the Jobs list (DESIGN.md 11.3). No external queue is introduced in MVP.

The global privileged retention task (`src/core/privileged/retention.ts`) also covers the `parking-photos` and `document-files` buckets. It lists candidates with `parking_retention_files_list` (report photos past `photo_retention_days`, unattached uploads older than 24 hours) and `document_retention_files_list` (unattached uploads older than 24 hours), removes the Storage objects first, then calls `parking_retention_run` to mark deleted photos and validates its `{ photos_deleted }` count. Documents have no row-level purge; SOS records, passes and reports are kept.

P24 adds the `vendor-files` bucket to the same task: `vendor_retention_files_list` lists vendor document and quote uploads never attached within 24 hours, and the task removes them from Storage in batches (rejecting any row that names another bucket). Vendor rows are never purged. Vendors are the one module that writes another module's table: the final purchase approval inserts a `pending_approval` row into `expenses` through `private.vendor_expense_draft`, inside the approval transaction, only when `expense` is enabled and the month is open, and at most once per request (unique `expense_id`, `client_request_id` = request id). Otherwise the skip reason is stored on the request and an admin can retry; approval never depends on Expenses (PRD A-36).

P25 adds the `patrol-photos` bucket to the same task: `patrol_retention_files_list` lists incident photos past the society's `photo_retention_days` (default 90, 30–365) and uploads never attached within 24 hours, the task removes them from Storage (rejecting any row that names another bucket), then calls `patrol_retention_run` to set `deleted_at` on expired photos whose object is gone and validates its `{ photos_deleted }` count. Incidents, scans and handover notes are kept. Patrol needs no new scheduled job: round windows and missed checkpoints are computed on read in `src/modules/patrol/server/rounds.ts` from the schedules (society timezone, overnight shifts allowed) and the recorded scans. High and critical incidents notify admins inside the incident transaction (in-app and Realtime, capped at 50; overflow is logged and audited). QR stickers encode only `homeish-patrol:<code>`, and guards scan with the browser's built-in `BarcodeDetector` when available, always with typed-code entry as the fallback; no scanning library is added.

P26 adds the `metering-photos` bucket to the same task: `metering_retention_files_list` lists meter reading photos never attached within 24 hours, and the task removes them from Storage (rejecting any row that names another bucket). Attached reading photos are kept with the reading; no metering rows are purged. Utility Metering also writes Billing's tables: `private.metering_billing_post` inserts `billing_bills`, `billing_bill_lines` and `billing_ledger_entries` rows (one separate "Utility charges" bill per unit, lines without a charge type, Billing's `rounding` rule per line) and sends Billing's `billing_bill_generated` notification, only while `billing` is enabled. It runs automatically inside `billing_bills_generate` (replaced by `20261116232000_metering_billing_hook.sql` with an exact copy plus one call that runs only when `metering` is enabled, leaves a `metering.billing.generate` audit row and adds `utility` counts to the job summary and the `billing.bills.generate` audit row) and from the admin's manual "Run utility billing" catch-up. Both paths lock unit rows in id order before locking pending charges, so a reading is billed exactly once even when they overlap. With Billing disabled, readings and reports work and nothing is billed. The unusual-usage flag is computed on read in `src/modules/metering/server/presentation.ts`; no scheduled job is added.

P28 (assets) and P31 (home services) add no buckets, scheduled work or cross-module writes; assets only read AMC contracts and visits, and both keep every row (deactivate, retire or archive instead of delete). P32 adds the daily task `service_request.escalate`, registered right after `service_request.auto_close` so requests closed that day are not escalated. It calls the service-role-only `request_escalation_run`, which writes in-app notifications and timeline events in the database and returns the email list for `in_app_email` societies; the application then sends those through the existing transactional email adapter. One `service_request_escalations` row per request and level is the idempotency record, on top of the run key, so catch-up runs never notify twice.

P29 adds the `community-photos` bucket to the global retention task: `community_retention_files_list` lists photos of posts and listings rejected, removed or withdrawn more than 30 days ago plus uploads never attached within 1 day, the task removes them from Storage (rejecting any row that names another bucket), then calls `community_retention_run`, which deletes those items with their photos, replies and reports, and removed replies older than 30 days. It runs for every society regardless of whether the module is enabled, because it only deletes content that is already due.

P22 adds `poll.reconcile` and `poll.retention` to the daily runner. The privileged wrappers invoke service-role-only
database routines to reconcile scheduled openings and deadline completions, send idempotent in-app notices, and
purge expired voter identity/participation rows while retaining totals. Ordinary reads and submissions also
reconcile a due vote under its database lock, so opening and deadline enforcement do not depend on the daily job
arriving on time.

P23 adds `meeting.action_reminders` after `poll.reconcile`. Its privileged wrapper
(`src/core/privileged/meeting.ts`) calls the service-role-only `meeting_action_reminders_run`, which sends at most one
overdue in-app reminder per open action item per society-local day; the wrapper then sends the matching push
notifications for that request ID.

**P44 reminder job:** The narrowly scoped `document.expiry_reminders` service-only task is registered in the existing daily runner and remains off by default per society. It creates admin-only in-app notifications and atomic deduplication markers without invoking AMC's push-sending wrapper. It rechecks source availability and recipient access with actor-scoped rules, keeps NOC contents and personal details out of notification text, and sends at most one latest-milestone catch-up on the next successful run. With no active admin recipient it leaves the reminder pending and logs a safe operational count. P44.5 added a separate `document.case_reminders` task under [D-86](./PRD.md#d-86). The job checks module and society state; disabled modules do no background work.

P30 adds `event.reminders` after `meeting.action_reminders`. Its privileged wrapper (`src/core/privileged/event.ts`)
calls the service-role-only `event_reminders_run`, which reminds Going flats once per event the day before it starts,
then sends the matching push notifications for that request ID.

P53 adds `notice.scheduled_publish` after `event.reminders`. Its privileged wrapper
(`src/core/privileged/communication.ts`) calls the service-role-only `notice_scheduled_publish_run`, which posts
scheduled notices due on or before the current timestamp. Poll-style reconciliation on notice reads
publishes due schedules without alerts; daily catch-up sends pending alerts once. Expired schedules retain their original times
in the archive without alerts, and push delivery may be delayed until the daily job. The
global retention task also calls `communication_retention_run` to delete contact-log entries closed more than three
years ago. The contact log and communication dashboard are core screens under `src/core/communication/` and
`src/components/communication/`, reading and writing only through security-definer RPCs. Contact writes and official
notice-plan writes are admin-only. Committee members read the log and submit immutable notice-plan proposals for
admin acceptance/rejection; acceptance checks the official baseline and copies fields atomically.

### 7.1 Access method

- **P39.5/P39.7/P40 (D-73, D-74):** The approved scope is implemented in the existing Accounts domain and on beta/testdb. Fund/register reads and mutations use caller-session RPCs; cap/balance-sensitive writes take the existing per-society books lock and transactional cap checks. Funds reference authoritative P16 entries rather than a second ledger. P39.7 uses paired own-account book entries and deposit accounts, but report/analytics flow excludes transfer legs. The FD register adds terms only and never adds to Accounts totals. Billing, corpus, sanctioned-work and correction links keep source caps under the same lock. No new module, external service or privileged-client expansion is used; P40.9 is proposed separately with P50 (D-82).
- **P41 (D-77; on beta/testdb, owner UAT pending):** Read-only statements, the position summary and the multi-year comparison use caller-session SECURITY DEFINER RPCs over existing Accounts, fund, Billing and Vendors data. They exclude transfer legs and never write money tables. The audit tracker and AGM draft use six society-scoped tables with RLS deny-all, narrow RPC grants, versions, idempotency and append-only revisions. P19 document choices are bounded by the viewer's existing document access. PDFs reuse the existing expense document builder and export route. There is no new module, dependency, external service or privileged-client use, and the P27 catalogue is unchanged. P41.3 is implemented on beta/testdb.
- **P42 (D-80; released to `main` on 2026-12-06):** This extends the existing `expense` domain and Accounts pages, with no new module, dependency or external service. Category details, payee mappings and savings records use society-scoped tables with RLS deny-all and caller-session RPCs. The vendor spend report is a read-only RPC that reads Vendor data only when that module is enabled, through the database boundary rather than a cross-domain import. Savings evidence files reuse the private `expense-files` bucket with signed links. Downloads reuse the existing expense export route and PDF builder. No privileged client is used, and nothing writes money tables or changes the P27 catalogue.
- **P46 (D-81; released to `main` on 2026-12-06):** Official elections extend the existing `poll` domain without changing P22 tables or retention. Election, voter, nomination, aggregate-tally, officer, dispute and result tables use society-scoped RLS deny-all and caller-session RPCs; only participation and aggregate counters are stored for ballots, never choices. Outside officers authenticate with the existing email code and receive an election-only, time-bounded access check with no society membership. One new private dispute bucket holds PDF/JPG/PNG evidence. The existing service-role poll reconciliation path counts closed elections, and the existing PDF/export boundary produces a summary with no voter names or choices.
- **P50 with P40.9 (D-82; released to `main` on 2026-12-06):** P40.9 extends the existing `expense` domain with forecast tables and a read-only forecast RPC. P50 adds one optional module, `major_works`, registered in `src/core/modules/index.ts` with its own domain folder under `src/core/` and UI under `src/components/`, and no new dependency or external service. Every table uses RLS deny-all and caller-session RPCs. Links to Accounts, Vendors, Meetings and Polls go through the database boundary and only when those modules are enabled, never through cross-domain imports. Spend tags take the existing per-society books lock. Private scores are never returned row by row. The consent-poll completion hook runs inside the existing `poll_reconcile_due` and manual-close transactions. Audit reminders and the 8-year purge are daily-job tasks that use the existing service-role job path only. Files use one new private bucket, `major-works-files` (10 MiB), with signed links. Nothing writes Billing or money tables or changes the P27 catalogue.
- **Budgets P41.3/P42.2/P42.5 (D-83):** These extend the existing `expense` domain and Accounts pages, with no new module, dependency or external service. Budget, line and change tables use RLS deny-all and caller-session RPCs. Comparisons, exact-ratio warnings, projections and the cash-flow forecast are computed on request from posted entries, reusing the P41 statement rules; D-84 also counts retained deposit deductions as non-cash Other income, without creating a second cash entry. P42.2 wraps the existing report through an owner-only private function with finite numeric derived values. The resident summary is a narrow caller-session RPC that returns only approved totals per head. P78 adds separately published totals, not access to book entries. Downloads reuse the existing expense export route and PDF builder. No privileged client is used, nothing writes money tables, and the P27 catalogue is unchanged.
- **Amenity booking deposits P35.8–P35.9 (D-84 implemented and verified locally 2026-11-23):** Extend the existing `amenity` and `expense` domains; add no module, dependency, external service or privileged-client access. Society-scoped deposit and append-only event tables use RLS deny-all and caller-session RPCs, with atomic booking/deposit/P16 writes, idempotency and same-society foreign keys. Receipts and refunds are real cash-book movements but not income or expense; deductions are a separately reported non-cash reclassification, without another cash entry. P41 separates those views, and P42.5 counts retained deductions as Other income. Private evidence access follows the parent booking for admins, committee and active residents of its unit. P27 is unchanged. The proposal does not add a full liability ledger; accountant review is recommended before real use.
- **Previously blocked items D-85–D-89 (D-85–D-89 released):** Each extends an existing domain with no new module, dependency, external service or privileged-client access. Handover (P36.7, D-85) extends Core unit records with RLS deny-all tables, caller-session RPCs, P26 reading references through the database boundary and one new private bucket, `handover-photos` (5 MiB). The compliance register (P43.4) and case log (P44.5) under D-86 extend Core and `document`; the shared data-cleanup rule runs as a daily-job task on the existing service-role path, removing Storage objects before rows. Reconciliation and fund targets (P40.8b–c, D-87) are computed on read in `expense`, with one permanent statement-balance table and append-only revisions; generated types and disposable-database tests cover the contract. Bill email (P37.5, D-88) queues `jobs` rows for the existing email sender and runner; each email carries a summary, a sign-in link and the bill PDF attached, so the transactional sender gains an optional PDF attachment field on the existing Brevo provider; sharing uses the browser share menu or click-to-chat/email links started by the user, so no messaging provider is added and D-06 is unchanged. Interest (P38.1, D-89) is a Billing RPC called from the existing monthly bill run, idempotent per unit and month, and never alters published bills.
- **Supabase client (PostgREST/RPC) with the user's session** for normal reads and writes, so RLS applies automatically.
- **SQL functions (RPC)** for any operation that spans tables, needs locking, or enforces an invariant (decision on a visitor, bill generation, payment application, module toggle, role change).
- **No ORM in MVP**. Types come from generated database types; SQL lives in versioned migrations. **[AD-03]** An ORM adds a second source of truth for the schema and bypasses RLS patterns; revisit only if query code becomes unmanageable.
- Direct connection strings are used only by migration tooling and tests, never by app runtime.

### 7.2 Conventions

| Rule          | Detail                                                                                                                                               |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant key    | Every tenant table has `society_id` (not null, indexed, first column in composite indexes) (DAT-1)                                                   |
| Identifiers   | UUID primary keys                                                                                                                                    |
| Money         | `bigint` paise + currency code; no floats (DAT-2)                                                                                                    |
| Time          | `timestamptz` preserves exact instants; society configuration is fixed to `Asia/Kolkata`. Business dates and display use IST (NFR-9).                |
| Audit columns | `created_at/by`, `updated_at/by` on tenant tables (DAT-1)                                                                                            |
| Deletion      | Soft delete/deactivate by default; **no delete** on ledger, payments, bills (published), visitor entries, audit logs (DAT-3, DAT-7)                  |
| Enums         | Status columns use constrained text or enum types matching DESIGN.md Section 4.4 vocabulary                                                          |
| Constraints   | Unique, check and foreign-key constraints express invariants (no duplicate bills, no negative stock, one primary contact per unit, single-use codes) |
| Migrations    | SQL migration files, forward-only, reviewed, run by CI against staging then production; one folder section per module                                |
| Seed data     | Synthetic only; never copy production data to non-production                                                                                         |

### 7.3 Schema ownership by module

Core tables belong to `core`. Each module owns its tables, prefixed by module key (e.g., `visitor_entries`, `billing_bills`). A module never writes another module's tables; cross-module needs go through Core (notifications, units, memberships) or a published read function. This keeps module disable/enable free of side effects (MOD-4).

### 7.4 Indexing and performance guidance

- Composite indexes starting with `society_id` for every list screen's default filter/sort (e.g., `(society_id, status, created_at desc)`).
- Pagination is keyset-friendly where lists can be large (visitor log, error logs); offset pagination is acceptable for small admin tables (DESIGN.md 6.13 requires page X of Y and exact totals — use counted queries for those).
- RLS policy helpers (Section 8.3) are marked stable and rely on indexed lookups to keep policy checks cheap.

### 7.5 Files and storage

- Private buckets only. Object path: `{society_id}/{module}/{entity_id}/{file}`. Storage policies derive access from the path's society and the user's membership.
- Uploads validated server-side: type (JPG/PNG/PDF), size ≤ 5 MB (DAT-5). Access via short-lived signed URLs.
- Visitor photos and request photos may be personal data: retained per DAT-4/DAT-8; deletion removes both row and object.

### 7.6 Backups and data lifecycle

- Provider daily backups with ≥ 30-day retention (NFR-10); restore tested before first production society.
- Retention job (Section 6.3, DAT-4): after one year anonymise ordinary visitor and delivery entries and remove their photos. Delete completed staff attendance one year after checkout, not open visits or staff profiles. Separate proof rules still apply. [D-126: Individual preservation holds](./PRD.md#d-126) is proposed only.

---

## 8. Authentication and Authorization

### 8.1 Authentication

| Actor                                                            | Method                                                                  | Notes                                                                                                                                                                                  |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Society users (resident, guard, admin, committee, HK supervisor) | **Email + one-time code** (Supabase Auth email OTP, sent through Brevo) | PRD D-03; codes never logged (LOG-5)                                                                                                                                                   |
| Developer                                                        | **Email + password + TOTP MFA**, separate login route (S-05)            | `developer` platform role set only by direct database action, never through any UI; sessions require MFA assurance level before any `/developer` route or developer-only function runs |

- Sign-up is **closed**: an email address can sign in only if it has an invitation or approved membership (CORE-9). Under P46 (D-81): an active outside returning-officer invitation for one official election also counts; it grants no society membership. Unknown emails get the same generic message ("If this email is registered, a code has been sent"), so nobody can discover who is registered (DESIGN.md 7.3).
- After an auth email is confirmed, a database trigger creates the matching profile and keeps its email synchronized; it preserves user-managed profile fields and never reactivates a disabled profile.
- Sessions: secure, HTTP-only, same-site cookies; 30-day society sessions (PRD A-06). Developer sessions are shorter. **[AA-02]**
- Identity is derived **server-side** from the verified session on every request; never from client-supplied IDs.
- Code abuse protection: provider/Supabase rate limits, per-email and per-IP counters in `rate_limits`, and a service-only hashed-email challenge that atomically locks after five failed code attempts. Challenge rows expire after ten minutes; daily email-sending limits at the provider remain a quota to monitor.
- **Login methods are pluggable (PRD A-35).** The app's own profile record is keyed by the Supabase user ID, not by the login method, and the email is the unique identity. Adding mobile OTP, passwords or Google later means enabling that method and adding a screen; existing users keep their accounts and can link a second method. **[AD-11]**
- **Gate login mode (PRD CORE-16).** A per-society setting chooses _individual guard accounts_ or a _shared gate account_. In shared mode, a `guard_roster` (society, name, optional PIN hash, active) exists and every visitor/delivery entry stores the roster entry that handled it. The society setting chooses how the guard identifies themselves: pick their name or enter a personal PIN (hashed, attempts rate-limited), so "who let this person in" is always recorded. **[AD-12, PRD D-30 approved]**

### 8.2 Authorization model

Layered, evaluated in this order:

1. **Society status** (Active/Trial allow writes; Suspended = read-only; Archived = blocked) (SAAS-1, PRD D-07).
2. **Module enabled** for the society (MOD-2). Enforced in the service layer **and** in RLS for module tables via a stable helper, so direct API calls to a disabled module fail.
3. **Role permission** from the PRD matrix (Section 8.2 there).
4. **Ownership/scope** (own unit, own request, own staff).

The **permission matrix lives in code** as one typed map per module (`permissions.ts`), is the single source for service checks and UI visibility, and is mirrored by RLS policies and SQL function checks. A test asserts that every matrix cell has an allow/deny test (Section 18).

### 8.3 Tenant isolation (RLS)

- RLS is **enabled on every application table**, with no default-allow. New tables without a policy fail CI (a migration check lists tables lacking RLS).
- Policies call a small set of stable SQL helpers: `is_member(society)`, `has_role(society, roles)`, `module_enabled(society, key)`, `owns_unit(unit)`, `is_developer()`. Membership data, not JWT claims alone, is the source of truth, so role revocation is immediate (PRD CORE-10).
- Active society is chosen by the user (switcher) and carried as a **hint**; the server re-validates it against memberships on every request.
- Developer cross-society access goes through explicit developer-only functions/policies; it is audited (LOG-4). Developers have no impersonation (PRD D-27).
- Developer cross-society access goes through explicit developer-only functions/policies; it is audited (LOG-4). Developers have no impersonation or view-as access **[PRD D-27 — Approved 2026-11-09]**.

### 8.4 Privileged (service-role) usage — strict list

Allowed only in a single isolated server module (`src/core/privileged/`), never imported by components:

1. Scheduled job execution.
2. Error/audit log writer for events where the user session cannot write (e.g., pre-auth errors).
3. Push notification sender (reading subscriptions).
4. Sign-in invitation check: `public.has_signin_access(email)` is service-role-only and returns only a boolean, so codes are sent only to expected people while the user-visible answer stays generic (API 2.1). `public.claim_memberships()` is callable only by an authenticated user and links that user's verified-email invitations. Under P46 (D-81): the same boolean check also returns true for an unexpired, unrevoked outside returning-officer invitation; no new privileged path is added. The officer's access is checked per election by `private.poll_election_officer_access` under the officer's own session, ends 30 days after declaration (or when disputes close, if later) and never grants society-wide reads.
5. Developer-console cross-society reads after the developer check passes.
6. Tenancy NOC artifact attestation (owner approved 2026-11-15): compare the immutable stored PDF byte-for-byte with the approved server rendering, then attest only that society/move/path/version/issuer preparation. The final issue RPC still runs under the administrator's own session and rechecks current role, state and authoritative dues. Authenticated callers cannot attest files or replace/delete an uploaded tenancy object.
7. Tenancy clearance-certificate attestation (D-78; owner approved and implemented on beta/testdb 2026-11-22): the same byte-for-byte check as item 6, bound to the society, move or transfer case, certificate preparation, issuer and path. The number is allocated and the certificate issued only in the administrator's own session after the dues recheck. Qualified legal wording review and live enablement remain separate.
8. Working demo (PRD D-97, DEMO-2/4/6; beta and public demo): (a) **"Try as" sign-in** creates a one-time-token session for one reserved `@demo.homeish.invalid` account. It runs only on a demo host, only when the account belongs to a demo-labelled society, and never for a developer account. (b) **Demo seed and reset** delete and rebuild only demo-labelled societies, their exact reserved accounts and Auth sessions. It aborts if a demo society holds another account, if a demo account belongs to a non-demo society or if its creator is non-reserved. Storage metadata stays available while a durable private cleanup batch removes physical files idempotently.

Confirming a payment, changing UPI details and similar admin actions are **not** privileged: they run under the admin's own session and are checked by RLS and SQL functions.

The P61.9 demo fix, deployed on beta/TestDB, takes this same privileged
seed/reset path to upload one synthetic PDF before replacing the demo. Its
path is reserved for the next demo society, not an active society. Normal
document downloads still use the signed-in caller's session. Post-reset DOC1–DOC3
verification passed on beta on 2026-12-05; see the [UAT record](./UAT_SCRIPT.md#post-reset-doc-retest--2026-12-05).

Each privileged function takes an explicit society ID and re-checks it; none returns data across societies to non-developers.

---

## 9. Folder Structure

Single repository, single Next.js app. The diagram describes the target module layout, not a second source tree to create. Implemented product domains live under `src/modules/<domain>/`; shared platform services remain under `src/core/`; shared UI lives under `src/components/`; and one registry is composed through `src/core/modules/index.ts` from the adjacent metadata groups (see AGENTS.md Section 04).

The Option C resident home uses `src/core/home/` for its authorised read, `src/components/home/` for its screen, and `src/app/(resident)/home/` for the route and loading state. Its development-only fixture lives under `src/app/fixtures/home/`; navigation continues to come from the existing module registry. The P43.1 admin home follows the same split: `src/core/home/admin-*.ts`, `src/components/home/admin-home.tsx`, `src/app/(admin)/admin/page.tsx` and the `src/app/fixtures/admin-home/` fixture.

P64 adds no folder tier or module. The role-group layouts under `src/app/(admin)/`, `(resident)/`, `(guard)/`, `(housekeeping)/` and `src/app/developer/` own shared Suspense fallback boundaries around their awaited shell data. Page-level `loading.tsx` files remain available for specific data-heavy routes outside those groups; static public entry/error pages do not receive artificial loading UI. Form, confirmation, menu and feedback state stays client-local in `src/components/ui/`, while saves continue through the existing thin Server Actions and operation boundaries.

P65 puts user and developer ticket screens under `src/app/support/` and `src/app/developer/support/`. P66 moves `/notifications` out of the resident route group to `src/app/notifications/`, where a shared layout selects the user's existing role shell.

[D-106](./PRD.md#d-106) adds `src/app/help-centre/` and a server-only catalog in `src/core/help/public-articles.ts`. The catalog uses the ordered list and the HTML sources in `docs/help-centre/`; the public routes never query Zoho or read society records. Route keys only select catalog entries; the article renderer builds elements from allowed tags instead of injecting HTML. Next file tracing includes the source files with the Help Centre routes. `scripts/help-centre-sync.mjs` remains a historical owner tool, not part of the Homeish publishing flow. See [Local setup](./LOCAL_SETUP.md#help-centre-articles).

P18 adds the following folders within that existing implementation:

- `src/core/tenancy/moves/`: the optional move workflow, schemas, operations, queries, files and NOC rendering; existing platform session/request-context files remain always on.
- `src/components/tenancy/`: shared schedules, private details, forms, document controls and server-page loaders.
- `src/app/(resident)/tenancy/`, `src/app/(admin)/admin/tenancy/` and `src/app/(guard)/guard/tenancy/`: thin authenticated routes and loading boundaries.
- `src/app/fixtures/tenancy/`: synthetic development-only UI; `page.fixture.tsx` is excluded from production.

P19–P21 add, in the same way:

- `src/modules/document/`, `src/modules/parking/` and `src/modules/sos/`: validation (settings schemas used by the registry), operations, presentation, UI and server-only file helpers.
- `src/app/(resident)/{documents,parking,sos}/`, `src/app/(admin)/admin/{documents,parking,sos}/` and `src/app/(guard)/guard/{parking,sos}/`: thin routes, Server Actions and loading boundaries.
- `src/app/fixtures/{document,parking,sos}/`: synthetic development-only UI.

P22 adds `src/core/poll/`, `src/components/poll/`, resident and admin Polls routes, a completed-vote export route
under `src/app/api/polls/`, and the synthetic fixture at `src/app/fixtures/poll/`.

P23 adds `src/core/meeting/`, `src/core/privileged/meeting.ts`, `src/components/meeting/`, resident and admin
Meetings routes, and the synthetic fixture at `src/app/fixtures/meeting/`.

P27 adds `src/modules/analytics/`, the admin Analytics routes, the export route under
`src/app/api/analytics/`, and the synthetic fixture at `src/app/fixtures/analytics/`.

P30 adds `src/core/event/`, `src/core/privileged/event.ts`, `src/components/event/`, resident and admin Events
routes, and the synthetic fixture at `src/app/fixtures/event/`.

P29 adds `src/modules/community/`, resident and admin Community routes, and the synthetic
fixture at `src/app/fixtures/community/`.

P33 adds `src/core/i18n/` (catalogs, request locale and display formatters), language context/provider/selector components in the existing `src/components/`, and approved local Noto font assets/licence in `public/fonts/`. It reuses profile and society settings routes; no language-prefixed URL tree is introduced.

```
homeish/
├─ .env.example                   Environment variable names and placeholders only
├─ .github/workflows/ci.yml       Parallel jobs: secret scan, static checks and build; database integration tests on disposable PostgreSQL 17; browser smoke
├─ .github/workflows/codeql.yml   CodeQL security analysis on pushes, pull requests and weekly
├─ .gitignore
├─ .nvmrc
├─ .prettierrc.json
├─ docs/                          Project docs; audits/pilot-readiness-audit.md and roadmap/deferred-features.md
├─ eslint.config.mjs
├─ next.config.ts
├─ package.json
├─ package-lock.json
├─ playwright.config.ts
├─ postcss.config.mjs
├─ README.md
├─ scripts/                       Header and public-environment checks; environment-profile loader (with-env.mjs); hidden DB-password setter (set-db-password.ps1); database commands and migration-name check (db.mjs, check-migrations.mjs); local integration-test runner (test-integration-local.ps1)
├─ supabase/
│  ├─ migrations/                 Forward-only SQL, ordered; sections per module
│  ├─ seed/                       Synthetic seed data
│  └─ templates/                  Auth email templates
├─ public/                        Homeish logo, manifest, icons, service worker
├─ src/
│  ├─ app/                        Next.js routes only (thin)
│  │  ├─ (auth)/                  S-01..S-04; thin host-aware root entry
│  │  ├─ (resident)/              R-xx screens, mounted per module
│  │  ├─ (guard)/                 G-xx screens
│  │  ├─ (housekeeping)/          Housekeeping supervisor screens
│  │  ├─ (admin)/                 A-xx screens (admin and committee)
│  │  ├─ developer/               D-xx screens (separate layout/login)
│  │  ├─ action-plans/, directory/, elections/, help/, petty-cash/, privacy/, profile/  Shared signed-in pages
│  │  ├─ fixtures/, icons/        Test-only fixtures and generated icons
│  │  └─ api/                     health, jobs/daily, push, client-errors, files, exports, billing, analytics,
│  │                              expense, amc, housekeeping, letters, polls (API.md Section 6)
│  ├─ instrumentation.ts          Server environment validation on startup
│  ├─ proxy.ts                    Host allow-list and non-public noindex headers
│  ├─ core/                       Shared platform services and cross-cutting infrastructure
│  │  ├─ auth/, security/, rate-limit/          Session, request context, OTP, abuse limits
│  │  ├─ society/, tenancy/, registration/, developer/  Societies, shared tenancy session, onboarding, developer console
│  │  ├─ permissions/             Role types and hasPermission
│  │  ├─ modules/                 Module registry: navigation, settings schemas and per-module permission maps
│  │  ├─ notifications/, communication/, jobs/, logging/, errors/  Shared platform services
│  │  ├─ privileged/              Service-role client (restricted, Section 8.4)
│  │  ├─ db/, config/, files/, csv/, i18n/, pwa/, actions/, home/, help/, toolkit/, website/  Data access, configuration and shared helpers
│  │  └─ request/                 Shared request utilities used across modules
│  ├─ components/
│  │  ├─ app-shells, home/, auth/, communication/  Shared application UI
│  │  └─ ui/                      Shared design-system components (DESIGN.md Section 6)
│  ├─ modules/
│  │  ├─ <domain>/
│  │  │  ├─ server/               Domain operations, queries and integration jobs
│  │  │  ├─ schemas/              Zod schemas and validation
│  │  │  ├─ components/           Domain UI
│  │  │  ├─ hooks/                Domain-only React state and browser behaviour
│  │  │  └─ index.ts              Public domain entry point
│  │  ├─ visitor/, delivery/, billing/, service-requests/
│  │  ├─ amc/, notices/, staff/, directory/
│  │  └─ amenity/, parking/, patrol/, metering/, asset/, home-services/, housekeeping/
│  │     vendor/, poll/, meeting/, event/, community/  Moved P63 modules
│  │     document/, sos/, compliance/                 Moved P63 governance modules
│  │     expense/, major-works/                        Moved P63 finance modules
│  │     tenancy/                                      Moved P63 tenancy workflows
│  │     analytics/, letters/, members/, structure/    Moved P63 management modules
│  │     guards/                                       Moved P63 guard workflows
│  ├─ styles/                     Tailwind theme/tokens
│  └─ lib/                        Pure utilities (money, dates, formatting)
├─ tests/
│  ├─ e2e/                        Playwright smoke + accessibility checks
│  ├─ integration/                Database tests (migrations, RLS, functions) on disposable PostgreSQL; support/ holds the harness and Supabase stand-in
│  ├─ unit/                       Vitest tests
│  └─ fixtures/
├─ tsconfig.json
├─ vitest.config.ts
└─ vitest.integration.config.ts
```

Current phase and validation status is recorded in IMPLEMENTATION_PLAN.md. The map above is the implemented P63 layout. Product domains live in `src/modules/<domain>/`; Core and the remaining shared component folders hold platform and cross-cutting services only. Implemented or locally verified code is not proof of hosted rollout or society enablement.

The [connected workflows (P69–P89)](./IMPLEMENTATION_PLAN.md#overview-connected) start from the existing source module, reached through a Core service or an authorised link. For example, a repair can refer to a supplier bill without keeping a second payment history. If the source is disabled or access is denied, do not infer that the bill is settled. No new service, storage provider or background scheduler is approved by the roadmap.

Rules:

- `app/` contains routing, layout and thin action entry points; page files import domain code from `modules/*`.
- Domain modules import from `core` for shared platform services and `components/ui` for shared controls. A deliberate cross-module dependency must stay explicit in the module boundary and be tested; unrelated domains do not depend on each other's UI.
- Adding a module means adding its domain folder, registry metadata, migrations, nav entries, callers and focused tests.

### 9.1 Module registry

`core/modules/` holds the list of known modules. Each module's `module.ts` declares: key, display name, whether it is core, default settings, settings schema (with a flag per setting for developer-only vs admin-editable, MOD-3), navigation items per role, and the permissions map. The registry drives: nav generation, route guards, the Developer Config page (D-03), job execution (jobs skip societies where the module is off), and notification routing.

### 9.2 Per-society module state

Stored in `module_configs` (PRD ModuleConfig): `society_id`, `module_key`, `enabled`, `residents_visible`, `settings` (JSON validated against the module's schema), audit fields. Core is always on. A toggle and resident-visibility change each use a **single SQL function** that updates state and writes an audit entry in one transaction (MOD-5). The request context filters hidden modules for resident-only sessions, and `private.module_enabled` applies the same rule inside RPCs and jobs; staff roles are unaffected. The enabled/visible module lookup is read per request and cached for that request only, so a change takes effect on the next request.

---

<a id="architecture-duties"></a>

### 9.3 Duties (P69, released, default off)

[D-108: Duties planning choices](./PRD.md#d-108) selects a Core capability, not a new module, subscription tier, job endpoint or provider. The [delivery map](./IMPLEMENTATION_PLAN.md#p69) lists the proposed files. No change to existing gate identification, action plans, resident calendar, Staff attendance, source ownership or billing.

**Data flow:** role page → typed action and current society session → Core permission and input checks → caller-scoped database function → lock and recheck assignment, source and version → update one occurrence, append event and create in-app notice in the same transaction → return the authorised view. No direct writes from the browser. Home entries and the separate calendar overlay use the same eligibility check. Failed reads show unavailable, not zero. Optional role-home links render only while Duties is enabled; the settings link remains available to administrators.

- The Core registry adds `duties:manage` and `duties:export` (admin), `duties:overview` and `duties:review` (admin, committee), `duties:work` (admin, committee, guard, housekeeping supervisor). These are outer checks, not permission to access every row. Current society, named worker/reviewer, individual guard or current PIN roster identity and source visibility are checked again in the database. Existing membership and module checks remain for other pages. A supervisor may open their own enabled Duties even when inventory and requests are both off.
- Reuse the existing duty identity on the gate page, **not** the long-lived gate cookie as proof of a recent PIN. The guard route supplies the active roster identity; Core does not import a domain module. A fresh database-verified PIN unlocks only this user's current society, login session and roster assignment for Duties. No second credential store. A different guard, PIN reset, roster removal, role loss or mode change invalidates the unlock. Shared guard content is loaded only after unlock, never cached in a page payload.
- The database owns schedule calculations and source reconciliation. Use one path for save, preview, daily run and manual catch-up. Each connection reads existing records through a narrow same-society query only when enabled. No module-to-module imports or source mutations. Keep source discovery separate from the viewer's right to open that record. Never copy protected source details into duty messages, exports or summaries.
- Reuse §8.4 scheduled execution for generation and file cleanup. The implemented server-only Duties file adapter issues an upload for one database-approved new object, verifies that object and streams one authorised private file. It cannot list unrelated files, grant broad read access, decide who can see files, accept arbitrary object paths or mutate duty outcomes. Caller-session checks and a single-use authorisation precede each stream. No privileged decision, scheduling or review is made by a user.
- Additive migrations are applied to TestDB, and beta runs the matching application. Missing settings mean off, not automatic adoption. Existing demo reset clears society-owned records and queues file removal through its guarded mechanism. Switching off stops duties but not retention; reverting clients is not a substitute for continued cleanup. Owner UAT and real-society enablement remain separate.

<a id="architecture-custody"></a>

### 9.4 Gate and parcel custody (P70, released)

[D-109: Gate and parcel planning choices](./PRD.md#d-109) extends Delivery. No Duties dependency, new entitlement, provider or scheduled endpoint. See the [file map and rollout](./IMPLEMENTATION_PLAN.md#p70). The new private damage-file and aggregate export handlers are under `src/app/api/deliveries/`; the focused browser fixture is `src/app/fixtures/delivery/`. Existing role pages remain the entry points.

**Flow:** role screen → validated server action → current session, society, module and permission checks → database locks and live eligibility checks → delivery plus custody event, audit and notification in one transaction → role-specific result → refresh. Push is best effort after commit. Realtime is a refresh hint, not confirmation or a carrier for private fields. Use one receipt path for all decision sources. An update to a package, member, desk or helper can invalidate an in-flight pickup.

- Core composes the read-only Gate Home briefing from narrow enabled-source projections; modules do not import each other. A shared gate session alone is not a person. Resolve the verified guard on the server, check current roster, mode, PIN revision and session, and discard access on changes. No new credential or dependence on a planned Duties grant. Name-only identification permits counts, not named arrivals or custody. Visitor pass verification and Patrol incident privacy remain authoritative.
- Keep `delivery:collect` guard-only after cutover. `delivery:household` (resident), `delivery:desk` (guard), `delivery:cases` and `delivery:export` (admin), `delivery:summary` (admin, committee) supplement existing settings and log permissions. Scope by operation and audience, not the union of another role's broader read rights.
- Caller-scoped operations for household and admin. Extend the existing verified guard adapter only for scoped guard requests and the briefing. Proposed narrow §8.4 additions: one authorised damage object upload/verification or private stream, plus daily reminder and cleanup operations. The database, not a browser-provided actor or file path, decides access. No code in ordinary lists, public links, diagnostics or cached responses. Use private server-side database state for redisplaying the same number to original members, separate from login and visitor credentials.
- Preserve existing Home, usage, analytics and notification contracts for non-desk rows. Make the delivery status projection distinguish requests, actual stock and terminal results. Keep privileged work small and reviewed, including synthetic demo seeding and reset compatibility. No hosted demo reset was part of the beta rollout.

- Use separate household and verified guard actions for requested food/grocery disposal; no privileged shortcut or automatic outcome. Keep pre-cutover history in existing Home and analytics with the original actor meaning. Only versioned custody events feed the new reports. Rehearse repeatable examples on disposable local resources; the [P70 rollout](./IMPLEMENTATION_PLAN.md#p70) separates selected synthetic TestDB refresh from the public demo and forbids live reset.

**Implemented beta/TestDB boundaries:** hosted migrations add locations, custody events, household snapshots, pickup checks, cases, damage metadata, counts and versioned reporting. Guard mutations stay behind the narrow verified-guard privileged adapter. Normal browser clients never receive a service key, storage object path grant or direct table write. Daily `delivery.custody` work handles one threshold reminder and helper expiry; global retention deletes verified damage objects before private metadata.

<a id="architecture-staff-cover"></a>

### 9.5 Staff cover and inspection follow-up (P71, released)

[D-110: Staff cover planning choices](./PRD.md#d-110) extends existing modules. See the [P71 delivery map](./IMPLEMENTATION_PLAN.md#p71). New route folders: scoped `/housekeeping/staff`, private `/api/staff/visits` and `/api/staff/statement` exports. No role, provider, module or scheduled endpoint. No P70 or Away Mode dependency.

**Flow:** role screen → typed server operation → current session, active society, source visibility and permission → caller-scoped database operation → recheck current link, team, version, month lock and related sources → write facts, audit and eligible inbox events atomically → return restricted result. Push follows commit and never decides success. Keep privileged additions to the existing daily runner, retention and notification dispatch; no privileged staff decisions.

- Staff owns helper arrangements, employee shifts, cover, actuals and signed statements. Reuse staff registration, gate identity, review and profile access; no new administrator powers for a title. Proposed outer permissions `staff:summary` (admin, committee, supervisor), `staff:plan` and `staff:record` (admin, supervisor), `staff:sign` and `staff:export` (admin), `staff:visits` (resident). Check delegation and exact teams again on the server. Admit supervisors to this scoped page even when inventory and requests are disabled. Do not grant supervisor access to general staff records or notes. Keep existing committee rights separate from new summaries.
- P71A runs with Staff, agency comparison and Staff notices. One database schedule path backs profile, rota preview, coverage and close. Effective writes materialise the current week and next four; the existing daily runner extends and catches up. The rota preview may initialise the shift cutoff; it does not publish shifts. Missing intervals are reconciled before signing. Gate visits never infer hours. Staff-to-account links use explicit stable identifiers, never names.
- P71B follows A and P69.10. Only B adds inspections, their alert topic and the neutral admin prompt to record P69 unavailability separately. No automatic assignment changes. Derive Awaiting Recheck from the duty submission and its matching attempt. Snapshot the next working day at submission time using the P69 calendar. Track checker delay separately from the final accepted submission's punctuality.
- Service Requests owns zones, points and inspection attempts independently of Staff. Core coordinates optional area references and the P69 connection through same-society projections, not cross-module imports. Reuse `request:rounds` for first checks; `request:recheck` only for admins and supervisors. One unresolved issue maps to its first check. Duties never grants source access. Only a live passed recheck unlocks acceptance of a submitted linked duty. Preserve P69's independent review and proof rules.
- Vendor owns each contract's comparison unit. Only authorised administrators with both sources enabled may compare attendance; no fallback copy or automatic financial change. Missing modules show unavailable, never a shortage of zero. Notifications owns per-user, per-society P71 push choices. Device permission remains independent. Same inbox events and unread counts, even when push is off. Shared gate accounts receive no personal household or staff alerts.
- Stage additive migrations and readers, preview setup and preserve historical rows. Route attendance by shift start date against a stored first-of-next-local-month cutoff after rollout, independent of daily job timing. Household changes do not wait for that boundary. Use forward fixes and reversible intake pauses, never restore an old writer over new per-shift data. Demo fixtures are synthetic and disposable locally. See the [verification and release boundaries](./IMPLEMENTATION_PLAN.md#p71-18).

<a id="96-connected-workflows-p72p74-planning-only"></a>

### 9.6 Connected workflows: P72–P74

The [phase maps](./IMPLEMENTATION_PLAN.md#p72) use existing route groups, modules, storage and the daily runner. See [release and approval status](./IMPLEMENTATION_PLAN.md#overview-connected). No package, service, module key, account type, entitlement, global setting or environment variable was added. Use thin Server Actions, existing context and schema validation, then caller-session database functions. P74 adds Vendor receipt and allocation subcomponents plus Major Works commitment views inside the existing product modules; it does not expose a supplier route or account. Only existing job wrappers call service-only functions. Use same-society, permission-filtered database projections across modules, never UI imports between domains.

- **[D-111: Communications](./PRD.md#d-111).** Notices owns versions, eligibility, acknowledgement and suggestions. Hook the same publication transaction for direct, draft, on-access and scheduled posting. Core reads aggregate counts for Communication, not the recipient list. Reuse the daily runner for in-app reminders and independent retention for deletion. Poll owns advisory responses; SOS owns checks. Neither requires Notices. Links re-authorise at destination; no private answers in notification payloads or caches.
- **[D-112: Maintenance](./PRD.md#d-112).** AMC owns schedules, attempts and acceptance. Asset owns incidents and manual costs. Project authorised stop results onto asset history, not the reverse. The same fixed-plan calculation supplies AMC, export and enabled Vendor summaries; keep the legacy branch and P69's contract-end source. No automatic successor, accounting operation or parallel jobs calendar.
- **[D-113: Procurement](./PRD.md#d-113).** Vendor owns line, receipt, invoice and exception evidence. Accounts remains the sole cash source. Major Works owns variations, certificates and holds. Reference source IDs, not copied balances. Compute comparisons on read, locking and rechecking inputs for decisions. Independent service acceptance is not purchase approval. A missing source means unavailable, not an instruction to clear a mismatch.

For all three, ship additive migrations before compatible readers and writers. On failure suspend affected new actions with a forward fix or compatible rollback, not a data restore. Keep history, privacy cleanup and unrelated legacy operations running. See [data contracts](./DATABASE.md#db-connected-plans) and [operation contracts](./API.md#api-connected-plans).

### 9.7 Repairs, payment evidence and future rates (P75–P77)

See [connected workflow status](./IMPLEMENTATION_PLAN.md#overview-connected) for the beta deployment and outstanding acceptance gates.

Use the [independent slice gates](./IMPLEMENTATION_PLAN.md#p75-build-boundaries), [database contracts](./DATABASE.md#db-repair-finance) and [operations](./API.md#api-repair-finance). Reuse existing pages, roles, entitlement checks, validated Server Actions, authorised database functions, inbox, daily runner and storage. No new external provider, route, environment variable or dependency. No direct imports of another product module's UI or operations.

- **[D-114: Repairs](./PRD.md#d-114).** Requests owns participation, estimates, stages, decisions and warranty. Core occupancy is authoritative at each read and action, including file access and original request history. Visitor owns admission and revocation; Housekeeping owns the stock ledger. A visit link or stock issue checks both sources within one transaction. P75A has no reference to future AMC or procurement tables. P75B adds authorised AMC and Vendor evidence projections after each source version is checked. Preserve separate request, inspection and Duties lifecycles; source links never mutate AMC, Vendor or money.
- **[D-115: Payment evidence](./PRD.md#d-115).** Billing owns the trace and is the only correction entry point. A is a read projection. B coordinates payment, allocations, advance, ledger, Accounts and fund effects under the existing society lock, not a chain of client requests. Use a single event-aware read model for current and cutoff results. D gates every existing waiver path independently of B/C. Recheck closed periods in the transaction, never invoke reopening as a side effect.
- **[D-117: Cheque decisions](./PRD.md#d-117).** C separates deposit attempts, actual bank events and responsibility decisions. Use one coverage calculation for allocation, daily fees, interest, reminders and review, including linked replacement deadlines and grace. A retry does not create another bank credit. Reconcile principal atomically even when disputed charges remain unresolved. Record the society's authority with interest history; no professional approval service or sign-off workflow.
- **[D-116: Future rates](./PRD.md#d-116).** Accounts owns scenarios and evidence of external approval. Billing owns dated overrides, household communication and bill calculation. Transfer through same-society functions verifies both authorities and the frozen input version. One exact calculation feeds comparison, dated preview, applicable one-month estimates, generation and explanations; issued bills retain the saved line link, not today's settings. Manual generation enforces the same communication, eligibility, household and version checks. No automatic bill generation or dependency on Notices.

Deploy each additive schema before compatible readers, then enable its validated writers only together with all required guards. On failure stop affected writes with a forward fix. Never revert to an older reader that leaks repair history, counts reversed money or bypasses a pending cheque, approval or rate restriction.

<a id="arch-close-transition"></a>

### 9.8 Bank close, transitions and permits (P78–P80)

Follow the [slice maps](./IMPLEMENTATION_PLAN.md#p78-build-boundaries), [data contracts](./DATABASE.md#db-close-transition) and [operation boundaries](./API.md#api-close-transition). Extend existing screens, validated actions and caller-session transactions. No new role, public endpoint, environment variable, external provider or general-purpose workflow engine. Each phase starts independently. Check current entitlements and source permissions through Core or narrow same-society database projections, not direct imports between product modules.

- **[D-118: Bank close](./PRD.md#d-118).** Accounts owns statement intake, allocations and review history. P78 adds [Mozilla PDF.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`, Apache-2.0) for selectable-text extraction. The import screen lazy-loads the package and matching worker from `public/pdfjs`; it uses in-memory bytes and a local password prompt, with no remote assets, embedded actions, links, analytics payloads or persistent caching of statement contents. Worker resources, page data and password are released on cancel, completion or exit. Unsupported documents fall back to manual/CSV. Existing PDF generation is unchanged.
- Local extraction is not proof of authenticity. Validate the minimal structured selection and controls again on the server. Keep the 2,000-row preview within existing request limits using bounded staging of reviewed fields when necessary; only final confirmation writes register rows in one transaction. Never grant a parser access to financial writes. The existing book is authoritative. The same allocation view serves manual matching, imports and reports. Use an allowlist for resident totals, not a hidden column in an admin response.
- **[D-119: Household transition](./PRD.md#d-119).** Tenancy coordinates reviews and notifications. Core owns access, handover and occupancy. Keep physical move completion atomic with existing occupancy changes. The transfer tracker never writes title or activates a buyer. Separate a settled case, emitted NOC, checklist and actual ownership comparison. Read current authorised source facts instead of copying passes, parcel details, helper data or bookings. Use the daily runner for due reminders, agreement expiry and cleanup.
- **[D-120: Certificates and permits](./PRD.md#d-120).** Tenancy owns purpose rules, consent, application evidence, numbered issue and permit decisions. Extend existing private upload, preparation, PDF attestation and issue; never store these in a wider document folder. Visitor owns the individual code and check-in. Validate live permit eligibility before issuing and consuming each pass, locking against suspension and supersession. Serve only assigned inspections through the supervisor surface. Deposit evidence is not a payment integration.

Roll out additive data and compatible readers before guarded writers. Do not expose a permit for actual work until its required inspection and resolution paths are available. Preserve denial, checkout, privacy cleanup, previous issue history, allocations and month locks even if intake is paused.

### 9.9 [P81 committee succession](./IMPLEMENTATION_PLAN.md#p81) — released

**Scope of §§9.9–9.17:** P81–P89 are released. See the [phase overview](./IMPLEMENTATION_PLAN.md#overview-connected) for acceptance and activation boundaries. Reuse the same authorisation and transaction paths when connecting controls. A screen, server action or job by itself is not a verified journey.

Core toolkit owns appointments and handover, not election results, membership rights or account balances. Permission-filtered Core operations read source facts and use existing profile, settings, Members, private files and daily runner. Existing term/appointment forms send the record ID and current version, while a vacant, acting or replacement transition remains a dated history update. Five foundation migrations plus focused forward fixes hold the term, transfer, review, custody, release and gap-reassignment records. The application renders scoped receipts and indexes with existing `pdf-lib`; `fflate` 0.8.4 is lazy-loaded in the browser after MIT, release, type and dependency checks. Every download is rechecked. The route never passes a privileged link, duplicates originals, caches private responses or sends files to an outside archive service.

### 9.10 [P82 shared facilities](./IMPLEMENTATION_PLAN.md#p82) — released

An equivalent replacement is an auditable work item and offer, not an allocation. Missing stock keeps the original commitment while admin proposes → booking household decides → Amenities locks the source and live stock before one substitution. Preserve original fees and deposits; cancellation closes stale work and reverses paid equipment once. Events consumes only the room contract; venue programmes also depend on stock and alerts.

One reservation authority protects rooms, partitions, shared seats, linked equipment and standalone equipment intervals. Core bridges authorised event and class reservations; source modules never import one another. D-122 extends Amenities, not the plan catalogue. The same transaction protects old and new booking paths, P15 credits, external deposit evidence and BIL-4 fines. Supervisors see only explicitly assigned reservations/hires. Availability alerts follow a fresh complete booking quote, not timers or exclusive offers. Move operations retain immutable booking/receipt snapshots while changing the live reservation.

### 9.11 [P83 utility operations](./IMPLEMENTATION_PLAN.md#p83) — released

Keep the diary inside Metering but separate from unit charge generation. P83 reads approved common measurements and bounded supplier/evidence references. Core records explicit Duty/Repair links; there is no parallel scheduler or credential store. Existing CSV parsing produces editable, bounded previews before one locked database commit. Deferred database comparison state covers the final direct/reviewed/import/correction set, while forecasts remain exact client calculations over complete reviewed data, never stored forecasts, orders or financial inputs. Configured tank capacity is descriptive, not current stock. The browser validates again at the shared schema boundary and every database writer rechecks roles, society, module state and live history.

### 9.12 [P84 campaigns](./IMPLEMENTATION_PLAN.md#p84) — released

Events owns voluntary intent, not money. P82 supplies the locked room-reservation bridge; the campaign holds only the programme reservation reference. Keep D-63 attendance charges in Billing, actual money in Accounts and P40 fund splits authoritative. Campaign receipt allocations and spend links share the same locked transaction but do not create a second cash book. One verified source can explain a proven share once, never two receipts; reversed sources reopen review from immutable allocation history. Private acknowledgements, revocable recognition and explicit aggregate projections keep resident, committee and admin audiences separate.

### 9.13 [P85 venue programmes](./IMPLEMENTATION_PLAN.md#p85) — released

Reuse P82 room/equipment inventory and conflict locks. Each batch has dated sessions, and each session owns its complete P82 programme reservation set; seats are not a second room booking. Agreement, session and money controls call existing programme operations with strict schemas and explicit version checks. Accounts alone confirms money and existing PDF tooling renders the authorised immutable statement. Receipt links follow a superseded statement to its replacement, while reversal history restores outstanding. Only the society share, not declared turnover, can be matched to income. Programme membership and organiser data grant no Visitor, gate or account authority.

### 9.14 [P86 privacy and exit](./IMPLEMENTATION_PLAN.md#p86) — released

The download path partitions deterministic manifests by both count and source bytes, then rejects finished ZIP overhead without silently omitting files. A failed inventory recheck returns the request to incomplete; it does not affect case access, retention holds or source records.

Core owns scope and release decisions. Privileged storage inventory is aggregate-only; the developer's capacity review, unknown-ownership count and 80/95% crossing events never grant file access. Existing cleanup receives active visitor/delivery paths and staff-row holds so only those records pause. Ordinary reads use current roles, a version/checksum inventory and the private-release route. Each download rechecks current admin/custodian authority and the seven-day release, then privileged code opens only listed private files, checks bytes/SHA-256 and creates one bounded ZIP. Custodian replacement atomically moves authority and revokes prior live releases. A hold prevents cleanup of one eligible record, not ordinary viewing expiry. Manual erasure remains independent.

Society copies are self-service for a current admin after fresh identity confirmation, not a developer approval queue. Scope and cutoff → preview → private release → recheck each retrieval, audit and notify other admins. No effect on current contact consent, erasure or account status. The private case component can ship separately from export. Directory cases use D-129 instead of developer fallback.

### 9.15 [P87 Away Mode](./IMPLEMENTATION_PLAN.md#p87) — released

**Shared Core boundary for P87–P89.** Deliver [P89.1a–1f](./IMPLEMENTATION_PLAN.md#p89-residence) independently before Directory or gate readers. Profile and Unit 360 → Core verifies the current owner link, decision and effective period → restricted result for the requesting feature. The private membership declaration is independent of Directory. Return only the eligibility needed, never the evidence or other memberships. No callback to a module that may not exist yet. Each consumer must recheck the live decision before disclosing or granting access, including when serving a previously created grant. Keep grant authority, actual residence, unit labels and administrative access distinct.

Core owns temporary flat schedules, not permanent module preferences. The resident reviews exact coverage before each save or extension; adding time never renews passes. Separate private neighbour claim, household confirmation and acceptance from outside admission. Visitor, Staff and Delivery must check effective restrictions in the source transaction, not rely on daily processing. A turnover revokes affected access without granting a replacement household. P89 records neutral gate facts, never vacancy or itinerary. Checkout remains independent. Day-before and end reminders, draft warnings and per-occurrence cleanup are enforced by `away.daily`. Preview fingerprints bind exact periods and source versions to one flat. `away_schedule_reviews` records each confirmation; `away_source_decisions` records scoped pass/delivery choices. Visit, helper and source admission still recheck current database time in their source transaction. Private neighbour invitations keep hours private until signed-in household confirmation. Module loss revokes affected permissions and re-enable never revives them.

### 9.16 [P88 directory privacy](./IMPLEMENTATION_PLAN.md#p88) — released

Reuse P86 private case access; separate temporary and approved masks from case narrative. The database commits the protection and ticket together, then the server projects active flats and permitted fields before matching, ordering, counting and paging. A nominee has only the accepted case, never general admin access. Unit 360 confirmations describe directory status only. Adult and owner-residence checks come from Core. Vehicle list switching does not affect exact authorised guard lookup, and all resident phone sharing is retired. Linked-flat neighbour previews bind restoration to a fresh server fingerprint. Annual review cycles use a distinct Directory privacy case and append-only follow-up evidence; visibility checks run before Away neighbour choices and Amenity identity/unit projections, even for dual roles. Pending neighbour visits require fresh private confirmation after masking while accepted visits stay unchanged.

### 9.17 [P89 gate activity](./IMPLEMENTATION_PLAN.md#p89) — released

Visitor, delivery and staff triggers append bounded facts in the source transaction → Core checks live household eligibility, a current bounded share or a current primary-tenant delegation → resident/admin timelines and comparisons. Corrections and report results are append-only. Identified guards can separately record “Left without entering.” Profile delegation grants only sharing authority to an off-site owner, never timeline access. Permission and source filters run before stable timestamp/ID paging. Existing chart controls render accessible category and identified-guard comparisons. Reports require an audited purpose and at most 31 local dates, and store exact rows for retry. One-year retention and opt-in Monday links remain independent of gate intake. No new provider, module-to-module import or scheduler is introduced.

<a id="p90-history-flow"></a>

### 9.18 [P90 Unified Change History](./IMPLEMENTATION_PLAN.md#p90) — proposed, not implemented

[D-132: Unified Change History](./PRD.md#d-132) extends Core, not the optional module registry. Keep existing P59 and P89 callers working. No new provider, general-purpose event service, background queue or copy of each module's history.

**Write:** validated operation → current session or verified job, society, module, role and record checks → lock and recheck affected version → commit change and required source event or audit evidence together → report the actual result. Do not mistake best-effort diagnostic logging for mandatory business evidence. Reuse durable source events (e.g. gate movement, request transition); fill confirmed gaps at the owning write boundary. An unavailable timeline is not a dependency of intake. On ambiguous completion read the existing operation result before retrying. For external effects use the source's durable intent, outcome and reconciliation path; never claim a remote action rolled back with SQL. An uncovered path blocks completeness, not an excuse to silently lose evidence.

**Read:** role page → Core input validation and current authorisation → scoped database projections of existing histories and audit rows → deduplicate by proven source event → filter, group, count and page → localised safe descriptions. No cross-module UI imports, full-history downloads, browser-side privacy filtering or shared result cache. Enforce the chosen role surface even for an admin who is also a resident. Apply the same rules to details, filter choices, batch children and source links. Keep gate access and expiry in one shared database rule; developer summaries are a separate restricted projection. Recheck access on every request.

**Boundaries:** use a history-only reader, not a change to the ordinary module guard. A module being off blocks live operations and links, not reading permitted past changes. Explicit resident hiding still excludes history on resident surfaces. Keep checks for the original record and audience even when the live module cannot be opened. If access cannot be established, withhold the event. A source outage is an error, not proof of denial.

**Developer console:** one route, two projections. Society requires one selected society. Platform requires proven global scope or trusted developer-console origin, not a null society, actor's current role or a client flag. A targeted developer change has one durable identity in both projections. Never expose resident imports as a platform directory: show the authorised console operation, not unrelated activity of imported people. Use one private coverage register, independent of event expiry, for society, Platform and Profile dates.

**Direct writes:** the [P90 inventory](./IMPLEMENTATION_PLAN.md#p90-inventory) includes block, unit and profile edits made directly through the table client, not only named database operations. Capture the committed difference at the write boundary, not a second best-effort call from the page. Account-only events must not flow into existing raw developer reads, platform activity or every society joined by that account. Review combined forms and bulk writers for duplicate events.

**Sensitive exports:** prepare authorised output without releasing it → recheck authority and commit **Export prepared** → release bytes or link. Withhold output if evidence is unavailable. Reuse a preparation identity only for the same actor, scope, selection and output version. Changed contents require fresh preparation. A disconnected client is not proof of delivery or a reason to remove evidence.

**Release:** extend storage before writers, verify writers before exposing readers, then compare old and new journeys on synthetic data. Keep old readers available for app rollback; repair forward without rewriting evidence. A failed source must surface as unavailable, not silently drop records. Apply NFR-2 with realistic society sizes, exact counts and selective indexes; measure before changing paging or storage strategy.

## 10. Data Flow (Key Journeys)

### 10.1 Standard request

```mermaid
sequenceDiagram
  participant U as User (PWA)
  participant SA as Server Action
  participant S as Service
  participant DB as Postgres (RLS)
  U->>SA: submit form
  SA->>SA: verify session, build RequestContext, Zod parse
  SA->>S: call(ctx, input)
  S->>S: society status, module enabled, role + scope check
  S->>DB: RPC or query with user session
  DB-->>S: result (RLS enforced)
  S->>DB: audit/notification rows (same transaction where required)
  S-->>SA: Result{ok|error}
  SA-->>U: UI update or error with reference ID
```

### 10.2 Visitor approval (VIS-1..7), the latency-critical flow

```mermaid
sequenceDiagram
  participant G as Guard PWA
  participant S as Server (visitor service)
  participant DB as Postgres
  participant N as Notifications
  participant R as Resident PWA
  G->>S: create visitor entry
  S->>DB: insert entry (Pending) + notification rows (one RPC)
  DB-->>G: Realtime: entry status
  S->>N: send Web Push to unit approvers (best effort)
  N-->>R: push "Visitor at gate"
  R->>S: Allow / Deny (opens deep link)
  S->>DB: decision RPC (locks row; first response wins; rejects if already decided/expired)
  DB-->>G: Realtime: status change
  G->>S: Check in / out
```

- The decision RPC locks the entry, checks the approver belongs to the unit, applies "first response wins" (PRD A-11), and writes the audit row in the same transaction.
- Push is **best effort**; the in-app inbox and the guard's realtime/polling updates are the reliable path. If Realtime is unavailable the guard UI polls every few seconds.
- Expiry (no response after timeout) is derived from `created_at + timeout` on read; the guard override requires a reason and writes an audit row (VIS-4).

### 10.3 UPI payment (BIL-6)

```mermaid
sequenceDiagram
  participant R as Resident
  participant S as Billing service
  participant DB as Postgres
  participant A as Admin
  R->>S: Pay Now (bill ids)
  S->>R: society UPI ID, QR, exact amount (computed on server)
  R->>R: pays in own UPI app
  R->>S: submit UTR (+ optional screenshot)
  S->>DB: create payment (Awaiting confirmation); UTR unique per society
  S->>A: notification (review queue)
  A->>S: Confirm or Reject (with reason)
  S->>DB: confirm RPC (ledger credit, allocate oldest-first, receipt number) in one transaction
  S->>R: notification + receipt (or rejection reason)
```

- A payment becomes Confirmed **only** through the confirm function called by an authorised admin; the function re-checks role, society and that the payment is still Awaiting confirmation, so a double click or two admins cannot confirm twice.
- A unique constraint on (society, UTR) blocks duplicate submissions (BIL-16). Screenshots go to a private bucket and are shown through short-lived signed links.
- Society UPI details are changed through one function that validates the UPI ID format, writes an audit row with old and new values, and notifies all admins and committee members; the payment screen shows the "last changed" date (BIL-15). Residents cannot alter the payee or amount shown.
- No money moves through the platform and no external payment service is called in MVP (PRD D-15). If a payment gateway is added later, it adds a webhook route and a new payment source without changing the ledger.

### 10.4 Bill generation (BIL-2)

Admin previews (read-only query computing per-unit totals) → confirms → one SQL function inserts bills, bill lines and ledger debits set-based, keyed by (unit, period, charge type); a job row records totals and failures; notifications are queued for residents after commit. Re-running is safe.

### 10.5 Module toggle (MOD-1..5)

Developer toggles → `set_module_state` function validates developer + MFA level, updates `module_configs`, writes audit → next request reads the new state → nav hides, actions/queries reject, jobs skip. Data is untouched (MOD-4).

### 10.6 Error and logging flow

Any server/client error → mapped to an `AppError` → logged (Section 14) with request ID, society, user, module, route → user sees a safe message plus reference ID → Sentry receives the same event (scrubbed) → developer finds it by reference ID in the Error Log Viewer (D-05).

---

## 11. API Architecture

There is **no public API** and no REST/GraphQL layer for the app's own UI in MVP (PRD out-of-scope: public APIs).

| Interface         | Mechanism                                 | Used for                                                                                                   |
| ----------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| UI reads          | Server Components calling module queries  | All page data                                                                                              |
| UI writes         | Server Actions                            | All mutations                                                                                              |
| Realtime          | Supabase Realtime channels (RLS-filtered) | Visitor/delivery status, inbox badge                                                                       |
| Webhooks in       | None in MVP                               | A signed webhook route is added only if a payment gateway or similar external callback is introduced later |
| Scheduled job     | Route Handler `POST /api/jobs/daily`      | Daily jobs; requires secret header + platform cron origin; rejects otherwise                               |
| Push subscription | Route Handler                             | Register/remove a device subscription for the signed-in user                                               |
| Client errors     | Route Handler                             | Receives client error reports (validated, size-capped, rate-limited)                                       |
| Files             | Route Handler                             | Issue signed URLs / stream receipt PDFs after permission check                                             |
| Health            | Route Handler                             | Uptime monitor; returns only status, no internals                                                          |

### 11.1 Action contract

Every Server Action returns a discriminated result: success with data, or failure with `{ code, message, fieldErrors?, referenceId? }`. Codes come from one shared catalogue (Section 14). Actions never throw to the UI for expected failures. Input is validated with the module's Zod schema on the server (client validation is a convenience).

### 11.2 Rules

- Route Handlers exist only where an external system or non-UI client calls us (cron, health, client errors) or where a streamed/binary response is needed.
- Every Route Handler: verifies its caller (signature, secret or session), validates input, applies rate limits where public, returns no stack traces.
- No endpoint accepts a society ID as authority; it is always checked against the session's memberships.
- If a public/partner API is later needed, add a versioned `/api/v1` with API keys and a separate permission model (Section 3, Future).

---

## 12. External Services and Integration Rules

Each integration sits behind **one adapter** in `core/integrations/<service>/` exposing a small internal interface, so providers are replaceable (PRD INT-2).

| Service                    | Adapter responsibility                                                                                                             | MVP            | Failure behavior                                                                                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email provider (Brevo)     | Send login codes (via Supabase Auth custom email settings) and receipts/alerts; verified sender domain (SPF/DKIM)                  | Yes            | Log + generic user message + resend guidance; code content never logged                                                                                                      |
| UPI payment link/QR        | Build the UPI link and QR from the society's stored details; no network call                                                       | Yes (billing)  | If details are missing: "Payment details not set up — contact your admin"; never guess a payee                                                                               |
| Web Push                   | Send to stored subscriptions, prune expired ones                                                                                   | Yes            | Best effort; failures logged at warning; inbox remains source of truth                                                                                                       |
| Object storage             | Upload, signed URL                                                                                                                 | Yes            | Per-file retry in UI                                                                                                                                                         |
| Sentry                     | Capture scrubbed events with request ID                                                                                            | Yes            | Never blocks a request                                                                                                                                                       |
| SMS / WhatsApp             | Future mobile OTP and critical alerts                                                                                              | No (post-MVP)  | Not built in MVP                                                                                                                                                             |
| Zoho Desk (P65, PRD D-103) | Create support tickets, upload screenshots, read status, delete a contact on erasure; refresh-token OAuth to the India data centre | Live; pausable | Ticket kept in Homeish as not sent; retry is atomically claimed, searches by Homeish UUID before create, then runs daily for 72 hours; deletion failure never blocks erasure |
| PDF generation             | Receipts/invoices (in-process)                                                                                                     | Yes (billing)  | Error with reference ID; data unaffected                                                                                                                                     |

Cross-cutting integration rules (PRD INT-1..3):

- Timeout on every outbound call (short, explicit), limited retries only for idempotent calls, all failures logged with request ID.
- If webhooks are introduced later: verify signature, store raw event ID for idempotency, process in a transaction, respond quickly.
- Secrets only from server environment; never sent to the client; rotated through the host's secret store.
- Integration code never contains business rules; services decide what to do with the outcome.

---

## 13. AI Architecture

**Not required for MVP or the PRD's P2 scope.** PRD explicitly excludes AI features and chatbots. No AI SDK, model keys, vector store or prompt infrastructure is added.

If a future need is approved (e.g., request categorisation, notice drafting), the rule is: AI runs behind a single server-side adapter, receives only minimal, non-sensitive, society-scoped data, its output is advisory (a human confirms), failures degrade to the non-AI path, and it never touches money, entry decisions or permissions. A separate architecture addendum and PRD change are required first.

---

## 14. Error Handling and Logging

### 14.1 Error model

One error taxonomy shared by all modules:

| Class                 | Examples                                     | User outcome                             | Logged as                                           |
| --------------------- | -------------------------------------------- | ---------------------------------------- | --------------------------------------------------- |
| `ValidationError`     | Bad input, missing field                     | Field-level messages                     | Not logged (or debug)                               |
| `AuthError`           | Not signed in, session expired, MFA required | Sign-in redirect / session-ended state   | info                                                |
| `PermissionError`     | Role or scope denied                         | "You don't have access"                  | warning (audit-worthy attempts to cross boundaries) |
| `ModuleDisabledError` | Module off                                   | Module-disabled page/banner              | info                                                |
| `SocietyStateError`   | Suspended/archived                           | Read-only banner                         | info                                                |
| `ConflictError`       | Already decided, duplicate bill, stale edit  | Specific explanation and next step       | info                                                |
| `NotFoundError`       | Missing or not visible record                | 404 state (no existence leak)            | info                                                |
| `RateLimitError`      | OTP/code attempts                            | Wait message with timing                 | warning                                             |
| `IntegrationError`    | Email/push failure                           | Retry or pending state per DESIGN.md 9.3 | error                                               |
| `InternalError`       | Anything unexpected                          | Error panel + reference ID               | error/critical                                      |

Expected failures are returned as results, not thrown. Anything unexpected is caught at the boundary (action, route handler, error boundary), converted to `InternalError`, logged, and shown with a reference ID. No silent fallbacks, no swallowed errors, no success-shaped defaults.

### 14.2 Logging (PRD LOG-1..8)

| Stream        | Storage                     | Content                                                                                                                                                               | Access                                                                      |
| ------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `error_logs`  | Postgres table              | Reference ID, timestamp, society, user, role, module, route/action, request ID, message, stack, severity, app version, device/browser, status (open/resolved/ignored) | Developer only (RLS + developer check)                                      |
| `audit_logs`  | Postgres table, append-only | Actor, action, entity, before/after, reason, request ID                                                                                                               | Developer; society admin/committee for their society (LOG-4, matrix in PRD) |
| Sentry        | External                    | Scrubbed exception events + alerts                                                                                                                                    | Developer                                                                   |
| Platform logs | Host logs                   | Request-level infrastructure logs                                                                                                                                     | Developer                                                                   |

- **Reference ID:** generated at error time, stored on the `error_logs` row and returned to the user (LOG-2). Short, human-copyable, non-guessable-enough to avoid enumeration use.
- **Request ID:** created in middleware, passed through actions, DB calls (as a setting/column), integration calls and logs (LOG-8).
- **Scrubbing (LOG-5):** a single scrubber removes OTPs, tokens, cookies, auth headers, payment data, full phone numbers (masked), document content and free-text PII fields before persistence or Sentry send.
- The log writer is **best-effort and non-throwing**: if logging fails, the request still completes its own error path and the failure is reported to Sentry/platform logs only. Logging must never create a new error.
- **Client errors:** an error boundary and global handler post to the client-error endpoint (validated, size-capped, per-session rate-limited); entries join the same `error_logs` stream with a `client` source.
- **Alerts:** Critical severity → Sentry alert and email to the developer (LOG-7).
- **Retention:** error logs 90 days, audit logs 2 years (PRD A-09), purged by the daily job.

---

## 15. Security Boundaries and Controls

| Area              | Control                                                                                                                                                                                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant isolation  | `society_id` on all tenant data; RLS on every table; CI check for tables without RLS; tests that attempt cross-tenant reads/writes (PRD success: zero leaks)                                                                                                           |
| Authorization     | Server-side only; permission map + RLS + SQL function checks (Section 8)                                                                                                                                                                                               |
| Authentication    | Email one-time code; developer email + password + MFA; enumeration-safe messages; attempt limits                                                                                                                                                                       |
| Input validation  | Zod at every boundary; DB constraints as the backstop; parameterised access only (no string-built SQL)                                                                                                                                                                 |
| Output safety     | React escaping by default; no raw HTML rendering of user text; CSV exports escape formula-leading characters (`=`, `+`, `-`, `@`)                                                                                                                                      |
| CSRF/session      | SameSite cookies, Server Actions origin checks, no state-changing GET                                                                                                                                                                                                  |
| Transport         | HTTPS only, HSTS                                                                                                                                                                                                                                                       |
| Headers           | Content Security Policy (strict, no unsafe inline beyond what the framework requires), frame-ancestors none, no sniffing, referrer policy, permissions policy (camera allowed for guard photo only)                                                                    |
| Secrets           | Host secret store; never in repo; separate keys per environment; service-role key only on the server and only in the privileged module                                                                                                                                 |
| Payments          | The app never handles money; UPI details changeable only by admins, audited, admins and committee notified, "last changed" shown to residents; payments confirmed only by admin action; duplicate UTR blocked by a database constraint; amounts computed on the server |
| Files             | Private buckets, signed expiring URLs, type/size validation, society-scoped paths, no executable types                                                                                                                                                                 |
| Rate limiting     | OTP requests/verifications, pre-approval code validation (brute-force guard), client-error endpoint, login; counters in Postgres (no extra infra). **[AD-05]** Confirm Postgres counters vs. a managed rate-limit service                                              |
| Personal data     | Minimum collection; masked phones in lists; no PII in logs; DPDP-aligned consent, export and deletion handled per PRD DAT-8; retention jobs                                                                                                                            |
| Auditability      | Money, role, module, override and export actions write audit rows in the same transaction                                                                                                                                                                              |
| Dependencies      | Lockfile committed; automated vulnerability alerts; no unvetted packages; updates through PRs with CI                                                                                                                                                                  |
| Developer console | Separate route/layout/cookie scope, MFA required, no impersonation, all actions audited, optional IP allow-list at the host if available                                                                                                                               |
| Backups           | Encrypted at rest by provider; restore drill before production launch                                                                                                                                                                                                  |

Threats specifically considered: cross-tenant ID tampering, role escalation via stale JWT claims (mitigated by membership re-checks), UPI-detail tampering (audited, committee notified), pre-approval code guessing, login-code flooding and email bombing (rate limits + per-email caps + provider quota alerts), double submission (idempotency), file-upload abuse, log injection (structured logging, scrubbing), and open redirects after login (allow-list of internal paths).

---

## 16. Environment Configuration

### 16.1 Environments

Approved hosting (PRD D-34, D-97; AD-15): `homeish` builds `main` and serves `homeish.vercel.app` and configured `<slug>-homeish.vercel.app` society hosts. `demo-homeish` builds `main` and serves the public demo at `demo-homeish.vercel.app`. `beta-homeish` builds `beta` and serves `beta-homeish.vercel.app` and `demo-beta-homeish.vercel.app`. All three use Vercel's Production target; beta is nevertheless a testing environment. Feature branches do not deploy. Societies are onboarded with `scripts/create-society.mjs` (`npm run society:create`; see [Operations](./OPERATIONS.md#society-onboarding)). It creates a database society with a matching `slug` through audited developer RPCs. The host opens only when its entry in `src/core/config/societies.ts` is `active` and `society_host_lookup` finds a non-archived society with that slug.

All three Vercel projects are Git-linked to `abhishek-r-patel/homeish` under `arp-dev`. `vercel.json` enables only `main` and `beta`; `scripts/vercel-ignore-build.mjs` builds `main` for `APP_DEPLOYMENT=shared` or `demo`, and `beta` for `APP_DEPLOYMENT=beta`. Keep Preview branch tracking off and automatic Production domain assignment on in all projects. GitHub rulesets require pull requests and passing checks before release-branch merges. `maplewood-homeish.vercel.app` is attached to `homeish` by owner approval and remains disabled until onboarding is separately approved. See [Deployment](./DEPLOYMENT.md#1-environments) for hosting details.

**Region (owner confirmed 2026-11-25):** Vercel server-side functions use Mumbai (`bom1`) via the top-level `regions` setting in `vercel.json`; all Supabase projects use South Asia/Mumbai (`ap-south-1`). New Homeish projects must follow the same region pattern. The Vercel setting applies on the next deployment; static assets continue to use Vercel's global network. Supabase regions cannot be changed in place, so a future project must be created in Mumbai; moving an existing project requires a migration.

`APP_DEPLOYMENT` selects `shared`, `demo` or `beta`; `APP_BASE_DOMAIN` defines the parent host. `core/config/host-routing.ts` accepts exact known flat hosts and provider-supplied deployment aliases only. Localhost variants are accepted only outside Vercel. Proxy rejects unknown hosts before app routes; dynamic rendering and private/no-store responses prevent cross-host page caching. Page rendering resolves the host again rather than trusting a client-supplied tenant header. This is entry routing only: future authenticated operations still require membership checks and RLS.

Maplewood stays reserved and disabled. Its host (shared project only) renders a noindexed "not open yet" page and returns 404 for every other path. An `active` society host serves sign-in for its matching non-archived society and never the developer console. Both demo hosts serve the six-role picker and real app for labelled synthetic societies only. Each demo's developer portal manages its own reset schedule and queued file cleanup. The public demo opened on 2026-12-08; full owner acceptance testing remains open. Beta shows a noindexed marketing page labelled Beta and uses only active `homeish-testdb`; the project was resumed for P69–P71 on 2026-12-18. Production society data is never copied down.

| Environment    | Purpose                                                   | Backend                                                                                                                                  | Data                       |
| -------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Local          | Development                                               | Shared non-production Supabase project `homeish-testdb` (free tier, Mumbai), managed with the Supabase CLI; never production **[AD-13]** | Synthetic seed             |
| Preview        | Entry-page scaffold or future explicitly enabled previews | None for scaffold; isolated synthetic backend before workflows                                                                           | Synthetic                  |
| Staging / beta | Pre-release UAT on the beta branch/project                | The same `homeish-testdb` project (AD-13), connected and P61 seeded                                                                      | Synthetic                  |
| Demo (public)  | Public working demo (P61, D-97)                           | `homeish-demo` project, opened 2026-12-08; served by its own Vercel project `demo-homeish` (`main`) **[AD-14, AD-15]**                   | Synthetic only, resettable |
| Demo (beta)    | UAT and beta demo (P61, D-97)                             | `homeish-testdb`, demo-labelled societies only; served by `beta-homeish` on `demo-beta-homeish.vercel.app` **[AD-15]**                   | Synthetic only, resettable |
| Production     | Live societies                                            | `homeish-live` project; paid plan once a society pays **[AD-06, AD-14]**                                                                 | Real; never copied down    |

For current availability, see [deployment evidence](./DEPLOYMENT.md#1-environments). Production uses `homeish-live`, the public demo uses `homeish-demo`, and connected local development, beta and beta demo use `homeish-testdb` when that project is resumed (AD-13, AD-14). Email sender settings are separate per environment, and each Vercel project reports to the Sentry project of the same name. Each Vercel project holds one database's keys under the normal variable names: `homeish` live, `demo-homeish` `homeish-demo`, `beta-homeish` testdb. The beta demo shares beta's database and needs no new keys.

### 16.2 Configuration variables (names only; values live in the host secret store)

| Group               | Variables                                                                                                                             | Client-exposed?                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| App                 | App base URL, environment name, app version (build-injected)                                                                          | Partly (environment name, version) |
| Supabase            | Project URL, anon/publishable key, **service-role key**, database URL (migrations/tests only)                                         | URL + anon only                    |
| Email (Brevo)       | SMTP credentials or API key (also entered in Supabase Auth's custom email settings), verified sender address, developer alert address | No                                 |
| Push                | VAPID public key, **VAPID private key**, contact address                                                                              | Public key only                    |
| Observability       | Sentry DSN (client + server), auth token (CI)                                                                                         | DSN only                           |
| Society UPI details | Not environment variables: stored per society in the database and edited by the RWA admin (PRD BIL-15)                                | n/a                                |
| Jobs                | Job endpoint secret                                                                                                                   | No                                 |
| Feature             | Not environment variables: limits, retention periods and defaults are code constants and per-society settings (API 11)                | No                                 |

Rules:

- One **validated config module** (`core/config`) reads and validates all variables at startup/build with a schema; missing or malformed values fail fast with a clear message.
- Only variables explicitly marked public are available to browser code (a naming convention enforces this).
- A committed example file lists variable names with placeholders, never real values.
- Local values per database live in ignored profile files `.env.<profile>.local` (`.env.testdb.local` for `homeish-testdb`, `.env.demo.local` for `homeish-demo`; `.env.live.local` exists only as the source for host secrets and the loader refuses it, AD-14), loaded by `scripts/with-env.mjs` (`npm run dev:testdb`, `npm run env -- <profile> <command>`). A profile must list every name in the example file so values never mix across databases. Hosted environments use the host secret store, not profile files.
- Per-society business settings (timeouts, due day, reminder schedule, late fee) are **data** in `module_configs`, not environment variables (MOD-3, MOD-6).

---

## 17. Observability and Operations (MVP-level)

- Uptime check against the health endpoint (alerts to the developer).
- Sentry for errors/performance sampling at a low rate; platform logs retained per host plan.
- Developer Health page (D-07) is built from `error_logs` aggregates; no separate metrics system.
- Email provider quota and bounce alerts configured at the provider.
- Runbook basics (written in a later OPERATIONS.md): how to find an error by reference ID, restore a backup, rotate a secret, disable a module for a society, suspend a society.

---

## 18. Testing Approach

| Level         | Tool                                                                                                                                       | Scope                                                                                                                                                                                                                                                  | Gate                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Static        | TypeScript strict, ESLint, formatter                                                                                                       | Whole repo                                                                                                                                                                                                                                             | Every PR                                           |
| Unit          | Vitest                                                                                                                                     | Pure logic: money, date/timezone, late-fee and allocation rules, permission map, Zod schemas, error mapping, scrubber                                                                                                                                  | Every PR                                           |
| Database      | Vitest on a disposable local PostgreSQL 17 with a Supabase auth/roles stand-in; a fresh migrated database per test file, locally and in CI | **RLS and SQL functions**: tenant isolation, role matrix cells, module-disabled denial, bill uniqueness, ledger immutability, visitor decision race (first response wins), duplicate-UTR rejection, idempotent payment confirmation, no negative stock | Every PR and main push                             |
| Integration   | Vitest on disposable PostgreSQL 17, never shared TestDB                                                                                    | Services with database behaviour and fake external adapters (email, push); approved hosted Auth checks are separate                                                                                                                                    | Every PR and main push                             |
| E2E           | Playwright (phone and desktop viewports)                                                                                                   | Key journeys per module (PRD Section 6), module toggle on/off, error/empty/loading states, offline banner                                                                                                                                              | Focused locally; full suite on PRs and main pushes |
| Accessibility | axe in Playwright + manual keyboard/screen reader (TalkBack, VoiceOver)                                                                    | DESIGN.md Section 14 and 15                                                                                                                                                                                                                            | Manual pass per module UAT                         |
| Security      | Dependency audit, secret scanning (Gitleaks), CodeQL, RLS-presence check, header check                                                     | CI                                                                                                                                                                                                                                                     | Every PR                                           |
| Payment       | UPI flow: submit, duplicate UTR, confirm, reject and resubmit, double-click confirm, UPI-detail change audit and notification              | Billing module                                                                                                                                                                                                                                         | Before billing release                             |
| Manual UAT    | Pilot society checklist per module                                                                                                         | Real device on low-end Android and iOS Safari                                                                                                                                                                                                          | Per module release                                 |

Rules:

- **Permission matrix tests are generated from the same map the app uses**, so a new capability without an allow/deny test fails CI.
- Test data is synthetic; fixtures never contain real phone numbers or production dumps.
- Time-dependent code receives a `Clock` (`src/lib/clock.ts`) instead of reading the system time; tests use the controllable clock in `tests/fixtures/test-clock.ts`.
- Automated tests use fakes for external services. Hosted smoke checks are separate and need explicit approval. Full database and browser suites run in four shards each on PRs and pushes to `main`, not nightly on staging. See the [release gates](./DEPLOYMENT.md) for CodeQL and branch-specific checks.
- A module is releasable only when its acceptance criteria (PRD), design acceptance checklist (DESIGN.md Section 15) and the tests above pass.

---

## 19. Deployment Approach

### 19.1 Pipeline

```mermaid
flowchart LR
  FEATURE[Feature branch] --> PRB[Pull request to beta]
  PRB --> CI[Focused local checks complete<br/>CI: checks, 4 database shards,<br/>4 e2e shards, CodeQL, release-path]
  CI -->|pass| BETA[Merge beta<br/>apply TestDB migrations first when required]
  CI -->|fail| FEATURE
  BETA --> VERIFY[Beta deployment, integrity and hosted UAT]
  VERIFY -->|owner approves promotion| PRM[Pull request beta to main]
  PRM --> MAIN[Required checks pass<br/>apply live migrations, merge and deploy main]
  MAIN --> PROD[Production health check + smoke + monitoring]
```

- **Migrations before code**: backward-compatible migrations (add before use, remove after) so the app can roll back independently of the database. Destructive changes are split across two releases. The redesign starts from empty databases instead of upgrading older data ([DEPLOYMENT Section 3](./DEPLOYMENT.md#3-database-migrations)).
- **Rollback**: normally redeploy the previous redesign app build; database rolled forward with a corrective migration (never edited in place). D-99 makes the redesign's first live release the lowest rollback point. Builds from before that fresh start cannot run against its schema, so rollback below it means fix forward. Later redesign builds retain support for saved settings keys and `admin_only` folder audiences; older code is never made safe by widening private data. Backups are the last resort.
- **Feature release by module**: a new module ships dark (disabled for all societies), is enabled for a pilot society by the developer, then for others (PRD Section 14 release gating). The module toggle doubles as the feature flag; no separate flag service.
- **Scheduled job**: platform cron calls the daily job endpoint with the secret header; failures log to `error_logs` and Sentry.
- **Domain and TLS**: the [three Vercel projects](./DEPLOYMENT.md#1-environments) use managed certificates and flat hostnames. Beta and its demo share a project; the public demo is separate from production. Real society activation needs separate approval (D-34, AD-15).
- **Supabase plan** (AD-06 as amended, DBD-4): live starts on the free plan without provider backups. A verified independent nightly backup is required from the first live society. Upgrade for provider backups by the first paying society, or sooner if all three projects must stay active.

### 19.2 First-society go-live checklist (summary)

Production project created and backups verified → sender email domain verified (SPF/DKIM) and login email tested → society admin enters UPI details → secrets set → migrations applied → developer account with MFA created → society created with only ready modules enabled → admin invited → pilot UAT → monitoring and alerts confirmed.

---

## 20. Non-Functional Mapping

| PRD NFR                      | How the architecture meets it                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| NFR-1 Platform               | Responsive PWA, one codebase                                                                  |
| NFR-2 Performance            | Indexed tenant queries, set-based SQL for heavy work, Server Components, small client bundles |
| NFR-3 Availability           | Managed hosting/DB; gate flows rely on few moving parts; Realtime has polling fallback        |
| NFR-4 Scalability            | Shared DB with tenant indexes; scale-up path in Section 3                                     |
| NFR-5 Multi-tenancy          | `society_id` + RLS (Section 8.3)                                                              |
| NFR-6 Security               | Section 15                                                                                    |
| NFR-7 Privacy                | Minimal data, scrubbing, retention, masked display                                            |
| NFR-8 Payments               | UPI direct to society, admin confirmation, duplicate-UTR block, audited UPI details           |
| NFR-9 Data integrity         | Append-only ledger/audit, constraints, UTC timestamps                                         |
| NFR-10 Backup                | Provider daily backups, restore drill                                                         |
| NFR-11 Observability         | Section 14 and 17                                                                             |
| NFR-12 Accessibility/low-end | Server rendering, light client JS, DESIGN.md requirements                                     |
| NFR-13 Localisation          | Strings externalised, font fallback ready                                                     |
| NFR-14 Compatibility         | Latest 2 browser versions, Android 9+, iOS 15+ (push needs installed PWA on supported iOS)    |
| NFR-15 Offline               | Not supported; explicit offline state                                                         |
| NFR-16 Testing               | Section 18                                                                                    |
| NFR-17 Maintainability       | Module folders + registry, thin actions, single privileged module                             |
| NFR-18 Cost control          | Managed services, no extra infrastructure                                                     |

---

## 21. Assumptions Register (Architecture)

| ID    | Assumption                                                                                                                                                                                                                                                              |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AA-01 | Guards use the installed PWA on an Android phone/tablet with camera and Web Push support                                                                                                                                                                                |
| AA-02 | Developer sessions are shorter than society sessions and require recent MFA                                                                                                                                                                                             |
| AA-03 | One parent product domain with marketing, demo and society subdomains (D-34); beta has a separate project/branch; developer console remains isolated by path/cookie scope or subdomain. Until a custom domain exists these are flat `-homeish.vercel.app` names (AD-15) |
| AA-04 | Society count and size stay within PRD NFR-4 for the first year; one database instance suffices                                                                                                                                                                         |
| AA-05 | Realtime delivers status in under ~5 seconds; polling fallback covers outages                                                                                                                                                                                           |
| AA-06 | Brevo's sending limits (and Supabase's custom email settings) support the expected login-code volume; a paid plan may be needed as societies grow                                                                                                                       |
| AA-07 | The sender email domain can be verified (SPF/DKIM) before go-live                                                                                                                                                                                                       |
| AA-08 | The developer is the sole operator for MVP; no on-call rotation tooling needed                                                                                                                                                                                          |

---

## 22. Decisions Requiring Your Approval

| ID    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Recommendation                                                                                                                                                                                                         | Priority |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| AD-01 | Stack: Next.js + Supabase + Vercel (TypeScript, Tailwind)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | **Approved 2026-11-09**                                                                                                                                                                                                | Closed   |
| AD-02 | Daily scheduler only + lazy expiry (no minute-level cron)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | **Approved 2026-11-09:** daily recurring jobs; visitor approvals remain real-time                                                                                                                                      | Closed   |
| AD-03 | No ORM; SQL migrations + generated types + RPC for transactional operations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | **Approved 2026-11-09:** SQL migrations and generated types, no ORM                                                                                                                                                    | Closed   |
| AD-04 | Payments: UPI direct to society, admin confirms (PRD D-14/D-15/D-32)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | **Approved 2026-11-09**                                                                                                                                                                                                | Closed   |
| AD-05 | Rate limiting with Postgres counters (no extra service)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | **Approved 2026-11-09:** hashed counters in Postgres                                                                                                                                                                   | Closed   |
| AD-06 | Use paid lowest tiers for production (backups, no pausing); free tier only for local/staging/demo with synthetic data. **Amended 2026-11-09 (owner):** production (`homeish-live`) starts on the free plan in the same organisation, kept paused until needed, and is upgraded to the paid plan when the first society starts paying. Owner accepts that the free plan has no automatic provider backups until then; our own nightly off-site copy (DATABASE DBD-4) must run from the first live society                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | **Approved 2026-11-09; amended 2026-11-09**                                                                                                                                                                            | Closed   |
| AD-07 | Web Push (own VAPID) instead of FCM/OneSignal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | **Approved 2026-11-09:** browser push with Homeish keys; PWA install required on supported iPhones                                                                                                                     | Closed   |
| AD-08 | Email login codes via Brevo through Supabase custom email settings (PRD D-03/D-28); SMS later                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | **Approved 2026-11-09**                                                                                                                                                                                                | Closed   |
| AD-09 | Module enforcement in both service layer and RLS                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | **Approved 2026-11-09:** check in the app and database                                                                                                                                                                 | Closed   |
| AD-10 | Keep Radix primitives for accessible dialogs/popovers/tabs only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | **Approved 2026-11-09:** use only when native controls are not sufficient. **Superseded 2026-12-02 by DESIGN DD-15:** React Aria Components (through BoardUI's free components) from P62.14; Radix was never installed | Closed   |
| AD-11 | Login methods pluggable; email is the unique identity, mobile optional (PRD A-34/A-35)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | **Approved 2026-11-09** (per your answer)                                                                                                                                                                              | Closed   |
| AD-12 | Shared gate account uses a guard roster recorded on each entry; name-pick or PIN chosen by RWA admin (PRD CORE-16, D-30)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | **Approved 2026-11-09**                                                                                                                                                                                                | Closed   |
| AD-13 | Docker Desktop cannot be installed on the developer machine, so one free Supabase project, `homeish-testdb` (South Asia/Mumbai, ref `oqyagsabodaueghtrocv`, created 2026-11-09), replaces the local Docker stack and is shared by development and staging/beta. Synthetic data only; never production. The original shared automated-test arrangement is superseded by [the database testing rule](./AGENTS.md#11-database-and-api-access): automated tests use disposable PostgreSQL only. Hosted checks, seeds, resets and migrations require explicit approval. Created with automatic table exposure off (grants come only from migrations). The Supabase CLI is a project dev dependency. The local stack remains supported if Docker becomes available                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | **Approved 2026-11-09**                                                                                                                                                                                                | Closed   |
| AD-14 | Three Supabase projects, all South Asia/Mumbai, in the owner's organisation, created 2026-11-09 with automatic table exposure off: `homeish-testdb` (ref `oqyagsabodaueghtrocv`; development, approved manual checks, staging/beta, per AD-13), `homeish-demo` (ref `iauusmylbymplqtheinp`; synthetic showcase data only, resettable) and `homeish-live` (ref `yhwadldjeyirkgbmoctb`; all onboarded societies, D-24). Demo and live originally stayed paused until their phases needed them (the free plan can require active-project rotation). Supabase allows a paused free project to be restored from the dashboard for 1 year (Supabase "Upgrading → Time limits"; an earlier 90-day figure was outdated); the dashboard shows both `homeish-demo` and `homeish-live` as resumable until **14 Dec 2027** (checked 2026-11-09). After that only a backup download/restore into a new project is possible. Schema changes roll out testdb → demo → live through migrations only; live migrations run only from CI after approval, never from the developer laptop. Owner override (2026-11-09): live keys are also kept in the git-ignored `.env.live.local` on the developer laptop, solely as the source for filling GitHub/Vercel secrets; `scripts/with-env.mjs` refuses the `live` profile so nothing runs against live locally. Demo seed/reset scripts refuse to run unless the target project ref is `homeish-demo`'s. The demo gets its own Vercel project `demo-homeish` holding demo keys only, so the shared `homeish` deployment never holds demo credentials (deployment mode and host wiring are built with the database-backed demo). **Amended 2026-11-25 (PRD D-97, AD-15):** demo seed/reset scripts also accept local PostgreSQL and `homeish-testdb`, and act only on demo-labelled societies and reserved demo accounts there. `demo-homeish` stays a separate project holding demo keys only (AD-15). **Amended 2026-12-08 (owner):** live and demo were activated and testdb was paused; installed-live migrations run only through the manual Live Migrate workflow (DEPLOYMENT 3). **Rotated 2026-12-09:** testdb was resumed for P67/P68 verification, then paused again after live/demo were restored for the main promotion and both hosted health endpoints passed. **Amended 2026-12-22 (owner):** the [laptop switch script](./LOCAL_SETUP.md#3-supabase-projects) may pause or resume any selected combination of the three Homeish projects, replacing the earlier live/testdb-only rotation. It previews changes before owner approval, requires separate confirmation for pausing active live, and waits for pauses before checking capacity and starting resumes. The default configurable limit is two active Homeish projects; Supabase enforces the actual quota. It uses a project-scoped token from the shell or the git-ignored `.env.supabase.local` and calls the Management API only for project status, pause, restore and service health. The script does not read or write database data; live data access and migrations remain CI-only. | **Approved 2026-11-09; amended 2026-11-25, 2026-12-08, 2026-12-09 and 2026-12-22**                                                                                                                                     | Closed   |
| AD-15 | Working demo hosting (PRD D-97, P61). Three Vercel projects, each holding one database's keys: `homeish` (`main`; website and live societies; `homeish-live`), `demo-homeish` (`main`; public demo; `homeish-demo`) and `beta-homeish` (`beta`; beta and the beta demo; `homeish-testdb`). The beta demo is a second address on `beta-homeish` that offers "Try as" for testdb's demo societies; it shares beta's database, so no address-based database switch exists anywhere. `APP_DEPLOYMENT=demo` marks `demo-homeish`, and the build gate builds `main` for both `shared` and `demo`. Addresses are flat (`homeish`, `beta-homeish`, `demo-homeish`, `demo-beta-homeish` and `<slug>-homeish`, all `.vercel.app`), because Vercel refused new nested free addresses on 2026-11-25; host routing keeps them in one list so a custom domain later is a configuration change. Each project answers only its own addresses. An earlier same-day draft served the public demo from `homeish` with a host-based database switch; the owner replaced it with this layout                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | **Approved 2026-11-25; revised the same day**                                                                                                                                                                          | Closed   |

Closed on 2026-11-09: D-02, D-03, D-06, D-14/D-15/D-16, D-23, D-24, D-25, D-28, D-30, D-31, D-32. Schema details are in DATABASE.md.

---

## 23. Out of Scope (Architecture)

- Microservices, message queues, event buses, Kubernetes, containers beyond local tooling
- Separate API gateway, public/partner APIs, GraphQL
- ORM layer, cache layer (Redis), search engine, data warehouse
- Multi-region deployment, per-society databases (until a trigger in Section 3)
- AI/ML infrastructure
- Native mobile apps and offline sync
- White-label domains per society
- Developer impersonation and in-app subscription billing
