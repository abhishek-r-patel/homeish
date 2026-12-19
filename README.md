# Homeish

_A little more like home._

Homeish is a multi-tenant society-management web app. Its approved foundation is a single Next.js App Router application with TypeScript, Tailwind CSS and Supabase.

## Product scope and roadmap

The [product requirements](docs/PRD.md#prd-mvp) distinguish approved scope from proposals. [Implementation plan §1.4](docs/IMPLEMENTATION_PLAN.md#overview-connected) records P69–P71 on beta/TestDB and P72–P80 verified locally. P77 adds explainable maintenance, P78 bank/close review, P79 household changes and P80 private certificate and renovation workflows. They are not on beta, TestDB or `main`. P81–P86 remain unbuilt. Duties is opt-in, parcel custody requires society cutover, and P71 extends existing modules. Owner UAT and `main` promotion remain separate.

Homeish supports onboarding with its own CSV templates. [Migration tools for competing apps](docs/roadmap/deferred-features.md#competitor-migration) are deferred.

## Requirements

- Node.js 26.13.1, as pinned in `.nvmrc` (npm 11.20.0 was used for this setup); `package.json` requires Node 26.x so Vercel uses the same major version
- npm

## Start locally

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:3000 for the public marketing page or http://demo.localhost:3000 for the local demo entry. The checked-in environment file contains placeholders only; authenticated workflows need configured Supabase credentials. Development and beta share the synthetic-only `homeish-testdb`, which was resumed for the P67/P68 beta work and paused again after the 2026-12-09 main release; see [Deployment](docs/DEPLOYMENT.md#1-environments) before starting hosted work. The public demo uses synthetic data; production schema changes reach `homeish-live` only through approved CI, never from a laptop. Automated database tests use disposable local PostgreSQL and refuse remote hosts. See [Local setup](docs/LOCAL_SETUP.md) for CLI sign-in, linking, migrations and type generation.

Line endings are normalised to LF by `.gitattributes`, so formatting checks behave the same on Windows and CI.

### Database-specific environment profiles

Settings for each database live in their own ignored file named `.env.<profile>.local`: `.env.testdb.local` for `homeish-testdb`, `.env.demo.local` for `homeish-demo` and `.env.live.local` for `homeish-live`. The live file exists only as the source for filling GitHub/Vercel secrets later (owner decision, AD-14); it cannot be used to run anything locally. Project URLs, keys and generated app secrets are filled from Supabase automatically; values for paused projects stay `pending-resume-...` until each is resumed. Never paste values into chat or commit them. Set a database password without showing it on screen:

```powershell
./scripts/set-db-password.ps1 testdb   # hidden prompt; also demo or live
npm run dev:testdb                     # app against homeish-testdb
npm run env -- testdb <command...>     # any other command with that profile
```

`scripts/with-env.mjs` loads the profile before the command starts, so its values take precedence over `.env.local`. It refuses the `live` profile, and refuses to run if the file is missing or does not list every variable in `.env.example` (it names the missing variables, never values), so a profile is never silently completed from another database's settings. Plain `npm run dev` keeps using `.env.local` with placeholders.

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

Vercel refused nested free addresses, so P61 uses these flat names. Both demo addresses are attached to their projects. `maplewood-homeish.vercel.app` stays reserved and disabled until onboarding is approved. See [Deployment](docs/DEPLOYMENT.md#1-environments).

`APP_DEPLOYMENT=shared` serves the website and society hosts; `APP_DEPLOYMENT=demo` serves the public demo; `APP_DEPLOYMENT=beta` serves beta and the beta demo. `APP_BASE_DOMAIN` defaults to `homeish.vercel.app`. Unknown society hosts return 404, never another society or the public demo. Provider-supplied deployment aliases resolve only to their own project's surface. Hostnames select a screen, not an authenticated society or permission.

The demo uses two labelled synthetic societies: Green Meadows Residency (50 flats, English, 27 enabled modules) and Gulmohar Apartments (30 flats, Hindi, the MVP modules plus Language Support). The host-locked **Try as** flow was smoke-tested on beta for all six roles; database resets revoke demo sessions and rebuild the data. The public demo is open; full owner acceptance testing remains separate.

The homepage uses one **Try demo** entry at each call to action. Visitors choose a society and role on the demo host. The demo uses the real app with synthetic data, shows a reset banner, and resets only its labelled database.

**Tenancy (P18 T1–T3, 2026-11-15):** the disabled-by-default move workflow, private proofs/NOC, Core occupancy integration and authenticated screens are implemented and verified locally. Owner UAT, real Storage/Auth-provider checks and an approved release remain pending. The development-only `/fixtures/tenancy` uses synthetic records and in-memory file transport by default; it is not present in production. Local implementation does not change public roadmap availability. See [the implementation plan](docs/IMPLEMENTATION_PLAN.md#phase-p18--tenancy-move-in-and-move-out-tenancy) for evidence and remaining gates.

**P79 household transition (2026-12-19):** live move checks, reasoned follow-ups, item acknowledgements, record-only ownership reporting, separate final-checklist completion and same-occupancy lease renewal are implemented and verified on disposable local infrastructure. They do not change ownership or occupancy automatically, and do not expose a prior household's private history. Hosted migration, beta, owner acceptance and release remain separate.

**P80 certificates and renovation (2026-12-19):** private purpose rules, versioned applications, numbered attested issue, permit payer/schedule decisions, revocable one-worker Visitor passes, inspections, disputes and external deposit evidence are implemented and verified locally. They provide no public lookup, automatic approval, ownership/occupancy/payment change or permit bypass at the gate. Hosted migration, beta, owner acceptance and release remain separate.

For local beta, stop the shared dev server, set `$env:APP_DEPLOYMENT='beta'` and run `npm run dev`; visit http://beta.localhost:3000. Remove that variable to return to the shared site. Do not run both dev modes against the same Next.js output directory.

### Release and hosting setup

Open a pull request from the feature branch into `beta`, wait for the required checks, then verify the beta deployment. With separate owner approval, promote `beta` to `main` through another pull request. `main` deploys `homeish` and `demo-homeish`; `beta` deploys `beta-homeish`. All three use Vercel's **Production deployment target**, but only `homeish` serves live societies. See the [release pipeline](docs/DEPLOYMENT.md#2-release-pipeline) for the checks, deployment configuration and approval gates.

`demo-homeish` also builds `main`, with `APP_DEPLOYMENT=demo` and its own synthetic database. Do not attach more society hosts before onboarding, copy another app's credentials into Homeish, or reset a production database as part of demo setup.

### Hosting setup and resume approval (historical, 2026-11-09)

- Implementation and documentation are committed and pushed to `main` and `beta` in the same GitHub repository.
- The GitHub repository is `abhishek-r-patel/homeish`. Vercel projects `homeish` and `beta-homeish` are connected to it, with Production branches `main` and `beta` respectively, Next.js preset and Node.js 24 at setup (both projects were set to Node.js 26.x on 2026-11-18, matching `package.json` engines).
- `homeish.vercel.app` is attached to `homeish` and `beta-homeish.vercel.app` to `beta-homeish`. The originally requested product address belonged to another Vercel project, which led to the Homeish name (PRD D-01).
- Earlier pushes created scaffold deployments under the previous name; the owner temporarily paused both projects. The owner subsequently approved resuming both projects, committing/pushing this configuration, and publishing the current feature branch through `beta` and then `main`. Release-branch Git deployments are now enabled in repository configuration. No demo/beta nested domains or real society hosts have been attached.
- Each project has its own scaffold-only environment configuration; no backend, SMTP or real society credentials are connected. `APP_BASE_DOMAIN` is `homeish.vercel.app` in both projects. The planned canonical beta URL is `https://beta.homeish.vercel.app`; use the attached `https://beta-homeish.vercel.app` address for current hosted testing. Verify deployment success, HTTPS and host isolation after merging. Attaching additional domains and activating societies remain separate work.
- Local verification passed: formatting, lint, type checking, 33 unit tests, four browser tests (including automated accessibility and the exact 15-minute reset), and production build. This is not hosted verification, manual assistive-technology testing or launch approval.
- Hosted smoke check on 2026-11-09: `https://homeish.vercel.app` served the public marketing page and `https://beta-homeish.vercel.app` served the beta scaffold over HTTPS. This does not verify database connectivity, real society workflows or production readiness.

### Off-site backup setup

Google Drive replaces the disabled R2 backup implementation. Follow the
[phone-friendly Google API setup guide](docs/GOOGLE_DRIVE_BACKUP_SETUP.md) for
owner authorization, then the [backup/restore runbook](docs/OPERATIONS.md#database-backups-and-restore).
Automation remains disabled until credentials, an encrypted backup, and a restore
drill are verified. No Google account password is used.

## Checks

```powershell
npm run check
npx playwright install chromium
npm run e2e
npm run build
```

`npm run check` runs formatting, lint, strict type checking, unit tests, source-header checks, a public-environment-name check, the migration naming check and the privileged-import check. `npm run test:integration:local` applies all migrations to a throwaway local PostgreSQL 17 server and runs the database integration tests (see [Local setup](docs/LOCAL_SETUP.md)). GitHub Actions runs static checks and build, database integration tests on a disposable `postgres:17` service, and browser tests as parallel jobs; it also scans repository history with Gitleaks, and CodeQL scans the code for vulnerabilities on pushes, pull requests and weekly. Other database commands (`npm run db:list`, `db:push`, `db:types`, `db:types:check`, `db:new`) are listed in [Local setup](docs/LOCAL_SETUP.md). Playwright runs the browser smoke and accessibility check. The disabled-society control assertions are scoped to the page's main content so framework development tools do not count as society controls.

## Project structure

- `src/app/`: thin routes, layouts, Server Actions and API handlers; Notifications has a shared role-aware layout
- `src/core/`: shared platform services, configuration and the module registry
- `src/modules/`: product domains including Visitor, Delivery, Billing and Service Requests
- `src/components/`: shared UI and domain UI not moved into modules
- `src/components/ui/`: shared design-system controls
- `src/styles/`: Tailwind theme and global tokens
- `public/`: Homeish logo and later PWA assets
- `supabase/`: CLI config, migrations and synthetic seed data
- `src/core/db/`: generated database types (`npm run db:types`)
- `tests/`: unit, database integration and browser tests
- `docs/`: project documents and public Help Centre article sources; see [how to edit and preview articles](docs/LOCAL_SETUP.md#help-centre-articles)

## Dependencies

Runtime foundations: Next.js 16.4.6, React 19.3.1, Tailwind CSS 4.3.5, Supabase SSR 0.12.7, Supabase JS 2.119.0, Sentry 11.14.0, Zod 4.6.7, and self-hosted Nunito and Quicksand 5.3.0. Development foundations: TypeScript 7.0.2, ESLint 10.15.0, Prettier 3.10.1, Vitest 5.1.0, Playwright 1.65.1, axe 4.14.0 and Supabase CLI 3.2.0. `package-lock.json` records exact transitive versions.

Use `package.json` and `package-lock.json` as the dependency source of truth, rather than the original foundation snapshot above. Core services, database schema and product modules are implemented; their local, released and acceptance status is recorded in [the implementation plan](docs/IMPLEMENTATION_PLAN.md).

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
- [Accessibility manual checklist](docs/ACCESSIBILITY_CHECKLIST.md)
- [UAT script](docs/UAT_SCRIPT.md)
