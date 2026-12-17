# SocietyOS — Product Requirements Document
**File:** docs/PRD.md · **Version:** 1.0 · **Date:** 2026-12-14 · **Status:** Ready for build
**Working name:** SocietyOS (rename freely; code uses `societyos` prefix)
**Owner:** Solo developer + AI coding agents

## Table of Contents
- §0 How to use this document
- §1 Vision, Goals, Non-Goals, Positioning
- §2 Personas
- §3 Auth, Roles & Permission Matrix (M02)
- §4 Packaging: Tiers & Module Flags (M04)
- §5 Society Operations Calendar (daily/monthly/yearly/ad-hoc)
- §6 Module Specifications M01–M43
- §7 Billing & Accounting Engine — Deep Spec
- §8 Google Drive Vault — Deep Spec + Backups
- §9 Architecture, Free-Tier Stack, Cron Registry
- §10 Database Schema
- §11 API Design
- §12 Notifications
- §13 Security, Privacy, Compliance
- §14 NFRs & UX
- §15 Marketing Site & Demo Sandbox
- §16 Engineering Foundations
- §17 Delivery Plan
- §18 Prerequisites Checklist
- §19 Risks & Mitigations
- §20 Open Questions

---

## 0. How to use this document (for humans AND AI agents)

- Every module has an ID (`M01`…`M43`). Every functional requirement is `Mxx-FRn`. Every acceptance criterion is `Mxx-ACn`.
- To assign work: give the agent §9 (Architecture), §10 (Schema), §11 (API conventions), §13 (Security) + the specific module section + its acceptance criteria. That is a complete task context.
- Build order is in §17. Definition of Done is in §17.4. Do not skip RLS tests (§16.3).
- Currency: INR, stored as **integer paise (bigint)**. Timezone: `Asia/Kolkata` default, per-society override. Locale: `en-IN`, `hi-IN` at launch.
- "Society" = apartment complex / gated villa community / co-op housing society (India-first, generic enough for global later).
- Hard rule: **no paid services**. Every dependency must have a free tier sufficient for beta scale (§9.2–9.3).

---

## 1. Vision, Goals, Non-Goals

### 1.1 Vision
One SaaS that runs the **entire operational, financial, and governance life of a residential society** — gate to ledger to elections to committee handover — at **₹0 infrastructure cost** until meaningful scale, with a public marketing site and a fully-loaded live demo.

### 1.2 Goals
| # | Goal | Metric |
|---|------|--------|
| G1 | Feature parity with MyGate / NoBrokerHood / ADDA **plus** governance & finance depth they lack | Module matrix §4 covers 43 modules |
| G2 | A society goes live in < 7 days, self-serve | Onboarding wizard completion rate > 70% |
| G3 | ₹0 fixed infra cost | All tools on free tiers (§9.2) |
| G4 | Zero file-storage cost | Per-society Google Drive vault (§8) |
| G5 | Trust: auditable money & votes | Immutable audit log, maker-checker, secret ballot |
| G6 | Works for every stakeholder, not just residents | 16 roles (§3) incl. guards, CA, auditor, vendors, trainers |

### 1.3 Non-goals (v1) — explicitly out of scope, hooks kept
- Native iOS/Android apps (PWA first; Capacitor wrap later is free).
- Face recognition / ANPR / boom-barrier hardware (webhook interface reserved in M10).
- SMS & WhatsApp (paid). Web-push + email + optional free Telegram bot instead.
- Phone-number masking / cloud telephony (paid). Guard sees resident number only if resident opts in; otherwise in-app approval + guard dials from own phone.
- Native payment gateway integration (per-txn fees). **UPI-first** design (§7.6); society can later plug its own Razorpay/Cashfree keys (module flag `payments_pg`, BYO account = no cost to platform).
- GST e-invoicing (IRN), TDS e-filing. We produce CA-ready exports; filing stays with the CA.
- CCTV/NVR storage.

### 1.4 Competitive positioning
| Capability | MyGate | NoBrokerHood | ADDA | **SocietyOS** |
|---|---|---|---|---|
| Gate/visitor/delivery/daily-help | ✅ | ✅ | ✅ | ✅ M10–M13 |
| Maintenance billing & accounting | partial | partial | ✅ | ✅ full engine, budget-driven, all heads M30–M34 |
| AMC / assets / inventory / meters | ✗ | ✗ | partial | ✅ M37, M39, M40 |
| Elections (secret ballot) / AGM / resolutions | ✗ | ✗ | partial | ✅ M19 |
| Committee handover with sign-off | ✗ | ✗ | ✗ | ✅ **M35 (unique)** |
| Major works with capped budget & levy | ✗ | ✗ | partial | ✅ M38 |
| External trainer two-sided billing | ✗ | ✗ | ✗ | ✅ **M23 (unique)** |
| Auditor/CA read-only portal + audit pack | ✗ | ✗ | partial | ✅ M34 |
| Society owns its documents (their own Google Drive) | ✗ | ✗ | ✗ | ✅ **M08 (unique, zero lock-in)** |
| Data export / import from competitors | ✗ | ✗ | partial | ✅ M05 (CSV switch-kit) |
| Price | freemium + ads | freemium + ads | paid | free tier + honest tiers, no ads |

**Wedge message:** "Your society's data lives in *your* Google account. Your books are auditable. Your committee handover takes one click."

---

## 2. Personas (summary — full RBAC in §3)

1. **Owner** — pays dues, votes, books amenities, raises complaints, grants tenant/visitor access, requests NOC, views society finances (transparency level configurable).
2. **Tenant** — day-to-day app user; pays occupancy heads if configured; limited governance rights.
3. **Family member** — sub-profile under a flat; approvals & bookings; no finance.
4. **Association Admin (Chairman/Secretary)** — runs everything, approvals, notices, elections.
5. **Treasurer** — billing, receipts, vendor payouts (maker-checker), budgets.
6. **Committee Member** — scoped admin powers.
7. **Read-only Association Viewer** — sees dashboards/minutes/reports, changes nothing.
8. **Auditor / CA** — read-only finance + exports + TDS/GST summaries; scoped to financial years.
9. **Security Guard** — gate PWA: visitors, deliveries, daily-help attendance, patrols, SOS, material gate-pass; works offline.
10. **Housekeeping Supervisor** — checklists, area audits, staff attendance, consumable stock.
11. **Society Staff (employee)** — attendance, tasks, advances.
12. **Vendor** — portal: quotes, POs, submit bills, payment status.
13. **External Trainer** — portal: class schedule, attendance, amenity invoices from society.
14. **Returning Officer** — temporary elevated role for elections only.
15. **Platform Owner (developer)** — super-admin console: societies, tiers, flags, demo, health.
16. **Prospect (public)** — marketing site + demo personas.

---

## 3. Auth, Roles & Permission Matrix (M02)

### 3.1 Model
- Supabase Auth: email OTP (via Brevo SMTP) + magic link. Optional Google sign-in (free).
- A user has **one profile**, many **memberships**: `(user_id, society_id, role, flat_id?, status)`. Society switcher in header.
- Membership lifecycle: `INVITED → ACTIVE → SUSPENDED → ENDED` (move-out ends membership, keeps history).
- Roles are an enum; per-user **permission overrides** (grant/revoke single permissions) for edge cases. Time-boxed roles supported (`valid_until`) → Returning Officer, election-window auditor access.

### 3.2 Role × capability matrix (C=create, R=read, U=update, A=approve, – = none)

| Capability | ADMIN | TREASURER | COMMITTEE | VIEWER | AUDITOR/CA | OWNER | TENANT | FAMILY | GUARD | HK-SUP | STAFF | VENDOR | TRAINER |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Society settings, flags | C/R/U | R | R | R | – | – | – | – | – | – | – | – | – |
| Members & flats | C/R/U | R | R | R | – | R own | R own | R own | R limited¹ | – | – | – | – |
| Visitors/gate | R all | R | R | R | – | A own flat | A own flat | A own flat | C/R/U | – | – | – | – |
| Daily help registry | C/R/U | R | R | R | – | C own help | R | R | R/attendance | – | – | – | – |
| Complaints | C/R/U/A | R | R/U | R | – | C/R own | C/R own | C | R assigned | R/U assigned | R assigned | R assigned | – |
| Notices/polls/events | C/R/U | C/R | C/R | R | R | R (+C events if allowed) | R | R | R | R | R | – | – |
| Elections | C/R/U² | R | R² | R | R | vote (owner) | – | – | – | – | – | – | – |
| Invoices/billing config | R | C/R/U | R | R | R | R own | R own³ | – | – | – | – | – | – |
| Receipts/payments | R | C/R/U | R | R | R | C mark-paid | C mark-paid | – | – | – | – | – | – |
| Vendor bills & payouts | A | C/R/U | A⁴ | R | R | – | – | – | – | – | – | C own bills | – |
| Budgets | A | C/R/U | A | R | R | R⁵ | R⁵ | – | – | – | – | – | – |
| Financial reports | R | R | R | R | **R + export** | R⁵ | – | – | – | – | – | – | – |
| Documents vault | C/R/U | C/R finance | R | R | R finance | R public docs | R public docs | R public | – | – | – | R own | R own |
| NOC | A | R dues | A | R | – | C request | – | – | – | – | – | – | – |
| Amenities/bookings | C/R/U/A | R | R | R | – | C/R own | C/R own | C | – | – | – | – | R own sessions |
| Handover | C/A | C | A | R | R | R summary | – | – | – | – | – | – | – |
| Audit log | R | R finance | R | R | R finance | – | – | – | – | – | – | – | – |

¹ Guard sees flat + resident name + approval status only (no phone unless opted-in).
² Only Returning Officer role during election window.
³ Tenant sees invoices only if head liability = TENANT/OCCUPANT.
⁴ Approvals above threshold.
⁵ Only if society enables `finance_transparency` (default: summary-level for residents, full for committee).

**M02-FR1** Invite via email/link/QR; bulk invite CSV.
**M02-FR2** One user, multiple societies + multiple flats (owner of 2 flats = 2 memberships, votes per flat).
**M02-FR3** Role changes are audited and require ADMIN.
**M02-FR4** Session: JWT 1h, refresh 30d; guard device binding (device fingerprint + admin approval of new guard devices).
**M02-FR5** Deactivated member loses access instantly (RLS reads membership status).
**M02-FR6** Family sub-accounts managed by primary resident.
**M02-FR7** Vendor/Trainer accounts are sandboxed to their own records only.

---

## 4. Packaging: Tiers & Module Flags (M04)

Every module is a **feature flag** evaluated per society: `feature_flags(society_id, module_key, enabled, source: TIER|OVERRIDE|BETA)`. Platform owner can override any flag per society (beta deals, kill switch). UI hides disabled modules entirely (nav, routes, APIs return `403 MODULE_DISABLED`). During public beta: **all societies get ELITE free**; tiers activate at GA. SaaS subscription collection itself is UPI/bank-transfer to developer + manual tier set (reuses M31 mechanics) — no paid billing tool.

| Module | FREE (≤30 flats) | ESSENTIALS | PRO | ELITE |
|---|---|---|---|---|
| M01 Tenancy/property, M02 RBAC, M03 Directory, M05 Onboarding, M06 Notifications, M07 Audit, M08 Drive vault, M09 Demo | ✅ | ✅ | ✅ | ✅ |
| M10 Visitors, M12 Parcels, M14 SOS, M17 Notices | ✅ | ✅ | ✅ | ✅ |
| M11 Daily help, M13 Guard ops, M15 Parking | basic¹ | ✅ | ✅ | ✅ |
| M16 Helpdesk | ✅ (no SLA) | ✅ | ✅ | ✅ |
| M18 Polls, M20 Events, M24 Forum, M27 Pets/vehicles | ✅ | ✅ | ✅ | ✅ |
| M25 Marketplace, M26 Services directory | – | ✅ | ✅ | ✅ |
| M30 Billing, M31 Payments/recon | manual invoices² | ✅ | ✅ | ✅ |
| M19 Elections/AGM, M21 Donations, M22 Bookings, M23 Trainers, M28 Move/transfer, M29 NOC | – | – | ✅ | ✅ |
| M32 Accounting/payouts, M33 Budget/true-up, M36 Vendors/RFQ, M37 AMC, M39 Assets/inventory, M40 Meters, M41 Staff/HK, M42 Compliance, M43 Committee workspace | – | – | ✅ | ✅ |
| M34 Auditor portal, M35 Handover, M38 Major works, API access, white-label logo/name, priority support | – | – | – | ✅ |

