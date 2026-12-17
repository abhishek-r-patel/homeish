# P69 — Implementation PR Template & Definition of Done

**File:** docs/P69_IMPLEMENTATION_PR_TEMPLATE.md · **Version:** 1.0 · **Date:** 2026-12-17
**Status:** Operating template. Use only after the P69 verify-first findings are acknowledged by the owner.
**Authority:** AGENTS.md > deferred-features.md > PRD decision log > IMPLEMENTATION_PLAN > PRD_NEXT.md > this template.
**Companion:** docs/P69_VERIFY_FIRST.md, docs/audits/p69-verify-findings.md, docs/PRD_NEXT.md §2–3.

---

## 0. Use this template only when ALL are true
- The item appears in `docs/audits/p69-verify-findings.md` with verdict `GAP_CONFIRMED` or `PARTIAL`.
- The owner has acknowledged the finding and approved implementation (PRD `D-xx` or an explicit owner instruction recorded in IMPLEMENTATION_PLAN).
- The item is **not** in `deferred-features.md`.
- No new provider, env var, login role, money movement, SMS/WhatsApp, or push change is required. If any is required, **stop and ask** — do not use this template.

`VERIFIED_OK` items are **closed, not implemented**. Do not open a PR for them.

---

## 1. Pre-flight gates (complete before coding)

- [ ] Owner acknowledgement linked (decision `D-xx` or IMPLEMENTATION_PLAN entry).
- [ ] Verify-first finding linked (`docs/audits/p69-verify-findings.md`, FIX-xx / PRC / BGT).
- [ ] Scope is **one module / one FIX item**. No unrelated changes. (Combining FIX items requires explicit owner approval.)
- [ ] Deferred register checked — no deferral reopened.
- [ ] Provider check — Supabase / Brevo / Sentry / Vercel / approved Google Drive only. Zoho stays optional.
- [ ] Role-model check — admin / committee / guard / hk_supervisor / resident / developer only. No new roles.
- [ ] Money check — paise integers; no in-app money movement; issued invoices never edited.
- [ ] Alert check — in-app + Realtime only; email via Brevo governor; **push untouched**.
- [ ] Env check — no new env vars unless approved; never use the `live` profile locally.
- [ ] Privacy check — DPDP impact considered (retention, erasure, minimal disclosure).
- [ ] Branch created per AGENTS.md convention. If unspecified: `p69/<id>-<slug>` (e.g. `p69/fix-04-host-routing`).

---

## 2. Scope rules
- **Delta only.** Do not rebuild or refactor built features outside the acknowledged gap.
- **Migration-first** for any schema change. Name: `YYYYMMDDHHMMSS_<module>_<desc>.sql`.
- **Fail-closed authorization**, `private` schema RPCs, RLS on every tenant table, registry permission maps updated.
- **Zod strict** schemas shared client/server.
- **No placeholders / generic abstractions** for unadopted or deferred scope.
- **Fixtures stay dev-only.** No production fixture routes.
- **Demo stays synthetic.** Reset guard intact. Never reset a production database.
- **No secrets** in code, commits, PR body, or screenshots.

---

## 3. Implementation sequence
1. Read the cited evidence and the existing module pattern (`server/*operations.ts`, `schemas/*validation.ts`, components, migrations).
2. Write the migration (if any): `society_id`, timestamps, `created_by`, soft-delete where applicable; paise bigint; enums; indexed FKs; RLS; `private` RPCs; permission-map updates; `updated_at` trigger.
3. Apply locally per LOCAL_SETUP.md; generate types: `npm run db:types`.
4. Implement server operations + Zod schemas.
5. Implement UI per DESIGN.md: error + empty states, en/hi strings, a11y.
6. Register scheduled tasks in the existing daily job (if applicable); idempotent + audited.
7. Wire notifications through the existing in-app/Realtime + Brevo governor.
8. Add tests: unit (property tests for money), integration (cross-society isolation for every new table), e2e + axe where UI.
9. Extend `scripts/integrity-check.mjs` for any new money path.
10. Update docs (§6).
11. Run the full local checks (§4).
12. Open PR into `beta` using the body template (§9).

---

## 4. Required local checks (exact commands)

Run from the repo root. Never use the `live` env profile; `scripts/with-env.mjs` refuses it. Integration tests use disposable local PostgreSQL and refuse remote hosts.

