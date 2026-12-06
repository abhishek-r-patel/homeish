# Homeish

_A little more like home._

Homeish is a multi-tenant society-management web app. Its approved foundation is a single Next.js App Router application with TypeScript, Tailwind CSS and Supabase.

## Requirements

- Node.js 26.13.1, as pinned in `.nvmrc` (npm 11.20.0 was used for this setup); `package.json` requires Node 26.x so Vercel uses the same major version
- npm

## Start locally

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:3000 for the public marketing page or http://demo.localhost:3000 for a synthetic interactive preview. The checked-in environment file contains placeholders only; authenticated workflows need configured Supabase credentials. Development and staging/beta share `homeish-testdb` (Mumbai), with synthetic data only, managed through the Supabase CLI (ARCHITECTURE AD-13). Automated database tests instead use disposable local PostgreSQL and refuse remote hosts; hosted migrations, seeds and Auth checks require explicit owner approval. Neither environment is for real society data. Two more projects exist but stay paused until needed: `homeish-demo` (synthetic showcase, later served by its own Vercel project `demo-homeish`) and `homeish-live` (all onboarded societies; schema changes reach it only through approved CI, never from a laptop). See ARCHITECTURE AD-14. CLI sign-in, linking, migrations and type generation are described in [Local setup](docs/LOCAL_SETUP.md).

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

Approved hosting topology (revised 2026-11-25, PRD D-97 and ARCHITECTURE AD-15). The Vercel team is `arp-dev`; `homeish.vercel.app` is attached to `homeish`, `beta-homeish.vercel.app` to `beta-homeish`. Vercel refuses new nested free addresses, so the planned demo and society addresses use flat names.

| Host                           | Vercel project | Git branch | Purpose                                                |
| ------------------------------ | -------------- | ---------- | ------------------------------------------------------ |
| `homeish.vercel.app`           | `homeish`      | `main`     | Public marketing website and live societies            |
| `demo-homeish.vercel.app`      | `demo-homeish` | `main`     | Public demo (P61; project created, connection pending) |
| `beta-homeish.vercel.app`      | `beta-homeish` | `beta`     | Beta website and testing                               |
| `demo-beta-homeish.vercel.app` | `beta-homeish` | `beta`     | Beta demo (P61 on beta; hosted smoke verified)         |
| `maplewood-homeish.vercel.app` | `homeish`      | `main`     | Claimed; local flat-host routing is verified           |
| `<slug>-homeish.vercel.app`    | `homeish`      | `main`     | Future society addresses, claimed at onboarding        |

**Checked 2026-11-25:** Vercel refused nested free addresses, so P61 uses these flat names. `demo-beta-homeish.vercel.app` is connected to `beta-homeish` and serves Production; `demo-homeish.vercel.app` is claimed but the public demo is not connected yet. `maplewood-homeish.vercel.app` is also claimed on `homeish`; P61's flat-host routing is verified locally and the address is reserved until onboarding is approved. See [Deployment](docs/DEPLOYMENT.md) section 1.

`APP_DEPLOYMENT=shared` serves the website and society hosts; `APP_DEPLOYMENT=demo` serves the public demo; `APP_DEPLOYMENT=beta` serves beta and the beta demo. `APP_BASE_DOMAIN` defaults to `homeish.vercel.app`. Unknown society hosts return 404, never another society or the public demo. Provider-supplied deployment aliases resolve only to their own project's surface. Hostnames select a screen, not an authenticated society or permission.

The working P61 beta demo uses two labelled synthetic societies in `homeish-testdb`: Green Meadows Residency (50 flats, English, 27 enabled modules) and Gulmohar Apartments (30 flats, Hindi, the MVP modules plus Language Support). The host-locked **Try as** flow is hosted-smoke verified for all six roles; database resets revoke demo sessions and rebuild the data. Full owner UAT and the public-demo/main release remain open. Maplewood remains disabled in code (`src/core/config/societies.ts`), and its flat host serves only a noindexed "Maplewood is not open yet" page after release. Beta uses only synthetic data in `homeish-testdb`.

**Homepage and demo (hosted beta, 2026-12-04):** the committee-first page uses one **Try demo** entry at each call to action. The demo host chooses a society and one of all six roles. The connected demo uses the real app, shows the persistent reset banner, and resets only its labelled database. Hosted Admin and Resident smoke checks pass; full owner UAT and public-demo/main release remain separate gates.

