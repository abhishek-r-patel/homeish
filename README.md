# Homeish

_A little more like home._

Homeish is a society-management web app for residents, guards, housekeeping supervisors, society administrators and committee members. One Next.js application serves multiple societies, with separate data and permissions for each. The stack is TypeScript, Tailwind CSS and Supabase.

## Current state — 22 December 2026

- **Released:** `main` and `beta` contain the same application code after PR #56. The [21 connected workflows](docs/IMPLEMENTATION_PLAN.md#overview-connected) (P69–P89) cover daily operations, repairs, finance, household changes, facilities, privacy, Away Mode and Gate Activity. Release does not turn on every feature: Duties is opt-in and parcel custody needs a society-by-society switch.
- **Availability:** the last confirmed switch paused `homeish-live` and restored `homeish-testdb`. Production database-backed features are unavailable while live is paused. Beta and the beta demo use TestDB; the public demo uses its own database. See [deployment and database status](docs/DEPLOYMENT.md#1-environments) for dated checks, not a real-time uptime guarantee.
- **Still open:** [owner walkthroughs](docs/UAT_SCRIPT.md#future-connected-workflows) for the connected workflows, operational checks and [first-society readiness](docs/IMPLEMENTATION_PLAN.md#current-next-steps). Earlier module acceptance does not cover these additions.
- **Proposed, not built:** [Unified Change History (P90)](docs/IMPLEMENTATION_PLAN.md#p90). Today, authorised admins and eligible committee members have society Change History; residents have Gate Activity and individual module histories. There is no single all-module history for every role.

See the [product requirements](docs/PRD.md#prd-mvp) for scope and the [implementation plan](docs/IMPLEMENTATION_PLAN.md#how-to-read-this-plan) for released, accepted and deferred work. Homeish supports onboarding with its own CSV templates. [Migration tools for competing apps](docs/roadmap/deferred-features.md#competitor-migration) are deferred.

## Requirements

- Node.js 26.13.1, as pinned in `.nvmrc` (npm 11.20.0 was used for this setup); `package.json` requires Node 26.x so Vercel uses the same major version
- npm

## Start locally

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:3000 for the public marketing page or http://demo.localhost:3000 for the local demo entry. The checked-in environment file contains placeholders only; authenticated workflows need configured Supabase credentials. Development and beta share the synthetic-only `homeish-testdb`; check [Deployment](docs/DEPLOYMENT.md#1-environments) before starting hosted work. The public demo uses synthetic data; production schema changes reach `homeish-live` only through approved CI, never from a laptop. Automated database tests use disposable local PostgreSQL and refuse remote hosts. See [Local setup](docs/LOCAL_SETUP.md) for CLI sign-in, linking, migrations and type generation.

Line endings are normalised to LF by `.gitattributes`, so formatting checks behave the same on Windows and CI.

### Database-specific environment profiles

Use separate ignored files for each database: `.env.testdb.local` for `homeish-testdb` and `.env.demo.local` for `homeish-demo`. Copy the names from `.env.example` and configure each profile separately. `.env.live.local` is only a source for filling GitHub/Vercel secrets (AD-14); the profile loader refuses `live`. Never paste values into chat or commit them. Set a database password without showing it on screen:

```powershell
./scripts/set-db-password.ps1 testdb   # hidden prompt; also demo or live
npm run dev:testdb                     # app against homeish-testdb
npm run env -- testdb <command...>     # any other command with that profile
```

`scripts/with-env.mjs` loads the profile before the command starts, so its values take precedence over `.env.local`. It refuses missing profiles or missing variable names from `.env.example`. Plain `npm run dev` uses the normal Next.js environment, including `.env.local`.

**Local tool, not part of PR #56:** the [Supabase switch](docs/LOCAL_SETUP.md#3-supabase-projects) manages availability for `live`, `testdb` and `demo` using a separate project-scoped token. `npm run supabase:switch` prompts for a plan and defaults to cancelling. It does not migrate or seed a database.

## Website, society addresses and beta

Approved hosting topology (PRD D-97 and ARCHITECTURE AD-15). The Vercel team is `arp-dev`. Vercel refuses new nested free addresses, so demo and society addresses use flat names.

| Host                           | Vercel project | Git branch | Purpose                                         |
| ------------------------------ | -------------- | ---------- | ----------------------------------------------- |
| `homeish.vercel.app`           | `homeish`      | `main`     | Public marketing website and live societies     |
| `demo-homeish.vercel.app`      | `demo-homeish` | `main`     | Public demo (opened 2026-12-08)                 |
| `beta-homeish.vercel.app`      | `beta-homeish` | `beta`     | Beta website and testing                        |
| `demo-beta-homeish.vercel.app` | `beta-homeish` | `beta`     | Beta demo (P67 functional UAT completed)        |
| `maplewood-homeish.vercel.app` | `homeish`      | `main`     | Reserved; disabled pending onboarding           |
| `<slug>-homeish.vercel.app`    | `homeish`      | `main`     | Future society addresses, claimed at onboarding |

`APP_DEPLOYMENT=shared` serves the website and society hosts; `APP_DEPLOYMENT=demo` serves the public demo; `APP_DEPLOYMENT=beta` serves beta and the beta demo. `APP_BASE_DOMAIN` defaults to `homeish.vercel.app`. Unknown society hosts return 404, never another society or the public demo. Provider-supplied deployment aliases resolve only to their own project's surface. Hostnames select a screen, not an authenticated society or permission.

Both demos use two synthetic societies: Green Meadows Residency (90 flats, English first, 27 enabled modules) and Gulmohar Apartments (30 flats, Hindi first, 6 enabled modules including Core and Language Support). The **Try as** flow was smoke-tested on beta for all six roles. Each demo reset revokes its own demo sessions and rebuilds its records. See [seed coverage and known limits](docs/DATABASE.md#143-seed-data-non-production-only).

The homepage uses one **Try demo** entry at each call to action. Visitors choose a society and role on the demo host. The demo uses the real app with synthetic data, shows a reset banner, and resets only its labelled database.

**Tenancy:** [P18](docs/IMPLEMENTATION_PLAN.md#p18) released the disabled-by-default move workflow, private proofs/NOC and Core occupancy integration. The development-only `/fixtures/tenancy` uses synthetic records and in-memory file transport by default; it is not present in production.

**Released tenancy extensions:** [P79](docs/IMPLEMENTATION_PLAN.md#p79) adds move checks, follow-ups, handover acknowledgements, record-only transfers and same-occupancy renewals. [P80](docs/IMPLEMENTATION_PLAN.md#p80) adds private certificate applications, renovation permits, individual worker passes, inspections, disputes and external deposit evidence. Neither automatically changes ownership, occupancy or payments, exposes prior household history or bypasses gate checks.

For local beta, stop the shared dev server, set `$env:APP_DEPLOYMENT='beta'` and run `npm run dev`; visit http://beta.localhost:3000. Remove that variable to return to the shared site. Do not run both dev modes against the same Next.js output directory.

### Release and hosting setup

Open a pull request from the feature branch into `beta`, wait for the required checks, then verify the beta deployment. With separate owner approval, promote `beta` to `main` through another pull request. `main` deploys `homeish` and `demo-homeish`; `beta` deploys `beta-homeish`. All three use Vercel's **Production deployment target**, but only `homeish` serves live societies. See the [release pipeline](docs/DEPLOYMENT.md#2-release-pipeline) for the checks, deployment configuration and approval gates.

`demo-homeish` also builds `main`, with `APP_DEPLOYMENT=demo` and its own synthetic database. Do not attach more society hosts before onboarding, copy another app's credentials into Homeish, or reset a production database as part of demo setup.

### Off-site backup setup

Google Drive replaces the disabled R2 backup implementation. Follow the
[phone-friendly Google API setup guide](docs/GOOGLE_DRIVE_BACKUP_SETUP.md) for
owner authorization, then the [backup/restore runbook](docs/OPERATIONS.md#database-backups-and-restore).
The encrypted TestDB backup and restore drill passed. Scheduled production
backups remain disabled pending separate setup and verification. No Google
account password is used.

## Checks

```powershell
npm run check
npx playwright install chromium
npm run e2e
npm run build
```

`npm run check` runs formatting, lint, strict type checking, unit tests and checks for source headers, naming, public environment names, migration names and privileged imports. `npm run test:integration:local` applies all migrations to a throwaway local PostgreSQL 17 server and runs the database integration tests (see [Local setup](docs/LOCAL_SETUP.md)). GitHub Actions runs static checks and build, database integration tests on a disposable `postgres:17` service, and browser tests as parallel jobs; it also scans repository history with Gitleaks, and CodeQL scans the code for vulnerabilities on pushes, pull requests and weekly. Other database commands (`npm run db:list`, `db:push`, `db:types`, `db:types:check`, `db:new`) are listed in [Local setup](docs/LOCAL_SETUP.md). Playwright runs the browser smoke and accessibility check. The disabled-society control assertions are scoped to the page's main content so framework development tools do not count as society controls.

## Project structure

- `src/app/`: thin routes, layouts, Server Actions and API handlers; Notifications has a shared role-aware layout
- `src/core/`: shared platform services, configuration and the module registry
- `src/modules/`: product domains including Visitor, Delivery, Billing and Service Requests
- `src/components/`: shared UI and domain UI not moved into modules
- `src/components/ui/`: shared design-system controls
- `src/styles/`: Tailwind theme and global tokens
- `public/`: fonts, branding and website previews
- `scripts/`: local checks, project switching and guarded operational tools
- `supabase/`: CLI config, migrations and synthetic seed data
- `src/core/db/`: generated database types (`npm run db:types`)
- `tests/`: unit, database integration and browser tests
- `docs/`: project documents and public Help Centre article sources; see [how to edit and preview articles](docs/LOCAL_SETUP.md#help-centre-articles)

## Dependencies

Use [package.json](package.json) for runtime requirements, scripts and dependencies, and [package-lock.json](package-lock.json) for exact installed versions.

TypeScript follows Microsoft's side-by-side setup for the 7.0 transition: `@typescript/native` is TypeScript 7 and provides the `tsc` command used by `npm run typecheck`, while the `typescript` name points to Microsoft's `@typescript/typescript6` compatibility package because ESLint's TypeScript support and the source-scanning unit test still need the TypeScript 6 programming interface. Keep both type checks clean (`npm run typecheck` and `npx tsc6 --noEmit`). Remove the split once those tools support TypeScript 7.

## Project documents

- [Product requirements](docs/PRD.md)
- [Design system](docs/DESIGN.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database](docs/DATABASE.md)
- [API](docs/API.md)
- [Agent instructions](docs/AGENTS.md)
- [Implementation plan](docs/IMPLEMENTATION_PLAN.md)
- [Toolkit gap review](docs/toolkit-gap-review.md) — supporting evidence; approved decisions remain in the implementation plan
- [Local setup](docs/LOCAL_SETUP.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Operations and recovery](docs/OPERATIONS.md)
- [Accessibility manual checklist](docs/ACCESSIBILITY_CHECKLIST.md)
- [UAT script](docs/UAT_SCRIPT.md)
