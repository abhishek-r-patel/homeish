# P70 — Drive Vault Kickoff Gate Checklist (DC-01 / DRV)

**File:** docs/P70_DRIVE_VAULT_GATES.md · **Version:** 1.0 · **Date:** 2026-12-17
**Status:** Gate document. Read-only investigation permitted. **No implementation before all gates are green.**
**Authority:** AGENTS.md > deferred-features.md > PRD decision log > IMPLEMENTATION_PLAN > PRD_NEXT.md > docs/proposals/drive-vault.md > this checklist.
**Output of the gate pass:** `docs/audits/p70-drive-vault-gates.md` (the only file the gate pass may write).

---

## 0. Hard rule

Until every gate below is `GREEN` with owner sign-off:
- **No** migrations, enums, tables, RPCs, routes, services, components, jobs, or tests for Drive vault.
- **No** new env vars, no `.env.example` edits, no config-schema edits.
- **No** "prep", "scaffold", "stub", or "placeholder" commits.
- **No** Google OAuth client creation or consent-screen changes by the agent.
- **No** reopening any deferred item (push, SMS/WhatsApp, gateways, alternate providers, new roles).

The agent may: read code, resolve the integration contract (§11), draft the gate report, and list exactly what is blocked and why.

---

## 1. Gate summary

| Gate | Subject | Owner action required | Evidence artifact | Status |
| --- | --- | --- | --- | --- |
| G1 | Owner scope decision + sub-decisions | Yes — record `D-xx` | PRD decision log entry | ☐ |
| G2 | Provider & OAuth-client decision | Yes | Decision note | ☐ |
| G3 | Privacy / DPDP review | Yes — sign-off | Privacy review + ACL/retention matrices | ☐ |
| G4 | OAuth scopes, Production status, verification | **Yes — console actions** | Consent-screen screenshots, verification submission | ☐ |
| G5 | Env vars & secrets | **Yes — set secrets** | Env approval list + secret-storage confirmation | ☐ |
| G6 | Role-model check | Yes | Confirm no new roles | ☐ |
| G7 | Cost check (₹0) | Yes | Cost note | ☐ |
| G8 | Hosting decision (FIX-01) if charging | Yes | FIX-01 decision reference | ☐ |
| G9 | Pending-upload staging mode | Yes | Mode decision | ☐ |
| G10 | Migration & backfill plan + integration contract | Agent resolves; owner approves | Resolved C1–C12 table + migration plan | ☐ |
| G11 | Demo & pilot safety | **Yes — demo Gmail, pilot selection** | Demo account note + pilot society | ☐ |
| G12 | Fallback & account custody | Yes | Fallback + custody note | ☐ |

---

## 2. G1 — Owner scope decision and sub-decisions

**Required:** an explicit PRD decision (`D-xx`) adopting DC-01: *society documents live in the society's own Google account; Postgres holds a manifest only; account switching is supported.*

The decision must also resolve these sub-decisions (from drive-vault.md §23). Defaults are recommendations, not approvals:

| # | Sub-decision | Recommendation | Owner choice |
| --- | --- | --- | --- |
| D1 | Pending-upload staging mode | Decide in G9 | ☐ A stage ☐ B intent |
| D2 | Admin share links in v1? | **Defer** (adds public surface + token lifecycle) | ☐ v1 ☐ defer |
| D3 | Weekly society export (DRV-12) in v1? | Include (cheap DPDP portability) | ☐ v1 ☐ defer |
| D4 | Committee sees connection *status* without Google email? | Yes — status only | ☐ yes ☐ no |
| D5 | Widen file MIME/size constraints? | **Keep existing per-context rules exactly** | ☐ keep ☐ widen (specify) |
| D6 | Backfill grace before Storage purge | 30 days after verified copy | ☐ 30d ☐ other |
| D7 | Visitor photos → Drive? | **No** — keep short-lived thumbnails in Storage with TTL; only long-lived documents go to Drive | ☐ no ☐ yes |
| D8 | Google-account custody at handover | Custody checklist in Drive settings now; HOV (P71) consumes it later | ☐ agree ☐ other |