**Tenancy (P18 T1–T3, 2026-11-15):** the disabled-by-default move workflow, private proofs/NOC, Core occupancy integration and authenticated screens are implemented and verified locally. Owner UAT, real Storage/Auth-provider checks and an approved release remain pending. The development-only `/fixtures/tenancy` uses synthetic records and in-memory file transport by default; it is not present in production. Local implementation does not change public roadmap availability. See [the implementation plan](docs/IMPLEMENTATION_PLAN.md#phase-p18--tenancy-move-in-and-move-out-tenancy) for evidence and remaining gates.

For local beta, stop the shared dev server, set `$env:APP_DEPLOYMENT='beta'` and run `npm run dev`; visit http://beta.localhost:3000. Remove that variable to return to the shared site. Do not run both dev modes against the same Next.js output directory.

### Release and hosting setup

Feature branches → pull request into `beta` → automatic deployment to `beta-homeish` → verify the beta site → separately approved pull request from `beta` into `main` → automatic deployment to `homeish`. Both Vercel projects use their **Production deployment target**, but only `homeish` is the eventual live-society app. Their Production branches are `beta` and `main` respectively. GitHub requires pull requests on both branches. Full CI runs on pull requests and pushes to `main`, not again after a merge to `beta`; CodeQL also runs on pushes to both protected branches. See the [release pipeline](docs/DEPLOYMENT.md#2-release-pipeline) for the required checks and approval gates. `vercel.json` enables `main` and `beta`, disables feature-branch deployments and sets Vercel Functions to Mumbai (`bom1`). Static assets remain on Vercel's global network. Future Homeish Vercel projects must use Mumbai; Supabase projects use South Asia/Mumbai (`ap-south-1`). The ignored-build script prevents each project building the other release branch. Keep Preview branch tracking disabled and automatic Production domain assignment enabled in both projects. Configure `APP_DEPLOYMENT=beta` in `beta-homeish` and `APP_DEPLOYMENT=shared` in `homeish`.

The Maplewood flat address is attached to `homeish` but remains unavailable as a working society host until P61 routing is released; do not attach other society hosts before onboarding. The `demo-homeish` project is not yet connected to Git. Never copy Civic Pulse credentials or configuration into Homeish.

Until database/auth foundations exist, hosted entry pages may use `NEXT_PUBLIC_APP_ENV=preview` with explicitly nonfunctional scaffold values (reserved `.invalid` backend URL and placeholder integration keys). This does **not** make either project production-ready; the Vercel target name is not an app-readiness claim. Before enabling workflows, connect staging/beta to the shared non-production `homeish-testdb` project (AD-13), provision the paused `homeish-live` project for production and `homeish-demo` for the demo (AD-14), give demo a synthetic-only backend/reset boundary, configure real integrations, set the correct application environment, and verify isolation. Never reset a shared production database or onboard Maplewood as part of demo setup.

### Hosting setup and resume approval (2026-11-09)

- Implementation and documentation are committed and pushed to `main` and `beta` in the same GitHub repository.
- The GitHub repository is `abhishek-r-patel/homeish`. Vercel projects `homeish` and `beta-homeish` are connected to it, with Production branches `main` and `beta` respectively, Next.js preset and Node.js 24 at setup (both projects were set to Node.js 26.x on 2026-11-18, matching `package.json` engines).
- `homeish.vercel.app` is attached to `homeish` and `beta-homeish.vercel.app` to `beta-homeish`. The originally requested product address belonged to another Vercel project, which led to the Homeish name (PRD D-01).
- Earlier pushes created scaffold deployments under the previous name; the owner temporarily paused both projects. The owner subsequently approved resuming both projects, committing/pushing this configuration, and publishing the current feature branch through `beta` and then `main`. Release-branch Git deployments are now enabled in repository configuration. No demo/beta nested domains or real society hosts have been attached.
- Each project has its own scaffold-only environment configuration; no backend, SMTP or real society credentials are connected. `APP_BASE_DOMAIN` is `homeish.vercel.app` in both projects. The planned canonical beta URL is `https://beta.homeish.vercel.app`; use the attached `https://beta-homeish.vercel.app` address for current hosted testing. Verify deployment success, HTTPS and host isolation after merging. Attaching additional domains and activating societies remain separate work.
- Local verification passed: formatting, lint, type checking, 33 unit tests, four browser tests (including automated accessibility and the exact 15-minute reset), and production build. This is not hosted verification, manual assistive-technology testing or launch approval.
- Hosted smoke check on 2026-11-09: `https://homeish.vercel.app` served the public marketing page and `https://beta-homeish.vercel.app` served the beta scaffold over HTTPS. This does not verify database connectivity, real society workflows or production readiness.

### Beta configuration (2026-11-11)

- `beta-homeish` is connected to the shared non-production `homeish-testdb` project (synthetic data only), with Brevo transactional email, Sentry error reporting and an external uptime monitor. Its Production target uses `NEXT_PUBLIC_APP_ENV=staging`. See [Operations](docs/OPERATIONS.md) for monitoring, email and configuration-change procedures.
- Beta is live on `homeish-testdb`, the P61 migration set and 80-flat seed are applied, and `https://beta-homeish.vercel.app/api/health` plus `https://demo-beta-homeish.vercel.app/api/health` return `200`.
- `homeish` and the paused `homeish-live` project are unchanged; no real society credentials are connected.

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

- `src/app/`: route groups, layouts and route handlers only
- `src/core/`: platform configuration, public website/preview screens and existing domain services
- `src/components/`: domain UI
- `src/components/ui/`: shared design-system controls
- `src/styles/`: Tailwind theme and global tokens
- `public/`: Homeish logo and later PWA assets
- `supabase/`: CLI config, migrations, synthetic seed data and database tests
- `src/core/db/`: generated database types (`npm run db:types`)
- `tests/`: unit, database integration and browser tests
- `docs/`: product, design, architecture and agent instructions

## Dependencies

Runtime foundations: Next.js 16.4.6, React 19.3.1, Tailwind CSS 4.3.5, Supabase SSR 0.12.7, Supabase JS 2.119.0, Sentry 11.14.0, Zod 4.6.7, and self-hosted Manrope and Sora 5.3.0. Development foundations: TypeScript 7.0.2, ESLint 10.15.0, Prettier 3.10.1, Vitest 5.1.0, Playwright 1.65.1, axe 4.14.0 and Supabase CLI 3.2.0. `package-lock.json` records exact transitive versions.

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