```bash
# 0. If schema changed: create migration via the repo's db:new command (see LOCAL_SETUP.md),
#    apply locally, then regenerate types:
npm run db:types

# 1. Full static + unit gate (formatting, lint, strict typecheck, unit tests,
#    source-header, public-env-name, migration-naming, privileged-import checks):
npm run check

# 2. Dual typecheck (TS7 native + TS6 compatibility) — both must be clean:
npm run typecheck
npx tsc6 --noEmit

# 3. Database integration on disposable local PostgreSQL 17:
npm run test:integration:local

# 4. Browser + accessibility:
npx playwright install chromium
npm run e2e

# 5. Production build:
npm run build

# 6. Generated types are in sync:
npm run db:types:check

# 7. Integrity invariants (use the package.json script if one exists;
#    otherwise the script entry point):
node scripts/integrity-check.mjs
```

CI additionally runs Gitleaks (history scan) and CodeQL. These must be green on the PR; local installation is not required.

**Do not** run tests against any remote/project database. **Do not** use `.env.live.local`. **Do not** attach society hosts or reset production as part of verification.

---

## 5. Beta verification (after merge to `beta`, before promotion)
- [ ] Required CI checks green on the PR.
- [ ] Beta deployment succeeded (`beta-homeish.vercel.app`).
- [ ] Affected screen/flow smoke-tested on beta; record what was exercised.
- [ ] For FIX-04: exercise the unknown-host 404 path using the same method as the e2e test (e.g. local dev with a forged Host header, or the established beta host-routing test path). Record the method.
- [ ] No cross-society data leak observed.
- [ ] Demo unaffected (synthetic data, reset guard intact).
- [ ] Screenshots attached if UI changed (no secrets/PII visible).
- [ ] Owner approval obtained **separately** before promoting `beta` → `main` via another PR.

---

## 6. Docs updates (required per change type)
- [ ] `docs/PRD.md` decision log (`D-xx`) — scope/approval reference.
- [ ] `docs/IMPLEMENTATION_PLAN.md` — phase status, what shipped, what remains.
- [ ] `docs/DATABASE.md` — if schema/RPC/RLS changed.
- [ ] `docs/API.md` — if routes/RPCs/actions changed.
- [ ] `docs/ARCHITECTURE.md` — if infrastructure/hosting/file-path changed.
- [ ] `docs/OPERATIONS.md` — runbook impact (retention, storage, host routing, support).
- [ ] `docs/UAT_SCRIPT.md` — new/updated acceptance scenarios.
- [ ] `docs/help-centre/*` — if user-facing behavior changed.
- [ ] `docs/roadmap/deferred-features.md` — **only** if the owner defers something; never edited by an implementation PR to reopen scope.

---

## 7. Definition of Done (master checklist)

- [ ] Pre-flight gates (§1) all checked.
- [ ] Scope is one acknowledged item; delta only.
- [ ] Migration naming check passes; source headers present; privileged-import check passes; public-env-name check passes.
- [ ] RLS on every new/changed tenant table; fail-closed authorization; permission maps updated.
- [ ] Cross-society isolation tests for every new table.
- [ ] Money paths use paise + `MAX_MONEY_PAISE`; property tests; issued invoices never edited; integrity extended.
- [ ] No new provider/env/role without approval; no deferred item reopened.
- [ ] No money movement; alerts in-app/Realtime + Brevo only; push untouched.
- [ ] en/hi strings; error + empty states; axe clean.
- [ ] `npm run check` green.
- [ ] `npm run typecheck` green.
- [ ] `npx tsc6 --noEmit` green.
- [ ] `npm run test:integration:local` green.
- [ ] `npm run e2e` green.
- [ ] `npm run build` green.
- [ ] `npm run db:types:check` green.
- [ ] Integrity check green.
- [ ] Gitleaks + CodeQL green on PR.
- [ ] Docs updated (§6).
- [ ] Beta verification recorded (§5).
- [ ] Rollback plan stated (§9).
- [ ] Owner approval for promotion to `main` obtained separately.

---

## 8. Per-item acceptance addenda (attach the relevant one to the PR)

**FIX-04 — Host routing**
- [ ] Guard sits at the true entry path; unknown host 404s **before** any Supabase query/server action/data fetch.
- [ ] e2e/runtime test proves zero society data fetched on unknown host.
- [ ] No assumption that `middleware.ts` is required; the actual entry path is cited.

**FIX-05 — next/image quota**
- [ ] Society-uploaded photos do not depend on optimized `next/image` (direct URL / plain img / unoptimized).
- [ ] Static marketing assets may remain optimized.
- [ ] Test or build evidence shows no society-photo optimization dependency.

**FIX-06 — Zoho optionality**
- [ ] Support works with Zoho env unset; no call fires when unconfigured.
- [ ] No required top-level import throws without env.
- [ ] Test covers unconfigured path.

**FIX-07 — Visitor retention**
- [ ] Default retention explicit, minimized, per-society configurable, documented.
- [ ] Purge job tested; DPDP note updated.