**GREEN when:** `D-xx` recorded with all sub-decisions resolved.

---

## 3. G2 — Provider and OAuth-client decision

- Google Drive is already approved for **developer backups**. Extending to **society documents** is a scope expansion, not a new provider. Confirm explicitly in the decision.
- **Client decision:** reuse the existing backup OAuth client, or create a separate society-vault client?
  - Recommendation: **reuse one client** (one provider, one verification). The scope justification must then describe **both** uses (platform backups + society document storage).
- Confirm: no service account, no domain-wide delegation, no Google Workspace dependency.

**GREEN when:** provider confirmation + client decision recorded.

---

## 4. G3 — Privacy / DPDP review

Owner sign-off required. The review must cover:

- [ ] **Roles:** society = data fiduciary for its residents; platform = processor. Stated in privacy policy + DPA template.
- [ ] **Ownership:** society owns the Google account and the files. Developer Drive holds **only** platform backups and demo synthetic files — never real society documents.
- [ ] **Consent & notice:** onboarding explains Drive ownership; visitor gate notice updated **only if** D7 = yes.
- [ ] **Purpose limitation:** documents stored only for society operations; no analytics/advertising use.
- [ ] **Folder ACL matrix** completed (below).
- [ ] **Retention & erasure matrix** completed per entity type, with legal basis for retained records.
- [ ] **Erasure mechanics:** DB PII anonymized; Drive personal documents moved to `Trash-me/` (never hard-deleted by the app); statutory/financial records retained under their legal basis.
- [ ] **Public surfaces:** NOC verify (if built) exposes minimal metadata only; never streams a Drive document publicly.
- [ ] **Cross-border note:** Google stores data per its own terms; disclosed in the privacy policy.
- [ ] **Breach runbook:** token compromise → revoke, mark REVOKED, alert admins, rotate key.
- [ ] **Read audit:** every document read logged.

**Folder ACL matrix (complete before coding):**

| Visibility | admin | committee | guard | hk_supervisor | resident (own unit) | resident (other unit) | public |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `admin_only` | R | – | – | – | – | – | – |
| `committee_read` | R | R | – | – | – | – | – |
| `unit_residents` | R | R | – | – | R | – | – |
| `all_residents` | R | R | R | R | R | R | – |
| `gate_staff` | R | – | R | R | – | – | – |
| `public_verify` | metadata only | metadata only | – | – | – | – | minimal metadata |

**Retention/erasure matrix (owner fills exact periods):**

| Entity type | Retention | On erasure request |
| --- | --- | --- |
| invoice / receipt / vendor_bill / report / audit_pack | statutory (owner sets, e.g. FY+8y) | anonymize DB PII; retain document under legal basis |
| noc / minutes / rulebook / statutory | governance (owner sets) | retain; anonymize where possible |
| vendor_kyc / amc_contract / project_doc | contract life + owner-set period | retain under contract/legal basis |
| move_doc (rent agreement, tenant KYC) | tenancy end + owner-set period | trash personal documents; anonymize DB |
| event_doc / donation_receipt | owner-set shorter period | trash/anonymize per policy |
| export | purge after delivery | purge |
| misc | default policy | default policy |

**GREEN when:** privacy review signed, both matrices filled, privacy policy + DPA updates planned.

---

## 5. G4 — OAuth scopes, Production status, verification

**Owner-performed console steps (the agent cannot do these):**

- [ ] Scopes exactly: `https://www.googleapis.com/auth/drive.file`, `openid`, `email`, `profile`. **No** `drive`, **no** `drive.readonly`, **no** full-Drive scope.
- [ ] Consent screen: External.
- [ ] **Published to Production** — not Testing. *(Testing refresh tokens expire after 7 days and would break every society connection weekly.)*
- [ ] Verification prepared/submitted (free, non-sensitive): homepage, privacy policy URL, Search Console **URL-prefix** domain verification (HTML tag works on `*.vercel.app`), scope justification covering both backup and society-document use, short demo video.
- [ ] While unverified, users see an "unverified app" warning — acceptable for a closed pilot, **not** for public launch. Record the plan to complete verification before GA.
- [ ] If hosting later moves (Cloudflare Pages / custom domain), verification must be redone — noted.

