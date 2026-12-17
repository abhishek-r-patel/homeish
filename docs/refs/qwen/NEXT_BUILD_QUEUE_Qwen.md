# Next Build Queue — Dispatch Board

**File:** docs/NEXT_BUILD_QUEUE.md · **Version:** 1.0 · **Date:** 2026-12-17
**Purpose:** single entry point for continuing Homeish. Orders every remaining task, its gate, and its unblock owner.
**Living document:** the agent updates the Status column after each pass/merge and appends a changelog row. Do not reorder or add scope without owner approval.
**Snapshot at creation:** nothing from PRD_NEXT implemented. Two read-only passes are ready; everything else is gated.

## Document map

| Doc | Role |
| --- | --- |
| `docs/AGENTS.md` | Operating rules (highest authority) |
| `docs/roadmap/deferred-features.md` | Authoritative deferrals — never reopen |
| `docs/PRD.md` + `docs/IMPLEMENTATION_PLAN.md` | Approved scope, decisions, phase status |
| `docs/PRD_NEXT.md` | The delta build spec (P69–P75) |
| `docs/AGENT_PROMPT_NEXT.md` | Agent operating prompt |
| `docs/P69_VERIFY_FIRST.md` | Read-only verification pass |
| `docs/P69_IMPLEMENTATION_PR_TEMPLATE.md` | PR body + Definition of Done |
| `docs/proposals/drive-vault.md` | P70 technical design |
| `docs/P70_DRIVE_VAULT_GATES.md` | P70 kickoff gates |
| **this file** | What to do next |

## 0. Legend

| Code | Meaning | Who unblocks |
| --- | --- | --- |
| `READY-R` | Read-only investigation may start now | agent |
| `READY-D` | Docs-only draft may start now | agent (owner reviews PR) |
| `BLOCK-V` | Awaiting verify-first verdict + owner acknowledgement | owner |
| `BLOCK-O` | Awaiting owner decision | owner |
| `BLOCK-G` | Gated: pilot evidence + owner decision | owner |
| `BLOCK-D` | Awaiting a dependency task | predecessor |
| `AWAITING-OWNER` | Pass complete, report written, stopped | owner |
| `DONE` | Merged and verified | — |
| `CLOSED-OK` | Verified already built — **do not implement** | — |

## 1. Dispatch algorithm (follow exactly)

1. Read the authority chain: AGENTS.md → deferred-features.md → PRD decision log → IMPLEMENTATION_PLAN → PRD_NEXT.
2. Scan the queue top-to-bottom. Pick the **first** task whose Status is `READY-R` or `READY-D` **and** whose dependencies are `DONE`/`CLOSED-OK`.
3. If the task is `READY-R`: run the read-only pass, write **only** its report artifact, set Status `AWAITING-OWNER`, report, and **stop**. Do not implement.
4. If the task is `READY-D`: draft the docs, open a docs-only PR into `beta`, set Status `AWAITING-OWNER`.
5. If a task is implementation and all gates are green: use `P69_IMPLEMENTATION_PR_TEMPLATE.md` (substitute phase/ID), one module per PR, full DoD, beta verification, owner approval before `beta` → `main`.
6. If **no** task is READY: print the Owner Action Inbox (§3) and **stop**. Do not skip ahead into gated phases. Do not scaffold.
7. `READY-R` passes may run in parallel; each writes only its own report.
8. Never start P72–P75 while their gate is `BLOCK-G`.

## 2. Queue

