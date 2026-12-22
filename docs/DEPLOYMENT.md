# Homeish — Deployment (DEPLOYMENT.md)

How Homeish moves from a feature branch to beta and to production, which
secrets each environment needs, how database changes are released and undone,
and the checklist for the first live society. Day-to-day monitoring, backups,
incidents and society onboarding are in [OPERATIONS.md](./OPERATIONS.md).
Hosting decisions are in [ARCHITECTURE.md](./ARCHITECTURE.md) Section 16.

See the [implementation plan](./IMPLEMENTATION_PLAN.md#overview-connected) for phase status. A beta deployment does not release features to production or establish owner acceptance.

## 1. Environments

| Environment | Vercel project | Git branch | Supabase project                       | `NEXT_PUBLIC_APP_ENV` | `APP_DEPLOYMENT` | Data                         |
| ----------- | -------------- | ---------- | -------------------------------------- | --------------------- | ---------------- | ---------------------------- |
| Local       | none           | any        | `homeish-testdb` (`.env.testdb.local`) | `local`               | `shared`         | Synthetic                    |
| Beta        | `beta-homeish` | `beta`     | `homeish-testdb`                       | `staging`             | `beta`           | Synthetic only               |
| Production  | `homeish`      | `main`     | `homeish-live`                         | `production`          | `shared`         | Real societies; never copied |
| Beta demo   | `beta-homeish` | `beta`     | `homeish-testdb`                       | `staging`             | `beta`           | Synthetic, resettable        |
| Public demo | `demo-homeish` | `main`     | `homeish-demo`                         | `staging`             | `demo`           | Synthetic, resettable        |

### Last verified state — 2026-12-22

**Release:** PR #54 merged, but both `main` deployments failed to build. PR #56 shipped the fix. Both the production and public demo deployments then passed health checks, and the committed app files on `main`, `beta` and `feature-build-2` matched at that point. Later, PR #57 delivered the homepage refresh to beta; it has not been promoted to `main`. The subsequent laptop switch changes are separate.

**Databases:** TestDB, demo and live matched all 384 migrations through `20270123110000` and passed 13 integrity checks. TestDB and demo were refreshed with [synthetic data](./DATABASE.md#143-seed-data-non-production-only); live received migrations only. No release or health check implies owner acceptance or permission to activate a society.

**Availability after the release:** the owner subsequently requested a switch. `homeish-live` was confirmed paused, so production database-backed features are offline while it stays paused. `homeish-testdb` was confirmed active and healthy; database, API, Auth and beta `/api/health` passed. `homeish-demo` was not part of that switch; its last checks were at the public demo refresh. These are dated observations, not live monitoring. Only the earlier two-project switch was used for this operation. The expanded three-project tool has local test coverage, not a hosted trial.

Before relying on an environment, check Supabase or preview a plan with the [local switch](./LOCAL_SETUP.md#3-supabase-projects). For example, `npm run supabase:switch -- --resume testdb` prints all three statuses without changing them. Project availability, schema migrations, deployments and demo resets are separate operations.

### Earlier rollout evidence

**Public demo opened 2026-12-08 (P61.10, owner approved):** `homeish-live` received P65 through Live Migrate, `homeish-demo` was migrated and reset to fresh synthetic data, and `demo-homeish` builds `main` with the demo's own keys. `NEXT_PUBLIC_APP_ENV` is `staging` on the demo so its errors are never tagged as production, and its Sentry DSNs point to the separate `demo-homeish` Sentry project.

**Beta/TestDB evidence.** P69–P71 reached beta through PR #44 on 2026-12-18. TestDB was unavailable at merge; the owner resumed it and approved 31 forward migrations. Types matched at that point. This was an exception, not the release sequence. P72–P80 followed through PR #45: all required checks passed, 292/292 migration versions matched, the 13 integrity checks reported no violations and beta health passed. PR #46 recorded the status. This does not establish a later hosted type comparison, signed-in walkthrough, owner acceptance or production release.

**Demo setup (PRD D-97, ARCHITECTURE AD-15; P61):** two demos, each holding only one database's keys:

- **Public demo:** the `demo-homeish` project builds `main` against `homeish-demo` and serves `demo-homeish.vercel.app`. It shows the released app using synthetic records.
- **Beta demo:** the `beta-homeish` project also serves `demo-beta-homeish.vercel.app`, using the demo-labelled societies in `homeish-testdb`. It shows new features to existing societies before release and needs no new keys.

Merging to `beta` triggers a build for beta and the beta demo; merging to `main` triggers builds for the website, live societies and the public demo. A failed build leaves the previous deployment serving, so a healthy public URL alone does not verify a release. A deployment does **not** refresh either database. Both demos use the same seed scripts, but their reset dates and data can differ.

**Addresses (checked 2026-11-25):** Vercel refuses new nested free addresses (`demo.homeish.vercel.app` and `beta.demo-homeish.vercel.app` were both refused, even on the owning project), so every address is a flat `-homeish.vercel.app` name until a custom domain exists. Societies get `<slug>-homeish.vercel.app`, claimed in the `homeish` project when the society is onboarded (OPERATIONS "Society onboarding"). Already claimed:

- `demo-homeish.vercel.app` on `demo-homeish`, serving the public demo since 2026-12-08;
- `demo-beta-homeish.vercel.app` on `beta-homeish`, connected to the Vercel Production environment. Signed-in use requires an available TestDB; its availability alone does not verify the beta demo journeys.

The owner approved claiming `maplewood-homeish.vercel.app`; it is attached to `homeish`. P61.4's flat-host routing is released, but the address remains disabled until onboarding is separately approved.

The owner approved Mumbai for all Homeish server-side functions; `vercel.json` sets `regions: ["bom1"]`. Vercel applies this setting on deployment; verify the function region in Vercel if diagnosing a region issue. Static assets remain on Vercel's global network. All three Supabase projects are in South Asia/Mumbai (`ap-south-1`); create any future Homeish Supabase project in that region too. Supabase does not support changing an existing project's region in place.

If the current Supabase plan limits active projects, coordinate project availability with the owner before beta UAT and update the status above when it changes.

Rules that never change:

- Beta never connects to `homeish-live`, and production data is never copied to
  testdb, a laptop or a backup outside the approved off-site copy.
- `scripts/with-env.mjs` refuses the `live` profile on a laptop. Production
  database changes run only through the manual Live Fresh Install and Live
  Migrate GitHub workflows (Section 3).
- Feature branches deploy nowhere. `vercel.json` enables only `main` and `beta`,
  and `scripts/vercel-ignore-build.mjs` makes each project build only its own
  branch.

## 2. Release pipeline

Use [§2.2 Standard release sequence](#22-standard-release-sequence) as the
checklist for every release, including when resuming a partially completed one.

The only supported path is `feature/*` → pull request → `beta` → pull request
→ `main`. Existing `feature-build-*` branches are also accepted into `beta`.
Do not push directly to `beta` or `main`, and do not create a `main` pull
request from a feature branch.

Active GitHub rulesets on both branches require pull requests and the existing
CI and CodeQL checks; they block force-pushes and deletion and have no bypass
actors. `release-path` is required on `beta` and `main` with checks, database, e2e and
CodeQL. Beta requires its PR checks to be up to date with the target branch.
Full CI runs on pull requests and on pushes to `main`, but not again on pushes
to `beta`; CodeQL still runs on pull requests, pushes to both protected
branches and its weekly schedule. CI splits database and browser tests into
four parallel shards each; the `database` and `e2e` summary checks pass only
when every shard passes.

1. **Feature branch.** Work happens on a feature branch. Before pushing, run the
   local gate on its head:

   ```powershell
   npm run check
   npm run test:integration:local -- <affected test files>
   npm run build
   npx playwright test <affected specs>
   ```

   Locally, run only the database test files and browser specs for the
   affected areas. When a change touches shared permissions, tenancy, the test
   harness or adds a migration, also run `database-cross-society`,
   `database-authorization` and `database-schema-checks`. When it touches
   shared UI (`src/components/ui/`, layouts, navigation, styles or the module
   registry), also run the `accessibility`, `app-shell` and `smoke` specs. The
   full database and browser suites run in the four CI `database` and `e2e`
   shards on the pull request (owner, 2026-12-05); until both are green on the
   latest PR commit, the change is not fully verified. Run the full local
   suites instead when CI is unavailable or the change touches
   `scripts/test-integration-local.ps1` or `playwright.config.ts`.

   P79 requires the four transition migrations in order. Keep the new writers
   disabled until the additive schema and compatible readers are available.
   A rollback forward-fix may stop new reviews, record-only reports or renewals;
   it must retain existing cases, named follow-ups, certificates, agreements and
   the original move and ownership controls. Never replace that rollback with a
   Core ownership or occupancy write.

   **Released workflows P81–P89:** use these regression and recovery checks
   when changing the affected areas. The [shared checks](./IMPLEMENTATION_PLAN.md#completion)
   use disposable PostgreSQL. Record the [phase exit checks](./IMPLEMENTATION_PLAN.md#completion-close)
   separately from owner walkthroughs and operational monitoring. Do not replay
   already-applied migrations or infer approval for new hosted changes.

   **P81 committee succession:** the [five original migrations](./IMPLEMENTATION_PLAN.md#p81),
   the committee review fix and the later gap-reassignment migration must precede readers, review
   controls, writes, reminders and downloads. Verify the
   default-off review switch, both reviewer paths, manual access removal and
   ZIP failure with individual retry. Local disposable PostgreSQL and focused
   browser checks passed. On failure pause affected writes/downloads and preserve revocation,
   live source checks, history and manual role controls.

   **P82 shared facilities:** its migrations backfill existing reservations and route every booking
   through shared locks before enabling opt-in shared capacity or hire. Verify
   concurrent last-seat, explicit household replacement consent at the original
   fee and deposit, approval and replan recovery. Pause new requests on
   failure; never revert to an exclusive-only writer over shared reservations.
   Keep returns, credits, disputes and outstanding refunds available. Focused
   disposable PostgreSQL and isolated-port browser checks passed for
   accessibility search, affected linked/standalone stock, explicit
   replacement decisions, repeated incidents and the final-item race.

   **P83 utilities:** verify role-scoped entry, 500-row
   imports and seasonal reminders on disposable data before enabling any write
   path. Stop new imports and follow-ups on failure; preserve reviewed readings,
   existing utility billing and all evidence. Focused disposable
   PostgreSQL and isolated-port browser checks cover exact direct/review/import
   transitions, one notice per breach, reset baselines, assignment loss and
   dated unsaved supply scenarios.

   **P84 campaigns:** verify the P82 programme reservation,
   historical RSVP credits and Accounts fund boundaries before accepting campaign
   money. If necessary stop new collections and publication; keep refunds, source
   history, published statements and existing RSVP rights. Focused disposable PostgreSQL and
   isolated-port browser checks cover sponsorship consent, recognition
   withdrawal, Accounts-off retry, private acknowledgement, receipt races,
   ticket caps and reversal reopening.

   **P85 classes and venue hire:** require the P82 reservation,
   stock and alert contracts. Disposable PostgreSQL covers suspension, session
   changes, duplicate receipt links, reversal after statement adjustment and
   superseded disputes; focused browser checks cover manager-only lifecycle,
   preview, receipt and dispute controls. Pause new enrolment or statements on
   error, retaining credits, existing sessions and paid history.

   **P86 storage, privacy and exit:** inventory/preview and P81
   archive handling remain prerequisites for society packages. Disposable
   PostgreSQL covers two-society isolation, concurrent holds, threshold
   deduplication, stale inventory, replayed receipts and byte-bounded releases;
   focused browser checks cover resident/admin journeys. On failure stop affected
   releases or unsafe removal claims. Never revert to cleanup that ignores
   active holds.

   Verify P86 self-service downloads with fresh admin authentication, accurate
   cutoff, other-admin notices, source and finished ZIP limits and revoked access.

   **P88 directory privacy:** the private case component
   (P86.10–10c) can precede unrelated exports. Before P88 verify nominee isolation
   and [P89.1a–1f](./IMPLEMENTATION_PLAN.md#p89-residence) without Directory or
   gate reports. Never infer existing declarations or owner residence. Check
   self-confirmation notices, disputed access and independent tenant access.
   If a check fails, stop dependent disclosures, not challenges or revocation.
   Preview existing opt-outs locally, then ship restrictive reads and old
   client protections before enabling P88 views across enabled directories.
   On failure suspend affected listings, never restore wider contact access.

   **P89 gate activity:** disposable PostgreSQL and
   focused browser checks cover self-confirmation, adult and occupancy
   invalidation, primary-tenant delegation, 101-row stable paging, local 7/30/90
   comparisons, category/guard breakdowns and immutable 31-day CSV replay.
   Before hosted release compare synthetic source counts and unknown movements.
   Pause broken reporting or sharing without stopping ordinary gate operations.

   **P87 Away Mode:** deploy checks before controls, initially off.
   Verify linked visitor/helper admission, parcel desk policy, reviewed extensions, overlapping trips,
   occupancy changes, disabled services and exact gate boundaries without the
   daily job. Stop new scheduling on faults, preserve active restrictions,
   return and checkout, and fix forward. No hosted action is authorised here.

   Stop the local testdb dev server first and load `.env.example` values for
   Playwright, as CI does (`cp .env.example .env.local`). Push only the feature
   branch, then open a pull request to `beta`. Feature-branch pushes do not run
   CI.

2. **Beta checks and migrations.** Wait for checks, database, e2e, CodeQL
   and `release-path` on the latest commit, up to date with `beta`. If a
   migration is needed, obtain approval, apply it to `homeish-testdb` and
   verify parity, types and integrity (Section 3) before merging.
3. **Beta deployment.** Merge the approved PR. After merge, CodeQL runs on the
   beta push, but the full CI suite does not repeat; Vercel builds
   `beta-homeish`. Vercel does not wait for CI, so treat a beta release as
   verified only after the required PR checks, deployment checks (§6) and
   beta demo refresh checks (§2.2) pass. Then merge `origin/beta` back into the active feature
   branch and push that branch. Confirm
   `git merge-base --is-ancestor origin/beta origin/<feature-branch>` succeeds
   before starting more feature work. That keeps every beta commit present in
   the feature branch and leaves feature ahead of beta for the next change.
4. **Production.** After the owner separately approves promotion, open a pull
   request from verified `beta` to `main`. Wait for all required checks,
   including `release-path`. Vercel builds `homeish` and `demo-homeish`.
   Production migrations are applied first (Section 3).
5. Nothing is committed, pushed or merged, and no hosted migration is applied,
   without the owner's approval (AGENTS.md).

### 2.1 Feature-to-beta flow and failures

Quick, focused checks run locally; the full database and browser suites run in
CI's four shards each (owner, 2026-12-05). Nothing reaches beta or testdb until every PR
check is green on the latest commit.

```mermaid
flowchart TD
    A[Build the feature locally] --> B[Focused local checks:<br/>affected database files and browser specs,<br/>related unit tests, typecheck]
    B -->|fail| A
    B -->|pass| C[Local gate: npm run check,<br/>npm run build]
    C -->|fail| A
    C -->|pass| D{Owner approves<br/>commit and push?}
    D -->|no| A
    D -->|yes| E[Push feature branch,<br/>open PR to beta]
    E --> F[CI: checks, 4 database shards,<br/>4 e2e shards, CodeQL, release-path]
    F -->|any check fails| G[Read the failing shard log,<br/>rerun that file locally]
    G --> A
    F -->|all green| H{Migration in<br/>this change?}
    H -->|yes, owner approves| I[testdb: db:list, db:push, db:list,<br/>db:types:check, integrity:check:testdb]
    I -->|fails| J[Stop and report;<br/>fix forward with a new migration]
    H -->|no| K[Merge PR to beta]
    I -->|pass| K
    K --> L[Vercel deploys beta;<br/>run Section 6 checks]
    L -->|broken| M[Fix on the feature branch,<br/>new PR through the same flow]
    L -->|good| R[Approved TestDB demo refresh<br/>and verification per Section 2.2]
    R -->|fails| S[Stop and check reset outcome<br/>and file cleanup before retrying]
    R -->|pass| N[Merge origin/beta back<br/>into the feature branch]
```

| What fails                               | What you see                                                       | What to do                                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focused local test                       | Red test in the terminal                                           | Fix and rerun that file; nothing has left the machine                                                                                             |
| `npm run check` or build                 | Lint, type or build error                                          | Fix before pushing                                                                                                                                |
| One CI database or e2e shard             | `database shard N/4` or `e2e shard N/4` and its summary red        | Find the failing file in the log, run only that file locally, fix and push; the newer push cancels the older run.                                 |
| A test in an untouched area              | Red shard for a file the change did not edit                       | The accepted cost of focused local runs; CI catches it before beta. Fix the same way                                                              |
| Test passes only on rerun                | Green after retry without a fix                                    | Not a pass on its own; record the unreliable test and fix it separately                                                                           |
| CI unavailable or out of minutes         | Checks queued or not starting                                      | Run the full local suites (`npm run test:integration:local`, `npx playwright test`) and report CI as pending                                      |
| testdb migration                         | `db:push` error                                                    | Stop and report; never edit the applied migration, fix forward with a new one                                                                     |
| Beta deploys but is broken               | Section 6 checks fail                                              | Fix on the feature branch and open a new PR; never push directly to beta                                                                          |
| Main merge succeeds but deployment fails | Vercel reports a failed build; the public URL may still return 200 | Verify the deployment against the merge commit. Fix forward through the feature branch; do not refresh the public demo until both builds succeed. |
| e2e failure unclear from the log         | Text log lacks enough detail, even after a local rerun             | CI keeps no Playwright traces by owner choice (2026-12-05); propose enabling trace uploads and wait for approval                                  |

Until CI is green on the latest PR commit, report a change as "focused checks
passed; full suite pending in CI", not as verified.

### 2.2 Standard release sequence

Owner-set procedure for every release (2026-12-22). Reuse a verified result
only for the same target, commit and migration set. CI runs the PR checks and
Vercel deploys on merge. Hosted migrations and demo refreshes are separate
actions requiring explicit owner approval, not automatic consequences of a
green build. On failure, stop, identify the cause and report what changed
before retrying. Do not increase timeouts or repeat a reset blindly.

**Stage 1 – Beta**

1. Run the feature-branch checks in §2. For seed or reset changes, include
   `database-p61-demo-seed` and `database-p61-demo-reset` in the disposable
   PostgreSQL run. Verify repeated resets, rollback and non-demo isolation.
2. Open the feature → `beta` PR. Wait for `checks`, `database` and `e2e`
   (all four shards each for database and browser tests), CodeQL and
   `release-path` on the latest commit, up to date with `beta`.
3. Review and apply pending migrations to `homeish-testdb`. Verify migration
   versions, generated types and integrity before merging (§3).
4. Merge the approved PR and verify `beta-homeish` (§6). Beta and
   `demo-beta-homeish.vercel.app` share TestDB: refresh its demo societies **once**:
   `node scripts/with-env.mjs testdb node --use-system-ca scripts/demo-reset.mjs`
   (dry run), then the same command with `--apply`.
5. Run `npm run integrity:check:testdb` and the demo checks below. Sync
   `origin/beta` back into the feature branch (§2). Complete beta user
   acceptance testing and obtain **separate owner approval for promotion**.

**Stage 1A – Reload or correct beta demo data after Stage 1 (as needed)**

Use this when the owner requests a fresh beta demo or a seed correction after
Stage 1. Do not reset twice if Stage 1 already loaded and verified the fix.

- **Reload the released seed:** If the verified `beta` revision and TestDB
  migrations already contain the desired examples, no new PR, migration or
  deployment is needed. Use that revision for the refresh below.
- **Publish corrected examples:** If the fix is only local, a reset will not
  install it. Change the seed on the feature branch, adding a new forward
  migration for database seed logic. Never edit an applied migration. Repeat
  Stage 1 steps 1–4 through deployment verification, then refresh once below.

1. Warn beta testers that the refresh replaces **both** demo societies'
   records and files, including changes made during testing, and signs out
   demo users. It does not append examples or copy local database rows.
2. Run the Stage 1 TestDB dry run from the verified `beta` revision. Review
   the target and date. With explicit reset approval, repeat it with `--apply`.
3. Run `npm run integrity:check:testdb` and the demo refresh checks below.
   Recheck the corrected scenario as the affected role on
   `demo-beta-homeish.vercel.app` and record the result. For a new revision,
   complete Stage 1 step 5 again before promotion.
4. **Stop at beta** for a beta-only request. The public demo gets the fix
   through Stages 2 and 3, never by running unreleased beta seed logic against
   `homeish-demo`. Never reload `homeish-live`.

**Stage 2 – Production preparation**

1. Open the verified `beta` → `main` PR. Wait for all required checks on its
   latest commit before migrating either database. Do not merge yet.
2. Review and apply pending migrations to `homeish-demo` from the verified `beta` revision:
   `node scripts/with-env.mjs demo node scripts/db.mjs push --yes`.
3. Verify migration parity (`db.mjs list` through the `testdb` and `demo`
   profiles shows every repository migration applied and none extra) and
   demo integrity (`node scripts/with-env.mjs demo node scripts/integrity-check.mjs`).
4. **Stop for owner confirmation** before the live migration. If `homeish-live`
   is paused, wait for the owner to resume it in Supabase, or preview
   `npm run supabase:switch -- --resume live`. If a slot is needed, explicitly
   select which other project to pause. Apply only after owner approval and
   confirm live is healthy ([LOCAL_SETUP §3](./LOCAL_SETUP.md#3-supabase-projects), AD-14).
5. Verify the production backup (§3 live column). Apply pending migrations to
   `homeish-live` only through **Live Migrate** in GitHub Actions from the
   verified `beta` branch, never from a laptop.
6. Confirm the workflow's migration list and read-only integrity checks pass.
   Do not merge if either database is unverified or the PR revision changed.

**Stage 3 – Main release**

1. Merge `beta` into `main` through a pull request after all required checks
   pass.
2. Verify both the production (`homeish`) and public demo (`demo-homeish`)
   deployments (§6).
3. Refresh the synthetic seed data in `homeish-demo`:
   `node scripts/with-env.mjs demo node --use-system-ca scripts/demo-reset.mjs --confirm-demo`
   (dry run), then the same command with `--apply`.
4. Repeat the demo integrity command from Stage 2 and the demo checks below.
   Verify production health separately; demo success is not live verification.
5. Confirm the released changes are present on `beta`, `main` and the active
   feature branch, and every hosted database matches the release migrations.

**Stage 3A – Reload public demo data after Stage 3 (as needed)**

After Stage 3 is complete, the owner can request a fresh public demo at any
time. This is optional, not a second automatic reset. Confirm `homeish-demo`
migrations match the deployed `main` revision. From that revision, run the
Stage 3 step 3 dry run, review the target and date, then use `--apply` only
with explicit reset approval. Verify demo integrity and coverage as in step 4.
No new PR, migration or deployment is needed. Leave TestDB and live untouched.

**Seed requests outside a release**

| Owner request                                                                | What to do                                                                                                                        |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| “Reload seed data on beta.”                                                  | Use Stage 1A to refresh only the demo societies in `homeish-testdb` from the verified `beta` release. No new deployment.          |
| “Push the corrected seed data to beta and refresh TestDB. Stop at Stage 1A.” | Follow Stage 1A's correction path, verify the fix on the beta demo and stop. Do not promote to `main` or refresh the public demo. |
| “Reload seed data on the public demo.”                                       | Use Stage 3A to refresh only `homeish-demo` from the deployed `main` release.                                                     |

A reload replaces the existing demo data; it does not append records or
publish unreleased fixes. If the target or release is unclear, stop and
confirm before resetting. Never target `homeish-live`.

**Demo refresh checks (release and standalone)**

- Review the dry-run target, date and scope before `--apply`. It previews the
  plan, not the data. A reset signs out demo users and replaces demo records
  and files. Only demo-labelled societies and reserved demo accounts are in scope.
- Use the guarded reset command. It takes a lock, prepares the private file
  and replaces database records in one transaction. A rollback retains the
  old data. If the outcome is unknown or file cleanup fails after commit,
  check the recorded result and cleanup queue before deciding what to retry.
- Verify the correct demo host, Green Meadows Residency (90 flats, full module
  set) and Gulmohar Apartments (30 flats, six enabled modules). Check the
  Try as roles, representative records across enabled modules, attributable
  audit history and balanced ledgers. Report unrun sign-in checks as pending.
- For manual or scheduled refreshes outside a release, follow
  [Demo data reset](./OPERATIONS.md#demo-data-reset). Each demo has its own
  schedule. The hosted command uses a five-minute direct database limit;
  the scheduled job uses a shorter limit. A successful command does not
  verify the scheduled job.

**Release report:** Record the release commit and PRs, CI results, migration
versions per database, deployment and health checks, reset target, duration,
society and flat counts, integrity results, and any failures or pending checks.
Keep owner acceptance separate from technical verification.

**Automation target (not implemented):** After approval and a healthy
deployment, automate the matching demo refresh, checks and report. Use the
same guarded reset process for release, manual and scheduled runs. Retain
the owner gates and the protected Live Migrate workflow.

**Permanent rules**

- `homeish-testdb` and `homeish-demo`: migrations and synthetic seed data.
- `homeish-live`: migrations only. Never seed, reset, overwrite or delete
  existing live society data as part of a release.
- Always migrate a database before deploying application code that depends on
  those migrations.

## 3. Database migrations

Migrations live in `supabase/migrations`, are forward-only, and are never edited
after they reach a hosted project (DATABASE Section 14).

P70's custody migrations are additive and default off. Applying them to a
database does not clear legacy desk stock or activate custody. A named admin
must pass the per-society zero-stock/open-case preflight; hosted migration,
activation, demo refresh and production reset remain separate approved actions.

P71A's migrations extend Staff and Vendor without adding a module. Staff
scheduling uses the existing Staff module switch and stores the first day of
the next local month when it first calculates a society's shift cutoff. P71B's
`20270101110000_service_request_rechecks.sql` and
`20270101111000_core_duty_reinspection.sql` are additive: they retain the
existing point/day records, create unresolved-issue and recheck history, and
gate only inspection-linked Duties. Both sets of migrations are applied to
TestDB. This did not include a demo refresh or manual activation of a Duties
connection, and does not authorise a live migration.

P72's migrations are on TestDB. The `2027010209*` files add notice versions, acknowledgements,
suggestions and review, poll advisory responses and SOS readiness checks;
`20270102100000_notice_communication_totals.sql` preserves the existing
Communication read while adding aggregate totals. Production rollout
requires separate approval. Apply the notice intake
schemas before P72 code, retain the old public notice/SOS RPC signatures and
regenerate types from the migrated schema. Do not apply or publish a subset of
the acknowledgement, reminder and cleanup chain.

P73's migrations are on TestDB. Fixed-plan, stop, attempt, incident and fulfilment
migrations are additive and preserve the legacy last-visit branch. A future
hosted rollout must apply the P73 files in timestamp order before compatible
code; do not enable a fixed plan through old `amc_schedule_save` after the new
schema exists. Regenerate types, then deploy readers and writers together.

The table below is for normal releases to a database that already holds the
schema. An empty database is set up with the fresh install below instead.

| Step | testdb (beta)                                                                                                            | homeish-live (production)                                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| 1    | All required PR checks green and current (§2.1), including all database and e2e shards                                   | Verified beta commit, separate promotion approval and all required `beta` → `main` PR checks green |
| 2    | With owner approval, `npm run db:list` to review pending migrations                                                      | Take a fresh backup and confirm the last nightly off-site copy (once live holds society data)      |
| 3    | Apply approved migrations only: `npm run db:push` (add `-- --yes` only in agent mode, after approval)                    | Run the approved **Live Migrate** workflow from `beta` (below)                                     |
| 4    | Check parity with `npm run db:list`, then `npm run db:types:check` and `npm run integrity:check:testdb`; stop on failure | Confirm the workflow's migration and integrity checks passed                                       |
| 5    | Merge the approved PR to `beta`, then verify deployment and §6                                                           | Merge the approved `beta` → `main` PR, then verify both deployments and §6                         |

Order matters: **migrate first, then deploy code.** Every migration must keep
the previous app build working (expand/contract): add tables, columns and new
function parameters with defaults first; remove old ones only in a later
release once no running build uses them.

**Fresh start for the redesign (owner approved).** The redesign replaces the
existing app, so new empty databases use the fresh-install flow below instead
of being upgraded. For the P61 beta transition only, the owner separately
approved replacing all old tenant data in `homeish-testdb` while keeping
verified developer accounts and platform settings. That transition takes a
verified PostgreSQL 17 database dump plus all physical Storage objects to an
external directory before deletion, inventories names/counts, applies pending
migrations, and then runs the one-time guarded cleanup and seed. It is never
used for `homeish-live`. Testdb otherwise holds synthetic data only (AD-13).

The P61 transition commands are:

```powershell
npm run db:list
npm run db:push
node scripts/with-env.mjs testdb node scripts/testdb-backup.mjs --output C:\secure\outside-repo\homeish-testdb-YYYYMMDD
node scripts/with-env.mjs testdb node scripts/testdb-cleanup.mjs inventory
node scripts/with-env.mjs testdb node scripts/testdb-cleanup.mjs apply --backup-manifest C:\secure\outside-repo\homeish-testdb-YYYYMMDD\manifest.json --society-count N --society-fingerprint HASH --developer-count N --developer-fingerprint HASH --tenant-fingerprint HASH --storage-fingerprint HASH --deletion-fingerprint HASH --request-trace P61-CLEAN-YYYYMMDD
```

The apply command refuses a mismatched inventory or backup, any invalid
developer, an already-completed run, and any demo-labelled society. It queues
Storage deletion in the database before removing physical files. If physical
cleanup is interrupted, rerun the last step with the same profile as:

```powershell
node scripts/with-env.mjs testdb node scripts/testdb-cleanup.mjs resume-files
```

Freeze beta/demo writes and scheduled jobs from the start of the backup until
cleanup completes. The database transaction additionally takes an access-exclusive
maintenance lock on the affected tenant, Auth and Storage metadata tables and
rechecks row-content fingerprints. The cleanup scripts also re-download every
backed-up Storage object before apply and compare its SHA-256 digest.

Only after a zero-society/zero-non-developer/zero-Storage verification passes,
run the P61 dry-run and seed through `scripts/demo-seed.mjs`.

`node scripts\db.mjs fresh-install` applies every migration on the profile's
database, each in its own transaction together with its Supabase migration
history row. It refuses a database that is not empty (any app tables or
functions, the `private` schema, storage buckets or policies, login accounts or
migration history). One transaction for the whole install is not possible:
hosted servers cap the shared lock table (about 3,800 locks on testdb) and the
full install exceeds it. If a migration fails, it is rolled back but earlier
migrations stay; on testdb, rerun with `--wipe-testdb`; on an empty live
database, reset it or repair forward. The Supabase CLI push is not used for
this for an empty-database install because CLI 3.2.0 does not wrap each
migration in a transaction, so the `LOCK TABLE` in
`20261124110000_expense_vouchers_reconciliation.sql` fails during a full
fresh install. Incremental Live Migrate runs use the Supabase CLI push
workflow below; they are not the same operation.

**Live fresh install (owner approved 2026-12-06).** The laptop never connects to
`homeish-live` (AD-14). The empty live database is installed only by the manual
**Live Fresh Install** workflow (`.github/workflows/live-install.yml`), run from
`main` with the confirmation text `install homeish-live`, after `homeish-live`
is resumed. It reads the live session pooler address from the repository secret
`SUPABASE_DB_URL` and the Supabase root certificate from the variable
`SUPABASE_DB_CA_CERT`, checks that the address is the `homeish-live` session
pooler, runs the same `fresh-install` (which refuses a database that is not
empty), then runs the read-only integrity checks. `db.mjs` accepts live only for
`fresh-install`, only inside GitHub Actions and only when the workflow sets
`HOMEISH_LIVE_INSTALL`; every other action still refuses live.

**Live Migrate (owner approved 2026-12-08).** Later releases to the installed
live database use the manual **Live Migrate** workflow
(`.github/workflows/live-migrate.yml`). Run it from `beta` with the
confirmation text `migrate homeish-live` after the migration is on testdb and
verified on beta, and before promoting `beta` to `main`, so the database changes
before the code that needs it deploys. It accepts `beta` or `main` only, checks
the same `homeish-live` session pooler as the install, lists pending
migrations, applies them with the Supabase CLI push, lists them again and runs
the read-only integrity checks. `db.mjs` accepts live for `list` and `push` only
inside GitHub Actions when the workflow sets `HOMEISH_LIVE_INSTALL=migrate`;
`fresh-install` and `types` still refuse live in that mode, and the install flag
never unlocks `push`. Live needs `homeish-live` to be resumed first.

`--wipe-testdb` first empties testdb in its own transaction: it drops the app's
tables, functions and `private` schema, storage policies and buckets, deletes
every login account and the migration history, then installs. If the wipe
fails, nothing changes. It accepts only
the testdb session pooler (never live) and refuses if any stored file exists;
remove files through Supabase Storage first. It needs `SUPABASE_DB_CA_CERT` set
to the Supabase root certificate (LOCAL_SETUP Section 6). Run each hosted use
only with the owner's approval, then check `npm run db:list`, `npm run
integrity:check:testdb` and `npm run db:types:check`. After installation, the
developer account is a Supabase login marked by a row in `developers`
(ARCHITECTURE 8.1). For a laptop profile such as testdb, run `npm run
developer:create -- --db testdb --email <email>` to preview, then add `--apply`:
if the login does not exist, it asks for the password (typing hidden; needs an
interactive terminal) and creates it with the email confirmed through the
Supabase Auth admin API, then inserts the `developers` row. An existing login
is only marked, and only if its email is confirmed and its profile is active.
`npm run developer:delete` takes the same options and deletes the developer
row, profile and login in one transaction (verified-authenticator sessions and
notifications go with them). If other records reference the profile, such as
audit history, it removes only the developer row and keeps the login. It also
cleans up a profile left behind by a login deleted in the dashboard. Both use
`SUPABASE_DB_URL`, `SUPABASE_DB_CA_CERT` (or `--ca-cert <file>`) and, for
create, `SUPABASE_SERVICE_ROLE_KEY` from `.env.<profile>.local`; they refuse
live and are safe to rerun. On live, create the login in the dashboard
(Authentication > Users > Add user, auto-confirm on) and insert the row from
the Supabase SQL editor.

Later releases to an installed database use the normal table above and the
expand/contract rule.

## 4. Rollback

| What went wrong            | Action                                                                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| App bug after deploy       | In Vercel, promote the previous production deployment ("Instant Rollback"). Then revert the merge on the branch and release again                                        |
| Migration bug, data intact | Write a new corrective migration; never edit or delete an applied one. Test it locally, apply to testdb, then production                                                 |
| Migration damaged data     | Suspend affected societies (OPERATIONS "Suspend a society"), restore the backup into a **new** project, compare, and repair forward. Never restore over the live project |
| Secret leaked              | Rotate it (OPERATIONS "Rotate a secret"), redeploy, and check the audit and error logs                                                                                   |

For normal expand/contract releases, rolling the app back one release is safe
without touching the database. Builds from before the redesign fresh start
(Section 3) cannot run against the new schema. D-99 therefore sets the
redesign's first live release as the lowest rollback point; below that, fix
forward instead of redeploying a pre-redesign build. Every later redesign
build continues to read settings keys and folder audiences saved by an earlier
redesign build, and rollback never widens an `admin_only` folder.

## 5. Secrets and configuration

Values live only in the Vercel project's environment settings (Production
target), GitHub Actions secrets, or ignored local profile files. Names are in
`.env.example`; never commit values. Beta and production have **separate**
values for every secret, except the Zoho Desk settings: the owner chose on
2026-12-08 to share one Zoho Desk Free login, department and daily credit
allowance between beta and production because beta tickets are rare. Beta
tickets carry the `[BETA]` subject prefix, and each database counts its own
calls against `ZOHO_DESK_DAILY_CREDITS`, so the combined use can reach Zoho's
limit before either counter does. Give production its own Zoho login if beta
traffic grows.

| Variable                                                                                                            | Beta              | Production            | Notes                                                                                      |
| ------------------------------------------------------------------------------------------------------------------- | ----------------- | --------------------- | ------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_APP_ENV`                                                                                               | `staging`         | `production`          | Controls secure cookies and production-only limits                                         |
| `APP_DEPLOYMENT`, `APP_BASE_DOMAIN`                                                                                 | yes               | yes                   | `beta` / `shared` / `demo`; parent host used to build flat `-homeish.vercel.app` addresses |
| `NEXT_PUBLIC_APP_URL`, `APP_VERSION`                                                                                | yes               | yes                   |                                                                                            |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`                                                         | testdb            | live                  | Public                                                                                     |
| `SUPABASE_SERVICE_ROLE_KEY`                                                                                         | testdb            | live                  | Server only; used by the strict privileged list (ARCHITECTURE 8.4)                         |
| `SUPABASE_DB_URL`                                                                                                   | GitHub/local only | operator session only | Never set in Vercel                                                                        |
| `BREVO_API_KEY`, `BREVO_DAILY_EMAIL_QUOTA`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`, `DEVELOPER_ALERT_EMAIL`        | yes               | yes                   | Sender verified per environment                                                            |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`                                                | yes               | yes                   | Separate key pairs                                                                         |
| `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN`, `SENTRY_AUTH_TOKEN`                                                         | yes               | yes                   | One Sentry project per Vercel project, same name: `beta-homeish`, `homeish`                |
| `CRON_SECRET`, `GUARD_SESSION_SECRET`, `RATE_LIMIT_HASH_SALT`                                                       | yes               | yes                   | Random, at least 32 bytes each                                                             |
| `ZOHO_DESK_CLIENT_ID`, `ZOHO_DESK_CLIENT_SECRET`, `ZOHO_DESK_REFRESH_TOKEN`                                         | yes               | yes (shared)          | Sensitive; same Zoho Self Client on beta and production (owner, 2026-12-08)                |
| `ZOHO_DESK_ORG_ID`, `ZOHO_DESK_DEPARTMENT_ID`, `ZOHO_DESK_API_BASE`, `ZOHO_ACCOUNTS_URL`, `ZOHO_DESK_DAILY_CREDITS` | yes               | yes (shared)          | India data centre endpoints (API 11)                                                       |
| `ZOHO_DESK_SUBJECT_PREFIX`                                                                                          | `[BETA]`          | not set               | Marks beta tickets in the shared Zoho account                                              |

The `demo-homeish` project (P61) uses the same variable names with its own values: `homeish-demo` keys and its own random secrets. It never holds live or testdb values. Its Sentry DSNs belong to the separate `demo-homeish` Sentry project, and it sets no Zoho values, so support stays paused there.

Each Vercel project reports to the Sentry project with the same name (owner, 2026-12-08), so the project shows where an error came from. The beta demo address is part of `beta-homeish`, so its errors land in that Sentry project and can be filtered by URL. Sentry DSNs are stored as Config values because the browser DSN is public. `NEXT_PUBLIC_SENTRY_DSN` is built into the client bundle, so a DSN change needs a redeploy.

The app validates configuration at start-up and fails fast if a value is missing
or malformed (`src/core/config`). Changing a variable needs a redeploy
(OPERATIONS "Apply hosting configuration changes").

Supabase Auth settings are not in code: email-code sign-in through Brevo SMTP,
code length 6, 10-minute expiry, and production sign-in rate limits. Record
them per project when they change.

### Zoho Help Centre configuration

The following settings describe the existing Enterprise trial portal, not a Free-tier setup. [D-106](./PRD.md#d-106) moves the public articles to Homeish without changing this portal, app ticketing or email replies.

Under **Setup → Channels → Help Center → Homeish → Access Settings**, turn on
**Customers must sign in to your Help Center to submit Tickets**. Keep
**Customers must register to access Help Center**, public sign-up and automatic
invitations off. Keep the portal's **Users** list empty: inviting a customer
would give them a way to submit a ticket outside Homeish. Keep the department
public; making it private also hid the public articles when tested. This
setting is separate from the Homeish ticket API and email replies.

The live **Elegant** theme's custom CSS hides the ticket prompt and the home
page's instruction to submit a ticket. The styling only removes the prompts;
the sign-in requirement blocks access to the form.

```css
.Footer__footerBg:has(a[href*='/newticket']),
.Header__description {
  display: none;
}
```

Verified on 2026-12-09 during the Enterprise trial: the category and an
article opened signed out, the ticket button was hidden, and both direct
ticket URLs (with and without the department parameter) went to sign-in with
no ticket form. The portal had zero users and invitations. Repeat these checks
after any plan, theme or access change. [Zoho's plan comparison](https://www.zoho.com/desk/pricing-comparison.html)
lists public articles from Standard and custom CSS from Professional, not
Free. Before any separately approved account switch, verify that the new Homeish
Help Centre opens signed out from the public site and that an article deep link
and enquiry link work. Check the beta website and app entry points first. The
deployed Help Centre routes must bundle the tracked article files; verify a
direct article, not just the index. Old Zoho links may stop working on Free.
After cutover, fix article issues on Homeish rather than pointing public links
back to Zoho. Do not switch the account until the Free ticket integration and
portal intake restrictions are verified; no upgrade or switch has been approved.

## 6. Checks after every deploy

Beta (`https://beta-homeish.vercel.app`) or production:

1. `/api/health` returns `200`.
2. Response headers include `Content-Security-Policy` (with a nonce),
   `Strict-Transport-Security`, `X-Frame-Options: DENY` and
   `X-Content-Type-Options: nosniff`, and no `X-Powered-By`.
3. Sign in with an email code; the browser console shows no CSP violations.
4. Open one screen per enabled module.
5. Sentry shows no new errors for the release; the uptime monitor is green.
6. The next daily job run (18:30 UTC) succeeds (OPERATIONS "Health and daily
   jobs").

## 7. Production go-live checklist (P10.5–P10.8)

Do these in order. Each needs the owner; nothing here is automated. The [feature expansion roadmap](./IMPLEMENTATION_PLAN.md#overview-connected) can be reviewed with synthetic examples without a pilot. It does not waive the [live-readiness checks](./IMPLEMENTATION_PLAN.md#connected-readiness) or authorise enabling a module.

**Before resuming production (done on testdb/beta):**

- [ ] P10.1 security review closed: no open critical or high findings.
- [ ] P10.2 accessibility: automated checks pass and the owner's TalkBack and
      VoiceOver checklist ([ACCESSIBILITY_CHECKLIST.md](ACCESSIBILITY_CHECKLIST.md)) is recorded.
- [ ] P10.3 performance at 1,500 units within budget.
- [ ] P10.4 failure drills recorded.
- [ ] TestDB restore rehearsal passed with clean integrity checks. This is not the P10.6 drill from the production backup below.
- [ ] P10.7 UAT ([UAT_SCRIPT.md](UAT_SCRIPT.md)) passed on beta for each module to be enabled.

**Production setup (P10.5):**

- [ ] Resume `homeish-live` (PostgreSQL 17; confirm its region is India, and
      set the Vercel function region to match, API APA-04). Upgrade to the paid
      plan with daily backups once the first society pays.
- [ ] Install the empty database with the **Live Fresh Install** workflow
      (Section 3); it runs `npm run integrity:check`.
- [ ] Configure Supabase Auth (Brevo SMTP sender, code settings, rate limits,
      site URL and redirect URLs for the production host).
- [ ] Create the developer account and enrol its authenticator.
- [ ] Set every production variable in the `homeish` Vercel project (Section 5).
      Generate new random values; never reuse beta values (the shared Zoho Desk
      settings are the one approved exception).
- [ ] Confirm that the intended Vercel plan permits the proposed use. The
      owner's preference is Hobby for the free pilot and Pro once a society
      pays. A free pilot alone does not establish eligibility. If ineligible,
      pause for an owner decision before proceeding. Domain: none yet; when
      one is bought, attach it and verify the email sender domain (SPF/DKIM)
      with Brevo.
- [ ] Sentry production environment with the critical-error alert; uptime
      monitor on `/api/health`.
- [ ] Enable and verify the nightly off-site backup for `homeish-live`, then run
      a restore drill from it (P10.6) before the first society.
- [ ] Confirm the separate [Storage-file recovery plan](./DATABASE.md#15-backup-and-recovery) before enabling expansion modules. The database drill does not restore uploaded files.
- [ ] Release `beta` to `main` and run the Section 6 checks on
      `https://homeish.vercel.app`.

**Pilot go-live (P10.8):**

- [ ] Create the pilot society with the create-society script (OPERATIONS
      "Society onboarding"), mark its host `active` in code and release it.
- [ ] Enable modules one at a time (visitor, delivery, billing, requests), each
      after its UAT passes.
- [ ] Onboard the admin; review errors daily for the first two weeks.

## 8. P77 future-rate rollout

P77 is released. Its five migrations are included in the [verified database versions](#1-environments).
For a new installation, apply the migrations before deploying the matching code. Keep the
old Billing calculation callable while readers are compatible. Enable nothing
automatically: administrators must still save a comparison, record outside
approval, prepare exact future mappings, record full communication coverage and
manually generate each bill.

Before enabling the writer paths, verify generated database types, replay the
migrations on disposable PostgreSQL and run the P77 financial and browser
examples in [UAT_SCRIPT.md](./UAT_SCRIPT.md). On failure, stop only new
comparison, transfer, communication or scheduled-generation writes with a
forward fix. Retain approved inputs, issued-bill links and explicit return
history; never rerun an old calculator as a silent fallback.