**Redirect-URI strategy (owner decision):**
- Option A: **single canonical callback host** (e.g. `homeish.vercel.app/api/drive/oauth/callback`) with a signed return-to parameter back to the originating society host. Recommended — avoids maintaining a growing redirect list as society hosts are claimed.
- Option B: per-host callbacks registered for main/demo/beta/beta-demo/localhost and every future society host. Higher maintenance.
- [ ] Choice recorded; exact authorized redirect URIs listed.

**Callback security:**
- [ ] OAuth `state` signed, single-use, short-lived.
- [ ] Callback verifies the initiating **admin session** before attaching a connection.
- [ ] Relink matches the stable Google **subject**, not just the email string.

**GREEN when:** console steps done, verification status recorded, redirect strategy chosen, callback security confirmed.

---

## 6. G5 — Env vars and secrets

**Owner approval required for each new var.** Placeholders only in `.env.example`; real values only in Vercel/GitHub secret stores and ignored `.env.<profile>.local` files. Never in chat or commits.

| Var | Purpose | Approval |
| --- | --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID` | reuse backup client if G2 = reuse | ☐ |
| `GOOGLE_OAUTH_CLIENT_SECRET` | same | ☐ |
| `DRIVE_TOKEN_KEY` | 32-byte base64 AES-256-GCM key, distinct from any backup key | ☐ |
| `DRIVE_TOKEN_KEY_VERSION` | rotation support (default 1) | ☐ |
| `DRIVE_PENDING_MODE` | `stage` \| `intent` (G9) | ☐ |
| `DRIVE_PENDING_CAP_BYTES` | per-society staging cap (if `stage`) | ☐ |
| `DRIVE_PENDING_TTL_DAYS` | staging TTL | ☐ |
| `DRIVE_MIGRATION_BATCH_SIZE` | default 40 | ☐ |

Key generation (owner runs locally, never pastes the value into chat):
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

- [ ] Key custody + escrow documented (bus-factor). Rotation procedure documented (`token_key_version`).
- [ ] Env schema updated to declare/validate the new vars; `scripts/with-env.mjs` profile check still refuses `live` and refuses missing vars.
- [ ] `public-env-name` check will pass (no secret exposed as public).

**GREEN when:** all vars approved, secrets stored by owner, key custody/rotation documented.

---

## 7. G6 — Role-model check
- [ ] No new login roles. Admin operates connect/relink/switch/cutover/rollback/share-link.
- [ ] Committee read access per D4 and the ACL matrix.
- [ ] Guard / hk_supervisor / resident access only via `drive_can_read` visibility.
- [ ] Developer privileged path used only by the OAuth callback and job workers.

**GREEN when:** confirmed in the decision note.

---

## 8. G7 — Cost check
- [ ] ₹0. Google Drive free 15 GiB per society account (shared with that Gmail's mail/photos — dedicated account recommended).
- [ ] No paid Google tier, no paid monitoring, no paid queue.
- [ ] Upload bypasses hosting body/bandwidth limits (direct-to-Google resumable).
- [ ] Download proxy bandwidth acknowledged against the hosting allowance; storage-budget alert (FIX-02) covers the interim.

**GREEN when:** cost note recorded.

---

## 9. G8 — Hosting decision (FIX-01)
- [ ] If any society will be **charged**, FIX-01 (Vercel Hobby non-commercial vs paid plans) must already be decided.
- [ ] If still free pilot, record that charging is blocked until FIX-01 is decided.

**GREEN when:** FIX-01 decision referenced, or explicit "free pilot only, no charging" recorded.

---

## 10. G9 — Pending-upload staging mode

| Mode | Behavior | Trade-off |
| --- | --- | --- |
| **A `stage`** | Bytes staged in Supabase Storage, per-society cap + TTL, replayed on relink | Better UX; temporarily consumes the Storage quota we are escaping |
| **B `intent`** | Intent recorded only; user re-uploads after reconnect | Zero Storage cost; worse UX |

- [ ] Mode chosen (D1).
- [ ] If A: cap bytes and TTL days set; alert when staging used; `drive_pending_expire()` covers TTL.
- [ ] If B: UX copy approved ("saved as pending — re-upload after reconnect").

**GREEN when:** mode + parameters recorded.

---

## 11. G10 — Migration/backfill plan and integration contract

**Agent resolves C1–C12 from drive-vault.md §3 before coding.** Record the exact existing artifact for each:

| # | Resolved to (file / function / table) |
| --- | --- |
| C1 role lookup / membership / unit-membership helpers | ☐ |
| C2 file service shape, per-context limits, download route, buckets | ☐ |
| C3 existing file tables + privileged file RPCs (backfill source) | ☐ |
| C4 job registration + idempotency/run keys | ☐ |
| C5 notification events + Brevo governor usage | ☐ |
| C6 sanctioned privileged-client path | ☐ |
| C7 existing backup OAuth client + token convention | ☐ |
| C8 erasure + retention hooks | ☐ |
| C9 integrity-check style | ☐ |
| C10 core registry placement + flag name (`drive_vault`) | ☐ |
| C11 env schema/validation | ☐ |
| C12 DATABASE/API/ARCHITECTURE conventions | ☐ |

- [ ] Migration file plan approved (drive-vault.md §20), names dated per convention.
- [ ] Backfill approach approved (drive-vault.md §13): enumerate → copy → verify md5/size → manifest authoritative → grace (D6) → purge. Never purge before verification.
- [ ] `ADAPTATION:` helper bodies will be wired to C1 — no invented parallel auth.
- [ ] File-service integration confirmed: existing reference columns untouched; Drive manifest authoritative when present, Storage fallback otherwise.

**GREEN when:** C1–C12 resolved with evidence, migration + backfill plans approved.

---

## 12. G11 — Demo and pilot safety

**Owner-performed:**
- [ ] A **developer-owned demo Gmail** created for the demo society, containing **synthetic files only**.
- [ ] Demo Drive never holds real society documents.
- [ ] Demo reset behaviour confirmed: reset rebuilds synthetic data; Drive demo files re-seeded or left synthetic; reset guard intact.
- [ ] One **pilot society** selected for first real connection + backfill + a deliberate account-switch acceptance test.

**GREEN when:** demo account noted, pilot society named.

---

## 13. G12 — Fallback and account custody

- [ ] **Fallback:** a society that will not create a Google account stays on Supabase Storage with the `drive_vault` flag off. Documented; no degraded experience.
- [ ] **Custody:** Drive settings UI shows a custody checklist (who holds the Gmail credentials, recovery email/phone, what happens at committee change). HOV (P71) will consume this later.
- [ ] **Revocation path:** admin can disconnect; writes queue per G9; reads degrade clearly; never another society's file.
- [ ] **Quota-full path:** storage doctor + switch flow documented.

**GREEN when:** fallback + custody + revocation + quota paths documented.

---

## 14. Gate report artifact

The gate pass writes **only** `docs/audits/p70-drive-vault-gates.md`:

```markdown
# P70 Drive Vault — Gate Report
Date: [YYYY-MM-DD] · Pass: read-only · No implementation performed.

