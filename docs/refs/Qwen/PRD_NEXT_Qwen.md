# Homeish — Next Build PRD (Gap Closure & Hardening)

**File:** docs/PRD_NEXT.md · **Version:** 1.0 · **Date:** 2026-12-17
**Status:** Proposed. Each phase requires an owner decision (next free PRD `D-xx`) and kickoff gates before implementation.
**Companion to:** docs/PRD.md, docs/IMPLEMENTATION_PLAN.md, docs/roadmap/deferred-features.md, docs/roadmap/decision-candidates.md
**Source:** repository review 2026-12-17 + external SocietyOS PRD comparison. Candidate IDs `DC-xx` map to decision-candidates.md.

---

## 0. Authority, scope rules, and how to use this document

### 0.1 Authority order (highest first)
1. `docs/AGENTS.md` — agent operating rules.
2. `docs/roadmap/deferred-features.md` — **authoritative deferrals**. Nothing in this PRD reopens them.
3. `docs/PRD.md` decision log (`D-xx`) — approved scope and boundaries.
4. `docs/IMPLEMENTATION_PLAN.md` — phase decisions and kickoff gates.
5. This document — proposed deltas, subordinate to all of the above.

If this document conflicts with any higher authority, **stop and ask the owner**. Do not resolve the conflict by building.

### 0.2 What this PRD is
- A delta document. It does **not** re-specify built features.
- Every item is either: (a) a fix/verification of existing code, (b) an enhancement to an existing module, or (c) a new capability not in the approved plan and not deferred.
- Requirement IDs are new prefixes (`FIX`, `DRV`, `HOV`, `NOC`, `BGT`, `PRC`, `TDS`, `CSV`, `DON`, `TRN`, `PET`, `PKO`, `PKV`, `DHP`, `PAY`, `CHT`, `IMP`, `SEO`) to avoid collision with existing `EXP/CORE/TEN/MWK` IDs.

### 0.3 Hard constraints (apply to every item)
- **No money movement in-app (D-38).** All new money features record charges/references only; admin confirms. No gateway SDK/webhook/credentials. Payment-gateway deferral stands.
- **Alerts in-app + Realtime only (D-41).** No SMS, WhatsApp, or push extension. **Push is untouched** — it is pending a separate owner decision in the deferred register.
- **Approved providers only:** Supabase (Auth/DB/Realtime/Storage), Brevo, Sentry, Google Drive (currently backups only; DC-01 extends scope), Vercel. Zoho Desk is optional (P65) — verify it stays disabled-by-default. No new provider without the paid-service approval gate.
- **Role model unchanged:** admin, committee (read-only), guard, housekeeping supervisor, resident, developer. **No Treasurer/Auditor/Vendor/Trainer/family login roles.** New work is admin-operated; committee reads.
- **Free tiers first.** ₹0 unless the owner approves a cost with demonstrated need.
- **Paise integers + `MAX_MONEY_PAISE`.** Never floats. Issued invoices are never edited; adjust via notes.
- **Fail-closed authorization**, `private` schema RPCs, RLS on every tenant table, registry permission maps, Zod strict schemas.
- **Migration naming:** `YYYYMMDDHHMMSS_<module>_<desc>.sql`. Generated types via `npm run db:types`; `db:types:check` must pass.
- **Tests refuse remote hosts.** Integration tests run on disposable local PostgreSQL only.
- **No placeholder/generic abstractions** for anything deferred or unadopted.

### 0.4 Explicitly NOT in this PRD (do not build, do not scaffold)
Push notifications; payment gateways; SMS/WhatsApp/phone auth; offline guard app; alternate auth/email/realtime/queue/monitoring providers; paid infra for hypothetical scale; multi-society operator overview (D-65); regional languages beyond en/hi (D-90); child exit alert (D-98); additional "done" screens (D-96); auditor/CA login portal (P41.5 advisory tracker is the decision); manual bank-recon **matching** automation (P39.3 — CSV entry assist in P72 is entry-only); guest pass sharing, light/dark choice, call gate (already P62); Treasurer/Auditor/Vendor/Trainer/family roles.

---

## 1. Delivery phases