¹ basic = registry + entry log, no attendance analytics/substitutes.
² FREE = treasurer creates simple flat-rate invoices manually; no engine/budget.
**DEMO society:** all flags ON, seeded, resets nightly (§15).

---

## 5. Society Operations Calendar — daily / monthly / yearly / ad-hoc coverage

| Cadence | Task | Module | Automation (job IDs §9.4) |
|---|---|---|---|
| **Daily** | Visitor/delivery/guest entry-exit, daily-help attendance, guard shifts & patrols, parcel desk, SOS, complaints intake, amenity bookings, HK checklists, staff attendance, parking violations | M10–M16, M22, M41 | J06 digest, J07 SLA escalation, J08 patrol-miss alerts, J12 photo purge |
| **Monthly** | Generate maintenance invoices (all heads), send + reminders (pre-due, due, overdue), payment recon vs bank CSV, late fees/interest, vendor bill approval + payouts, TDS/GST capture, monthly expense & income reports, meter readings → usage bills, AMC scheduled visits, payroll inputs, inventory reorder check, treasurer month-close & FY lock | M30–M34, M36–M41 | J01 invoices, J02 reminders, J03 late-fees, J04 AMC visits, J05 month-close pack, J09 meters reminder, J10 stock alerts |
| **Yearly** | Annual budget → per-flat maintenance projection, budget approval & publish, FY true-up (surplus/deficit), AGM scheduling + minutes, elections, auditor audit pack + CA exports, insurance/AMC/statutory renewals, corpus & sinking fund statements, committee handover (per term), archive & purge per retention policy | M33, M19, M34, M35, M37, M42 | J05 FY pack, J11 compliance reminders (60/30/7d), J13 archive, J14 backup verify |
| **Ad-hoc** | Move-in/out, tenant switch, owner sale/transfer, NOC (sale/rent/reno/loan/pet), major repair project with capped budget + special levy, RFQ→PO→work order, events & donation drives, group classes by external trainer, polls/opinion votes, rulebook amendments, emergency alerts, dispute/incident handling, document requests | M18–M23, M28–M29, M36, M38, M42 | event-driven outbox (J06) |

---

## 6. Module Specifications (M01–M43)

> Standard CRUD REST convention (§11.1) applies to every resource; only **non-CRUD actions** are listed per module. All writes: audit-logged (M07), society-scoped (RLS), emit notification events (M06) where listed.

### M01 · Society Tenancy & Property Registry
**Tier:** all · **Actors:** Admin
Hierarchy: `Society → Block/Wing/Tower → Floor → Flat`. Villa mode: `Society → Phase → Plot`. Co-op mode adds share-certificate fields.
- **FR1** Society profile: name, type (APARTMENT/GATED_VILLA/COOP/MIXED), address, geo, registration no., PAN/TAN/GSTIN, bank accounts (M32), logo, timezone, FY start (default April).
- **FR2** Flat master: number, wing, floor, area_sqft, bedrooms, occupancy status (OWNER_OCCUPIED/TENANTED/VACANT), parking slots linked, owner membership, tenant membership, opening balance.
- **FR3** Common-area registry (clubhouse, gym, pool, terrace, community hall) → feeds M22 amenities.
- **FR4** Wing-level settings (separate budgets/heads per wing supported in M30/M33).
- **FR5** Bulk CSV import (M05) with dry-run validation report.
- **Data:** `societies, society_settings, blocks, flats`.
- **AC1** Given a 200-flat CSV with 3 bad rows, when imported, then 197 created + downloadable error report, zero partial corruption (transaction per batch).

### M02 · Auth, Memberships & RBAC
Covered fully in §3. **Data:** `profiles, memberships, invitations, permission_overrides, devices`.
- **AC1** Given a suspended member, when they call any API, then 403 within one request (no cache staleness > 60s).
- **AC2** Given a user in two societies, when switching society, then all queries switch tenant context; no cross-tenant leak (automated test T-RLS-01).

### M03 · Resident Directory & Intercom-Lite
- **FR1** Searchable directory (name, flat, wing); privacy per member: show phone (ALWAYS/ON_REQUEST/NEVER), show family, show vehicle.
- **FR2** Tap-to-call via device dialer (`tel:`), in-app 1:1 chat (Supabase Realtime) with mute/report/block.
- **FR3** Gate-to-flat "intercom": guard raises approval → push + realtime ring screen to all approvers of the flat; first response wins; fallback = guard dials (if opted-in) or denies per society policy.
- **FR4** Emergency contacts card (police, fire, ambulance, society office, nearest hospital) per society.
- **Data:** `chat_threads, chat_messages` (retention 180d), directory prefs in `memberships`.

### M04 · Tiers, Flags & Platform Admin Console
- **FR1** `/platform` (PLATFORM_OWNER only): societies list, health (DB size, Drive quota, email usage), tier set, flag overrides, impersonation **read-only** with banner + audit, demo reset button, global announcement banner.
- **FR2** Usage metering per society: rows, files, emails sent, MAU — dashboard vs free-tier budgets (§9.3).
- **FR3** Society lifecycle: TRIAL → ACTIVE → SUSPENDED (non-payment/abuse) → ARCHIVED (export delivered, data purged per policy).
- **Data:** `feature_flags, subscriptions, platform_events`.

### M05 · Onboarding Wizard & Data Import (competitor switch-kit)
Steps: create account → society profile → wings/flats CSV → **connect society Google Drive (OAuth, §8)** → invite committee → pick modules/tier → billing setup (heads + basis + opening balances) → go-live checklist.
- **FR1** CSV templates + validator for: flats, members, opening balances, vendors, assets, parking. Column-mapping UI for **ADDA/MyGate export formats** (documented mappings).
- **FR2** Dry-run + diff preview + import job with progress and rollback (import batch id on every row).
- **FR3** Go-live checklist score; "Launch" unlocks gate app for guards.
- **Data:** `import_jobs, import_rows`.
- **AC1** Given ADDA members export, when mapped, then memberships created with correct OWNER/TENANT roles and flat links.

### M06 · Notifications Hub
Channels: **in-app realtime + notification center**, **Web Push (VAPID, free)**, **email (Brevo, 300/day free)**, optional **Telegram bot** per society (free). No SMS/WhatsApp.
- **FR1** Event → outbox → dispatcher (J06, every minute via pg_cron). Per-user channel prefs + quiet hours (22:00–07:00) except SOS/gate-approval (critical bypass).
- **FR2** **Email budget governor:** daily counter; priority classes P0 (OTP, SOS, payment receipt) always send; P1 (invoices, approvals) send; P2 (digests, marketing) batch into **one daily digest email per user** and defer if budget exhausted. Never exceed 300/day → queue overflow to next day.
- **FR3** Templates in `notification_templates` (Brevo template IDs + in-app copy), en/hi.
- **FR4** Delivery log with status; bounce handling via Brevo webhook → suppress bad addresses.
- **Data:** `notification_outbox, notifications, push_subscriptions, email_usage_daily`.
- Event matrix in §12.2.

### M07 · Audit & Activity Trail
- **FR1** Append-only `audit_logs`: actor, society, action, entity, before/after diff (JSONB), IP, user-agent. DB trigger-based for financial tables + app-level for the rest. No UPDATE/DELETE grants.
- **FR2** Human-readable activity feed per module ("Treasurer marked invoice #1042 paid via UPI ref …").
- **FR3** Export audit log (Auditor/Admin) → CSV → society Drive.
- **FR4** Retention: 3 years hot, then archived to Drive JSON (J13).

### M08 · Document Vault on Society Google Drive + Drive Switch
**Full deep-spec in §8.** Summary: every society connects **its own Gmail/Google account** at onboarding; all documents (invoices, receipts, NOCs, minutes, rulebook, KYC, agreements, reports, photos-of-record) live in **that society's Drive (15GB free)**; app keeps only a manifest in Postgres. Developer's own Drive holds **platform backups + shared assets only**. Society can **switch Google accounts anytime** with a guided migration (share → copy → verify → cutover → grace period). Read access is proxied through the API with RBAC; uploads go browser→Google directly via resumable sessions (no Vercel bandwidth/body limits).

### M09 · Marketing Site & Demo Sandbox
**Full spec §15.** Public pages: home, features (per-module pages for SEO), pricing, security/data-ownership page, blog, contact/demo-request (→ Brevo), privacy/terms/DPDP notice. **Live demo society** with one-tap persona logins (Admin, Treasurer, Owner, Tenant, Guard, Auditor, Vendor, Trainer), all modules on, nightly reset.

### M10 · Visitor & Gate Management
**Tier:** all · **Cadence:** daily · **Actors:** Guard, Residents
- **FR1** Visitor types: GUEST, DELIVERY, CAB, SERVICE (plumber etc. one-off), CONTRACTOR (project worker), BROKER, OTHER. Entry fields: name, phone (optional for delivery), photo (thumbnail in Supabase Storage, purge 30d), purpose, flat(s), vehicle, badge no.
- **FR2** **Pre-approved / expected visitors:** resident creates pass (single/multi-day, time window, max entries) → shareable **6-digit code / QR**. Guard scans → auto-approve, no call needed.
- **FR3** Walk-in: guard selects flat → approval push to flat approvers (M03-FR3) with photo → Approve/Deny/Call; timeout policy per society (auto-deny after N min / hold at gate).
- **FR4** Delivery fast-lane: known couriers list, 10-second entry, no approval if society policy allows gate-drop; parcel handoff → M12.
- **FR5** Recurring service visitors link to M11 registry or M26 provider; contractor passes link to M38 project (validity = project dates, headcount cap).
- **FR6** Exit marking (manual or auto at EOD); overstay alerts; **deny-list / watchlist** (name+phone fuzzy match) → alert admin + hard stop.
- **FR7** **Offline-first guard PWA:** entries queued in IndexedDB, background-sync when online; conflict rule: server timestamps win, duplicates deduped by client UUID.
- **FR8** Visitor log export (Admin) with retention purge (default 90 days, configurable 30–365; DPDP notice at gate displayed to visitor).
- **FR9** Hardware webhook stub `POST /api/webhooks/gate/:society/:token` for future barrier/ANPR (payload schema reserved).
- **Data:** `visitors, visitor_events, expected_passes, deny_list`.
- **API:** `POST /visitors/:id/approve|deny`, `POST /visitors/:id/exit`, `POST /passes/verify-code`, `GET /gate/queue` (realtime).
- **AC1** Given offline guard, when 5 visitors entered then connectivity returns, then all 5 sync exactly once, approvals resolve, audit shows device + sync time.
- **AC2** Given a watchlisted phone, when entry attempted, then guard sees red banner and admins get P0 push.

### M11 · Daily Help Registry (maids, cooks, nannies, drivers, gardeners)
- **FR1** Help profile: photo, phone, role(s), ID proof + police-verification doc (→ Drive), address, emergency contact, verified badge (admin-approved).
- **FR2** Per-flat assignment with schedule (days, time window) and access rules; resident adds → admin verifies → QR card issued (printable PDF).
- **FR3** Gate attendance: QR scan or guard tap → IN/OUT; **substitute flow**: help marks substitute (photo + phone) → resident approves → one-day pass.
- **FR4** Attendance analytics per help (days present, punctuality) and per flat (for salary calc); monthly attendance CSV export.
- **FR5** Ratings/reviews by residents (private to committee), blacklist across society with reason.
- **FR6** Expiry alerts for police verification / ID renewal.
- **Data:** `daily_help, help_assignments, help_attendance, help_reviews`.
- **AC1** Given help assigned to A-101 only, when they request entry to B-202, then guard sees "not authorized for this flat" and must raise fresh approval.

### M12 · Parcel & Courier Desk
- **FR1** Log parcel: courier co., flat, photo optional, shelf/slot code, size. Auto-notify resident (push) with **pickup OTP**.
- **FR2** Pickup: OTP verify → handed-over log (who collected). Bulk "out for delivery to doorstep" mode (staff delivers, resident confirms).
- **FR3** Aging: unclaimed > 48h → reminder; > 7d → flag to admin, return-to-sender log.
- **FR4** Daily parcel register export; festival-season volume dashboard.
- **Data:** `parcels`.
- **AC1** Given parcel logged, when wrong OTP entered 3×, then parcel locks and admin notified.