| Gate | Status (GREEN/BLOCKED) | Evidence | Owner sign-off |
| --- | --- | --- | --- |
| G1 | | [D-xx link, sub-decisions] | |
| G2 | | [provider/client decision] | |
| G3 | | [privacy review, matrices] | |
| G4 | | [consent screenshots, verification, redirect strategy] | |
| G5 | | [env approvals, secret storage, key custody] | |
| G6 | | [role confirmation] | |
| G7 | | [cost note] | |
| G8 | | [FIX-01 reference or free-pilot note] | |
| G9 | | [mode + parameters] | |
| G10 | | [C1–C12 resolved table, migration/backfill plan] | |
| G11 | | [demo Gmail, pilot society] | |
| G12 | | [fallback/custody/revocation/quota] | |

## Blocked items
- [gate]: [exactly what is missing and who must act]

## Implementation authorization
All gates GREEN: [yes/no] · Owner authorization: [D-xx / date]
If no: STOP. Do not scaffold.
```

---

## 15. Owner decision record template (PRD `D-xx`)

```
D-xx — P70 Society Drive Vault (DC-01) adopted
Date: YYYY-MM-DD
Scope: society documents in society-owned Google Drive; manifest-only in Postgres;
       account switch supported; backfill from Supabase Storage.
Sub-decisions: D1 [A/B], D2 [v1/defer], D3 [v1/defer], D4 [yes/no], D5 [keep/widen],
               D6 [grace], D7 [no/yes], D8 [custody].