| Phase | Theme | Items | Gate |
| --- | --- | --- | --- |
| **P69** | Correctness & hardening | FIX-01…FIX-12, PRC (proration), BGT (budget→billing publish) | Owner decision; verify-first findings reported |
| **P70** | Society Drive Vault | DRV-01…DRV-12 (DC-01) | Owner scope + privacy review + OAuth verification plan + env approval |
| **P71** | Governance | HOV (committee handover, DC-02), NOC (breadth, DC-09) | Owner decision; pilot transition/NOC evidence recommended |
| **P72** | Finance assist | TDS/GST capture-lite (DC-03), CSV entry assist (DC-06) | Owner decision; pilot CA/treasurer ask recommended |
| **P73** | Community records | DON (donations, DC-07), TRN (trainers, DC-08) | Owner decision; pilot drive/classes evidence required |
| **P74** | Optional enhancements backlog | PET, PKO, PKV, DHP, PAY, CHT (DC-10…15) | Each independently adoptable; pilot evidence per item |
| **P75** | Growth | IMP (import presets, DC-16), SEO (DC-17) | Owner decision; post-pilot |

Phases are sequential by default. P74/P75 items may be pulled forward only with an explicit owner decision. Gated items must not be scaffolded before their gate passes.

---

## 2. Fix & Verify Register (P69)

These are code/ops issues or verifications found in review. "Verify-first" means: confirm the current behavior before changing anything; if already correct, mark verified and close.

| ID | Item | Status | Evidence / concern | Action | Acceptance |
| --- | --- | --- | --- | --- | --- |
| FIX-01 | Vercel Hobby commercial use vs paid plans (DC-18) | **Confirmed risk** | Plans exist (P68) on a Hobby team; Hobby is non-commercial | Owner decides hosting path **before charging any society**: stay Hobby for free pilot only / migrate to Cloudflare Pages (OpenNext) / upgrade with paid-service approval | Decision recorded in PRD `D-xx`; no society charged until decided; runbook updated |
| FIX-02 | Supabase Storage ceiling interim guard | Confirmed risk | 1 GiB free Storage; 5 MiB files; photos grow | Add storage-budget alert in developer usage overview; downsize photos on upload; make visitor-photo retention per-society configurable | Alert fires at 80%; photo bytes reduced; retention configurable + documented |
| FIX-03 | Supabase 2-project squeeze runbook | Confirmed ops friction | `homeish-testdb` paused when demo+live opened | Document resume/pause procedure; keep local integration tests on disposable PG so testdb can stay paused | OPERATIONS.md + LOCAL_SETUP.md updated; no test requires a paused remote project |
| FIX-04 | Host routing runtime path | Verify-first | No `middleware.ts` found; routing appears in-app | Verify unknown-host 404 happens **before any data read**; add a runtime/e2e test at the actual entry path | Test proves unknown host 404 with zero society data fetched |
| FIX-05 | `next/image` optimization quota | Verify-first | `next.config.ts` has no `images` config; Hobby ~1k source-image limit | Check whether society photos use `next/image`; if so, serve directly or `unoptimized` for society uploads | No dependency on image-optimization quota for society photos |
| FIX-06 | Zoho Desk optionality | Verify-first | P65 adapter; env vars optional, absent from `.env.example` | Confirm disabled-by-default, free-tier only, no required dependency; note in deferred register if not already | Support works without Zoho; no Zoho call when unconfigured |
| FIX-07 | Visitor retention / DPDP minimization | Verify-first | Retention jobs exist; visitor expiry daily | Verify visitor photo/log retention is explicit, per-society configurable, and minimized; document default | Retention period documented + configurable; purge job tested |
| FIX-08 | Cross-society file RPC authorization | Verify-first | `core_cross_society_file_rpc` exists | Review authorization + audit coverage; ensure developer-MFA + audited + least privilege | Test: unauthorized cross-society file access denied + audited |
| FIX-09 | Proration existence | Verify-first | Not evidenced in reviewed code | See PRC-01; verify before implementing | Finding recorded; PRC implemented only if absent |
| FIX-10 | Sub-daily job granularity (optional) | Gated | One 00:00 IST daily job; SLA/reminders daily | **Only if pilot SLA evidence shows need:** evaluate Supabase `pg_cron`+`pg_net` (free, approved provider) to hit existing `/api/jobs/*` more often. No new provider. | Owner decision; if adopted, jobs idempotent + rate-limited + tested |
| FIX-11 | TS7/6 dual typecheck | Maintain | `tsc` + `tsc6 --noEmit` split documented | Keep both gates clean until tooling converges; no action beyond maintenance | CI keeps both checks |
| FIX-12 | Integrity-check coverage for new money paths | DoD | `scripts/integrity-check.mjs` covers bill allocations | Extend invariants to every new money path (proration, TDS capture, donations, trainer charges, NOC fees, fines) | Integrity script asserts new invariants; CI passes |