### M13 · Guard Operations
- **FR1** Shift roster (guards, gates, shifts), shift handover notes, supervisor check-in.
- **FR2** **Patrol checkpoints:** QR stickers at locations; guard scans on round; missed-round alert (J08) to HK-supervisor/admin per schedule (e.g., night rounds 22/00/02/04).
- **FR3** Incident register: theft, damage, altercation, fire, medical, animal, other — severity, photos (→ Drive), police-complaint flag, follow-up tasks (M43).
- **FR4** **Material gate pass:** goods in/out (vendor material, resident goods during move M28) with item list, photos, approver, pass no.
- **FR5** Key register (common-area keys issued/returned).
- **FR6** Guard device management (M02-FR4), guard performance summary (entries processed, patrol compliance).
- **Data:** `guard_shifts, patrol_checkpoints, patrol_scans, incidents, gate_passes, key_register`.

### M14 · SOS & Emergency
- **FR1** One-tap SOS by any resident/staff: type (MEDICAL/FIRE/SECURITY/OTHER), auto location = flat + GPS optional. P0 push+email to emergency group (admins, guards on duty, opted-in neighbors), Telegram if configured. **Bypasses quiet hours & email budget.**
- **FR2** Acknowledge & resolve flow with timeline; false-alarm marking; drill mode for society drills.
- **FR3** Broadcast emergency alert (admin): society-wide banner + push (e.g., water contamination, lift entrapment).
- **Data:** `sos_alerts, sos_acks, broadcasts`.
- **AC1** SOS → first responders' devices ring < 5s p95 (realtime channel, no email dependency).

### M15 · Parking Management
- **FR1** Slot registry: slot no., type (OPEN/COVERED/EV/VISITOR/2W/4W), wing, ownership (DEEDED/ALLOTTED/COMMON), status.
- **FR2** Allotment engine: rules-based (deed-linked, seniority waitlist, rotation for common slots), waitlist queue, allotment letter PDF → Drive.
- **FR3** Vehicle registry (M27) linked to slots; sticker/QR issuance; **visitor parking** occupancy board at gate (M10 integration: cab/visitor entry picks free visitor slot).
- **FR4** Parking charges → M30 heads (per slot type, monthly); allotment/transfer fees ad-hoc.
- **FR5** **Violations:** "no-parking zone" / wrong-slot report with photo → notice to vehicle owner → optional fine auto-added to next invoice (configurable, appeal flow).
- **FR6** Disputes log + resolution.
- **Data:** `parking_slots, parking_allotments, parking_waitlist, parking_violations`.

### M16 · Helpdesk & Complaints
- **FR1** Categories (electrical, plumbing, lift, water, housekeeping, security, billing, noise, parking, other) with **SLA matrix** (response/resolve hours) and **escalation ladder** (staff → supervisor → committee) — J07 auto-escalates.
- **FR2** Ticket: photos, location (flat/common area), priority, assignee (staff/vendor), status (OPEN→ASSIGNED→IN_PROGRESS→RESOLVED→CLOSED/REOPENED), comment thread, internal notes (staff-only).
- **FR3** **Chargeable repairs:** resolution can add cost parts+labour → approval by resident → posts to flat invoice (M30 ad-hoc line) or vendor bill (M32) — never both (linked).
- **FR4** Resident rating on close; reopen window 72h.
- **FR5** SLA dashboard, category heatmap, repeat-offender assets (link M39 asset → suggests replacement).
- **Data:** `complaints, complaint_comments, complaint_events`.
- **AC1** Given SLA resolve=24h, when breached, then escalation to next rung + amber badge + digest to committee.

### M17 · Notices & Circulars
- **FR1** Rich notices with attachments (Drive), audience targeting (all/wing/owners-only/tenants/staff), pin, expiry, schedule publish.
- **FR2** **Read-acknowledgement** tracking (required for statutory notices); defaulter list export.
- **FR3** Comments toggle; emergency notice = broadcast (M14-FR3).
- **Data:** `notices, notice_acks`.

### M18 · Polls & Surveys
- **FR1** Opinion polls (non-binding): single/multi-choice, anonymous or named, per-flat or per-member weighting, quorum display, live results after vote or at close (configurable), wing filters.
- **FR2** Reminders to non-voters; export results PDF → Drive.
- **Data:** `polls, poll_options, poll_votes` (unique voter per poll).

### M19 · Elections, Meetings & Resolutions (governance core)
- **FR1** **Election lifecycle:** DRAFT → NOMINATIONS → SCRUTINY → CAMPAIGN → VOTING → RESULTS → ARCHIVED. Positions (Chair, Secretary, Treasurer, Members×n), eligibility rules (owner-only, dues-cleared, min tenure, no consecutive terms > k) **auto-checked** with override-by-RO (audited).
- **FR2** Nominations + seconding (configurable), candidate manifesto + photo, withdrawal; RO approves/rejects with reason → scrutiny report published.
- **FR3** **Secret ballot with auditability:** two tables — `election_participation(flat_id, voted_at, method)` and `ballots(election_id, position_id, candidate_id)` **with no voter link**. One vote per flat (or per owner-member, configurable). Proxy voting: signed authorization doc → Drive, RO marks proxy, participation records it.
- **FR4** Quorum %, tie-break rule (default: lot drawn by RO, recorded on video reference field), results auto-computed at close, signed results PDF → Drive, winner memberships auto-proposed (admin confirms role swap → feeds M35 handover).
- **FR5** **AGM/EGM meetings:** agenda, notice with statutory lead-time check (M42), attendance (QR check-in / proxy register), minutes editor, resolutions with e-voting (binding, same ballot mechanism), action items → M43 tasks.
- **FR6** Returning Officer time-boxed role (M02); election data immutable post-archive.
- **Data:** `elections, election_positions, candidates, election_participation, ballots, meetings, meeting_attendance, resolutions, resolution_votes`.
- **AC1** Given 100 flats, when results computed, then participation count = ballot count per position, and **no query can join a ballot to a voter** (schema-enforced; test T-SEC-03).
- **AC2** Given dues > threshold and rule enabled, when owner nominates, then rejected with rule citation; RO override logged.

### M20 · Events & RSVP
- **FR1** Community events (festival, sports, cultural): capacity, guest allowance per flat, RSVP with headcount, waitlist auto-promote, check-in QR at venue, photos album (Drive shared folder link), budget & expenses (links M21 donations + M32 petty expenses) → **event settlement report** (collected vs spent, published for transparency).
- **FR2** Paid events: ticket price → UPI-to-society flow (M31), ticket QR issued on payment verification.
- **Data:** `events, event_rsvps, event_tickets`.

### M21 · Donations & Fund Drives
- **FR1** Campaign (festival, corpus top-up, cause): target amount, deadline, suggested amounts, donor anonymity option, per-flat suggested share.
- **FR2** UPI collect (M31) or cash entry by treasurer; **auto receipt PDF** (80G note if society has it — informational only), donor wall (opt-in), live progress bar.
- **FR3** Campaign close → utilization report (linked expenses) published; surplus handling decision recorded (carry to corpus / next event).
- **Data:** `donation_campaigns, donations`.
- **AC1** Given anonymous donor, when donor wall renders, then name hidden everywhere except treasurer/auditor views (RLS column policy).

### M22 · Amenities & Clubhouse Booking
- **FR1** Amenity config: hours, slot length, capacity, rules doc, cancellation policy, deposit, **pricing tiers: RESIDENT / GUEST / COMMERCIAL(TRAINER)** (free or ₹/slot or ₹/hour).
- **FR2** Calendar booking with conflict detection (DB exclusion constraint), per-flat quotas (e.g., 2 slots/week), guest bookings by residents, approval mode optional.
- **FR3** Charges → ad-hoc invoice line (M30) or pay-at-booking UPI (M31); deposits tracked & refundable; no-show penalty per policy.
- **FR4** Check-in QR at amenity; usage report per amenity/flat; maintenance blackout windows (links M37 AMC visit / M38 project).
- **FR5** Commercial bookings by external trainers auto-created from M23 schedules.
- **Data:** `amenities, amenity_pricing, bookings` (+ `EXCLUDE USING gist (amenity_id WITH =, tstrange(start,end) WITH &&)` where status confirmed).
- **AC1** Given two simultaneous booking requests for same slot, when both submit, then exactly one succeeds (constraint), other gets conflict + next-free-slot suggestions.