| ID | Phase | Task | Type | Depends on | Gate | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Q-001 | P69 | Verify-first pass FIX-04…FIX-09 → `docs/audits/p69-verify-findings.md` | read-only | — | none | **READY-R** |
| Q-002 | P69 | FIX-01 hosting decision (Hobby vs Cloudflare vs paid) | owner decision | — | blocks **charging only**, not free-pilot work | BLOCK-O |
| Q-003 | P69 | FIX-03 project-squeeze runbook (OPERATIONS + LOCAL_SETUP) | docs-only | — | normal PR review | **READY-D** |
| Q-004 | P69 | FIX-02 storage interim guard (80% alert, photo downsize, retention config) | implementation | Q-001, Q-008 | owner ack | BLOCK-V |
| Q-005 | P69 | FIX-04 host routing before data read + e2e | implementation | Q-001 | owner ack of finding | BLOCK-V |
| Q-006 | P69 | FIX-05 society photos off `next/image` quota | implementation | Q-001 | owner ack | BLOCK-V |
| Q-007 | P69 | FIX-06 Zoho optional / disabled-by-default | implementation | Q-001 | owner ack | BLOCK-V |
| Q-008 | P69 | FIX-07 visitor retention explicit + configurable + DPDP | implementation | Q-001 | owner ack + privacy | BLOCK-V |
| Q-009 | P69 | FIX-08 cross-society file RPC gate + audit + denial test | implementation | Q-001 | owner ack + privacy | BLOCK-V |
| Q-010 | P69 | PRC proration (**only if FIX-09 = GAP_CONFIRMED**) | implementation | Q-001 | owner ack; if verified → `CLOSED-OK` | BLOCK-V |
| Q-011 | P69 | BGT publish approved budget → billing plan | implementation | Q-001 | owner decision | BLOCK-O |
| Q-012 | P69 | FIX-12 integrity coverage for new money paths | rolling DoD | Q-010, Q-011 | embedded in those PRs | BLOCK-D |
| Q-013 | P69 | FIX-10 sub-daily jobs via `pg_cron` (optional) | gated | pilot SLA evidence | owner + evidence | BLOCK-G |
| Q-020 | P70 | Gate pass: resolve C1–C12 → `docs/audits/p70-drive-vault-gates.md` | read-only | — | none | **READY-R** |
| Q-021 | P70 | G1 owner scope decision + sub-decisions D1–D8 | owner decision | Q-020 draft | — | BLOCK-O |
| Q-022 | P70 | G2 provider + OAuth-client reuse/separate | owner decision | Q-020 | — | BLOCK-O |
| Q-023 | P70 | G3 privacy review + ACL & retention/erasure matrices | owner sign-off | Q-020 (agent may draft) | — | BLOCK-O |
| Q-024 | P70 | G4 OAuth console: `drive.file`, Production, verification, redirect strategy | **owner console** | Q-022 | — | BLOCK-O |
| Q-025 | P70 | G5 env approvals + secrets stored + key generated/custody | **owner secrets** | Q-021, Q-028 | — | BLOCK-O |
| Q-026 | P70 | G6/G7 role-model + ₹0 cost confirmations | owner decision | Q-021 | — | BLOCK-O |
| Q-027 | P70 | G8 hosting dependency (only if charging) | owner decision | Q-002 | — | BLOCK-O |
| Q-028 | P70 | G9 pending-upload staging mode + cap/TTL | owner decision | Q-020 | — | BLOCK-O |
| Q-029 | P70 | G10 migration + backfill plan approval | agent drafts → owner | Q-020 | — | BLOCK-O |
| Q-030 | P70 | G11 demo Gmail (synthetic) + pilot society selection | **owner action** | — | — | BLOCK-O |
| Q-031 | P70 | G12 fallback + custody + revocation + quota docs | agent drafts → owner | Q-020 | — | BLOCK-O |
| Q-032 | P70 | DRV PR1 schema + RLS + helpers wired to C1 | implementation | **all G1–G12 GREEN** | hard AND | BLOCK-D |
| Q-033 | P70 | DRV PR2 connection: crypto/oauth, attach/relink/revoke, callback | implementation | Q-032 | — | BLOCK-D |
| Q-034 | P70 | DRV PR3 upload-session/finalize + RBAC download + read log | implementation | Q-033 | — | BLOCK-D |
| Q-035 | P70 | DRV PR4 switch state machine + cutover + rollback | implementation | Q-034 | — | BLOCK-D |
| Q-036 | P70 | DRV PR5 pending + backfill + quota + jobs | implementation | Q-035 | — | BLOCK-D |
| Q-037 | P70 | DRV PR6 erasure (+ share links / export only if D2/D3 = v1) | implementation | Q-036 | — | BLOCK-D |
| Q-038 | P70 | DRV PR7 runbook + UAT + help-centre + demo seed | docs/demo | Q-037 | — | BLOCK-D |
| Q-040 | P71 | HOV committee handover pack + dual sign-off + atomic swap | implementation | Q-038 if custody used | owner decision | BLOCK-O |
| Q-041 | P71 | NOC breadth (sale/rent/renovation/loan) + verify page | implementation | — | owner decision | BLOCK-O |
| Q-050 | P72 | TDS/GST capture-lite + CA export | gated | pilot CA/treasurer ask | owner + evidence | BLOCK-G |
| Q-051 | P72 | Bank-statement CSV **entry assist** (no auto-match) | gated | pilot treasurer ask | owner + evidence | BLOCK-G |
| Q-060 | P73 | DON donation campaigns (record-only) | gated | pilot drive evidence | owner + evidence | BLOCK-G |
| Q-061 | P73 | TRN external trainers / classes (two ledgers) | gated | pilot classes evidence | owner + evidence | BLOCK-G |
| Q-070 | P74 | PET pets registry | optional | pilot need | owner per item | BLOCK-G |
| Q-071 | P74 | PKO parcel pickup OTP | optional | pilot need | owner per item | BLOCK-G |
| Q-072 | P74 | PKV parking violations → fine | optional | pilot need | owner per item | BLOCK-G |
| Q-073 | P74 | DHP daily-help substitutes + expiry + export | optional | pilot need | owner per item | BLOCK-G |
| Q-074 | P74 | PAY staff payroll input sheet | optional | pilot need | owner per item | BLOCK-G |
| Q-075 | P74 | CHT resident chat (excludes P62 call gate) | optional | pilot need + moderation decision | owner per item | BLOCK-G |
| Q-080 | P75 | IMP ADDA/MyGate import presets | gated | real switcher export | owner + evidence | BLOCK-G |
| Q-081 | P75 | SEO per-module + compare pages | gated | post-pilot | owner | BLOCK-G |