**P69 exit:** all verify-first items resolved (verified or fixed); FIX-01 decision recorded; FIX-02/03 shipped; PRC + BGT shipped per below; integrity extended; docs updated.

---

## 3. P69 — Correctness enhancements

### PRC — Day-based proration on move / tenant switch
**Extends:** `billing` + `tenancy` · **Plan:** inherits (standard/plus) · **DC-05**

- **PRC-01 (verify-first):** Confirm whether mid-month occupancy change already splits occupancy charges by days. If yes, document and close. If no, implement below.
- **PRC-02:** On a mid-period occupancy change (move-in/out/tenant switch), split **occupancy-liability heads** by days between outgoing and incoming payers. Owner-liability heads (e.g., sinking/corpus) stay with the owner.
- **PRC-03:** Outgoing payer ledger is frozen at change date; issue a final statement (letters/PDF pattern). Incoming payer opens fresh unless an **explicit, mutually-acknowledged arrears transfer** is recorded.
- **PRC-04:** Never edit an issued invoice. Adjust via credit/debit notes with mandatory reason; audited.
- **PRC-05:** Deterministic day-count rule (document inclusive/exclusive boundary), paise rounding with residue tracked so plan totals reconcile.

**Schema (map onto existing tenancy/billing tables; add only if absent):** occupancy change events with effective dates; proration snapshot on invoice lines (`prorate jsonb`); arrears-transfer acknowledgement fields on the switch record.

**Tests:** property tests (Σ split = full period charge; random month lengths; leap day; boundary dates); cross-society isolation; integrity invariant; e2e mid-month switch.

**Acceptance:**
- Given a 30-day month and switch on the 15th, when bills generate, then outgoing pays 14/30 and incoming 16/30 of occupancy heads; owner heads unchanged.
- Given an issued invoice, when proration adjusts, then a note is created and the original is untouched.

### BGT — Publish an approved budget as a billing plan
**Extends:** `expense` budgets (P42.5) + `billing` · **Plan:** inherits · **DC-04**

- **BGT-01:** From an **approved** annual budget (approval-meeting link present), project per-flat monthly amounts using existing charge bases (fixed / per_sqft / custom / percent_of_charge). No new basis required.
- **BGT-02:** Preview screen: per-flat projection, side-by-side vs current rates, total reconciliation. Rounding residue posts to a documented adjustment line so Σ per-flat = budget total exactly.
- **BGT-03:** Publish creates/updates the FY billing charge configuration; audited; requires admin. Existing manual generation remains available.
- **BGT-04:** Mid-year revision = new version with effective date + diff report; prior versions immutable.

**Schema:** `budget_publications` (budget_id, fy, published_at, published_by, projection_snapshot jsonb, plan_ref). Map plan_ref onto existing billing setup tables.

**Tests:** projection property tests; reconciliation to the paisa; publish audit; revision immutability; e2e approve→preview→publish→generate.

**Acceptance:**
- Given an approved ₹60,00,000 budget and 100 flats on area basis, when published, then Σ per-flat annual = ₹60,00,000 exactly.
- Given a draft budget, when publish attempted, then blocked.

---

## 4. P70 — Society Drive Vault (DRV, DC-01)

**Goal:** each society owns its documents in its own Google account; Postgres holds a manifest only; account switching is guided and verifiable. Removes the Supabase Storage ceiling for society documents.

**Kickoff gates (all required before coding):**
1. Owner scope decision (`D-xx`) adopting DC-01.
2. Privacy review: folder ACLs, DPDP roles (society = fiduciary, platform = processor), retention/erasure across Drive, developer never holds society docs.
3. OAuth plan: **`drive.file` only** (non-sensitive; no full Drive scope; no paid CASA). App published to **Production** (Testing refresh tokens expire in 7 days). Free verification: homepage, privacy policy, domain verification, scope justification.
4. Env approval for new vars (list below). No secrets in chat/commits.
5. Hosting decision FIX-01 if charging is imminent.