**FIX-08 — Cross-society file RPC**
- [ ] Developer-only + MFA-gated + audited + least privilege.
- [ ] Denial test exists; no broadened access.

**PRC — Proration (only if FIX-09 = GAP_CONFIRMED)**
- [ ] Day-based split of occupancy heads on mid-period change; owner heads stay with owner.
- [ ] Outgoing ledger frozen + final statement; incoming fresh unless explicit arrears transfer.
- [ ] Adjustments via notes, never edits to issued invoices.
- [ ] Property tests: Σ split = full period; boundary/leap-day; rounding residue reconciles.
- [ ] Integrity invariant added.

**BGT — Budget → billing publish**
- [ ] Publish requires an approved budget (approval-meeting link present); draft blocked.
- [ ] Per-flat projection reconciles to the paisa; residue posts to a documented adjustment line.
- [ ] Mid-year revision = new immutable version + diff.
- [ ] e2e approve → preview → publish → generate.

**FIX-02 — Storage interim guard**
- [ ] Storage-budget alert fires at 80%; photo downsizing on upload; visitor-photo retention configurable (align FIX-07).

**FIX-03 — Project-squeeze runbook**
- [ ] OPERATIONS.md + LOCAL_SETUP.md updated; no test requires a paused remote project.

**FIX-12 — Integrity coverage**
- [ ] Invariants extended for every new money path; CI integrity green.

---

## 9. PR body template (copy-paste into the PR)

```markdown
## P69 — [FIX-xx / PRC / BGT] — [short title]

### Authority & gates
- Owner decision: [D-xx / IMPLEMENTATION_PLAN link]
- Verify-first finding: [docs/audits/p69-verify-findings.md#fix-xx] — verdict [GAP_CONFIRMED / PARTIAL]
- Deferred register checked: no deferral reopened
- One module / one item: yes

### Scope
**In:** [the delta only]
**Out:** [everything else; no rebuild of built features]

### What changed
- [files/areas changed, 3–6 bullets]

### Migrations
- [filenames, or "none"]

### Schema / RPC / RLS / permission maps
- [new tables, RPCs, policies, permission-map changes, or "none"]

### Money / privacy / security
- Money: [paise math / notes-not-edits / integrity invariant, or "n/a"]
- Privacy: [retention / erasure / minimal disclosure, or "n/a"]
- Security: [fail-closed / cross-society tests / MFA gate, or "n/a"]
- Providers/env/roles: none added
- Push/SMS/WhatsApp: untouched
- Money movement: none

### Tests
| Check | Result |
| --- | --- |
| `npm run check` | [pass/fail] |
| `npm run typecheck` | [pass/fail] |
| `npx tsc6 --noEmit` | [pass/fail] |
| `npm run test:integration:local` | [pass/fail] |
| `npm run e2e` | [pass/fail] |
| `npm run build` | [pass/fail] |
| `npm run db:types:check` | [pass/fail] |
| integrity | [pass/fail] |
| Gitleaks / CodeQL (CI) | [pass/fail] |

Key tests added: [names + what they prove]

### Beta verification
- Deployment: [beta-homeish.vercel.app URL]
- Exercised: [what was smoke-tested]
- Unknown-host method (FIX-04): [how verified, or n/a]
- Cross-society leak: none observed
- Demo: unaffected
- Screenshots: [attached / n/a]

### Docs updated
- [list per §6]

### Rollback plan
- [revert commit / forward-fix migration / config default unchanged; no destructive rollback]

### Checklist
- [ ] All DoD items (§7) checked
- [ ] Relevant per-item addendum (§8) attached
- [ ] Owner approval for `beta` → `main` requested separately
```

---

## 10. Agent post-PR report (use exactly)
- **Task ID / phase:** P69 / [FIX-xx / PRC / BGT]
- **PR:** [link]
- **Scope:** [delta]
- **Migrations:** [filenames or none]
- **Tests:** [counts + key invariants]
- **Docs updated:** [list]
- **Checks:** [command results]
- **Beta verification:** [result]
- **Open questions / blockers:** [if any]
- **Next task:** [proposed next unblocked P69 item, or stop]

---

## 11. Stop conditions (halt, do not improvise)
- Finding is `VERIFIED_OK` → close, do not implement.
- Any conflict with the deferred register or PRD decision log.
- Any new provider / env var / login role / money movement / SMS / WhatsApp / push implication.
- Any schema ambiguity not resolvable from DATABASE.md + existing migrations.
- Any privacy/DPDP uncertainty.
- Any hosting/charging implication (FIX-01) — owner decision required first.
- Any gated item whose owner acknowledgement is missing.