### M23 · Group Classes & External Trainers (two-sided money — unique module)
**Scenario:** Yoga trainer runs a batch in the clubhouse. **Participants pay the trainer directly. The society charges the trainer for amenity usage.** The app must keep these two money streams separate and auditable.
- **FR1** Trainer onboarding (external account, KYC docs → Drive, admin approval), profile with specialties & ratings.
- **FR2** Class program: schedule (recurring weekdays/time), amenity, capacity, min-enrollment, participant fee (₹/month or ₹/session, **payable to trainer's own UPI VPA**), society amenity fee (per-session / per-hour / flat-monthly).
- **FR3** Enrollment: residents join → waitlist → trainer confirms; participant pays trainer via UPI deep-link to **trainer's VPA**; trainer (or participant) marks paid; app records it as **trainer-revenue (informational ledger, not society money)**.
- **FR4** Auto-generate amenity bookings (M22) for every session; **society → trainer invoice** generated monthly (or per-session) from amenity pricing; trainer pays society via M31 UPI flow; overdue → suspend sessions.
- **FR5** Attendance by trainer per session; participant no-show policy; class feedback → trainer rating.
- **FR6** Trainer portal: my classes, my participants, my payments-to-society, participant-fee tracker. Society report: amenity income from commercial usage.
- **Data:** `trainers, classes, class_sessions, enrollments, participant_fees, trainer_invoices` (society→trainer bills reuse M30 invoice engine with `payer_type=TRAINER`).
- **AC1** Given a ₹300/session amenity fee and 12 sessions in March, when month closes, then trainer invoice = ₹3,600 with session-level lines; participant fees never appear in society income reports.

### M24 · Community Forum
Topics/categories, posts + comments, moderation queue (report → moderator hide/remove, strike system), anonymous-post option (identity visible to moderators only), pinned official threads. Rate-limited posting. **Data:** `forum_posts, forum_comments, forum_reports`.

### M25 · Marketplace (classifieds)
Buy/sell/rent/giveaway listings within society, photos (Drive), mark-sold, expiry 30d auto-archive, chat via M03, report/scam flag. No payments in-app (buyer-seller offline). **Data:** `listings`.

### M26 · Local Services Directory
- **FR1** Verified providers: plumber, electrician, carpenter, painter, AC, appliance, pest control, tutor, doctor-on-call, etc. Society-vetted badge vs community-added.
- **FR2** Resident request → provider contact (call/chat) OR **convert to society work order** if it's a common-area job (→ M36 work order / M16 complaint). Provider ratings after job.
- **FR3** Providers can be promoted to full Vendors (M36) with KYC.
- **Data:** `service_providers, service_reviews`.

### M27 · Pets & Vehicles Registry
Pets: species, breed, photo, vaccination doc (Drive), renewal reminders, pet-fee head → M30, pet-policy ack (rulebook link), complaint linkage (noise/bite incidents M13). Vehicles: reg no., type, owner flat, parking slot link (M15), sticker. **Data:** `pets, vehicles`.

### M28 · Move-In / Move-Out / Tenant Switch / Owner Transfer (lifecycle engine)
The most error-prone society process — model it as **state machines with dues gates**.
- **FR1** **Tenant move-in:** owner initiates (or tenant with owner approval) → rent agreement upload (Drive, expiry tracked → alert 60d before), police-verification form, tenant KYC, move-in date, security deposit (optional, ledger), occupants & vehicles & pets & daily-help declared → admin approval → memberships activated on date, old access auto-revoked.
- **FR2** **Move-out (tenant or owner-occupant):** request → **dues check** (unpaid invoices, pending chargeable complaints, amenity dues) → clearance or settlement plan → **goods gate pass** (M13-FR4 item list + photos, guard verifies at exit) → membership ENDED on date, keys/access cards deactivated, deposit refund entry.
- **FR3** **Tenant switch:** atomic combo = old tenant move-out + new tenant move-in on handover date; **proration**: occupancy heads split by days (M30 proration rules); old tenant ledger frozen & statement emailed; new opening balance = 0 unless agreed arrears transfer (explicit checkbox, both parties ack).
- **FR4** **Owner transfer (sale):** sale-deed doc upload, transfer fee + all-dues clearance gate → **NOC for sale auto-drafted (M29)** → old owner memberships ended, ledger **split**: history stays with flat under old owner name (statements immutable), new owner opens fresh with carried corpus/sinking share (configurable), parking deed slot re-titled, share certificate update (co-op).
- **FR5** Vacant-flat handling: occupancy status → non-occupancy charges per M30 rules; owner retains governance rights.
- **FR6** Every lifecycle event writes a `flat_timeline` entry (who lived when, visible to committee/auditor only).
- **Data:** `move_requests, transfer_requests, flat_timeline` + membership/ledger effects.
- **AC1** Given tenant switch on the 15th of a 30-day month, when invoices generate, then old tenant billed 14/30 and new 16/30 of occupancy heads; owner-only heads (sinking fund) untouched on owner.
- **AC2** Given unpaid ₹4,200, when move-out requested, then gate pass blocked until payment or treasurer-approved settlement plan (audited).

### M29 · NOC Management
- **FR1** Types: SALE, RENT/LEASE, RENOVATION, LOAN/BANK, PET, PARKING, ADDRESS/OTHER (custom templates). Request → auto dues-check → approval chain (Secretary, plus Treasurer if dues) → **numbered PDF with QR verify** (`/verify/noc/:serial` public page shows valid/revoked, minimal info) → register.
- **FR2** Renovation NOC: deposit, work-hours rules, contractor list (→ M10 contractor passes), debris-disposal fee, completion inspection checklist → deposit refund.
- **FR3** NOC fees → ad-hoc invoice; revocation with reason (audited, QR page updates).
- **Data:** `noc_requests, noc_register`.

### M30 · Maintenance Billing Engine
**Deep-spec §7.** All heads, all bases, budget-driven or rate-driven, invoices/receipts/advances/late-fees/waivers/levies/proration. **The heart of the product.**

### M31 · Payments & Reconciliation (UPI-first, zero-cost)
- **FR1** Society UPI VPA + dynamic **UPI deep-link/QR per invoice** (`upi://pay?pa=…&am=…&tn=INV1042`) — resident pays in any UPI app.
- **FR2** Resident **"I've paid"** with UTR/ref + optional screenshot → treasurer verification queue → verify → receipt (M30). Fraud controls: UTR uniqueness check per society, screenshot OCR-assist (client-side Tesseract.js, free) optional.
- **FR3** **Bank statement CSV import** (format presets: SBI/HDFC/ICICI/Axis + generic mapper) → auto-match by amount+UTR+date fuzzy → one-click reconcile unmatched; cash/cheque entries manual (cheque bounce reversal flow).
- **FR4** Refunds (deposit, excess) recorded with approval; **advance balance** auto-credit and auto-apply to next invoice (M30).
- **FR5** `payments_pg` flag: if society adds own Razorpay/Cashfree keys, webhook verifies auto → receipt; platform never touches money.
- **FR6** Payment reminders ladder: T-7 courtesy, T-0 due, T+3, T+10, T+20 (late fee per M30), T+30 committee escalation list — all through M06 budget governor.
- **Data:** `payments, payment_allocations, bank_transactions, refunds`.
- **AC1** Given ₹12,000 bank credit with UTR X and invoice INV1042 ₹12,000 pending, when CSV imported, then auto-match proposed with confidence score; treasurer confirms → receipt + ledger + audit in one transaction.

### M32 · Accounting, Vendor Bills & Payouts
- **FR1** **Double-entry-lite:** chart of accounts (Assets/Bank/Cash, Income heads, Expense heads, Funds: sinking/corpus, Receivables per flat, Payables per vendor, Advances, Deposits). Every business event posts balanced journal entries automatically (invoice issue, receipt, bill approval, payout, waiver, refund, levy). Manual journals allowed (Treasurer, audited).
- **FR2** **Vendor bill flow:** bill received (vendor portal upload / treasurer entry) → GST breakup + **TDS auto-calc** (preset sections 194C 1%/2%, 194J 10%, 194I 10%, editable; threshold rules) → **maker-checker approval** (Treasurer prepares → Admin/2nd approver above configurable threshold) → payout entry (UTR/cheque) → vendor ledger + expense head posting.
- **FR3** Petty cash / imprest: advance to staff, expense claims with receipts (Drive), settlement.
- **FR4** **Month close & FY lock:** checklist (recon done, all bills posted), lock period → no back-dated edits without audited reopen (Admin+Treasurer dual).
- **FR5** Bank reconciliation UI (M31-FR3 data vs bank ledger), outstanding cheques.
- **Data:** `ledger_accounts, journal_entries, journal_lines, vendor_bills, vendor_bill_lines, tds_rules, petty_expenses, bank_accounts, financial_periods`.
- **AC1** Given bill ₹10,000 + 18% GST with 194C(2%), when approved, then TDS ₹200 on base, payable ₹11,600, journal balanced to the paisa; test T-FIN-01 runs property checks on 1,000 random bills.

### M33 · Annual Budget & True-Up (maintenance from yearly expenses)
- **FR1** FY budget builder: expense heads × estimated monthly/annual amounts (auto-suggest from last year actuals + inflation %), wing-scoped lines, one-off provisions (painting, lift repair) with phasing.
- **FR2** **Projection engine:** budget total per head → allocation basis (M30) → **per-flat monthly maintenance preview for every flat** → side-by-side vs current rates → committee review → approval (resolution link M19) → publish → becomes billing plan (M30) for the FY.
- **FR3** Mid-year revision: v2 plan with effective date, diff report to residents.
- **FR4** **True-up at FY close:** actual expense vs collected per head → surplus → transfer to sinking/corpus or credit notes; deficit → proposed special levy (M30 levy) — one-click generation with per-flat math shown.
- **FR5** Resident-facing "where your money goes" pie (transparency setting).
- **Data:** `budgets, budget_lines, budget_versions` → `billing_plans`.
- **AC1** Given budget ₹60,00,000/yr, 100 flats, area-basis, when projected, then Σ per-flat annual = ₹60,00,000 exactly (rounding residue to nearest-paisa adjustment line, documented).

### M34 · Financial Reports & Auditor/CA Portal
- **FR1** Reports (all exportable CSV/XLSX/PDF → Drive): **monthly expense report** (head-wise, vendor-wise, with bills drill-down), income & collection report, **budget vs actual**, receivables aging (30/60/90+), flat ledger statement, vendor ledger, trial balance, income & expenditure, balance-sheet-lite, fund statements (sinking/corpus), **TDS summary (26Q-ready columns)**, GST input summary, bank recon statement, donation report, amenity/trainer income.
- **FR2** **Auditor/CA portal:** read-only, FY-scoped access window, drill from any report line → source doc (Drive) → audit trail; query box ("show all bills > ₹50k without 3 quotes") = saved filters; **Audit Pack** one-click: zip of all reports + vouchers index + audit log for the FY → Drive folder + share link.
- **FR3** Auditor observations thread; management responses; closes into AGM agenda (M19).
- **Data:** views + `audit_queries, audit_observations`.

### M35 · Committee Handover (unique)
- **FR1** Term object: committee roster, start/end, linked election (M19).
- **FR2** **Handover pack auto-compiled:** financial position (trial balance, bank balances, receivables/payables), fund balances, asset register snapshot, AMC contracts + expiry calendar, vendor contracts, open complaints/projects/NOIs, document index (Drive links), pending legal/compliance items (M42), credentials checklist (bank signatory change, Drive account custody, gate devices, Telegram bot admin, UPI VPA ownership), open tasks.
- **FR3** **Dual sign-off:** outgoing + incoming each confirm via OTP e-sign checkbox per section; dispute notes per section; unresolved items become tracked tasks with owners.
- **FR4** Role swap executed atomically on completion (M02), outgoing gets 90-day read-only access, handover PDF + zip → Drive, society notified.
- **Data:** `handovers, handover_sections, handover_signoffs`.
- **AC1** Given unsigned section, when completion attempted, then blocked; given both sign-offs, then old admins lose write access in the same transaction the new ones gain it.

### M36 · Vendor Management & RFQ
- **FR1** Vendor master: category, contacts, **KYC (PAN, GST, bank proof, cancelled cheque → Drive)**, verified badge, blacklist, ratings (committee + resident).
- **FR2** **RFQ:** requirement → invite ≥3 vendors (policy configurable) → vendor portal quotes (sealed until deadline) → comparison sheet (price, GST, timeline, warranty) → approval (threshold-based) → **PO / Work Order** with scope, milestones, penalty/retention clauses.
- **FR3** Work order execution: status, site photos, completion certificate, quality rating → feeds M32 bills against PO (3-way match PO↔work order↔bill tolerance %).
- **FR4** Vendor portal (sandboxed): my RFQs/POs/bills/payment status; submit bills; profile updates require re-verification.
- **FR5** Vendor performance scorecard; contract doc vault.
- **Data:** `vendors, rfqs, rfq_invites, quotes, purchase_orders, po_lines, work_orders`.
- **AC1** Given policy min-3-quotes, when award attempted with 2 quotes, then blocked unless Admin override with reason (audited, appears in audit pack).

### M37 · AMC Manager
- **FR1** AMC contracts: asset(s) (M39), vendor, scope, start/end, value, billing cycle (advance/quarterly/arrears), penalty & SLA clauses, doc → Drive.
- **FR2** **Visit schedule** (monthly/quarterly/custom cron-like rule) → auto-create scheduled visits (J04) → assign vendor/staff → **visit checklist template** (per asset type: lift, DG, fire, STP, CCTV, gym, pumps, pest) → vendor/staff completes with photos + readings → supervisor verifies → missed-visit alert + penalty note.
- **FR3** **Renewal pipeline:** alerts T-60/30/7 → renewal decision task (renew/renegotiate/retender via M36 RFQ pre-fill) → new contract links history.
- **FR4** AMC calendar view; cost-per-asset-per-year report; breakdown calls between visits logged against AMC (covered vs chargeable).
- **Data:** `amc_contracts, amc_assets, amc_schedules, amc_visits, amc_visit_items`.
- **AC1** Given quarterly DG AMC starting Jan 1, when J04 runs, then visits auto-created Jan/Apr/Jul/Oct with checklists; missed Apr visit → alert + penalty flag on renewal screen.

### M38 · Major Works & Projects (pre-defined budget repairs)
- **FR1** Project: scope (terrace waterproofing, repainting, lift replacement), **budget cap**, funding source (corpus/sinking/special levy M30/loan note), approval via resolution (M19) with per-flat impact shown **before** vote.
- **FR2** Tender → M36 RFQ → award → milestones with % payment schedule & **retention money** (e.g., 5% held 6 months) → contractor bills against cap: **hard block if cumulative bills + pending > cap** unless formal budget-revision resolution.
- **FR3** Progress: milestone photos, site diary, committee inspection checklist, resident progress visibility page; contractor worker passes (M10-FR5); safety incidents (M13).
- **FR4** Special levy linked: installment plan per flat, collection tracked against project spend (cash-flow view).
- **FR5** Completion: certificate, warranties → Drive, asset created/updated (M39), retention release task with due date, project closure report → audit pack.
- **Data:** `projects, project_milestones, project_bills(link), project_diary, levies(link)`.
- **AC1** Given cap ₹20,00,000 and bills ₹19,50,000, when ₹80,000 bill submitted, then blocked with cap math + revision workflow link.

### M39 · Assets & Inventory
- **FR1** Asset register: tag/QR, category, location, purchase date/cost, warranty expiry (alerts), linked AMC (M37), depreciation (SLM % optional, informational), lifecycle (ACTIVE/UNDER_REPAIR/RETIRED/DISPOSED with approval + disposal proceeds entry).
- **FR2** Maintenance log per asset (from complaints M16, AMC visits, ad-hoc) → **total cost of ownership** report → replace-vs-repair insight.
- **FR3** Inventory: consumables (housekeeping chemicals, bulbs, diesel), stock moves (purchase/issue/return/adjust), min-stock reorder alerts (J10), issue-to-staff/area tracking, monthly consumption report.
- **FR4** Physical verification mode: scan-all-assets checklist, variance report (annual, feeds audit).
- **Data:** `assets, asset_logs, inventory_items, stock_moves`.

### M40 · Utilities & Meters
- **FR1** Meter registry: DG run-hours, per-flat water meters, common electricity, solar (optional), borewell/tanker log.
- **FR2** Reading rounds: staff enters readings (photo of meter → Drive), validation vs previous (spike/negative alerts), missed-reading reminders (J09).
- **FR3** **Usage-based billing:** water ₹/kilolitre per flat → M30 metered head lines; DG diesel consumption → common expense + optional per-flat DG head; tanker orders as vendor expense with cost-per-litre trend.
- **FR4** Utility dashboard: consumption trends, leak detection heuristic (night-flow), STP/rainwater logs for compliance (M42).
- **Data:** `meters, meter_readings, tanker_orders`.

### M41 · Society Staff & Housekeeping
- **FR1** Staff master (employees of society): role, shift, salary structure (basic+allowances), docs (ID, contract → Drive), leave policy.
- **FR2** **Attendance:** guard-gate check-in or supervisor-marked or selfie+geo (photo → Drive, geo captured; no face recognition), late/absent rules, overtime; **monthly payroll input sheet** (present days, OT, advances, deductions) → export for CA / treasurer payout via M32 (salary journal).
- **FR3** Advances/loans to staff with recovery schedule (auto-deduct in payroll input).
- **FR4** **Housekeeping:** area registry (lobby, lifts, garden, terrace per wing), checklist templates (daily/weekly), supervisor audits with scoring + photos, resident cleanliness feedback → complaints; consumable issues from M39.
- **FR5** Staff tasks (ad-hoc assignments) with completion photos; performance summary.
- **Data:** `staff, staff_attendance, staff_advances, payroll_inputs, hk_areas, hk_checklists, hk_audits, staff_tasks`.

### M42 · Rulebook & Compliance Calendar
- **FR1** **Rulebook/bye-laws:** versioned documents (Drive), clause-level references (e.g., "Rule 7.3 pets"), amendment workflow (proposal → resolution M19 → new version → **resident acknowledgement campaign** with defaulter tracking). Rules referenced by M15/M19/M27/M29 enforcement screens.
- **FR2** Statutory doc vault: registration certificate, PAN/TAN, GST, bank docs, insurance policies, fire NOC, lift license, STP consent — each with **expiry date**.
- **FR3** **Compliance calendar:** AGM due (per state act gap), audit due, insurance renewals, fire-safety drill, lift license, pollution consent, property tax (if society-level) — recurring rules → tasks (M43) + reminders T-60/30/7 (J11) → escalation.
- **Data:** `rulebooks, rulebook_versions, compliance_items, statutory_docs`.

### M43 · Committee Workspace & Tasks
- **FR1** Private committee board: tasks (owner, due, priority, linked entity — complaint/project/AMC/compliance), meeting minutes quick-notes, internal announcements, decision log (lightweight resolutions outside formal M19), file requests to residents ("upload your rent agreement") with tracking.
- **FR2** Committee dashboard: everything needing attention today — approvals pending (bills, NOCs, moves, visitors policy), SLA breaches, overdue receivables top-20, expiring contracts/docs, open projects, upcoming meetings.
- **Data:** `committee_tasks, decision_logs, file_requests`.

---

## 7. Billing & Accounting Engine — Deep Spec (M30/M31/M32/M33)

### 7.1 Charge heads catalog (seed data; societies can add custom)
| Code | Head | Fund | Typical basis | Liability default |
|---|---|---|---|---|
| SVC | Service charges | General | area/equal | OCCUPANT |
| REP | Repair & maintenance | General | area | OWNER |
| SINK | Sinking fund | Sinking | area (min 0.25% of construction cost/yr guideline, configurable) | OWNER |
| CORP | Corpus fund | Corpus | equal/one-time | OWNER |
| SEC | Security charges | General | equal | OCCUPANT |
| HK | Housekeeping | General | equal | OCCUPANT |
| LIFT | Lift AMC & electricity | General | equal/floor-weighted | OCCUPANT |
| DG | DG set AMC/fuel | General | equal or metered | OCCUPANT |
| ELEC | Common electricity | General | area/equal | OCCUPANT |
| WATER | Water charges | General | metered/equal | OCCUPANT |
| GARD | Garden/pool | General | equal | OCCUPANT |
| AMEN | Clubhouse/amenity upkeep | General | equal | OWNER |
| INS | Insurance | General | area | OWNER |
| ADMIN | Admin/office/bank charges | General | equal | OWNER |
| AUDIT | Audit & professional fees | General | equal | OWNER |
| FEST | Festival/cultural fund | General | equal | OCCUPANT |
| PARK2/PARK4 | Parking 2W/4W | General | per-slot | OWNER |
| PET | Pet fee | General | per-pet | OCCUPANT |
| NONOCC | Non-occupancy charges | General | % of SVC when VACANT (cap per state rules, configurable, default 10% of service charges) | OWNER |
| PEN | Late payment interest | General | rule-based | payer |
| PENF | Penalties/fines | General | ad-hoc | payer |
| LEVY | Special levy | project-linked | plan basis | OWNER |
| MOVE | Move-in/out charges | General | ad-hoc | payer |
| NOCF | NOC/transfer fees | General | ad-hoc | OWNER |
| GST | GST on applicable heads | – | computed | payer |
| MISC | Other (custom unlimited) | any | any | any |

### 7.2 Calculation bases (per head, per plan; wing-scoped)
`EQUAL_PER_FLAT`, `AREA_SQFT` (flat.area/Σarea), `PER_BHK` (weight per bedroom config), `HYBRID` (x% equal + y% area), `UNIT_WEIGHT` (custom weight per flat), `PER_SLOT` (parking), `PER_PET`, `METERED` (M40 readings × rate), `OCCUPANCY_FACTOR` (vacant → NONOCC % instead of occupancy heads), `FLOOR_WEIGHT` (lift), `FIXED_AMOUNT` (manual per flat).

### 7.3 Plan → invoice pipeline
1. Plan source: **budget-derived (M33)** or manual rates. Plan has FY, version, effective dates, per-head basis+rate, liability (OWNER/TENANT/OCCUPANT), vacancy rule, proration rule (DAILY default).
2. **J01** on billing day (configurable, default 1st, 02:00 IST): for each active flat → resolve payer per head → compute lines (prorate for mid-period move/transfer via M28 timeline) → attach arrears (older unpaid) → apply advance balance → compute GST per head flag → create invoice `DRAFT→ISSUED` (number `SOC/FY/SEQ` from `counters`), PDF → Drive, notify (M06 P1).
3. Late rules: grace days, flat fee and/or interest %/month simple on outstanding principal (never on interest), computed by **J03** daily; waiver workflow (Treasurer proposes → Admin approves, audited).
4. Receipts: payment allocation **FIFO oldest-first** (configurable head-priority), partial payments allowed, excess → advance ledger (auto-applies next invoice), receipt PDF numbered.
5. Ad-hoc lines API: complaints chargeable (M16), amenities (M22), NOC fees (M29), fines (M15), move charges (M28), trainer invoices (M23, payer=TRAINER), levies with installments (M38).
6. Credit notes & debit notes (numbered, reason mandatory); invoice never edited post-issue — only adjusted via notes.
7. **Worked example:** Budget SVC ₹24,00,000/yr, area basis, Σarea 100,000 sqft. Flat A-101 (1,200 sqft): 24,00,000 × 1,200/100,000 / 12 = **₹2,400/month**. Hybrid 40/60 on REP ₹12,00,000: equal part 12L×0.4/100/12 = ₹400 + area part 12L×0.6×0.012/12 = ₹720 → ₹1,120. Vacant flat: SVC/SEC/HK suppressed, NONOCC = 10% of SVC added, owner-only heads full. Rounding: line-level nearest rupee, residue tracked to `ROUND_ADJ` so plan totals reconcile exactly.

### 7.4 Ledger integrity rules (tested)
- Every journal: Σdebits = Σcredits (DB constraint via trigger, paise).
- Receivable per flat = Σ issued − Σ allocated − Σ credits − Σ waivers; nightly invariant job asserts and alarms (J14).
- FY lock blocks inserts/updates in locked periods except audited reopen.
- All financial mutations in one DB transaction with `idempotency_key`.

### 7.5 TDS/GST presets
TDS rules table seeded (194C-IND 1%, 194C-CO 2%, 194J 10%, 194I 10%; single-bill ₹30,000 / annual ₹1,00,000 thresholds for 194C — **editable by CA role**, versioned). GST: capture rate & breakup from vendor bill; society output GST on applicable heads configurable (most societies exempt/NA — default off, CA advisory note shown).

### 7.6 Money movement (zero-cost)
Resident → society: UPI intent/QR (any app) or bank transfer or cash/cheque at office. Verification: UTR claim + treasurer queue + bank CSV auto-match (M31). Society → vendor/staff/trainer-refund: recorded payouts (bank done outside app), maker-checker. **Platform never in the money path.** PG optional BYO keys behind flag.

---

## 8. Google Drive Vault — Deep Spec (M08) + Backups

### 8.1 Principles
- **Each society connects its own Google account** (recommend a fresh dedicated Gmail, e.g., `sunriseheights.office@gmail.com`) at onboarding. 15GB free shared with that Gmail's mail/photos — dedicated account avoids surprises.
- App uses scope **`drive.file`** (per-file access: app sees only files it creates) + `openid email profile`. `drive.file` is **non-sensitive** → Google OAuth verification is a free form review, **no paid CASA security audit** (that's only for restricted scopes like full `drive`). Do **not** request full Drive scope.
- **OAuth app must be published to Production.** In "Testing" status, refresh tokens expire after **7 days** — fatal for this design. Verification (free): homepage, privacy policy URL, domain verification (Search Console URL-prefix with HTML tag works on `*.vercel.app`), scope justification + demo video. Until verified, users see an "unverified app" warning screen — acceptable in closed beta; complete verification before public launch.
- Postgres stores a **manifest only** (`drive_files`), never file bytes. Supabase Storage (1GB) used only for avatars + visitor-photo thumbnails (30-day TTL purge J12).
- **Developer's own Gmail Drive** stores: nightly DB backups (§8.6), platform assets, demo seed exports. Never society documents (data ownership promise).

### 8.2 Folder structure (created by app in society Drive)
```
SocietyOS/
└── {SocietyName}-{shortid}/
    ├── 01-Statutory/            (registration, PAN, insurance, licenses)
    ├── 02-Rulebook/             (versioned bye-laws)
    ├── 03-Meetings-Minutes/     (AGM/EGM, elections)
    ├── 04-Finance/{FY}/
    │   ├── Invoices/  Receipts/  VendorBills/  Reports/  AuditPack/
    ├── 05-NOC/
    ├── 06-Vendors/{vendor}/     (KYC, contracts, quotes)
    ├── 07-AMC/{contract}/
    ├── 08-Projects/{project}/
    ├── 09-MoveDocs/{flat}/{request}/   (agreements, KYC — restricted)
    ├── 10-Events-Donations/
    ├── 11-Exports/              (self-serve data exports)
    └── 12-Misc/
```

### 8.3 Upload & download flows (free-tier-safe)
- **Upload (any size, no Vercel body/bandwidth cost):** client → `POST /api/drive/upload-session` (RBAC check, returns Google **resumable session URI** created server-side with society token) → client PUTs chunks **directly to Google** (session URI is a capability URL, needs no auth header) → `POST /api/drive/finalize` (server moves file into folder, reads md5/size, writes manifest, links entity). Max file 25MB default (configurable 100MB). MIME allowlist: pdf, images, csv/xlsx, docx, mp4 (short clips).
- **Download:** `GET /api/files/:id` → RBAC (role + entity visibility + folder ACL) → server streams from Drive with society token (Range passthrough) → audit "who viewed what". Cached thumbnails for images. **No public Drive links** (privacy); exception: explicit admin "share link" action creates time-boxed app link.
- **Service tokens:** refresh token encrypted **AES-256-GCM** (key `DRIVE_TOKEN_KEY` in Vercel env, never in DB), stored in `drive_connections.refresh_token_enc`. Access tokens cached in-memory only. Refresh worker handles rotation; on `invalid_grant` → status `REVOKED` → P0 alert to admins + banner + write-queue pauses (files queued in `pending_uploads`, replayed on relink).

### 8.4 Drive account switching — three flows
**State machine:** `ACTIVE → (RELINK_SAME | MIGRATING | QUOTA_FULL | REVOKED) → ACTIVE`.

**Flow A — Same account relink** (token revoked, password change): Admin → Settings → Drive → "Reconnect" → OAuth → email must match `drive_connections.google_email` → new refresh token stored → status ACTIVE → replay `pending_uploads`. Manifest untouched (file IDs unchanged).

**Flow B — Switch to a NEW Google account** (new Gmail, quota, custody change):
1. Admin clicks "Switch Drive account" → OAuth with **new** account → row `drive_connections(status=TARGET)`.
2. App (old token) shares root folder with new email (editor). *If old token already dead:* admin manually shares folder from old Drive UI to new Gmail (guided checklist with screenshots) — app detects visibility.
3. **Migration job J15** (pg_cron every 5 min, chunked ≤ 40 files/tick to fit function limits): for each manifest file, new account calls `files.copy` (server-side Google copy; copy is **owned by new account**, works on shared files) into mirrored folder tree; verify **md5Checksum + size** match; write new `drive_file_id` to `drive_migrations.map`. Resumable cursor; retries with backoff; per-file failure list.
4. **Dual-write:** during MIGRATING, new uploads finalize into **both** accounts.
5. Progress UI (n/total, failures, retry button). At 100% verified → **cutover**: single transaction swaps active connection pointer, manifest file IDs updated from map, old connection → `GRACE` (read-only fallback 30 days), society-wide admin notice + audit.
6. Post-grace: old sharing removed (best-effort old token; else manual checklist), old connection ARCHIVED. **Rollback** available until cutover; after cutover, old files remain in old Drive (society-owned) — nothing deleted by us, ever.
- **Edge cases:** partial failure → resume, never re-copy verified files (idempotent by md5+path); name collisions → suffix `(1)` + manifest authoritative; Google copy quota (750GB/day upload) irrelevant at 15GB scale; copy ownership verified via `about.get` on new account.

**Flow C — Quota full:** nightly **J16** `about.get` → alert at 80%/95% (P1 email+push to admins) → "Storage doctor" page: largest files, purgeable (old visitor thumbs already auto-purged), suggestions: switch account (Flow B) or clean Gmail mail/photos. At 100%: writes queue in `pending_uploads`, reads unaffected, banner everywhere.

### 8.5 Manifest & permissions
`drive_files`: id, society_id, connection_id, drive_file_id, name, mime, size_bytes, md5, folder_path, **entity_type/entity_id** (invoice, receipt, noc, minutes, vendor_kyc, agreement, report, incident_photo…), **visibility** (enum: COMMITTEE, FINANCE, FLAT_OWNER(flat_id), ALL_RESIDENTS, STAFF, PUBLIC_VERIFY), uploaded_by, created_at, deleted_at (soft; Drive file moved to `Trash-me/` subfolder, never hard-deleted by app). ACL enforced in API layer + RLS on manifest rows.

### 8.6 Backups (developer Drive, free)
- **Nightly J17 via GitHub Actions** (free 2,000 min/mo private): `pg_dump` over **Supabase session pooler (IPv4!)** — direct connection is IPv6-only and GH runners are IPv4; this is a real gotcha, use `aws-0-<region>.pooler.supabase.com:5432`. Compress (zstd), encrypt (age, key in GH secret), upload via **rclone → developer Drive** (`/SocietyOS-Backups/db/YYYY/MM/`). Retention: 30 daily + 12 monthly. Restore runbook `docs/RUNBOOK-restore.md` + **quarterly restore drill** into staging project (calendar task).
- **Per-society weekly logical export** (J13): JSON/CSV of all society data + Drive file index → society's own `11-Exports/` (DPDP portability + zero-lock-in proof).
- Supabase Free has **no managed backups/PITR** — this DIY pipeline is mandatory, not optional.

---

## 9. Architecture

### 9.1 Diagram
```
Residents/Committee (PWA, Next.js)   Guard PWA (offline-first)   Vendor/Trainer portal
        │                                   │                          │
        └────────────── Vercel (Next.js 15, App Router, TS) ─────────────┘
                 │  Route Handlers = API  │  Server Components │ PWA/Service Worker
                 │                        │
   ┌─────────────┼──────────────┬─────────┼───────────────┬──────────────────┐
   │             │              │         │               │                  │
Supabase      Supabase       Supabase   Supabase      Google Drive       Brevo (email)
Postgres+RLS  Auth (OTP)     Realtime   Storage(1GB,  (per-society OAuth, Web Push (VAPID,
pg_cron+      custom SMTP    (chat,     thumbs only)  drive.file)        self-hosted send)
pg_net        via Brevo      approvals)               │
   │                                                  Developer Drive ◄── GH Actions (pg_dump+rclone)
   └─ pg_cron jobs → pg_net → /api/cron/* (secret)    Sentry (errors) · PostHog (analytics) · UptimeRobot
```

### 9.2 Stack — all free tiers (limits as of Dec 2026; re-verify at setup, they drift)
| Concern | Tool | Free allowance (approx) | Our mitigation |
|---|---|---|---|
| App hosting | **Vercel Hobby** | ~100GB bandwidth/mo, ~1M function invocations, 60s maxDuration, 2 cron jobs (daily only), 4.5MB request body | ⚠️ **Hobby ToS is non-commercial** — see Risk R1: launch beta on Hobby, plan **Cloudflare Pages** (free, commercial-OK, unlimited bandwidth) via OpenNext as drop-in fallback. Direct-to-Drive uploads bypass body/bandwidth limits. |
| DB/Auth/Realtime | **Supabase Free** | 2 projects, 500MB DB/project, 1GB storage, ~5GB egress/mo, 50k auth MAU, 500k edge invocations, 200 realtime concurrent / 2M msgs, **pauses after 7 days inactivity**, no PITR | Single DB multi-tenant + RLS; prod+staging = 2 projects; keep-alive job; archive >90d logs to Drive (J13); thumbs TTL; row budgets §9.3 |
| Scheduling | **pg_cron + pg_net** (in Supabase, free) + **GitHub Actions** for heavy jobs | minute-level in-DB schedules; GH 2,000 min/mo | All J-jobs §9.4; external **cron-job.org** as dead-man backup pinger |
| Email | **Brevo Free** | 300 emails/day, SMTP + API, webhooks | Budget governor + daily digests (M06-FR2); Supabase Auth SMTP → Brevo |
| Push | **Web Push (VAPID)** self-sent from edge/route | unlimited, free | `web-push` lib; per-device subs |
| Errors | **Sentry Developer** | ~5k errors/mo, 1 member | Low trace sample (5%), release tagging |
| Analytics | **PostHog Free** | ~1M events/mo | Event taxonomy §14.4 |
| Uptime | **UptimeRobot Free** | 50 monitors / 5-min | `/api/health` (DB ping) + demo URL |
| Files | **Google Drive** per society | 15GB/account | §8 flows; quota alerts; account switch |
| Backups | **GH Actions + rclone → developer Drive** | free | §8.6 |
| CI/CD | **GitHub Free + Vercel git integration** | unlimited public / 2,000 min private | lint→typecheck→unit→RLS tests→build→preview |
| Optional | Upstash Redis free (10k cmd/day) for rate-limit; Telegram bot (free) for notices/SOS | | Only if needed; Postgres rate-limit fallback default |
| Domain | `*.vercel.app` free initially | | Custom domain (~₹800/yr) is the **only** eventual paid item — optional |

### 9.3 Free-tier capacity plan (design constraint, not afterthought)
- **Target beta scale:** 25 societies × 150 flats ≈ 3,750 flats, ~15k users — inside auth MAU easily.
- **DB budget (500MB):** hot rows ≈ visitors 90d (~1.5M rows worst case → monthly partitions, archive J13), chat 180d, audit 3y (compact JSONB diffs), journals compact. Estimated < 350MB at target scale. **Row-count dashboard** in platform console; alert at 60% of 500MB.
- **Egress:** Drive streaming proxied counts on Vercel bandwidth (100GB) — fine; Supabase egress kept low by pagination (default 25, max 100) and lean JSON.
- **Graduation triggers (documented, not implemented):** > 40 societies or DB > 400MB → evaluate Supabase Pro ($25) or shard per-cluster projects. Architecture makes `society_id` sharding trivial later. Hard rule: archive-first, and the platform console must let the developer cap new signups (waitlist mode) when budgets hit 80%.

### 9.4 Cron registry (pg_cron → pg_net → `/api/cron/:job` with `CRON_SECRET`; heavy ones GH Actions)
| Job | Schedule | Purpose |
|---|---|---|
| J06 outbox-dispatch | every 1 min | notifications, push, email (budget-aware) |
| J01 invoice-gen | daily 02:00 IST | societies whose billing_day = today |
| J02 reminders | daily 09:00 | payment ladder, RSVP, booking, ack reminders |
| J03 late-fees | daily 01:00 | interest/late-fee accrual |
| J04 amc-visits | daily 00:30 | materialize scheduled visits, miss-detection |
| J05 close-packs | 1st of month 03:00 / FY end | monthly report pack; FY true-up draft |
| J07 sla-escalation | every 15 min | complaint SLA |
| J08 patrol-miss | every 30 min | missed patrol rounds |
| J09 meter-reminders | monthly per config | reading rounds |
| J10 stock-alerts | daily 08:00 | min-stock reorder |
| J11 compliance | daily 07:00 | T-60/30/7 renewals, AGM/audit due |
| J12 purge | daily 03:30 | visitor photos 30d, chat 180d, per retention policy |
| J13 archive-export | weekly Sun 02:00 | >90d logs → Drive JSON; per-society export |
| J14 invariants | daily 04:00 | ledger balance asserts, keep-alive ping, row-budget check |
| J15 drive-migration | every 5 min when active | chunked copy/verify (§8.4) |
| J16 drive-quota | daily 05:00 | about.get, 80/95% alerts |
| J17 db-backup | GH Actions nightly 01:30 UTC | pg_dump→encrypt→rclone→dev Drive |
| J18 demo-reset | daily 04:30 | reseed demo society (§15) |

---

## 10. Database Schema (Postgres / Supabase)

### 10.1 Conventions
- Every tenant table: `id uuid pk default gen_random_uuid()`, `society_id uuid not null references societies`, `created_at/updated_at timestamptz`, `created_by uuid`, soft-delete `deleted_at` where noted. Money = `bigint` paise. Enums as Postgres enums. FKs indexed. `updated_at` trigger global.
- **RLS on every table**, template:
```sql
alter table <t> enable row level security;
create policy tenant_read on <t> for select using (
  society_id in (select society_id from memberships
                 where user_id = auth.uid() and status = 'ACTIVE')
  -- + role/visibility predicate per table, e.g.:
  and (visibility = 'ALL_RESIDENTS' or has_role(society_id, array['ADMIN','TREASURER','AUDITOR']))
);
create policy role_write on <t> for insert with check (has_role(society_id, array['ADMIN','TREASURER']));
-- helper: has_role(uuid, role[]) security definer, stable; auditor = SELECT-only policies, never write.
```
- Service-role key used **only** in cron/webhook handlers; user requests always carry user JWT → RLS enforced. `audit_logs`: no UPDATE/DELETE policies at all.

### 10.2 Table catalog (columns abbreviated to essentials; agent expands per conventions)
**Core:** `societies`(name,type,status,tz,fy_start,pan,gstin,logo_file_id) · `society_settings`(jsonb prefs: privacy, timeouts, policies) · `blocks`(name,type) · `flats`(block_id,number,floor,area_sqft,bhk,occupancy,opening_balance) · `profiles`(user_id,name,phone,locale,avatar) · `memberships`(user_id,role,flat_id,status,valid_until,privacy jsonb) · `invitations` · `permission_overrides` · `devices` · `feature_flags` · `subscriptions` · `import_jobs`/`import_rows` · `counters`(society,scope,fy,next_val — invoice/NOC/receipt numbering, row-lock) · `idempotency_keys` · `audit_logs` · `notification_templates`/`notification_outbox`/`notifications`/`push_subscriptions`/`email_usage_daily` · `chat_threads`/`chat_messages`.

**Drive:** `drive_connections`(google_email,refresh_token_enc,status,root_folder_id,quota_used,quota_total,connected_by) · `drive_files`(§8.5) · `drive_migrations`(source_id,target_id,status,cursor,totals) · `drive_migration_map`(file_id,new_file_id,verified_md5) · `pending_uploads`.

**Gate:** `visitors`(type,name,phone,photo_thumb,flat_id,status,pass_id,vehicle,badge) · `visitor_events`(visitor_id,kind IN/OUT,at,guard_id,device) · `expected_passes`(code_hash,qr,flat_id,window,max_uses,uses) · `deny_list` · `parcels`(courier,flat_id,slot,otp_hash,status,aging) · `daily_help`/`help_assignments`(schedule jsonb)/`help_attendance`/`help_reviews` · `guard_shifts` · `patrol_checkpoints`/`patrol_scans` · `incidents` · `gate_passes`(items jsonb,photos) · `key_register` · `sos_alerts`/`sos_acks`/`broadcasts`.

**Parking/registry:** `parking_slots`/`parking_allotments`/`parking_waitlist`/`parking_violations` · `vehicles` · `pets`.

**Community:** `complaints`(category,priority,status,assignee_type/id,sla jsonb,asset_id,charge jsonb)/`complaint_comments`/`complaint_events` · `notices`/`notice_acks` · `polls`/`poll_options`/`poll_votes` · `events`/`event_rsvps`/`event_tickets` · `donation_campaigns`/`donations`(anonymous flag) · `amenities`/`amenity_pricing`(payer_type,resident/guest/trainer rates)/`bookings`(tstrange, EXCLUDE gist) · `trainers`/`classes`(trainer_fee,society_fee jsonb)/`class_sessions`/`enrollments`/`participant_fees` · `forum_posts`/`forum_comments`/`forum_reports` · `listings` · `service_providers`/`service_reviews`.

**Governance:** `elections`(status,quorum,rule jsonb)/`election_positions`/`candidates`/`election_participation`(flat_id,voted_at,proxy_file_id)/`ballots`(**no voter column**)/`meetings`/`meeting_attendance`/`resolutions`/`resolution_votes` · `rulebooks`/`rulebook_versions` · `compliance_items`(rule,next_due)/`statutory_docs`(expiry,file_id) · `committee_tasks`/`decision_logs`/`file_requests` · `handovers`/`handover_sections`/`handover_signoffs`.

**Lifecycle:** `move_requests`(kind IN/OUT/SWITCH,flat_id,dates,dues_snapshot,goods jsonb,status)/`transfer_requests`(sale docs,fee,status)/`flat_timeline`(flat_id,from,to,member_id,kind)/`noc_requests`/`noc_register`(serial,qr,type,status).

**Finance:** `charge_heads`(code,fund,gst_flag,liability_default) · `billing_plans`(fy,version,source BUDGET|MANUAL,status,effective)/`plan_lines`(head_id,basis,rate,wing_id,vacancy_rule,proration) · `budgets`/`budget_lines`/`budget_versions` · `invoices`(number,flat_id,payer_member_id,period,status,total,advance_applied,arrears,payer_type FLAT|TRAINER)/`invoice_lines`(head_id,basis_snapshot,amount,gst,prorate jsonb) · `payments`(method,utr,amount,proof_file_id,status CLAIMED|VERIFIED|REJECTED)/`payment_allocations`(payment_id,invoice_id,amount) · `refunds` · `bank_accounts`/`bank_transactions`(recon_status,match_id) · `late_fee_rules`/`waivers` · `levies`(project_id,installments) · `ledger_accounts`(type,fund,code)/`journal_entries`(period,source_entity,locked)/`journal_lines`(account_id,debit,credit — trigger Σd=Σc) · `vendor_bills`(vendor_id,po_id,gst jsonb,tds jsonb,approval jsonb,status)/`vendor_bill_lines` · `tds_rules` · `petty_expenses` · `financial_periods`(status OPEN|CLOSED|LOCKED) · `audit_queries`/`audit_observations`.

**Ops:** `vendors`(kyc jsonb,status,rating)/`rfqs`/`rfq_invites`/`quotes`(sealed_until)/`purchase_orders`/`po_lines`/`work_orders` · `amc_contracts`/`amc_assets`/`amc_schedules`(rrule)/`amc_visits`/`amc_visit_items`(checklist jsonb) · `projects`(budget_cap,funding jsonb,status)/`project_milestones`(pct,retention)/`project_diary` · `assets`(tag,warranty,depr)/`asset_logs`/`inventory_items`/`stock_moves` · `meters`/`meter_readings`(value,photo_file_id,anomaly)/`tanker_orders` · `staff`(salary jsonb)/`staff_attendance`(geo,photo)/`staff_advances`/`payroll_inputs` · `hk_areas`/`hk_checklists`/`hk_audits` · `staff_tasks`.

~110 tables. Migration files: `supabase/migrations/0001_core.sql … 0012_ops.sql`, seeds `seed/heads.sql, tds.sql, demo.sql`.

---

## 11. API Design

### 11.1 Conventions
- Next.js Route Handlers under `/api/v1/*`. JSON envelope: `{ data, meta:{cursor,next}, error:{code,message,details} }`. Errors: `401 UNAUTHENTICATED, 403 FORBIDDEN|MODULE_DISABLED, 404, 409 CONFLICT|DUES_PENDING|CAP_EXCEEDED, 422 VALIDATION, 429 RATE_LIMITED`.
- **Standard CRUD** for every resource: `GET /:res` (filter/sort/cursor pagination), `GET /:res/:id`, `POST /:res`, `PATCH /:res/:id`, `DELETE /:res/:id` (soft). Role gates per §3 matrix. Zod schemas shared client/server (`packages/shared/schemas`).
- Mutations that move money/approvals require `Idempotency-Key` header. Optimistic concurrency: `If-Match: <updated_at>` on PATCH.
- Auth: Supabase JWT; society context via `X-Society-Id` header validated against membership. Rate limit: Postgres token bucket per user+IP (60 req/min default, guard endpoints 300/min).
- Realtime channels: `society:{id}:gate`, `:notifications:{user}`, `chat:{thread}` (RLS-guarded).

### 11.2 Non-CRUD action catalog (key endpoints; CRUD implied)
| Module | Endpoint | Purpose |
|---|---|---|
| M02 | `POST /members/invite`, `POST /members/:id/suspend`, `POST /societies/switch` | membership ops |
| M05 | `POST /imports/dry-run`, `POST /imports/:id/commit` | CSV pipeline |
| M08 | `POST /drive/connect`, `POST /drive/upload-session`, `POST /drive/finalize`, `GET /files/:id` (stream), `POST /drive/switch/start`, `GET /drive/switch/progress`, `POST /drive/switch/cutover`, `POST /drive/switch/rollback` | §8 flows |
| M10 | `POST /visitors/:id/approve\|deny\|exit`, `POST /passes/verify`, `GET /gate/queue`, `POST /webhooks/gate/:token` | gate |
| M11 | `POST /help/:id/check-in\|out`, `POST /help/substitute` | attendance |
| M12 | `POST /parcels/:id/pickup` (OTP), `POST /parcels/:id/return` | desk |
| M14 | `POST /sos`, `POST /sos/:id/ack\|resolve`, `POST /broadcasts` | emergency |
| M16 | `POST /complaints/:id/assign\|escalate\|resolve\|reopen`, `POST /complaints/:id/charge` | helpdesk |
| M19 | `POST /elections/:id/nominate\|scrutinize\|vote\|close`, `GET /elections/:id/results`, `POST /meetings/:id/check-in`, `POST /resolutions/:id/vote` | governance |
| M22 | `POST /bookings` (conflict-safe), `POST /bookings/:id/cancel\|check-in` | amenities |
| M23 | `POST /classes/:id/enroll`, `POST /sessions/:id/attendance`, `POST /trainers/:id/invoice-run` | trainer billing |
| M28 | `POST /moves/:id/approve\|clear-dues\|gate-pass`, `POST /transfers/:id/execute` | lifecycle |
| M29 | `POST /nocs/:id/approve\|issue\|revoke`, `GET /verify/noc/:serial` (public) | NOC |
| M30 | `POST /billing/plans/:id/publish`, `POST /invoices/run` (cron/manual), `POST /invoices/:id/waive`, `POST /levies/:id/publish`, `GET /flats/:id/statement.pdf` | engine |
| M31 | `POST /payments/claim`, `POST /payments/:id/verify\|reject`, `POST /bank/import`, `POST /bank/auto-match`, `POST /refunds` | money |
| M32 | `POST /bills/:id/submit\|approve\|pay`, `POST /periods/:id/close\|lock\|reopen`, `POST /journals` | accounting |
| M33 | `POST /budgets/:id/project`, `POST /budgets/:id/approve`, `POST /trueup/run` | budget |
| M34 | `GET /reports/:kind?fy&format`, `POST /audit-pack`, `POST /audit/observations` | reports |
| M35 | `POST /handovers/:id/compile`, `POST /handovers/:id/sign`, `POST /handovers/:id/complete` | handover |
| M36 | `POST /rfqs/:id/invite\|open-quotes\|award`, `POST /work-orders/:id/complete` | vendors |
| M37 | `POST /amc/:id/renew`, `POST /amc-visits/:id/complete\|verify` | AMC |
| M38 | `POST /projects/:id/revise-budget`, `POST /milestones/:id/certify`, `POST /projects/:id/release-retention` | projects |
| M40 | `POST /readings/bulk`, `POST /meters/:id/bill-run` | meters |
| M41 | `POST /staff/attendance`, `POST /payroll/:period/generate`, `POST /hk-audits` | staff |
| M04 | `/platform/*` (owner-only), `GET /api/health`, `POST /api/cron/:job` (secret) | platform |

Webhooks in: Brevo (bounces), optional PG. Out: none v1 (public API = ELITE read-only keys, `api_keys` table, scoped).

---

## 12. Notifications

### 12.1 Channels & priority
P0 (SOS, gate approval, OTP): push + realtime + email, bypass quiet hours/budget. P1 (invoice, receipt, approval needed, NOC status): push + email same-day. P2 (notices, digests, reminders): daily digest email + in-app. Guard approvals realtime-first (email fallback only if no push sub).

### 12.2 Event matrix (seed templates, en+hi)
Visitor approval request → flat approvers (P0) · Visitor overstay → guard+admin (P1) · Parcel arrived → resident (P1 push) · SOS → responders (P0 all channels) · Invoice issued → payer (P1) · Payment verified/receipt → payer (P1) · Payment claimed → treasurer queue (P1) · Reminder ladder T-7/0/+3/+10/+20 → payer (P2/P1) · Bill awaiting approval → approver (P1) · Complaint assigned/SLA breach → assignee/committee (P1) · Notice published → audience (P2 digest; emergency P0) · Election phases → eligible voters (P1) · Booking confirmed/reminder/cancelled → booker (P1) · Trainer invoice → trainer (P1) · AMC visit due/missed/renewal T-60/30/7 → supervisor/admin (P1) · Compliance due → admin (P1) · Drive 80/95%/revoked → admins (P1/P0) · Migration progress/cutover → admins (P1) · Move/transfer/NOC status → requester (P1) · Handover sign pending → signatories (P1) · Daily guard summary, weekly committee digest (P2).

---

## 13. Security, Privacy, Compliance
- **Tenant isolation:** RLS everywhere (§10.1), automated cross-tenant test suite mandatory (§16.3). Service key server-only, never in client bundle (CI grep check).
- **Secrets:** Vercel env + GH secrets; Drive refresh tokens AES-256-GCM at rest; OTP/pass codes stored hashed; no PAN/bank numbers in logs (redaction middleware).
- **DPDP Act (India):** consent at signup + gate notice for visitors; purpose-limited collection; retention defaults (visitors 90d, chat 180d, photos 30d) with per-society config; **right to access/export** (M08 weekly export + on-demand), **erasure** (member PII anonymization preserving statutory financial records — documented legal basis); breach runbook; privacy policy + DPA template for societies (society = data fiduciary for its residents; platform = processor — state this clearly on marketing site).
- **Financial controls:** maker-checker, FY locks, immutable invoices (credit notes only), audit append-only, ballot secrecy (§M19).
- App security: CSP, rate limits, Zod everywhere, parameterized queries only, dependency audit CI (Renovate free), Sentry PII scrubbing.

---

## 14. NFRs & UX
- **Performance:** p95 API < 800ms warm; gate approval push < 5s; cold-start mitigated (lean bundles, edge middleware only for auth). List pages paginate 25. Lighthouse mobile ≥ 85 on marketing.
- **PWA:** installable; **guard mode offline** (IndexedDB + background sync, M10-FR7); resident read-cache for notices/directory.
- **i18n:** `next-intl`, en/hi at launch, string externalization from day 1; RTL-ready CSS.
- **A11y:** WCAG 2.1 AA basics — contrast, focus, labels, large-touch targets (guards in sunlight: high-contrast gate theme).
- **Devices:** guard = low-end Android Chrome priority; responsive admin desktop; iOS Safari PWA tested.
- **Analytics taxonomy (PostHog):** `society_onboarded, drive_connected, drive_switch_completed, invoice_generated, payment_claimed, payment_verified, visitor_entry, approval_latency_ms, complaint_resolved, election_vote_cast, booking_created, handover_completed, demo_persona_login` + weekly cohort dashboards.

---

## 15. Marketing Site & Demo Sandbox (M09)
- **Pages:** `/` (hero: "Run your entire society. Own your data."), `/features/[module]` ×43 (SEO long-tail: "society maintenance calculation software", "committee handover checklist app"...), `/pricing` (tier table §4, beta banner "Free during beta"), `/compare/{mygate,nobrokerhood,adda}` (honest matrices), `/security` (Drive ownership story), `/blog` (MDX, free), `/demo`, `/contact` (Brevo form), `/privacy /terms /dpdp`.
- **Demo society "Sunrise Heights":** 2 wings × 20 flats, all modules ON, seeded: current FY budget + invoices (some paid/overdue), visitors today, parcels, daily help, 2 AMCs (one expiring), 1 vendor bill pending approval, 1 major project at 60%, live election in VOTING phase, upcoming AGM, clubhouse with yoga class (trainer invoice!), donations drive at 70%, NOC pending, a tenant-switch mid-month, handover draft from previous term.
- **One-tap persona buttons** (Admin/Treasurer/Owner/Tenant/Guard/Auditor/Vendor/Trainer) → demo-scoped session (RLS-limited demo members; writes allowed but **nightly J18 reset** truncates `society_id = demo` and reseeds; banner "Demo — resets daily"; demo Drive = developer-owned demo Gmail with sample files; rate-limited; no emails/push actually sent from demo — logged to a visible "notification outbox" viewer instead, which is itself a great demo feature).
- Guided tour (driver.js, free) per persona: 8-step "day in the life".

---

## 16. Engineering Foundations

### 16.1 Repo (pnpm monorepo)
```
societyos/
├── apps/web/                 # Next.js 15: marketing + app + guard PWA + portals
│   ├── app/(marketing)/ (app)/ (gate)/ (portal)/ (platform)/ api/v1/ api/cron/
│   └── messages/en.json hi.json
├── packages/shared/          # zod schemas, types, money utils, RBAC constants, head catalog
├── packages/ui/              # shadcn/ui + Tailwind tokens
├── supabase/migrations/ seed/ functions/   # edge: push-send, brevo-webhook
├── docs/PRD.md RUNBOOK-restore.md RUNBOOK-drive-switch.md API.md
├── .github/workflows/ci.yml backup.yml
└── tests/ unit/ rls/ e2e(playwright)/
```
Stack: TypeScript strict, Tailwind + shadcn/ui, TanStack Query/Table, react-hook-form+zod, Recharts, pdf-lib (PDFs), exceljs/papaparse, qrcode, Serwist (PWA), driver.js, Vitest, Playwright, next-intl.

### 16.2 Env vars (`.env.example` — all obtainable free)
`NEXT_PUBLIC_SUPABASE_URL/ANON_KEY` · `SUPABASE_SERVICE_ROLE_KEY` · `SUPABASE_DB_URL` (pooler IPv4, backup only) · `GOOGLE_CLIENT_ID/SECRET` · `DRIVE_TOKEN_KEY` (32B base64) · `DEV_DRIVE_REFRESH_TOKEN` (backups) · `BREVO_API_KEY` · `BREVO_SMTP_USER/PASS` · `WEB_PUSH_VAPID_PUBLIC/PRIVATE/EMAIL` · `SENTRY_DSN` · `NEXT_PUBLIC_POSTHOG_KEY` · `CRON_SECRET` · `PLATFORM_OWNER_EMAIL` · `DEMO_SOCIETY_ID` · `TELEGRAM_BOT_TOKEN` (optional) · `AGE_SECRET_KEY` (backup encryption).

### 16.3 Testing gates (CI must pass)
- **Unit:** billing math **property tests** (Σ allocations = plan total for random societies; proration; late fee; TDS/GST; FIFO), ballot secrecy schema test, UTR dedupe.
- **RLS suite (T-RLS-*):** two seeded societies × every role × every table: cross-tenant read/write = 0 rows/403; auditor write always denied; guard sees only gate scope; vendor only own rows. **This suite is a release blocker.**
- **E2E (Playwright):** onboarding→Drive connect (mock Google in CI, real in staging), visitor offline-sync, invoice→claim→verify→receipt, booking conflict, election vote→results, tenant switch proration, handover dual sign, drive switch (mocked copy API).
- Load smoke: k6 (free, local) 50 concurrent gate approvals.

### 16.4 CI/CD
PR: lint→typecheck→unit→RLS→build → Vercel preview. Main: staging (Supabase staging project via `db push`) → manual promote prod. Renovate weekly. GH `backup.yml` = J17.

---

## 17. Delivery Plan

### 17.1 Phases (solo dev + AI agents; estimates assume agent-heavy coding)
| Phase | Weeks | Scope | Exit criteria |
|---|---|---|---|
| **P0 Foundations** | 1–2 | Repo, CI, Supabase schema core+RLS helpers, auth+memberships (M01/M02), design system, marketing shell, env/accounts (§18) | T-RLS suite green; deploy on Vercel; health monitored |
| **P1 MVP "Gate + Money"** | 3–8 | M08 Drive (connect/upload/download/relink), M05 imports, M06 notifications, M07 audit, M10 visitors + guard PWA offline, M12 parcels, M17 notices, M16 helpdesk basic, **M30/M31 billing+UPI recon**, M03 directory | One real pilot society runs a full billing month + gate daily; backups running |
| **P2 Operations** | 9–12 | M11 daily help, M13 guard ops, M14 SOS, M15 parking, M27, M32 accounting, M33 budget/true-up, M36 vendors/RFQ, M37 AMC, M39 assets, M40 meters, M41 staff/HK | Vendor bill→approve→pay→monthly expense report end-to-end; AMC auto-visits |
| **P3 Governance** | 13–16 | M19 elections/AGM, M18 polls, M28 lifecycle, M29 NOC, M34 auditor portal, **M35 handover**, M38 major works, M42 compliance, M43 workspace, **M08 Flow B drive switch** | Mock election + tenant switch + handover + drive migration pass E2E |
| **P4 Community + Launch** | 17–19 | M20–M26 (events, donations, amenities, **trainers**, forum, marketplace, services), M04 platform console, M09 demo+marketing polish, hi-IN, Google OAuth verification submitted | Public beta live with demo; 3 pilot societies; ₹0 spend |

### 17.2 Task assignment convention (for AI agents)
Task ID = `T-Mxx-nn`. Prompt template: *"Implement T-M30-03 (invoice generation job J01). Context: PRD §7, §9.4, §10.2 finance tables, §11. Conventions §16. Write migration + handler + unit property tests + RLS tests. DoD §17.4."* One module per PR; schema changes always migration-first.

### 17.3 First 10 tasks to start immediately
T-INF-01 accounts+env (§18) · T-INF-02 repo/CI · T-M01-01 core schema+RLS helpers · T-M02-01 auth+memberships+switcher · T-M08-01 OAuth connect+manifest · T-M08-02 upload-session/finalize/stream · T-M06-01 outbox+push+Brevo governor · T-M10-01 visitor CRUD+approval realtime · T-M10-02 guard PWA offline · T-M30-01 heads+plan schema+calc library (tests first).

### 17.4 Definition of Done (every task)
Migration + RLS policies + RLS tests · Zod validation · audit events · notification events wired · error states + empty states UI · en/hi strings · unit tests (money paths: property tests) · Sentry breadcrumbs · docs/API.md updated · works within free-tier budgets (no new paid dependency — **hard rule**).

---

## 18. Prerequisites Checklist (accounts — all free, ~1 day)
1. **GitHub** repo (private; Actions 2,000 min/mo).
2. **Vercel** Hobby linked to repo (note Risk R1).
3. **Supabase** ×2 projects (prod, staging); enable `pg_cron`, `pg_net`; note pooler URL.
4. **Google Cloud Console**: project → OAuth consent (External) → scopes `drive.file, openid, email, profile` → Web client, redirect `/api/drive/callback` → **publish to Production** → start verification (privacy policy URL ready). Enable Drive API.
5. **Developer Gmail** + dedicated **demo Gmail**; rclone token for backups.
6. **Brevo**: SMTP key + API key + webhook; set as Supabase custom SMTP.
7. **Sentry** project (Next.js).
8. **PostHog** project.
9. **UptimeRobot** monitors.
10. **cron-job.org** dead-man pinger.
11. VAPID keypair (`npx web-push generate-vapid-keys`).
12. Optional **Telegram bot** via BotFather.
13. Ask each pilot society for a **dedicated Gmail** during onboarding (wizard explains why: their ownership, 15GB, switchable anytime).

---

## 19. Risks & Mitigations
| # | Risk | Mitigation |
|---|---|---|
| R1 | **Vercel Hobby ToS = non-commercial** | Beta/demos fine in practice; before charging anyone, migrate `apps/web` to **Cloudflare Pages free** (commercial-allowed, unlimited bandwidth) via OpenNext — architecture is portable (no Vercel-only APIs used; cron already external). Decision gate at GA. |
| R2 | Supabase free 500MB / pause / no PITR | Row budgets + archive J13 + keep-alive J14 + DIY backups J17 + waitlist mode at 80% |
| R3 | Google OAuth "Testing" 7-day token expiry | Publish to Production day 1 (§8.1); relink flow + P0 alerts |
| R4 | OAuth verification delay / warning screen | Non-sensitive scopes only; closed beta tolerates warning; verification is free, submit in P1 |
| R5 | Society Drive 15GB full / account lost | Quota alerts, storage doctor, **Flow B switch**, Flow A relink; society owns account (custody item in M35 handover!) |
| R6 | Brevo 300/day | Priority governor + digests; OTP always reserved |
| R7 | No SMS/WhatsApp → guards/residents miss approvals | Push-first PWA, realtime ring, Telegram option, guard dialer fallback, timeout policies |
| R8 | Manual UPI verification fraud/errors | UTR uniqueness, bank CSV auto-match, maker-checker, screenshot proof, audit |
| R9 | Ballot secrecy vs auditability | Two-table split, schema-enforced, tested |
| R10 | Free-tier feature drift | Limits re-verified at setup + quarterly; adapter boundaries (email/push/hosting) keep swaps cheap |
| R11 | Single-dev bus factor | Runbooks, IaC-ish migration history, encrypted secrets escrow doc, restore drills |
| R12 | Google consumer-Gmail suitability for society records | Dedicated account recommended; terms page clarifies society ownership; export-anytime; optional secondary overflow connection on roadmap |

---

## 20. Open Questions (defaults chosen; confirm anytime)
1. India-only v1? *(Default: yes — INR, GST/TDS, DPDP, April FY.)*
2. Co-op share certificates depth? *(Default: fields + transfer fee; full share ledger P5.)*
3. Hindi at launch or P4? *(Default: P4, externalized from day 1.)*
4. Pilot society identified? Gate flows need one real community for feedback in P1.
5. Tier pricing at GA (₹/flat/month)? Placeholder: FREE / ₹2 / ₹4 / ₹6 per flat/mo — validate with pilots; beta fully free.
6. Custom domain now (~₹800/yr, only paid item) or free subdomain until GA? *(Default: free subdomain.)*
7. Telegram as official optional channel? *(Default: yes, free.)*
8. Resident finance transparency default: summary-only or full? *(Default: summary + published monthly report; society toggles.)*

---

**End of PRD v1.0.**