Provider: Google Drive (existing approval extended); client [reuse/separate].
OAuth: drive.file + openid email profile; Production; verification [status];
       redirect strategy [A/B].
Env approved: [list]. Cost: ₹0. Roles: unchanged. Money movement: none.
Privacy: review signed [date]; ACL + retention/erasure matrices attached.
Hosting: FIX-01 [decision / free-pilot-only].
Fallback: flag off → Supabase Storage. Custody: checklist in Drive settings.
Gates: all GREEN per docs/audits/p70-drive-vault-gates.md.
```

---

## 16. Post-gate PR sequence (only after all gates GREEN)

One module per PR, migration-first, full DoD per `docs/P69_IMPLEMENTATION_PR_TEMPLATE.md` (reuse the template, substituting P70/DRV). Suggested split:

1. **DRV schema** — enums, tables, indexes, constraints, RLS, helpers wired to C1, triggers.
2. **DRV connection** — crypto/oauth service, attach/relink/revoke RPCs, OAuth start/callback routes, folder ensure.
3. **DRV upload/read** — upload-session/finalize, file-service integration, RBAC download + read log.
4. **DRV switch** — state machine, claim/copy/verify, cutover transaction, rollback, progress UI.
5. **DRV pending/backfill/quota** — pending enqueue/replay/expire, backfill worker, quota + storage doctor, jobs.
6. **DRV erasure + optional** — erasure integration; share links / weekly export only if D2/D3 = v1.
7. **DRV docs/demo** — runbook, UAT scenarios, help-centre, demo seed, pilot rollout note.

Each PR: cross-society tests, token-encryption tests, mocked Google in CI, real OAuth in staging, integrity extensions, beta verification, owner approval before `beta` → `main`.

---

## 17. Stop conditions
- Any gate BLOCKED → stop, report, do not scaffold.
- Any gate requires a deferred item (e.g. push for Drive alerts) → stop; do not reopen.
- Any new provider/env/role beyond the approved list → stop.
- Any privacy/DPDP uncertainty → owner + privacy review before proceeding.
- Any charging implication with FIX-01 undecided → stop.
- Any ambiguity in C1–C12 that cannot be resolved from the repo → stop and ask.

---

## 18. Agent prompt snippet (copy-paste to run the gate pass)

```
You are running the P70 Drive Vault KICKOFF GATE PASS for abhishek-r-patel/homeish.
This is READ-ONLY. Read docs/AGENTS.md, docs/roadmap/deferred-features.md,
docs/PRD.md decision log, docs/IMPLEMENTATION_PLAN.md, docs/PRD_NEXT.md §4,
docs/proposals/drive-vault.md, and docs/P70_DRIVE_VAULT_GATES.md.

Do NOT write code, migrations, env vars, routes, services, tests, or scaffolding.
Do NOT create or modify any Google OAuth client. Do NOT touch any database.

Your tasks:
1. Resolve the integration contract C1–C12 by reading the repository; cite file:line.
2. For each gate G1–G12, determine GREEN or BLOCKED and state exactly what is missing
   and who must act (owner console action vs agent-resolvable).
3. Write ONLY docs/audits/p70-drive-vault-gates.md using the template in §14.
4. Report: gates green, gates blocked, owner actions required, and whether
   implementation is authorized. If any gate is BLOCKED, STOP — do not scaffold.
```