## 3. Owner Action Inbox (only you can do these)

Batch these to unblock the most work:

1. **Acknowledge the P69 verify findings** once Q-001 reports → unblocks Q-004…Q-010 individually.
2. **Q-002 hosting decision** — required before charging anyone; not blocking free-pilot work.
3. **Q-011 BGT decision** — adopt budget→billing publish?
4. **P70 adoption (Q-021)** with sub-decisions D1–D8 (staging mode, share links, weekly export, committee visibility, MIME/size, backfill grace, visitor photos, custody).
5. **Q-022 client decision** — reuse the backup OAuth client or create a separate one.
6. **Q-023 privacy sign-off** — ACL + retention/erasure matrices.
7. **Q-024 Google console** — scopes `drive.file` only, consent screen **Production**, verification assets, redirect strategy. *Agent cannot do this.*
8. **Q-025 secrets** — approve env vars, generate `DRIVE_TOKEN_KEY`, store in Vercel/GitHub. *Never paste values into chat.*
9. **Q-030 demo Gmail + pilot society** — synthetic demo account; name one real pilot.
10. **Q-040/Q-041 P71 decisions** — handover and NOC breadth.
11. **P72–P75 gates** — provide pilot evidence or defer each item explicitly.

## 4. Gated backlog — do not start

P72 (Q-050/051), P73 (Q-060/061), P74 (Q-070…075), P75 (Q-080/081) require **pilot evidence + an owner decision each**. Until then: no code, no schema, no env, no placeholders, no "coming soon" UI. If the owner declines an item, move it to `deferred-features.md` with a guardrail and mark it `DEFERRED` here.

## 5. Standing rules (apply to every task)

- Never reopen a deferred item: push, gateways, SMS/WhatsApp/phone auth, offline guard app, alternate providers, paid infra, multi-society overview, languages beyond en/hi, child exit alert, extra "done" screens, auditor login, manual-recon matching automation, new login roles.
- No money movement in-app. Alerts in-app + Realtime; email via the Brevo governor. Push untouched.
- Paise integers; issued invoices never edited; integrity invariants extended for every new money path (FIX-12).
- Fail-closed authorization, `private` RPCs, RLS + cross-society tests on every new table.
- Keep both typechecks clean (`npm run typecheck` and `npx tsc6 --noEmit`) — FIX-11 is standing maintenance.
- Tests on disposable local PostgreSQL only; never the `live` profile; fixtures dev-only; demo synthetic; never reset production.
- One module per PR; migration-first; full DoD per the PR template; beta verification; owner approval before `beta` → `main`.

## 6. Status update protocol

After each pass or merge, the agent:
1. Updates the task's Status cell.
2. Appends a changelog row below.
3. Reports: task ID, what changed, checks run, gates passed, blockers, next READY task (or "none — stopped").

| Date | Task | New status | Evidence / PR |
| --- | --- | --- | --- |
| 2026-12-17 | — | queue created | this file |

## 7. Stop conditions

- No READY task → print the Owner Action Inbox and stop.
- Any conflict with the deferred register or decision log → stop and ask.
- Any new provider / env var / role / money movement / SMS / push implication → stop.
- Any P70 gate not GREEN → do not start Q-032 or later.
- Any verify verdict of `VERIFIED_OK` → mark `CLOSED-OK`; do not implement.
- Any privacy/DPDP uncertainty → owner + privacy review first.