**New env vars (owner approval required):** `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `DRIVE_TOKEN_KEY` (32-byte base64, AES-256-GCM). Reuse existing backup Drive config where possible; do not duplicate providers.

### Requirements
- **DRV-01 Connect:** admin connects a society Google account via OAuth at onboarding/settings. Recommend a dedicated Gmail. Store refresh token **encrypted** (AES-256-GCM, key in env, never in DB). Scopes: `drive.file`, `openid`, `email`, `profile`. Create app folder tree.
- **DRV-02 Manifest:** `drive_files` records metadata + entity link + visibility only; no file bytes in Postgres.
- **DRV-03 Upload:** server mints a Google **resumable session URI**; browser uploads directly to Google (bypasses hosting body/bandwidth limits); `finalize` moves file into folder, reads md5/size, writes manifest, links entity. MIME/size limits per existing file rules unless owner approves expansion.
- **DRV-04 Download:** RBAC-proxied stream with Range support; audit every read. **No public Drive links.** Optional admin time-boxed share link.
- **DRV-05 Folder tree:** Statutory / Rulebook / Meetings / Finance{FY}(Invoices,Receipts,VendorBills,Reports,AuditPack) / NOC / Vendors / AMC / Projects / MoveDocs / Events / Exports / Misc.
- **DRV-06 Quota:** nightly `about.get`; alert at 80/95% via in-app + email (existing Brevo governor); "storage doctor" (largest files, suggestions). At 100%, writes queue in `pending_uploads`; reads unaffected.
- **DRV-07 Relink (same account):** on `invalid_grant`, mark REVOKED, alert admins, pause writes, guide reconnect; email must match; replay pending uploads. Manifest unchanged.
- **DRV-08 Switch (new account):** connect target → share old root to new email (or guided manual share if old token dead) → chunked `files.copy` job (copy owned by new account) → verify md5+size → dual-write during migration → atomic cutover (swap connection pointer + manifest IDs) → old connection GRACE (read-only 30d) → archive. Resumable cursor; per-file failure list; rollback before cutover. Nothing hard-deleted.
- **DRV-09 Backfill:** existing Supabase Storage society documents copy to Drive, verify, switch pointer, keep grace period. Thumbnails/avatars may remain in Storage.
- **DRV-10 Erasure/retention:** DPDP erasure anonymizes DB PII and handles Drive files per policy (move to restricted/trash folder; never hard-delete statutory records without legal basis). Document the rule.
- **DRV-11 Custody:** Drive account custody becomes a committee-handover item (HOV).
- **DRV-12 Weekly society export (optional sub-task):** JSON/CSV of society data + Drive index → society `Exports/` folder (portability).

**Schema:** `drive_connections` (society_id, google_email, refresh_token_enc, status ACTIVE|TARGET|MIGRATING|GRACE|REVOKED|QUOTA_FULL|ARCHIVED, root_folder_id, quota_used/total, connected_by), `drive_files` (society_id, connection_id, drive_file_id, name, mime, size, md5, folder_path, entity_type/id, visibility, uploaded_by, deleted_at), `drive_migrations` (source/target, status, cursor, totals), `drive_migration_map` (file_id, new_file_id, verified_md5), `pending_uploads`.

**RPC/API (private schema + RLS):** `drive.connect`, `drive.upload_session`, `drive.finalize`, `files.download`, `drive.switch.start`, `drive.switch.progress`, `drive.switch.cutover`, `drive.switch.rollback`, `drive.quota.check`, `drive.backfill`. OAuth callback route. All fail-closed; admin-only for connect/switch; read ACL per visibility.

**Jobs:** daily quota check; migration worker (chunked, idempotent, resumable); pending-upload replay; backfill worker. Use existing daily job unless FIX-10 adopted.

**Tests:** mocked Google in CI; real OAuth in staging; cross-society isolation; token encryption; switch resumability + checksum verification + rollback; quota alerts; erasure; e2e connect→upload→download→switch.

**Acceptance:**
- Given a connected society, when a document is uploaded, then bytes live only in that society's Drive and Postgres holds a manifest row.
- Given a switch to a new Gmail, when migration completes, then every file is md5-verified, cutover is atomic, and old files remain untouched in the old account.
- Given a revoked token, when a write is attempted, then it queues and admins are alerted; reads still work.

**Guardrails:** `drive.file` only; encrypted tokens; RBAC on every read/write; no public links; nothing hard-deleted; developer Drive never holds society docs; quota alerts mandatory.

---

## 5. P71 — Governance

### HOV — Committee handover pack (DC-02)
**Extends:** meeting/election + memberships + documents · **Plan:** pro (governance) · **No new roles**

- **HOV-01:** Term object: roster, start/end, linked election/meeting.
- **HOV-02:** Auto-compiled pack: financial position, fund balances, asset register, AMC expiry calendar, vendor contracts, open complaints/projects, document index, compliance items, **credentials custody** (bank signatory, Drive account if DRV adopted, gate devices, UPI VPA, bot admin if any), open tasks.
- **HOV-03:** Dual sign-off (outgoing + incoming) via existing OTP/email pattern, per section; dispute notes; unresolved items become tracked tasks.
- **HOV-04:** On completion, **atomic role swap**: outgoing admin → committee (read-only) for a configurable grace period (default 90d); incoming gains admin. No new role. Audited.
- **HOV-05:** Pack PDF + index stored under existing file rules (Drive if adopted); society notified in-app.

**Schema:** `committee_terms`, `handover_packs`, `handover_sections`, `handover_signoffs`. Reuse memberships for swap.

**Tests:** atomic swap transaction; unsigned-section block; grace expiry; cross-society isolation; e2e compile→sign→complete.

**Acceptance:**
- Given an unsigned section, when completion attempted, then blocked.
- Given both sign-offs, then old admins lose write access in the same transaction new ones gain it.

### NOC — NOC breadth (DC-09)
**Extends:** `tenancy` (plus) + letters + billing dues gate · **No new roles**

- **NOC-01:** Types: SALE, RENT/LEASE, RENOVATION, LOAN/BANK, OTHER. Request → dues gate (billing) → admin approval → numbered PDF (letters pattern) → register.
- **NOC-02:** Public verify route `/verify/noc/:serial` showing **minimal** info (valid/revoked, type, date). No personal data.
- **NOC-03:** Revocation with reason; audited; verify page updates.
- **NOC-04:** Fees recorded as billing ad-hoc charges (no money movement). Renovation may carry a deposit + contractor list (reuse visitor pass patterns; keep minimal).
- **NOC-05:** Dues gate blocks issuance until cleared or an admin-approved settlement plan exists (audited).

**Schema:** `noc_requests`, `noc_register` (serial, type, status, dues_snapshot, qr/verify token, file_ref).

**Tests:** dues gate; serial uniqueness; verify minimal disclosure; revocation; cross-society; e2e request→approve→issue→verify→revoke.

**Acceptance:**
- Given unpaid dues, when issuance attempted, then blocked with the dues amount.
- Given a revoked NOC, when the public page loads, then it shows revoked and nothing personal.

---

## 6. P72 — Finance assist (gated: pilot CA/treasurer ask)

### TDS — Vendor-bill TDS + GST capture-lite (DC-03)
**Extends:** `expense`/`vendor` · **Advisory pattern (P41.5)** · **No filing, no money movement**

- **TDS-01:** One-time advisory acknowledgement per society: this assists record-keeping and does not replace a CA.
- **TDS-02:** Optional capture on vendor bills: TDS section/rate/amount, GST breakup. Optional auto-calc from **society-editable, versioned** presets (194C/194J/194I); thresholds editable. Capture-only is acceptable for v1.
- **TDS-03:** 26Q-ready TDS summary export (CSV) for the CA. No e-filing.
- **TDS-04:** Payout remains a recorded reference; maker-checker via existing approval threshold.

**Schema:** bill fields (tds_section, tds_rate_bps, tds_amount_paise, gst_breakup jsonb); `tds_rules` (society-editable, versioned); advisory acknowledgement flag.

**Tests:** paise math; threshold rules; export columns; advisory gate; cross-society.

### CSV — Bank-statement entry assist (DC-06)
**Extends:** `expense` manual recon (P39.3/EXP-9) · **Does NOT reopen manual matching or gateway deferral**

- **CSV-01:** Optional CSV upload pre-fills **draft** reconciling items (date, reference, party, type, amount) into the existing register. Generic mapper first; bank presets later.
- **CSV-02:** Admin confirms each item. **No auto-match posting, no book alteration.** Matching stays manual.
- **CSV-03:** Import batch id + dry-run + rollback, reusing import patterns.

**Schema:** `bank_statement_imports`, `bank_statement_import_rows` → draft register items.

**Tests:** draft-only; no posting; dry-run/rollback; malformed CSV; cross-society.

---

## 7. P73 — Community records (gated: pilot evidence)

### DON — Donation campaigns (DC-07)
**Extends:** `expense` income (plus) + letters · **Record-only (D-38)**

- **DON-01:** Campaigns (festival/corpus/cause): target, deadline, suggested amounts, optional anonymity.
- **DON-02:** Recorded pledges + admin-confirmed UPI references (billing pattern). Receipts via letters. No gateway.
- **DON-03:** Donor wall opt-in; anonymous identity visible only to authorized roles.
- **DON-04:** Utilization report linking recorded spend; surplus handling decision recorded.

**Schema:** `donation_campaigns`, `donations` (anonymous flag, upi_ref, confirmed_by).

**Tests:** anonymity everywhere; admin confirmation; utilization math; cross-society.

### TRN — External trainer / classes (DC-08)
**Extends:** `amenity` (standard) + `expense` income + billing references · **No Trainer login role**

- **TRN-01:** Admin-managed trainer records (no login). Class program: schedule, amenity, capacity, participant fee (payable to trainer directly), society amenity fee.
- **TRN-02:** Enrollments + waitlist; trainer attendance recorded by admin/guard per existing patterns.
- **TRN-03:** **Two separate ledgers:** participant→trainer fees are informational (never society income); society→trainer amenity charge recorded as an income item with usage lines + admin-confirmed UPI reference. Design decision at kickoff: use expense income record (lighter) vs extend billing payer (heavier). Default to the lighter path.
- **TRN-04:** Auto-create amenity bookings per session (conflict rules hold); monthly usage statement PDF optional.
- **TRN-05:** Overdue society charge → suspend sessions (admin action).

**Schema:** `trainer_records`, `class_programs`, `class_sessions`, `enrollments`, `participant_fee_records`, `trainer_amenity_charges`.

**Tests:** ledger separation; booking conflicts; no cross-society; e2e program→sessions→charge→confirm.

**Acceptance:**
- Given ₹300/session × 12 sessions, when month closes, then society charge = ₹3,600 with session lines; participant fees never appear in society income.

---

## 8. P74 — Optional enhancements backlog (each independently gated)

Light specs. Adopt individually with pilot evidence; do not scaffold unadopted items.

| ID | Extends | Delta | Key acceptance |
| --- | --- | --- | --- |
| **PET** (DC-10) | `directory` (basic) | Pet records: species/breed/photo, vaccination doc + expiry reminder, optional pet-fee charge via billing, policy ack | Expiry reminder fires; fee is a recorded charge; docs under file rules |
| **PKO** (DC-11) | `delivery` (basic) | Pickup OTP (in-app only, no SMS) + lockout after 3 failures → admin | Wrong OTP ×3 locks; admin unlock audited |
| **PKV** (DC-12) | `parking` (standard) + billing fines | Violation report (photo, slot/zone, vehicle) → notice → optional fine to next bill; appeal flow | Fine appears as recorded charge; appeal audited; photo under file rules |
| **DHP** (DC-13) | `visitor` frequent visitors (basic) | Substitute one-day pass (resident-approved), ID/police-verification expiry alerts, monthly attendance CSV | Substitute pass valid one day; expiry alert; export correct |
| **PAY** (DC-14) | `staff` (standard) | Monthly payroll input sheet (present days, OT, advances, deductions) CSV export; advances with recovery schedule | Sheet reconciles to attendance; no money movement; payout recorded reference |
| **CHT** (DC-15) | `directory` (basic) | Resident↔resident 1:1 chat (Realtime) with mute/report/block, admin moderation queue, configurable retention. **Excludes call gate + guest pass sharing (P62)** | Cross-society chat impossible; moderation works; retention purges; no new provider |

---

## 9. P75 — Growth (gated, post-pilot)

- **IMP-01 (DC-16):** ADDA/MyGate column-mapping presets for the existing bulk import (P56). Reuse validator/dry-run/rollback. No new provider. Gate: a switching society provides a real export.
- **SEO-01 (DC-17):** Per-module public landing pages + honest competitor compare pages. **Must not advertise deferred features** (no "coming soon" for deferred items). Gate: owner approval; post-pilot.

---

## 10. Cross-cutting requirements (apply to all phases)

### 10.1 Schema & security
- Every new tenant table: `society_id`, `created_at/updated_at`, `created_by`, soft-delete where applicable; money = bigint paise; enums; indexed FKs; RLS; `private` schema RPCs; fail-closed `authorize`; registry permission maps updated.
- No cross-society access. Every new table gets cross-society isolation tests.
- Secrets encrypted at rest (Drive tokens); no PAN/bank numbers in logs; log scrubbing.

### 10.2 Plans & flags
New/extended capabilities inherit their host module's plan. If a new switchable module is proposed, assign a plan key per D-105 and update `plans.ts` + registry + tests. Default mapping:

| Capability | Host module | Plan |
| --- | --- | --- |
| DRV | core infrastructure | all plans (storage backend) |
| HOV | meeting/governance | pro |
| NOC | tenancy | plus |
| TDS/CSV | expense | plus |
| DON | expense | plus |
| TRN | amenity | standard |
| PET | directory | basic |
| PKO | delivery | basic |
| PKV | parking | standard |
| DHP | visitor | basic |
| PAY | staff | standard |
| CHT | directory | basic |
| IMP/SEO | core website/registration | all |

### 10.3 Jobs & notifications
- Use the existing daily job unless FIX-10 is adopted. New scheduled tasks register there.
- Notifications: in-app + Realtime; email via existing Brevo quota governor. No push/SMS/WhatsApp.
- All jobs idempotent; re-runs safe; audited.

### 10.4 Testing & CI (Definition of Done)
Every item: migration + RLS + cross-society tests · Zod strict · audit events · notification events · error/empty states · en/hi strings · unit tests (property tests for money) · integration on disposable local PG · e2e + axe where UI · integrity-check extension for money paths · Sentry breadcrumbs · docs updated (PRD decision log, IMPLEMENTATION_PLAN, DATABASE.md, API.md, ARCHITECTURE.md if infra, OPERATIONS.md runbooks, UAT_SCRIPT.md, help-centre) · `npm run check` (incl. `tsc` + `tsc6`), `db:types:check`, migration-naming, source-header, public-env, privileged-import, Gitleaks, CodeQL, integrity, build all green.

### 10.5 Privacy / DPDP
Consent + purpose limitation; retention configurable + minimized; erasure handles Drive files (DRV-10); public verify pages minimal disclosure; privacy policy updated for Drive ownership; DPA template clarifies society = fiduciary, platform = processor.

### 10.6 Capacity
Storage-budget alert (FIX-02); Drive quota alerts (DRV-06); developer usage overview shows rows/files/email/MAU vs free-tier budgets; waitlist mode at 80% if needed. No paid infra without approval.

### 10.7 i18n / a11y
en/hi strings for all new UI; WCAG 2.1 AA basics; guard sunlight high-contrast where relevant; keyboard/screen-reader tested.

---

## 11. UAT additions (append to docs/UAT_SCRIPT.md)
- P69: mid-month tenant switch proration; budget approve→publish→generate; storage alert; unknown-host 404.
- P70: Drive connect→upload→download→quota alert→relink→switch→rollback; erasure with Drive.
- P71: handover compile→dual sign→atomic swap→grace; NOC dues gate→issue→verify→revoke.
- P72: TDS advisory→capture→export; CSV draft-only import.
- P73: donation anonymity + utilization; trainer ledger separation + booking conflict.
- P74/P75: per adopted item.

## 12. Kickoff gate checklist (per phase)
Owner decision `D-xx` · scope boundary · privacy/security review · cost (₹0 unless approved) · env-var approval if any · provider check · role-model check · pilot evidence for gated items · hosting decision if charging · migration plan · test plan · docs plan. **No coding before gates pass.**

## 13. Decision log placeholders
Record at adoption: `D-xx — P69 correctness & hardening`, `D-xx — P70 Society Drive Vault`, `D-xx — P71 governance`, `D-xx — P72 finance assist`, `D-xx — P73 community records`, `D-xx — P74 backlog item(s)`, `D-xx — P75 growth`, `D-xx — hosting path (FIX-01)`.

## 14. Agent execution
Use `docs/AGENT_PROMPT_NEXT.md` as the operating prompt. Work phase-by-phase, one module per PR, verify-first, stop-and-ask on any gate conflict. Do not rebuild existing features. Do not reopen deferrals.