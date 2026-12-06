# Homeish — Society Management SaaS: Product Requirements Document (PRD)

| Field    | Value                                                                                                                                  |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Product  | Homeish                                                                                                                                |
| Version  | 0.2 (living document)                                                                                                                  |
| Date     | 2026-11-26 (first draft 2026-11-09)                                                                                                    |
| Status   | Living document — each decision in Section 17 carries its own approval date and status; items marked Open or proposed are not approved |
| Audience | Product owner, coding agent (source of truth)                                                                                          |

**Conventions used in this document**

- **[A-nn]** = Assumption (made so work can proceed; change if wrong).
- **[D-nn]** = Decision requiring your approval (see Section 17).
- **MVP** = must ship in first release. **P2** = after MVP. Anything not listed is out of scope.
- Requirement IDs (e.g., `VIS-3`) are stable and should be referenced in tasks/tests.

---

## 1. Problem, Value Proposition, Target Users

### 1.1 Problem

Residential societies/apartments run on a mix of paper registers, WhatsApp groups, spreadsheets and phone calls. This causes:

- Unverified visitors/deliveries entering premises; no audit trail.
- Residents unaware of who is at the gate.
- Manual, error-prone maintenance billing and poor dues collection.
- Staff (maids, drivers, cooks) attendance and entry untracked.
- Service complaints lost in chat threads; no accountability or SLA.
- Housekeeping consumables and AMC (annual maintenance contracts) tracked ad hoc, leading to lapses and expiries.
- Committee has no single view of operations.

### 1.2 Value Proposition

One multi-tenant SaaS app where every society stakeholder (resident, guard, committee, admin, housekeeping supervisor, vendor) does their daily society tasks in one place, with a **modular** design so each society only pays for/uses what it needs, and the product owner (developer/superadmin) can enable or disable modules per society.

### 1.3 Target Users

| User                       | Description                                                            |
| -------------------------- | ---------------------------------------------------------------------- |
| Resident (Owner / Tenant)  | Lives in a unit; approves visitors, pays dues, raises requests         |
| Security Guard             | At gate; logs visitors/deliveries/staff entry                          |
| Society Admin / Manager    | Day-to-day operations, billing, vendors                                |
| Committee Member           | Oversight, approvals, reports                                          |
| Housekeeping Supervisor    | Manages inventory consumption/stock                                    |
| Domestic Staff / Visitor   | Not app users in MVP (identified via entries/passes only) — **[A-01]** |
| Platform Owner (Developer) | You; configures societies, modules, views logs                         |

### 1.4 Market Assumptions

- **[A-02]** Initial market: India (INR, +91 phone numbers, GST-relevant invoices, UPI payments).
- **[A-03]** Society size: 50–1,500 units; single society may have multiple towers/blocks.
- **[A-04]** Smartphone usage is universal among residents; guards use a shared or dedicated Android device/tablet.

---

## 2. Product Principles

1. **Modular**: every feature area is a module that can be enabled/disabled per society; disabled modules are invisible and inaccessible (UI and API).
2. **Multi-tenant by default**: every record belongs to one society; no cross-society data access.
3. **Simple first**: smallest workflow that solves the problem; no configurability that isn't required.
4. **Debuggable**: every failure is logged with context so the platform owner can trace it.
5. **Auditable**: sensitive actions (money, entry, role changes) leave an audit record.

---

## 3. Module Overview and Release Plan

Modules are built and released one at a time, in the order below. **Core Platform** is mandatory and cannot be disabled.

| #   | Module                                                                                                                    | Key               | Disableable | Release |
| --- | ------------------------------------------------------------------------------------------------------------------------- | ----------------- | ----------- | ------- |
| 0   | Core Platform (auth, society, units, users, roles, notifications, audit/error logging, module registry, developer config) | `core`            | No          | MVP-0   |
| 1   | Visitor Management                                                                                                        | `visitor`         | Yes         | MVP-1   |
| 2   | Delivery Management                                                                                                       | `delivery`        | Yes         | MVP-2   |
| 3   | Maintenance, Fines & Payments                                                                                             | `billing`         | Yes         | MVP-3   |
| 4   | Service Requests / Complaints                                                                                             | `service_request` | Yes         | MVP-4   |
| 5   | Staff Management (domestic & society staff)                                                                               | `staff`           | Yes         | P2-1    |
| 6   | Housekeeping Inventory                                                                                                    | `housekeeping`    | Yes         | P2-2    |
| 7   | AMC Management                                                                                                            | `amc`             | Yes         | P2-3    |
| 8   | Notice Board / Announcements                                                                                              | `notice`          | Yes         | P2-4    |
| 9   | Amenity Booking                                                                                                           | `amenity`         | Yes         | P2-5    |

**[D-02] Module order and MVP boundary — Approved 2026-11-09.** MVP = Core + Visitor + Delivery + Billing + Service Request. Staff, Housekeeping, AMC are the first post-MVP wave.

**Expansion roadmap (D-38 — approved 2026-11-14).** The modules below are planned in three waves (P3 must-have, P4 high value, P5 good to have). Each still needs its phase-kickoff decisions (Section 5.10) before it is built, ships switched off, and follows the module completion gate. Build may run in parallel with pilot hardening, but no expansion module is enabled for a live society before the pilot go-live gates are closed.

| #   | Module                                                   | Key             | Disableable | Release |
| --- | -------------------------------------------------------- | --------------- | ----------- | ------- |
| 10  | Society Expenses & Accounts                              | `expense`       | Yes         | P3-1    |
| 11  | Resident & Vehicle Directory                             | `directory`     | Yes         | P3-2    |
| 12  | Move-in / Move-out & Tenancy                             | `tenancy`       | Yes         | P3-3    |
| 13  | Document Repository                                      | `document`      | Yes         | P3-4    |
| 14  | Parking Management                                       | `parking`       | Yes         | P3-5    |
| 15  | Emergency & SOS                                          | `sos`           | Yes         | P3-6    |
| 16  | Polls & Voting (ported from Civic Pulse)                 | `poll`          | Yes         | P4-1    |
| 17  | Meetings & AGM                                           | `meeting`       | Yes         | P4-2    |
| 18  | Vendors & Purchase Approvals                             | `vendor`        | Yes         | P4-3    |
| 19  | Guard Patrol & Incident Log                              | `patrol`        | Yes         | P4-4    |
| 20  | Utility Metering                                         | `metering`      | Yes         | P4-5    |
| 21  | Asset Register                                           | `asset`         | Yes         | P5-1    |
| 22  | Resident Community & Marketplace                         | `community`     | Yes         | P5-2    |
| 23  | Events & RSVPs                                           | `event`         | Yes         | P5-3    |
| 24  | Home-Services Directory                                  | `home_services` | Yes         | P5-4    |
| 25  | Major Repairs & Redevelopment (P50; D-82 on beta/testdb) | `major_works`   | Yes         | P50     |

Platform enhancements in the same waves (not separate modules): committee analytics dashboard (P4-6), service-request SLA escalation (P5-5, inside `service_request`), and multi-language (P5-6, Core). The multi-society overview and outside operator accounts (P5-7) are deferred to the future (D-65); see [deferred-features.md](roadmap/deferred-features.md).

**Module dependencies**

- `delivery` is independent of `visitor`; it shares only Core notification and unit data. **[A-05]** (Avoids coupling so modules toggle independently.)
- `staff`, `housekeeping`, `amc` are independent of each other. `amc` may link to `service_request` optionally if both enabled (P2).
- Enabling/disabling a module never deletes its data (see MOD-4).
- Expansion modules use optional links only: `parking` and `tenancy` read `directory` vehicles/contacts when it is enabled; `vendor` and `metering` post to `expense`/`billing` only when those are enabled; `meeting` can attach `poll` resolutions; `asset` can link to `amc` contracts; `major_works` (P50) links to `expense`, `vendor`, `meeting` and `poll` records only when those are enabled. A module never requires another optional module to be enabled. **[A-36]**

---

<a id="prd-core"></a>

### 4.0 Public website, society hosts and beta (D-34)

**Approved 2026-11-09:** `homeish.vercel.app` is the public marketing website, not a login screen. `demo.homeish.vercel.app` is a public interactive synthetic demo, periodically reset. Future societies use their own configured subdomains of the same application, not separate branches. **Owner clarification:** Maplewood is a real society: its address is prepared but disabled (placeholder page only). Do not onboard it now; the owner will do that with the create-society script (`scripts/create-society.mjs`, see OPERATIONS "Society onboarding") once MVP is ready.

`beta.homeish.vercel.app` belongs to a separate Vercel project deploying the `beta` branch for testing and later new features. Verified changes are normally merged into `main` for the shared website/society deployment. For the current redesign, keep `main` on the existing app until the owner confirms the new design and its new phases are complete and separately approves promotion. Beta must never use real society data or the production database. **Database projects (2026-11-09, ARCHITECTURE AD-14):** `homeish-testdb` for development/testing/beta, `homeish-demo` for the synthetic demo, and `homeish-live` for all onboarded societies; the database-backed demo will move to its own Vercel project `demo-homeish` so the main deployment never holds demo credentials (**confirmed 2026-11-25 by D-97:** `demo-homeish` builds `main` against `homeish-demo`, and the beta demo is a second address on `beta-homeish` using testdb). This preserves D-24: live societies share a database with enforced society isolation; it does not copy Civic Pulse's per-society database model.

Current delivery is the marketing page, host allow-list, beta entry and a browser-only synthetic demo illustration (manual and 15-minute resets). Authentication, actual modules, isolated backend provisioning and database-backed demo resets remain prerequisites for a full working demo or any real society activation. **Planned 2026-11-25 (D-97, §4.0.2):** the working demo replaces the illustration and is served by the separate `demo-homeish` project (public demo, `main`, `homeish-demo`) and by a second address on the `beta-homeish` project (beta demo, testdb). Maplewood's reserved host shows a disabled "not open yet" page; all other society hosts fail closed as unconfigured. No society directory is published.

**Hosting approval, 2026-11-09:** Vercel reported the originally requested product address is assigned to another project, so the owner chose the name Homeish (D-01). `homeish.vercel.app` is attached to `homeish` and `beta-homeish.vercel.app` to `beta-homeish`, under team `arp-dev`. After a temporary pause, the owner approved resuming both scaffold projects and automatic deployment: merge a feature branch into `beta` to deploy `beta-homeish`, verify it, then merge `beta` into `main` to deploy `homeish`. The owner also approved committing/pushing and performing this initial release sequence. `vercel.json` enables only the two release branches; the project build gate isolates them. Preview branch tracking stays disabled and Production domain assignment is automatic. This does not activate authentication, backends, modules or real societies. The nested demo/beta example URLs above are not confirmed live addresses; current hosted beta testing uses `beta-homeish.vercel.app`.

**Addresses checked 2026-11-25:** Vercel no longer lets new projects add nested free addresses. It refused `demo.homeish.vercel.app` and `beta.demo-homeish.vercel.app` ("does not have access to `*.….vercel.app` domains"), even on the owning project. Until a custom domain is bought, every Homeish address is therefore a flat `-homeish.vercel.app` name:

- `homeish.vercel.app`: website and live app;
- `beta-homeish.vercel.app`: beta;
- `demo-homeish.vercel.app`: public demo;
- `demo-beta-homeish.vercel.app`: beta demo;
- `<slug>-homeish.vercel.app`: each society, for example `maplewood-homeish.vercel.app`.

`demo-homeish.vercel.app` (project `demo-homeish`, still pending P61.10) and `demo-beta-homeish.vercel.app` (on `beta-homeish`) were claimed on 2026-11-25. The beta demo now serves the Production environment with health 200; the public demo is not connected yet. The owner approved claiming `maplewood-homeish.vercel.app` on `homeish` on 2026-11-25; it is attached but returns 404 until P61 adds flat-host routing. Then it remains a disabled placeholder with no society record, sign-in or data until onboarding is separately approved. Free names are first come, first served, so each future society's name is claimed in Vercel when that society is onboarded. A custom domain later allows nested names again; the code keeps the address list in one place so that switch is a configuration change.

<a id="prd-homepage"></a>

#### 4.0.1 Public homepage refresh (H1/H2)

**Owner request recorded 2026-11-14:** take high-level inspiration from [Multi-School ERP's public homepage](https://multischoolerp.com/), adapted to society management. This is a follow-up to the existing public website (D-34), not a new app module. **Approved 2026-11-14:** society committees/admins are the primary audience, with resident benefits; **Try demo** is the only marketing CTA; planned modules belong in a separate clearly labelled roadmap; proof assets are synthetic product screenshots only. Any future enquiry destination remains deferred outside this refresh.

**Implementation authorised 2026-11-15 (D-49):** complete both H1 and H2 locally. The owner confirmed that the separate demo is not set up and must wait until the product is ready. Show **Try demo** as a natively disabled button with **Demo coming soon**, with no demo URL or inline substitute. Enable and connect it only in a separately authorised task after demo hosting, synthetic-data isolation and reset behavior are verified. Preserve the existing demo-host implementation and all host boundaries; this refresh neither provisions nor publishes a demo. **Owner review 2026-11-15:** the delivered copy and all three synthetic screenshots were explicitly approved. **Superseded by P61 on 2026-12-03 and deployed on beta 2026-12-04:** the homepage has one connected **Try demo** entry and the demo picker owns society/six-role selection. Hosted Admin and Resident smoke pass; full owner UAT and public-demo/main release remain separate.

**Verified reference observations (2026-11-14):** the public HTML/page text presents an audience-led hero with purchase and demo actions, a trust-summary strip, deliverable cards, role-specific demo links, screenshot-led feature explanations, a module catalogue and UI gallery, testimonials, purchase details, FAQs, getting-started steps, repeated closing actions and policy links. This records the page's content structure only: its demos, customer statements, security claims and product completeness were not independently tested.

**Homeish section hierarchy (within the approved decisions):**

1. **Header and hero:** retain the Homeish name, selected logo and "A little more like home." tagline; lead with society committees/admins choosing the product and explain resident benefits in plain language. The only marketing CTA is **Try demo**, disabled with **Demo coming soon** until the separately verified demo is ready (D-49). Preserve existing-society address/sign-in entry as separate utility navigation, not another marketing CTA. No request-walkthrough/contact CTA or enquiry form is included.
2. **Trust summary:** short, evidenced explanations of society isolation, role-based access and privacy, with honest rollout limits. Proof assets are synthetic Homeish product screenshots only: no testimonials, customer/society logos or references, fabricated adoption/statistics, certifications or unsupported uptime/security guarantees.
3. **People and everyday workflows:** explain the work of residents, guards, admins/managers and committee members. Use original synthetic Homeish product screenshots with brief outcome-led explanations, not school terminology or borrowed artwork. H2 captures the existing payment-details, common-area service-request and resident amenity-booking fixtures, without real names, contact details or records.
4. **Module overview and separate roadmap:** distinguish **Released for testing** (visitor, delivery, billing, service requests, notices, staff, housekeeping, AMC and amenities), **In development** (locally verified expenses and directory, not yet released to beta) and the separate **Planned modules** roadmap (P18-P33). Live society activation and owner UAT remain pending. Do not imply any roadmap module is usable now or enabled for every society.
5. **Preview and setup:** explicitly label screenshots as still images, not a connected demo. Explain that demo hosting/connection and live society onboarding are not open, then outline future society setup and role-based use. Preserve D-34 host boundaries and disabled/unconfigured society behavior. Once a demo is separately authorised, verify its actual destination, supported interactions, synthetic-data notices and resets before enabling the CTA.
6. **Practical FAQs:** cover society onboarding, module enablement, privacy, the installable web app and connectivity limits, and UPI submission followed by admin confirmation. Subscription/offer wording must follow D-08/D-33; do not import the reference's source-code sale, one-time price, native-app downloads or delivery promises.
7. **Closing action and footer:** repeat the connected **Try demo** action; preserve existing-society entry as utility navigation and include the existing privacy policy. Role selection stays on the demo host. Do not invent a terms route, contact/request-walkthrough action or enquiry form.

**Availability and evidence rule:** distinguish released beta functionality awaiting owner UAT/live activation, in-development previews and planned modules from production-enabled functionality. A roadmap entry, passing local tests or code merged to `main` is not proof of live availability. Check release evidence, module completion gates and production approval when finalising copy; never advertise an unfinished directory or another incomplete module as available.

**Brand, accessibility and privacy guardrails:** use Homeish's shared cool paper/ink/blue palette, Nunito/Quicksand typography, logo, tokens and plain-language voice (DESIGN Sections 1, 14 and 18). Create original copy, imagery and composition: no copied text, assets, branding or pixel layout. Preserve WCAG 2.2 AA, semantic headings/skip link, keyboard access and visible focus, meaningful alt text, 48px targets, 320px reflow/200% zoom, reduced motion and lightweight mobile delivery. Use synthetic data only in public previews; never publish resident names/contact details, emergency contacts, vehicles or a society directory. No new lead-data collection, third-party trackers or embedded services without separate approval and a documented purpose. **Owner approval 2026-11-23:** Vercel Web Analytics is the approved exception for the public Homeish and privacy pages on Beta only, with authenticated routes, custom events and query parameters excluded; Main enablement remains separate.

**Homepage refresh 2 — P57 (D-95, approved 2026-11-24; P57.1–P57.5 on beta/testdb from 2026-11-24):** The 2026-11-15 homepage snapshot listed nine modules as released, two as in development and sixteen as planned, although P11–P33 are now released. After a second comparison with AcadLynk and Multi School ERP, the owner chose a full refresh **after the redesign (P54–P56)**. P57.1–P57.5 replace items 1, 3, 4, 5 and 7 above as follows; P57.6 role demo buttons remain separately blocked.

- `WEB-1` **Facts under the headline:** a short list of five true statements, for example the number of modules, the five society roles, modules switched on per society, works on any phone, and UPI payments going straight to the society. Each is checked against the release records when P57 is built.
- `WEB-2` **Modules by topic:** released modules are shown under the same topic groups as the app menu (CORE-34), taken from the module registry so the website and the app use the same words. Availability labels still follow the availability rule above. Under [D-102](#d-102) the homepage shows no planned or "What Comes Next" list; future work is discussed offline.
- `WEB-3` **One app, every role:** one section, "One App. The Right View for Every Person.", holds every role's screens. Under [D-102](#d-102) it is a gallery with five person tabs (Residents, Admins, Guards, Committee, Housekeeping); each tab shows that person's one-line description and their screens (four for residents and admins, one each for the others). It auto-advances only while visible, and any screenshot can be enlarged.
- `WEB-4` **How setup works:** the developer sets up the society, imports flats and residents in bulk (CORE-43) and switches on the agreed modules; the admin then follows the Getting started card (CORE-39). No self-service sign-up.
- `WEB-5` **Is Homeish right for you?** An honest list of limits: a web app with no native app, an internet connection is needed, Homeish never holds society money, it is not accounting or legal advice, and modules not switched on are not included.
- `WEB-6` **Three ways to get in touch:** the **Try demo** button (still disabled until the demo exists, D-49), a **Talk to us** email link, and an enquiry form. The email address is set by the developer in the developer portal, never in code; if none is set, the link is hidden and no notice replaces it, because the hero's **Send an Enquiry** button already leads to the form (owner, 2026-12-06).
- `WEB-7` **Enquiry form:** fields are name (required), society name, city, number of flats, email, phone and message; at least one of email or phone is required. Each enquiry is saved in Homeish, visible and deletable only in the developer portal, and also emailed to the configured address when one is set. Enquiries are kept until the developer deletes them, and every deletion is audited. Spam protection uses a hidden trap field and a per-network-address limit configurable by the developer from 1–100 valid submissions per hour (default 5), with no outside captcha service. A short note under the form says why the details are collected, and the privacy policy is updated before the form goes live.
- `WEB-8` **Connected demo entry:** **Try demo** opens the separately verified demo host, where the visitor chooses a society and one of all six roles. The public website does not repeat role shortcuts.
- **Not included:** no price wording (prices are deferred to a future Pro decision; D-33 is unchanged), no customer counts, testimonials, uptime or security guarantees, app downloads or AI claims, and no copied text, images or layout from the reference sites.

**Homepage additions — P58 (D-96, approved 2026-11-25; implemented locally):** three more sections, all within the guardrails above.

- `WEB-9` **Problems Homeish solves:** a short list of everyday society problems (for example paper visitor registers, chasing dues on WhatsApp, lost complaints), each shown crossed out with the Homeish answer beside it. A visible "Before" text label goes with the crossed-out text, because screen readers do not announce strikethrough. Only problems that a released module really solves are listed. Under [D-102](#d-102) all problems stay listed, and each card has its own before/after divider the visitor drags or moves with the arrow keys (no Previous/Next or counter); both texts stay readable to screen readers.
- `WEB-10` **One day in your society:** a short morning-to-evening story (for example guest at the gate, parcel, bill reminder, request fixed, notice read). Under [D-102](#d-102) each step shows its module icon instead of a close-up screenshot.
- `WEB-11` **One more FAQ answer:** "Can our society change how a module works?" The answer stays general: the society's admin changes some settings in Settings, other settings and switching modules on or off are agreed with Homeish and changed by the developer (MOD-7, MOD-8), and which settings are admin-editable can differ between societies.

**Public footer — P62.18 (D-98, on beta/testdb from 2026-12-03; owner UAT pending):**

- `WEB-12` **One footer on every public page:** the homepage, privacy policy, society landing page, the "not open yet" society page and the demo and beta entry pages share one footer. It shows no logo or tagline (the homepage header carries the tagline under its logo, owner 2026-12-06). One centred row of links: **Privacy policy**, **Contact** (opens the homepage enquiry form), **Sign in** and **Demo**. **Sign in** appears only where sign-in exists (the website and an active society address), never on the "not open yet" page or the demo and beta entry pages. **Demo** appears only once the working demo is switched on (D-49, P61). Below a divider sits the credit line "Homeish by Abhishek Patel". Pages away from the main website link to the website's privacy policy and enquiry form. The old "Not open for live society use." line is removed (owner, 2026-12-03). No new page, contact address, tracking or claim is added.

<a id="prd-demo"></a>

**Approved for planning 2026-11-25; coding waits until every planned module is built, and needs the owner's go-ahead.** This replaces the browser-only illustration with the real app running on made-up data. The same data set is used for the owner's user acceptance testing (UAT).

- `DEMO-1` **Where it runs, and in what order:**
  - The seed and reset are built and tested on a throwaway local PostgreSQL database first.
  - They are then run on `homeish-testdb`, which starts empty, for UAT on beta. The `beta-homeish` Vercel project serves the beta demo at `demo-beta-homeish.vercel.app` using the demo societies in testdb, so no new keys are needed.
  - After UAT passes, `homeish-demo` is resumed and the same scripts run there. The separate `demo-homeish` Vercel project builds `main` and serves the public demo at `demo-homeish.vercel.app` from `homeish-demo` (ARCHITECTURE AD-15).
  - **Two demos, one data set:** the public demo shows what live societies have (`main`); the beta demo shows new features to existing societies before release (`beta`). Merging to `beta` updates beta and the beta demo; merging to `main` updates the website, live societies and the public demo. Both demos are seeded by the same scripts from their own branch, so the data matches whenever the two branches match.
  - The public demo therefore opens only when `main` carries the new design, after the owner approves that promotion.
  - `homeish-live` is never touched; every script and the reset refuse any database other than local, testdb or demo.
- `DEMO-2` **Only demo data is ever touched:**
  - Demo societies carry a permanent demo label that only the seed can set; no screen or other function can add or remove it.
  - Every demo account uses a reserved address ending in `@demo.homeish.invalid`, which can never receive email.
  - The seed and reset read, change and delete only labelled societies, their records and files, and reserved-address accounts. Anything else in testdb (for example future UAT or test data) is never touched.
  - If a demo society contains any account without a reserved address, the reset stops before deleting anything and reports the problem to the developer.
- `DEMO-3` **Made-up content covering every UAT case:**
  - **Green Meadows Residency:** 50 flats, every released module switched on, English first.
  - **Gulmohar Apartments:** 30 flats, only the MVP modules (Visitors, Deliveries, Billing, Service requests) plus Language Support, which Hindi needs (D-67). Hindi first, so switched-off features can be shown.
  - **People:** every role (admin, committee member, resident owner, tenant, family member, guard, housekeeping supervisor). One society uses individual gate sign-in and the other uses the shared gate account (CORE-16).
  - **Records:** every status of every module, several months of history with dates counted back from the reset day, and English and Hindi text in notices, requests, comments and similar records.
  - **Privacy cases:** hidden phone numbers, people who opted out of the directory, private files, and approvals waiting.
  - All names, phone numbers, vehicles and flats are invented. Each UAT script step names the society and role to use.
- `DEMO-4` **"Try as" sign-in:**
  - One tap signs in to a ready-made demo account, with no email code.
  - The roles offered are admin, committee member, resident (owner), tenant, guard and housekeeping supervisor, in either society.
  - The public homepage opens the demo through **Try demo** (WEB-8). The demo address owns society selection and the role picker listing all six roles.
  - "Try as" works only on the two demo addresses and only for reserved demo accounts. It never works on the live society hosts, the main website or for any other account.
  - The developer portal is never reachable through "Try as".
  - A "Try as" sign-in lasts until the next reset, which signs everyone out.
  - **Accepted risk (owner, 2026-11-25):** visitors share the same accounts, so anyone can see and change what others did until the next reset. This is acceptable because all the data is made up.
- `DEMO-5` **Shared-sandbox behaviour:**
  - Every demo screen shows a short notice: made-up data, shared with other visitors, and when the next reset is due.
  - Photo and file uploads are allowed everywhere, and every uploaded file is deleted at each reset. **Accepted risk (owner, 2026-11-25):** an offensive upload stays visible to other visitors until the developer uses **Reset now** or the next scheduled reset runs.
  - No email or phone push message is ever sent from demo data; notifications stay in-app. UPI details are invented, and no real payment can be made.
  - **Owner choice (2026-12-03):** in demo societies, changing an account's email and deleting or leaving an account are blocked, and invites accept only `@demo.homeish.invalid` addresses. Exports and module switching stay allowed so UAT can test them.
- `DEMO-6` **Scheduled reset:**
  - A reset deletes all demo data and rebuilds it fresh.
  - Both demos default to every Monday at about 5:00 AM IST. The free scheduler runs once a day and may start up to an hour late, so a reset happens between about 5:00 and 6:00 AM.
  - In the developer portal of each demo (public demo on `demo-homeish`, beta demo in beta's portal), the developer can switch the schedule on or off, choose the weekdays, press **Reset now** (after a confirmation that states the consequence) and see the last run's time and result. Each demo keeps its own settings in its own database.
  - Every setting change and every reset is recorded in the platform audit log, which is not removed by the reset. A failed reset leaves the previous demo data in place, is logged as critical and emails the developer (owner, 2026-12-03).
  - **Owner choice (2026-11-25):** the reset may permanently delete records that the app normally keeps forever (money history, audit entries and similar), but only for demo-labelled societies and only inside the reset (DATABASE DBD-6).
- `DEMO-7` **The old browser-only illustration** is removed once the working demo is checked and open. Until then it stays as it is. At that point the **Try demo** button is switched on and points to the demo address, which meets the D-49 condition.
- `DEMO-8` **UAT:**
  - [UAT_SCRIPT.md](./UAT_SCRIPT.md) is extended from the MVP modules to every released module and role, using the demo societies and "Try as" sign-in.
  - The assistant runs a browser pass of the whole script on beta/testdb and reports Pass, Fail or Not run with screenshots.
  - The owner then does the acceptance run and sign-off. A pass on beta is not a live-society approval.
- `DEMO-9` **Beta mirrors the live website:** the beta address shows the same public marketing page as `homeish.vercel.app`, from the `beta` branch, so new website changes can be checked before release. It replaces the small beta entry page. Differences from the live website:
  - a visible **Beta** label in the header;
  - search engines are told not to index it;
  - **Try demo** opens the beta demo (`demo-beta-homeish.vercel.app`) instead of the public demo;
  - existing-society sign-in links to beta sign-in.

  Analytics stay as already approved for beta (§4.0.1).

- `DEMO-10` **Environments panel:** the developer portal on every deployment (live, public demo, beta) shows a read-only Environments card listing live, public demo, beta and beta demo. For each it shows the address as a link, the branch and database name, and whether the address is up (from its public health check, refreshed when the page opens). It holds no keys and cannot change or reset another environment; each environment is still managed in its own portal.

### 4.1 Features and Functional Requirements

**Authentication & Accounts**

- `CORE-1` Users sign in with **email + one-time code (OTP) sent by email** in MVP. **[D-03 — Approved 2026-11-09]** The login system must be built so these can be added later **without changing user data**: mobile + OTP, email + password, mobile + password, and social login (e.g., Google). The email address is the user's unique identity; a mobile number is an optional profile field. **[A-34, A-35]**
- `CORE-2` Session persists on device until logout or expiry (**[A-06]** 30 days; guards: 12-hour shift sessions configurable later, not MVP).
- `CORE-3` A user can belong to multiple societies (e.g., owner in two) and switch between them. **[A-07]**
- `CORE-4` Developer/Superadmin sign in via separate login (email + password + TOTP MFA) at a separate URL. **[D-04 — Approved 2026-11-09]**

**Society & Structure**

- `CORE-5` Developer creates a society with: name, address, city, contact, currency (default INR), logo. All societies use India Standard Time (`Asia/Kolkata`). Support for other timezones is deferred to a future Pro feature.
- `CORE-6` Society structure: Society → Blocks/Towers (optional) → Units (flat/house number, floor, type, area sq ft optional).
- `CORE-7` Admin can add/edit/deactivate blocks and units; bulk import units via CSV (MVP).

**Residents & Membership**

- `CORE-8` Unit has occupants with relationship type: Owner, Tenant, Family Member. One **primary contact** per unit.
- `CORE-9` Admin can invite a resident by email address to a unit; or resident self-registers using the **society code** shared by the admin (a rotatable code that can be switched off; it lets them pick their unit without exposing the list of societies) → admin approves. **[D-05 — Approved 2026-11-09; API APD-1]**
- `CORE-10` Admin can deactivate/move out a resident; their access is revoked immediately; historical records retained.
- `CORE-11` Bulk resident import via CSV (MVP).

**Roles & Permissions** — see Section 8.

**Notifications**

- `CORE-12` Channels in MVP: in-app notification inbox, phone push notification, and email (login codes, receipts, developer alerts). SMS/WhatsApp is post-MVP. **[D-06 — Approved 2026-11-09]** If a resident does not respond to a push alert, the guard sees "No response" and can call the resident (VIS-4).
- `CORE-13` In-app notification inbox per user with read/unread.
- `CORE-14` Users can't disable critical notifications (visitor at gate, payment due); no granular preference center in MVP.

**Society Settings (RWA Settings page, admin-editable)**

- `CORE-16` **Gate login mode** (admin chooses): (1) **Individual guard accounts** — each guard has their own email and signs in with it (default); or (2) **Shared gate account** — one shared email for all guards, where each guard identifies themselves when they start a shift or log an entry, so each entry still records who handled it. The admin also chooses _how_ guards identify themselves: **pick their name** from the guard list, or enter a **personal PIN** (stored only as a hash, attempts rate-limited). **[D-30 — Approved 2026-11-09; A-31]**
- `CORE-17` Other society profile values (name, address, contact, logo, and the society's custom label for "Unit") are editable by admin as listed in CORE-5. Timezone is fixed to IST. The custom label is 1–24 letters or spaces and defaults to "Unit". Module settings follow MOD-3 unless a module section says admin-editable (e.g., billing UPI details, BIL-15). Every change is audit-logged. **[DD-05 — amended 2026-11-21]**
- `CORE-18` Users may choose the Homeish font style (Nunito for body text and Quicksand for headings) or their device's default font. The preference is saved to their account and follows them across devices. **[DD-02 — amended 2026-11-20]**

**Module Registry & Developer Config** (developer-only)

- `MOD-1` Developer config pages list all modules per society with an on/off toggle.
- `MOD-2` Disabled module: nav items hidden, API endpoints return a "module disabled" response, background jobs for it skip that society, notifications for it stop.
- `MOD-3` Each module may have module-level settings (defined in each module section), editable by developer; selected settings may be exposed to society admins (flag per setting). **[A-08]** MVP: all module settings developer-only unless stated.
- `MOD-4` Disabling a module retains all its data; re-enabling restores access to it.
- `MOD-5` Every toggle/config change is audit-logged (who, when, old → new).
- `MOD-6` Society-level feature flags are stored as data, not code branches per society.
- `MOD-7` (D-92) **Who decides what.** Anything the developer agrees offline with a society (onboarding, which modules are switched on, developer-only module settings under MOD-3) is changed only in the developer portal. Anything a society decides for itself is changed only in that society's admin Settings pages. Admin and committee screens may show which modules are on or off (CORE-22, CORE-38), but never offer a developer control, and every developer change is refused on the server for anyone who is not the developer. The developer portal may reuse the app's look and components, but not admin functionality.
- `MOD-8` (D-93, P54.14) **Per-society choice of admin-editable settings.** For each society, the developer chooses in the developer portal which MOD-3 module settings that society's admins may edit. Every society starts with today's choices (for example visitor rules, photo retention, amenity calendar name and consent method are admin-editable; settings such as request auto-close days stay developer-only). The choice is stored as data (MOD-6), audit-logged (MOD-5) and enforced on the server: a setting not opened to admins is refused for them even if a screen shows it. An opened setting then appears only on that society's admin Settings pages (MOD-7).
- `MOD-9` (D-96, P60.2) **Hide a module from residents.** For each society and each switched-on module that is approved for this switch, the developer can choose in the developer portal whether residents see it. When hidden, the module disappears from resident menus, tabs, search, Home tiles, Coming up and the calendar, and resident server actions and reads for it are refused; admins, committee, guards and housekeeping keep their access. It is off by default (residents see every switched-on module), stored as data (MOD-6) and audit-logged (MOD-5). Which modules may be hidden is a kickoff question; modules where residents must act (visitors, deliveries, billing, requests) are expected to be excluded.

**Platform Subscription (SaaS)**

- `SAAS-1` Each society has a status: Trial, Active, Suspended, Archived. Suspended societies get read-only access. **[D-07 — Approved 2026-11-09]**
- `SAAS-2` Developer manually sets plan/status in MVP. **No** in-app subscription billing/payment from societies in MVP; invoices are handled outside Homeish. The first ten live societies receive Homeish without a subscription charge; hosting costs are separate. The subscription price and offer terms after the first ten will be decided before society eleven is invited. **[D-08, D-33 — Approved 2026-11-09]**
- `SAAS-3` Tenant isolation enforced at data layer for every query.

**Logging, Error Tracking & Observability** (developer-facing)

- `LOG-1` **Error log**: every unhandled/handled server error and client error is captured with: timestamp, society ID, user ID, role, module, route/action, request ID, error message, stack trace, app version, device/browser info, severity.
- `LOG-2` Every user-facing error displays a short **reference ID** that maps to the log entry so the user can report it and the developer can find it.
- `LOG-3` **Developer Log Viewer** page: filter by society, module, severity, date range, user, reference ID; view detail; mark as Resolved/Ignored; search text.
- `LOG-4` **Audit log** (separate from error log): who did what, when, on what entity, before/after values for sensitive actions (role changes, module toggles, payments, fines, resident approvals, visitor override, bill generation, data exports).
- `LOG-5` Logs never store secrets, OTPs, full payment credentials, or full personal data beyond what's required (mask phone, no document images in logs).
- `LOG-6` Log retention: **[A-09]** error logs 90 days, audit logs 2 years (configurable by developer).
- `LOG-7` Critical-severity errors trigger an alert to developer by email. **[D-09 — Approved 2026-11-09]** Use Sentry plus an app-level log table for tenant-specific audit; do not build an alerting engine.
- `LOG-8` Request ID propagated across client → server → third-party calls for tracing.
- `LOG-9` (D-96, P59.1–P59.3) **Change history for a society.** Admins always see a read-only change history for their own society; it cannot be switched off. Committee members see it only when the developer switches committee viewing on for that society in the developer portal (off by default; the switch is audit-logged). At P59 kickoff the owner expanded the history beyond the original four categories to all current society audit actions, grouped by module. Non-settings events return no operational details; settings events return only redacted before/after values. Identity-document numbers, private notes, phone numbers, email addresses, messages and other sensitive keys are hidden. Tenant roles cannot select raw audit-log rows directly; their access is only through the filtered, redacted function. The developer retains raw access. The separate developer audit viewer (D-06) asks for one society before showing entries.
- `LOG-10` (D-96, P60.4) **Developer usage overview.** The developer portal shows one row per society with usage counts only: for example people joined, people active in the last 7 and 30 days, visitors, requests, bills and notices in the last 30 days, and modules switched on. No names, phone numbers or flat numbers. Each copy of Homeish (live, demo) shows only its own societies in its own portal; figures are never combined across copies. Admins do not see this page; the admin-facing "my societies" overview stays deferred (D-65).

**Data Export**

- `CORE-15` Admin can export lists (residents, payments, visitors) to CSV, subject to role permission; exports are audit-logged.

### 4.2 User Stories (Core)

- As a **developer**, I create a society, define blocks/units, and enable only `visitor` and `billing` for it.
- As a **developer**, I search an error by reference ID a resident gave me and see the stack trace and context.
- As an **admin**, I import 300 units and invite residents by email.
- As a **resident**, I sign in with OTP and see only modules my society has enabled.
- As a **resident**, I switch between two societies I belong to.

---

## 5. Module Requirements

<a id="prd-visitor"></a>

**Purpose**: Control and record who enters the society and obtain resident consent.

**Journeys**

1. _Walk-in visitor_: Guard logs visitor (name, phone, purpose, unit, optional photo, vehicle no.) → resident gets push notification → approves/denies → guard allows/denies → guard marks check-out.
2. _Pre-approved visitor_: Resident creates an invite (name, date/time window, optional vehicle) → system generates a 6-digit code/QR → guard validates at gate → auto-checked-in, resident notified.
3. _Frequent visitors_ (guest, relative): Resident saves as "frequent" for faster pre-approval. **[A-10]** Originally P2; delivered in MVP+ (2026-11-14): residents save, pre-approve from and remove frequent visitors on the visitors page.

**Functional Requirements**

- `VIS-1` Guard can create a visitor entry: name, mobile, purpose (list: Guest, Cab, Service, Official, Other), unit, vehicle number (optional), number of people, photo (optional).
- `VIS-2` System notifies all active occupants flagged "approver" for that unit. First response wins. **[A-11]**
- `VIS-3` Resident can Approve or Deny; Deny requires no reason.
- `VIS-4` If no response within X minutes (default 3, developer-configurable), the guard sees "No response" and can call the resident (phone dial link). If the society setting allows it, the guard may then mark "Allowed by guard — no response" with a required reason and audit entry. **[D-10 — Approved 2026-11-09]**
- `VIS-5` Resident can pre-approve a visitor with a valid window (from/to). System generates a one-time 6-digit code and a QR encoding that same code. A guard may scan the QR or enter the code manually. **[D-11 — Approved 2026-11-09]**
- `VIS-6` Guard can enter a code to validate and check in a pre-approved visitor; invalid/expired code shows clear error.
- `VIS-7` Guard marks visitor check-out; entry status lifecycle: `Pending → Approved/Denied/Expired → Checked-in → Checked-out`.
- `VIS-8` Resident sees visitor history (own unit). Guard sees today's log for the society. Admin sees all with filters (date, unit, status).
- `VIS-9` Overstay highlight: visitors checked in longer than N hours (default 12) shown as "Still inside" on the admin dashboard.
- `VIS-10` Blacklist: Admin can add a phone number to society blacklist; guard sees a warning when matched (MVP: warn only). **[A-12]**
- `VIS-11` (P62.7, on beta/testdb under D-98, owner UAT pending) **Share a guest pass.** After creating a pre-approval (VIS-5), and from each active approval card, the resident can press **Share** to open the phone's own share sheet with a short message: visitor name, society name, valid window in IST, the 6-digit code and, where the device can share images, the QR image. Where the browser has no share sheet, **Copy** puts the same message on the clipboard, and **WhatsApp** and **Email** links open the person's own app with the message filled in. Each time a share starts, an audit record notes the pass, the channel, who shared it, when, and the visitor's name (owner-approved 2026-11-27; the name then stays in the audit history for its 2-year retention, about a year longer than the pass itself). It sends nothing from Homeish's servers: no WhatsApp or SMS provider (D-41), no public pass link, and the code stays single-use.

**Module settings**: approval timeout, overstay hours, photo required (yes/no), guard-override allowed (yes/no).

**User Stories**

- As a guard, I log a visitor in under 30 seconds.
- As a resident, I approve a visitor from the notification without opening the full app.
- As a resident, I pre-approve my guest and share a code.
- As an admin, I view who entered on a specific date.

**Acceptance (sample)**

- Given a visitor entry for Unit A-101, when the resident approves, the guard device shows "Approved" within 5 seconds (p95) of approval.
- Given an expired pre-approval code, when the guard enters it, the system rejects it and logs the attempt.

---

<a id="prd-delivery"></a>

**Purpose**: Track parcels/food deliveries and reduce gate friction.

**Functional Requirements**

- `DEL-1` Guard logs a delivery: company/platform (list + other), delivery person name (optional), unit, type (Food, Parcel, Grocery, Other), optional photo.
- `DEL-2` Resident notified; options: **Allow at gate/Send inside**, **Leave at gate/security desk**, **Deny/Return**.
- `DEL-3` Resident can set a standing preference per unit: "Always allow", "Always leave at gate", "Ask me" (default). **[A-13]**
- `DEL-4` Resident can pre-announce an expected delivery (platform, window) so the guard sees it as expected. **[A-14]** Originally P2; delivered in MVP+ (2026-11-14): window up to 24 hours, residents can cancel, guards see a read-only "Expected deliveries" list.
- `DEL-5` For parcels left at the security desk: status `Received → Collected` and resident marks/guard marks collection, with timestamp. Uncollected parcels older than N days are listed for the guard/admin (default 3).
- `DEL-6` Delivery history per unit; society-wide log for guard/admin.
- `DEL-7` Delivery statuses: `Pending response → Allowed / Left at gate / Denied → Collected / Closed`.

**Module settings**: response timeout, uncollected-parcel threshold days, enable "leave at gate" option.

**User Stories**

- As a resident, I tell the guard to keep my parcel at the gate while I'm away.
- As a guard, I see which parcels are still uncollected.

---

<a id="prd-billing"></a>

**Purpose**: Generate dues, collect payments, track overdue, and give residents/committee transparency.

**Concepts**

- **Charge Type**: e.g., Monthly Maintenance, Sinking Fund, Parking, Water, One-time charge.
- **Bill/Invoice**: a due for a unit for a period, containing one or more charge lines.
- **Fine**: a penalty added to a unit's ledger (manual by admin, or auto late fee).
- **Payment**: paid directly to the society's UPI account and submitted by the resident for admin confirmation, or recorded by the admin (cash/cheque/bank transfer/UPI).
- **Unit Ledger**: running statement of debits (bills/fines) and credits (payments).

**Functional Requirements**

- `BIL-1` Admin defines charge types with a calculation method: **Fixed per unit**, **Per sq ft**, **Custom per unit** (manual amount), or **Percentage of Maintenance**. The percentage is greater than 0% and at most 100%, with up to two decimals. The admin selects an active, non-percentage base charge in the same society. Use the already-published base for the same unit and month or a base line to be generated in the same run. If it is not applicable, omit the percentage line; if it is required but missing, stop and explain. Apply society rounding and show, but do not bill, percentage lines that round to zero. Published bills stay unchanged. **[D-12 — P37 update approved 2026-11-20]**
- `BIL-2` Admin generates bills for a period (monthly default) for all/selected units; preview before confirming; generation is idempotent (no duplicates for same unit + period + charge type).
- `BIL-3` Late fee: society-level rule — fixed amount or percentage, applies after due date + grace days; computed by a scheduled job. Late fees do not compound. **[D-13 — Approved 2026-11-09]** Percentage rules support up to two decimal places, greater than 0% and no more than 100%; fixed amounts are stored as whole paise. Fees remain off by default. **[D-35 — Approved 2026-11-10]**
- `BIL-4` Admin can add a manual fine to a unit (amount, reason, date) and waive/cancel a bill or fine with mandatory reason (audit-logged). Committee approval is optional by society setting and off by default. **[D-26 — Approved 2026-11-09]**
- `BIL-5` Resident sees: current dues, past bills, payment history, ledger, and downloads receipts/invoices as PDF.
- `BIL-6` **UPI payment with admin confirmation** (MVP). **[D-14, D-32 — Approved 2026-11-09: no payment gateway in MVP]** Resident taps Pay Now; the app shows the society's UPI ID, payee name, QR code and exact amount, with a "Pay with UPI app" button on phones (**[A-32]** UPI app deep links vary by phone; the QR and copy-UPI-ID options are always shown). After paying, the resident submits the **UPI reference number (UTR)** and an optional screenshot (JPG/PNG, up to 5 MB). The payment shows as **Awaiting confirmation**. The admin checks the bank/UPI statement in a **review queue** and either **Confirms** (ledger credit and receipt) or **Rejects** (reason required; resident is notified and can resubmit). The app never moves money and never marks a payment Confirmed without an authorised admin action.
- `BIL-7` **Direct payment recording** by admin: amount, mode (Cash/Cheque/Bank Transfer/UPI), reference no., date; entries recorded by the admin are Confirmed immediately and a receipt is generated.
- `BIL-8` Partial payments allowed; payments apply to oldest due first. **[A-15]**
- `BIL-9` Advance payments / credit balance retained on the unit ledger. **[A-16]**
- `BIL-10` Reminders: automated notification at X days before due, on due date, and every Y days overdue (developer-configurable defaults: 3 / 0 / 7).
- `BIL-11` Admin/Committee dashboard: total billed, collected, outstanding, top defaulters, collection % for selected period.
- `BIL-12` Reports (CSV export): dues by unit, collections by date range, defaulter list.
- `BIL-13` Bills are immutable once published; corrections via credit note/adjustment entry, never editing history. **[A-17]**
- `BIL-14` Funds flow: **[D-15 — Approved 2026-11-09]** money goes directly from the resident to the society's own UPI account. The platform never holds, receives or settles funds. **[D-16]** Gateway fees do not apply in MVP.
- `BIL-15` **Society UPI details** (UPI ID, payee name, optional QR image) are set by the RWA admin in the billing settings. **[D-31 — Approved 2026-11-09]** Every change is audit-logged (old and new value), all admins and committee members are notified, and residents see "UPI details last changed on {date}" on the payment screen. The UPI ID format is validated on save.
- `BIL-16` The same UTR cannot be submitted twice within a society. A rejected submission can be resubmitted with a corrected reference.
- `BIL-17` Submissions awaiting confirmation longer than N days (default 3, developer-configurable) are highlighted for the admin. Residents see the status of each submission (Awaiting confirmation / Confirmed / Rejected with reason).

**P38 dues additions (D-71 approved for P38.2–P38.4; P38.1 under D-89 on beta/testdb 2026-11-24):**

- `BIL-18` (P38.1, D-89 implemented 2026-11-23; on beta/testdb 2026-11-24) Optional interest on overdue regular bills, off by default. Before turning it on, an admin acknowledges once per society that the app does not check legal authority and that accountant review is strongly recommended. The admin chooses late fee only, interest only or both, and a yearly rate above 0% and at most 24% with up to two decimals (an app safety limit, not a legal limit); rate changes keep history with effective dates. Principal is regular bills, including utility bills, due on or after the effective date; fines, late fees and interest are excluded. Interest = principal × rate ÷ 100 × days ÷ 365, counting days after the due date plus grace, rounded to the paisa. With the monthly bill run the app creates one "Interest – Mon YYYY" bill per unit for the previous calendar month, at most once. Interest bills carry no late fee or interest, are never recalculated after publishing (payments confirmed after the run do not change them) and are waived only through BIL-4.
- `BIL-19` Admins manage payment-plan tracker records; committee members can view them. Each plan links one unit to selected open bills and snapshots their remaining balances on the plan date. An open bill can belong to only one non-cancelled plan. Admins may edit terms and remarks, but not the bill links; changing the bill set requires cancelling the plan with a reason (retained in history) and creating a replacement. Terms include a down payment, installment count and first due date; installments are equal monthly amounts, with the final installment absorbing paise rounding. Progress is an estimate derived only from confirmed allocations for payments dated on or after the plan date and confirmed after plan creation, applied to the down payment and then installments in order. The current unit-ledger due remains authoritative. There is no in-app approval step or financial effect, and a plan never changes bills, due dates, allocations, reminders, fees or ledger balances.
- `BIL-20` Admins record and manage internal recovery actions and follow-ups; committee members can view them. Action types are Phone call, In-person discussion, Meeting or Other internal action; outcomes are Reached, No response, Follow-up needed, Resolved or Other. Assignee is optional and limited to an active admin account in the same society. These are not legal notices or proof of service; no message is sent, and legal-notice actions or wording need separate approval. Records follow the approved financial-record retention policy.
- `BIL-21` Admins and committee members can view a read-only as-of collection report. For bills due on or before the as-of date, collected is confirmed payment amounts allocated to those bills, with both `paid_on` and `confirmed_at` on or before that date; advance or unallocated credit is excluded. Billed is the original bill amount less approved waivers effective by that date. Keep BIL-11 and P27 definitions unchanged.
- `BIL-22` A recurring charge applies to **All** active units (the default, including vacant units), **Owner** occupancy, or **Tenant** occupancy. Use effective occupancy on the first day of the billed month, with the recorded end date inclusive. An applicable tenant takes precedence over an owner; family-only counts as owner. A tenant move-in must be completed through Tenancy or have an actual move-in date confirmed by an admin. An invitation or its acceptance does not confirm a move-in. If the date is needed and unconfirmed, block occupancy-dependent billing for that unit and explain how to resolve it. Do not generate occupancy-dependent charges before the period starts in the society's timezone. Preview identifies omitted charges. Eligibility does not change the unit/current owner's liability (D-29).
- `BIL-23` Admins and committee can estimate recurring charges from an area, an occupancy scenario and optional custom amounts. Use active society rules, show any exclusions, label the total as an estimate and save nothing.
- `BIL-24` Billing Reports adds confirmed collections by payment mode, aggregate wing totals, bill-status summaries and current unapplied advance credit. Use authoritative billing data and keep pending and rejected payments out of confirmed totals. Admins and committee can view the summaries and use the existing Billing report export permissions. Do not change P27 metrics or add identities or unit balances to these summaries.

**P43 billing reports (owner decisions 2026-11-21):**

- `BIL-25` Billing Reports adds a read-only **Monthly collection** report for admins and committee members over the last 6 months, the last 12 months or the current financial year (April–March). Each bill month shows billed (regular, fine and late-fee bills for that month; cancelled bills excluded), waived, net billed, collected (confirmed payments allocated to those bills, whenever they arrive) and the collection percentage = collected ÷ net billed, never above 100% and shown as "—" when nothing was billed. It is separate from the BIL-21 as-of report and does not change BIL-11 or P27. Only admins can download it as CSV; every download is audited.
- `BIL-26` Admins (not committee members) have a **Dues follow-up** list for following up unpaid dues: every unit with an unpaid amount, largest first, with the primary active owner or tenant's name, phone and email, outstanding amount, oldest unpaid due date, months overdue, last confirmed payment and whether a payment awaits confirmation. It is built live and nothing is stored; each opening and each CSV download is audited with its purpose. The download asks for confirmation first because it contains contact details. The app sends no message from this list.
- `BIL-27` (P37.5, D-88; approved 2026-11-23; on beta/testdb 2026-11-24) When a bill is published, the app emails the same recipients as the existing bill notification, respecting their email preferences, with a short summary (society, unit, bill month, amount, due date), a link that needs sign-in and the bill PDF attached; this is on by default and an admin can switch it off in Billing settings. Emails go through the job runner, which handles provider rate limits. Residents (own unit) and admins (any unit) also get a **Share** button that opens the phone's share menu with the PDF and a short summary plus a link that needs sign-in; where the share menu is unavailable it falls back to WhatsApp click-to-chat or an email link with text only. "Share started" is audited; the app never claims a message was delivered. D-06 is unchanged and no messaging provider is added.

**Out of MVP**: expense/accounting books, vendor payments, tax return filing, GST invoices beyond a simple tax field, budget management (a limited post-MVP budget plan in Accounts is added under D-83, EXP-31–EXP-35).

**Module settings**: due day of month, grace days, late fee rule, reminder schedule, pending-confirmation alert days, and **society UPI details (admin-editable and audited, BIL-15)**.

**User Stories**

- As a resident, I pay this month's maintenance via UPI, submit the reference number, and get a receipt once the admin confirms.
- As an admin, I confirm or reject submitted UPI payments from a review queue.
- As an admin, I generate bills for 300 units for the month and send reminders.
- As a committee member, I see collection percentage and defaulters.
- As an admin, I record a cheque payment collected at the office.

---

<a id="prd-service-requests"></a>

**Purpose**: Resident raises issues; staff/vendors resolve; admin tracks SLA.

**Functional Requirements**

- `SRQ-1` Resident creates a request: category (Plumbing, Electrical, Lift, Cleaning, Security, Parking, Noise, Other — admin-managed list), location type (**My unit** / **Common area**), description, up to 3 photos, priority (Normal/Urgent; becomes four levels with P49, see SRQ-10).
- `SRQ-2` Admin assigns to an internal staff member or external vendor (a name + phone; vendors are not app users in MVP **[A-18]**).
- `SRQ-3` Status lifecycle: `Open → Assigned → In Progress → Resolved → Closed` (+ `Rejected`/`Reopened`). Resident confirms closure or reopens within X days (default 3); otherwise auto-closes.
- `SRQ-4` Comment thread on each request. The requester, admin and assignee (if a user) may post; other residents may read common-area request threads but cannot comment. **[D-17]**
- `SRQ-5` Resident rates resolution (1–5) after closure with optional comment.
- `SRQ-6` Target resolution time per category (set by admin); overdue requests flagged on admin dashboard. P49 replaces the per-category target with a category × priority table (SRQ-11).
- `SRQ-7` Filters: status, category, unit, date, assignee. Residents see their own requests and may read all common-area requests; they cannot change or comment on common-area requests in MVP. Upvoting was deferred to P2 and is now delivered in MVP+ (2026-11-14): residents can upvote open common-area requests once and remove the vote; counts show on lists and detail, and admins can sort by most upvoted. **[D-17 — Approved 2026-11-09]**
- `SRQ-8` Notifications on every status change and new comment.
- `SRQ-9` Report: counts by category/status, average resolution time, average rating.

**Module settings**: category list, SLA hours per category, auto-close days.

**P49 helpdesk additions (D-70 — approved 2026-11-19; SRQ-1 priority, SRQ-3, SRQ-5, SRQ-6, SRQ-9 and D-59 stay in force until P49 is released).** Owner kickoff answers 2026-11-19:

- `SRQ-10` Priority is Critical, High, Medium or Low (replaces Normal/Urgent in SRQ-1). The resident picks it; an admin may change it, which adds a timeline entry and recalculates the due time from when the request was logged.
- `SRQ-11` The target is set per category and priority (replaces SRQ-6's per-category target). Starting values come from today's category target: Medium = that target rounded up to whole days (at least 1); High = half of Medium rounded up (at least 1); Critical = 1 day; Low = twice Medium. Example: Plumbing at 48 hours starts as Critical 1, High 1, Medium 2, Low 4 days. A category with no target today has no target at any priority. Admins may change any value.
- `SRQ-12` Existing requests show Urgent as High and Normal as Medium and keep their recorded due times.
- `SRQ-13` The wait before committee escalation (D-59) is set either per category or per priority; each society's admin chooses. Societies that already use `service_request` when P49 is released stay on per category with their current values; societies that enable it later start on per priority, with every priority at 2 days. Admins may switch at any time; the change applies to escalation checks from then on.
- `SRQ-14` Admins may put a request On Hold with a required reason, which the requester sees and is notified about (SRQ-8). While on hold, the overdue flag and escalation stop; on release, the due time moves later by the time held. There is no maximum hold; admin lists show how many days a request has been on hold. Auto-close and reopen rules are unchanged.
- `SRQ-15` A read-only performance report (extends SRQ-9): resolution %, on-time %, average days by category, priority and month, open load per assignee, repeat issues, monthly volume and closing backlog. Admins and committee see the report and feedback scores; unit-level repeats and residents' written feedback comments are admin-only. No new P27 metric.
- `SRQ-16` Escalation responses: status (Pending Response, Action Taken, Resolved, Further Escalated), responder, response date, days to respond and outcome notes. Existing escalation levels and notifications are unchanged.
- `SRQ-17` Detailed feedback (extends SRQ-5): Resolution Quality, Response Speed and Staff Behaviour, 1–5 each, plus an overall score and follow-up needed/done. Existing single ratings are shown as the overall score.
- `SRQ-18` Admins and housekeeping supervisors may log a request for a unit and record how it arrived (Walk-in, Phone, WhatsApp, Email, Helpdesk App, Daily Rounds). Resident-created requests default to Helpdesk App. This is a label only, with no channel integration.
- `SRQ-19` Daily common-area check: admins define inspection points; admins, housekeeping supervisors and guards mark each point OK or Issue once a day. An Issue can create or link a common-area request. Reports show the OK rate and the points with the most issues. This is not guard patrol (P25) or a cleaning schedule (D-20).
- `SRQ-20` When `vendor` is enabled, admins can pick an active vendor as the assignee; the name and phone are copied to the request, and blacklisted vendors show a warning. Free text stays available, and existing requests are unchanged.

**Pre-launch release choice (approved 2026-11-20).** Retire older beta and local builds rather than add temporary compatibility screens; the redesign starts from empty databases. The updated four-priority targets and both committee-wait modes remain. The P47 and P53 behavior below is the supported behavior. See [DEPLOYMENT.md](./DEPLOYMENT.md#3-database-migrations) for the fresh-start rollout.

**User Stories**

- As a resident, I report a leaking tap with a photo and track it.
- As an admin, I assign a plumber and see which requests are overdue.

---

<a id="prd-staff"></a>

**Purpose**: Register domestic help and society staff, track entry and attendance.

**Functional Requirements**

- `STF-1` Two staff types: **Domestic staff** (maid, cook, driver, nanny — linked to one or more units) and **Society staff** (guard, housekeeping, electrician, gardener — employed by society).
- `STF-2` Staff profile: name, phone, photo, optional ID proof type + last 4 digits, role, linked units, status (Active/Blocked), police verification status (flag only). Do not upload or store a full ID document in MVP. **[D-18 — Approved 2026-11-09]**
- `STF-3` Resident adds domestic staff to their unit; admin approves/registers (setting-based). **[A-19]**
- `STF-4` Guard marks staff **entry/exit** by selecting from the registered list or entering a staff code; creates an attendance record automatically.
- `STF-5` Resident views attendance of their staff (days present, times in/out) monthly.
- `STF-6` Resident can notify "do not allow today" for a staff member (one-day block). **[A-20]** P2 within module.
- `STF-7` Admin can block a staff member society-wide; guard sees blocked warning.
- `STF-8` Society staff: simple shift attendance (present/absent/leave) marked by admin; payroll is out of scope. **[D-19 — Approved 2026-11-09]**
- `STF-9` A resident may submit a staff member whose phone matches an existing society profile; the new unit link stays pending for administrator review, and the matched profile is not exposed to that resident before approval.
- `STF-10` A resident's one-day block denies entry only to that resident's unit; it does not block entry to other linked units.
- `STF-11` Guard staff views show only name, photo, role and entry warnings; phone and ID details remain hidden.
- `STF-12` A staff member can have only one open gate attendance at a time; gate entry and exit are explicit actions.

**P48 staff-record additions (D-68 — approved 2026-11-19).** Owner kickoff answers 2026-11-19; payroll stays out of scope (D-19), and D-18 still applies:

- `STF-13` Society staff only (not domestic staff) get employment details: department, designation, employment type (Permanent, Contract, Daily Wage, Part-time), joining date, weekly off and employment status (Active, On Notice, Left) with an exit date when Left. No salary or pay fields.
- `STF-14` Marking a staff member Left shows them as blocked in admin and committee staff lists until an admin sets them back to Active. Society staff do not use the gate entry flow today; if they ever do, Left must be refused with the STF-7 warning. On Notice changes nothing.
- `STF-15` Private performance notes on society staff: date, category (Training needed, Warning, Appraisal, Appreciation, Other), rating 1–5, note, action, follow-up date, recorded by and Open/Closed. Admins write notes; admins and committee members read them; residents, guards and the staff member never see them. The writer may edit a note; every edit and deletion is audit-logged. Notes are kept until an admin deletes them; the audit log keeps who deleted a note and when, but not its text.

**User Stories**

- As a resident, I register my maid and see her monthly attendance.
- As a guard, I check in a registered maid by selecting her name.

---

<a id="prd-housekeeping"></a>

**Purpose**: Track cleaning/consumable stock and usage.

**Functional Requirements**

- `HKP-1` Admin/Supervisor defines inventory items: name, unit of measure, category (Cleaning, Tools, Consumables, Other), minimum stock level (reorder threshold).
- `HKP-2` Record **Stock In** (purchase/receipt: quantity, date, vendor name, cost optional) and **Stock Out** (issue/use: quantity, date, issued to/purpose).
- `HKP-3` Current stock auto-calculated from transactions; no negative stock (blocked with message).
- `HKP-4` Low-stock alert to admin/supervisor when stock ≤ minimum.
- `HKP-5` Transaction history per item; correction via adjustment entry with reason (no edits).
- `HKP-6` Basic report: current stock, usage over a date range, low-stock list (CSV export).
- `HKP-7` Housekeeping covers inventory stock only. Task checklists, cleaning schedules and QR-scanned area cleaning logs are **out of scope**. **[D-20 — Approved 2026-11-09]**

**P13 owner decisions:** Quantities support three decimal places. Opening stock is a receipt. Past dates are allowed, future dates are rejected, and every dated historical balance must remain nonnegative. History is immutable; signed adjustments require a reason. Low-stock notifications use in-app and push delivery, at most once per item per society-local day until restocked. Admins and supervisors manage inventory; committee members have read-only access including costs and reports. Residents and guards have no inventory access.

**User Stories**

- As a supervisor, I record 10 phenyl bottles issued today and see what is low.

---

<a id="prd-amc"></a>

**Purpose**: Track annual maintenance contracts and prevent lapses.

**Functional Requirements**

- `AMC-1` Admin creates an AMC record: asset/service (Lift, DG, Fire system, CCTV, Pump, etc.), vendor name, contact, contract start/end, cost, payment terms (text), visit frequency (text/number per year), attached document (PDF/image).
- `AMC-2` Status computed: Active, Expiring Soon (≤ N days, default 30), Expired.
- `AMC-3` Renewal reminders to admin/committee at 60/30/7 days before expiry (default; developer-configurable).
- `AMC-4` Service visit log per AMC: date, summary, technician name, attached report (optional).
- `AMC-5` List & filter by status, vendor, asset; CSV export.
- `AMC-6` Optional link: a service request can reference an AMC asset (only when both modules are enabled). **[A-21]** P2.
- `AMC-7` Vendor payments/accounting against AMC are out of scope.

**P14 owner decisions:** Renewal creates a linked successor and preserves the previous contract and visits. Admin visit corrections are audited. Admins and committee receive in-app and push reminders, not email; defaults are 60/30/7 days. A missed run or late creation sends only the most urgent due catch-up reminder. Admins can link service requests when both modules are enabled; residents receive only the safe asset label, never vendor, contact, cost or documents.

**User Stories**

- As an admin, I get a reminder 30 days before the lift AMC expires.

---

<a id="prd-notice"></a>

**[D-21 — Approved 2026-11-09]** Include the Notice Board as the first post-MVP module because it is simple and high-use.

- `NTC-1` Admin/Committee posts a notice: title, body, optional attachment, audience (All / Block / Owners only), optional expiry.
- `NTC-2` Push notification on publish; residents view list, pinned notices first.
- `NTC-3` Read receipts count visible to the author (aggregate only).

**P11 decisions (owner, 2026-11-13):**

- Audience: all residents, one or more chosen blocks, or owners only. Guards never see notices.
- There is no limit on pinned notices.
- Notices can be edited. An edited notice shows an "Edited" label and does not send a new notification.
- Channels: push and in-app only (no email).
- Expired notices are hidden from residents and kept in the manager archive with withdrawn notices.
- Attachment (one JPEG, PNG or PDF up to 5 MB) and expiry date are optional. A notice expires at the end of the chosen day in India time.
- Managers (admin and committee) see the aggregate read count and the audience size.
- Admins manage every notice. Committee members edit, pin and withdraw only notices they posted. Notices are withdrawn, never deleted.

**P53 notice additions (D-71 approved 2026-11-20):**

- `NTC-4` Drafts remain available separately from the two posting actions: Publish now and Schedule. Scheduling requires a future date and time in India time, checked by both the form and server. Like polls, due notices become published automatically on access, with daily catch-up; push delivery may wait for the daily job. The optional expiry is entered separately. Late processing preserves the scheduled publication time and original expiry: an already-expired notice stays in the archive without an outdated alert, never returning to draft. Withdrawing a draft or scheduled notice moves it to the archive.
- `NTC-5` Planning fields: prepared by, notice-board location, priority and next action/date remain admin/committee-visible only. Admins set the official fields on any notice; committee members submit in-app proposals, which an admin accepts or rejects before the official fields change. The planning status is Draft, Scheduled, Posted or Removed. P11 audience, pinning, expiry, attachment, read counts and archive are unchanged.
- `NTC-6` (D-96, P58.3) **Reach count before posting.** While choosing the audience, the notice form shows "Will reach N people in M flats", counted from active residents in the chosen audience at that moment, and updates when the audience changes. It does not count phone notifications. For a scheduled notice it says the count is as of now and may change by the scheduled time. Guards are never counted (they never see notices). The form text no longer claims that everyone is notified.

<a id="prd-amenity"></a>

**[D-22 — Approved 2026-11-09; P52 calendar exception approved under D-79 and implemented on beta/testdb]** Keep Amenity Booking as an optional post-MVP module; societies can leave it switched off.

- `AMN-1` Admin defines amenities (Clubhouse, Hall, Court), slots, capacity, fee (optional, links to billing if enabled), rules text.
- `AMN-2` Resident books a free slot; admin can cancel; no double-booking.
- `AMN-3` Booking list for admin; cancellation by resident until X hours before.

**P15 owner decisions:** Amenities use exclusive recurring weekday slots; capacity is the maximum guest count, not shared reservations. Free and paid bookings confirm immediately. Fees are snapshotted and atomically debited to the existing unit ledger; paid amenities require billing enabled. Resident cancellation is allowed until the slot starts (0-hour cutoff); all allowed resident cancellations and admin cancellations append a full ledger credit. Admin cancellation requires a reason and resident notification. The minimum lead is 24 hours; the booking horizon and active per-unit/per-amenity daily limit are unlimited (0). Active occupancy is required; household members see their occupied unit's bookings, while other units' occupied slots remain anonymous in the existing booking picker. Each booking acknowledges current rules when present. Schedule edits do not change existing times, fees or accepted rules. No payment gateway is included.

**P52 amenity calendar exception (D-79; implemented on beta/testdb):** The separate month calendar shows confirmed bookings to all active residents. Its society setting defaults to availability-only and may be changed by an admin to show the booker's name or name and unit. Identity is shown only when Directory is enabled and its resident visibility preference permits it; otherwise the calendar falls back to availability-only. The existing booking picker remains anonymous for other units. No phone, email, guest count, rules or cancellation reason is exposed. Same-amenity overlapping confirmed bookings are shown only as a data-integrity warning; booking rules and the database exclusion constraint remain authoritative. Owner UAT and live enablement remain pending.

- `AMN-4` Admins and committee members use a read-only month calendar of confirmed amenity bookings; all active residents may see it. A society setting defaults to availability-only and lets an admin select availability, booker name, or booker name and unit. Resident identity details appear only when Directory is enabled and the person's resident visibility preferences permit them; otherwise the entry is availability-only. The calendar exposes no contact details, guest counts, rules or cancellation reasons. An unexpected same-amenity overlap is an integrity warning, not a booking override.

**P35.8–P35.9 amenity deposits (D-84 approved 2026-11-23; on beta/testdb 2026-11-24).** These apply only to refundable deposits for amenity bookings, not P39 fixed deposits. Deposits are off by default. When enabled for an amenity, the admin sets a standard amount and whether payment is required before confirmation. In the normal `per_amenity` society mode, a required deposit reserves the slot while awaiting payment; an admin records externally completed receipts, and the booking confirms only when the full amount is received. Partial receipts are allowed. A society admin may instead select `immediate` confirmation in Amenity settings; bookings then confirm immediately and the configured deposit remains outstanding. The existing amenity fee stays separate.

- `AMN-5` (P35.8) Admins configure an optional refundable deposit amount per amenity. New bookings snapshot the amount and requirement; later configuration changes do not alter existing bookings. An admin may override the amount, with a reason, only while a booking is awaiting deposit and before any receipt. Once confirmed, its terms are locked. Under society-wide `immediate` mode, the amenity's configured amount is used and per-booking overrides are unavailable.
- `AMN-6` (P35.9) Admins record actual receipts and refunds made outside Homeish, and deductions after the booking with a reason and evidence. Multiple partial receipts and refunds are allowed; refunds plus deductions cannot exceed receipts. Cancelling a booking returns all deposit money actually received without a deduction; the existing full credit for the amenity fee remains a separate unit-ledger action. No payment gateway or automatic refund is included.
- **Accounts treatment:** P16 records deposit receipts and refunds as cash movements that are neither income nor expense. A deduction kept by the society is a separate income reclassification linked to the deposit history; it is not a second cash receipt. The P16 cash balance includes held money, while income/expense reports distinguish it from cash movements. P41 statements show held-deposit receipts/refunds separately and identify retained amounts as a non-cash reclassification. This is a narrow extension to D-39, not a liability ledger or balance sheet; an accountant should review it before real use. P27 is unchanged.
- **Access and records:** admins manage; committee members read; active residents of the booking's unit see that unit's deposit breakdown and evidence. Other residents and guards see none. Records and evidence are retained permanently. Turning deposits off prevents new deposit bookings but does not erase existing records; Amenity and Accounts cannot be disabled while a deposit remains unsettled.

> Modules beyond 5.9 are planned in Section 5.10 (D-38). Their requirements are proposals until each phase's kickoff decisions are recorded.

### 5.10 Expansion Modules (planned — D-38)

Requirement IDs are provisional and are refined at each phase kickoff, as was done for P12–P15. Every module is society-scoped, uses the existing roles (admin, committee, guard, resident, supervisor where relevant), audits management changes, stores files in private buckets, and uses only approved services (Supabase, Brevo email, in-app notifications, Realtime). Nothing below adds SMS, WhatsApp, a payment gateway, a new vendor or native apps.

<a id="prd-expense"></a>

Simple society bookkeeping, not double-entry accounting (D-39). **P16 kickoff decisions (approved 2026-11-14):** default categories are repairs, utilities, staff, housekeeping, security, AMC, insurance/taxes, administration, events and other; accounts include cash and one or more banks with opening balances; committee approval is required above ₹50,000, configurable by society admins; closed months are locked, with admin reopening only by an audited reason; financial year is 1 April–31 March. D-84 proposes a narrow, separate cash-book treatment for refundable amenity deposits; current behavior remains unchanged until that proposal is approved for coding.

- `EXP-1` Admin records expenses with date, category, payee, amount (paise), payment mode (cash, bank, UPI, cheque), reference and an optional receipt (JPEG/PNG/PDF).
- `EXP-2` Expense categories are society-defined, with defaults created on enable.
- `EXP-3` Cash and bank books: named accounts with an opening balance, append-only entries and reversal instead of deletion.
- `EXP-4` Confirmed `billing` payments appear as income automatically when billing is enabled; other income (donations, interest) is entered manually.
- `EXP-5` Reports: income vs expense by month/category, account balances, outstanding dues summary (from billing), CSV and PDF export.
- `EXP-6` Optional committee approval above a society-set amount; committee read-only access otherwise.

**P16 implementation choices (approved 2026-11-15, D-44):** any one committee member other than the person who recorded an expense approves it above the threshold; at or below it, expenses post immediately. Admins choose the account that receives confirmed billing payments as income. Exports are CSV and PDF. Residents see nothing in this module, except the EXP-35 budget summary (D-83). Expenses are not edited; they are rejected or reversed and recorded again. An expense above the threshold stays pending if no other committee member exists.

**P39 accounts additions (D-69 — approved 2026-11-19).** Owner kickoff answers 2026-11-19. EXP-7–EXP-11 are views and registers on top of P16; they do not create, change or delete cash/bank entries. P39.5 adds the fixed-deposit register (EXP-17); P39.7 adds paired own-account transfer entries under D-74 (EXP-20), without full double-entry accounting. Access follows P16 (admins manage, committee read-only, residents none) unless stated.

- `EXP-7` Each cash/bank book row shows a running balance calculated from the opening balance, in date order and then the order entries were recorded. A reversal is its own row on its own date; the original row is unchanged. The balance is calculated, not stored.
- `EXP-8` Every entry has one permanent voucher number based on its direction: money in (including billing payments and reversals of expenses) `RV/<financial year>/<number>` and money out `PV/<financial year>/<number>`, restarting each financial year. Existing entries are numbered once, in date order, when the feature is turned on. A number never changes, and no new financial entry is created.
- `EXP-9` Manual bank reconciliation: admins record statement items (date, reference, party, type, amount) against bank books and mark them matched or cancelled with a reason. Items unmatched for more than 30 days are flagged as old. Differences never post entries; real adjustments use the normal P16 entries.
- `EXP-10` Petty cash: an admin marks one cash account as petty cash and names one app user as its custodian. The custodian sees only the petty-cash view and records physical cash counts (date, counted amount, note); admins can too. The book amount comes from P16 entries; any difference from a count is shown, never posted. Changing the custodian requires a handover count, and the custodian history is kept. A fixed float (imprest) amount is left for a possible future Pro version.
- `EXP-11` The accounts report adds monthly net surplus/deficit and the cumulative figure from the start of the financial year, labelled so it is not mistaken for cash or bank balances. No new P27 metric.

**P39.5 and P40 manual fund tracking (D-73 — approved 2026-11-21, refined by D-74; P39.5/P39.7, P40.1a–P40.7 and the partial P40.8 report are on beta/testdb).** These tools do not establish legal or accounting authority. An admin must acknowledge a warning before use; professional review is recommended rather than an in-app prerequisite. Applicable statutory and bye-law checks, P10 and separate live-release approval still apply. Admins manage the records; committee members read them, except that fixed-deposit references are admin-only. Residents and guards have no general access. The full reconciliation/target P40.8 report is EXP-36 under D-87 and P40.9 is EXP-30 under D-82; both are on beta/testdb.

- `EXP-12` Admins name and maintain society funds. Fund tracking starts off until an admin sets a cutover and opening allocations against the cash/bank book total at the end of the preceding day. The cutover is the first day of a month, and the previous month must be closed before activation (D-74). Named openings may not exceed that total; the remainder is Unallocated. A negative opening total prevents activation until reconciled, without blocking Accounts. Historical entries remain reviewable and do not count twice; new account openings after cutover are Unallocated, not income. Entries can be split only when their allocations total the source entry, and reversals follow the same split. Unmapped historical reversals remain Unallocated until the original is mapped. An admin may set a suggested fund for each expense category and income type; a suggestion is never saved until an admin confirms it, one by one or in bulk (D-74). Backdated changes flag the opening for review; opening corrections and allocation changes retain reasons and history. Reopen a closed month before changing its allocations. Show negative fund balances and warnings, but do not block normal cash-book posting.
- `EXP-13` The existing Billing estimate may group each charge under at most one fund; unmapped charges remain Unallocated. An optional 1–12 month preview repeats the monthly estimate and states that rates and occupancy are assumed unchanged. The preview creates no bill or actual payment allocation. Separately, a confirmed Billing collection in Accounts shows a suggested split that follows the paid bills' charge lines and their funds, in proportion for part payments; rounding leftovers, lines without a charge type or fund and amounts not applied to a bill stay Unallocated. The suggestion is saved only when an admin confirms it (D-74). The original estimate remains usable if Accounts is disabled.
- `EXP-14` Admins may record a unit's corpus event description, fund, date, reported amount, optional concession and reason, and decision reference. Show the recorded amount, linked receipts and remaining amount as a tracker, not a legal debt, bill, unit credit or NOC block. Link portions of existing confirmed Accounts receipts without counting a portion twice or exceeding its fund allocation. An unmatched excess remains unlinked. When the source does not establish a unit, the admin confirms the match. Reversals reduce linked receipts; no link is not proof that no payment was made.
- `EXP-15` Admins record sanctioned work, fund, amount, date, optional validity and a passed Homeish meeting resolution or external decision reference. Actual spending is derived from posted Accounts expenses; links across works cannot exceed the expense's allocation to that fund. Reversals reduce linked spending. Expiry and overruns warn without blocking ordinary expense posting; a changed or unavailable meeting source is flagged. The record is not an approval or proof of authority.
- `EXP-16` Admins configure permitted fund pairs and record transfers with amount, date, reason and a decision reference, including for redevelopment funds. A transfer is equal and opposite between allocations, does not move bank money and cannot exceed the recorded available source-fund balance on its date. Unreconciled deposits are not available for that check. Corrections use reasoned reversals. Neither a configured pair nor a reference proves legal authority.
- `EXP-17` Admins record bank-confirmed fixed-deposit bank, fund, reference, principal, quoted rate, deposit and maturity dates and maturity value. Unknown figures remain unknown. A worklist shows deposits due within 30 days or past maturity; maturity does not mean payment. Each deposit links to one Accounts deposit account (EXP-20), which holds the actual money; register figures are never added to Accounts totals. A deposit without a linked account is labelled not reconciled, and a linked account whose balance differs from the confirmed principal shows the difference. A renewal records a successor deposit on the same account. No automatic renewal, notification or posting occurs.
- `EXP-18` Record bank-provided interest, tax withheld and actual credit; calculate gross less withholding when both are known and compare with linked Accounts income, flagging differences. Optional annualised yield is gross interest divided by average balance, multiplied by 12 divided by the number of whole months, then by 100. It is labelled an estimate and available only when inputs are known and valid. No tax rate, automatic posting or accountant approval is implied.
- `EXP-19` An on-screen partial fund report derives available openings and movements from linked sources, explicitly shows Unallocated and unreconciled amounts and does not invent missing figures. Existing Accounts exports remain unchanged. The reconciliation status, statement balances and fund targets are EXP-36 (D-87).
- `EXP-20` (P39.7; D-74 — contract confirmed at the coding go-ahead) Admins record a transfer between two active accounts of the same society, such as bank to cash, bank to a fixed deposit or a matured deposit back to bank, with date, amount, reference and note. It creates one money-out and one money-in entry with the same date and amount, each with its normal EXP-8 voucher and shown as "Transfer". A transfer counts in account balances, running balances, reconciliation and petty-cash books, but never as income, expense or a category in reports, net flow, exports or dashboard metrics, and it has no fund effect. Reversing a transfer reverses both entries together, with a reason. A new deposit account type holds fixed deposits; it accepts only transfers, interest income and reversals and cannot be used for expenses, Billing income or petty cash. Month locks and account opening dates apply to both entries. This adds no journal entries, general ledger or trial balance.

**P41 financial reports (D-77 — implemented, verified and on beta/testdb 2026-11-22).** P41.1, P41.2 and P41.4–P41.7 are available in the beta code and testdb schema. P41.3 remains blocked for B7. All P41 views are read-only. They never create, change or delete an Accounts entry, bill, fund allocation or vendor payment. Access follows P16: admins manage, committee read-only, residents and guards none. Fixed-deposit references stay admin-only. Own-account transfers (EXP-20) are excluded from receipts, payments and heads. The existing Reports page, its exports and the P27 dashboard are unchanged. Owner UAT, main release and live enablement remain pending.

**D-84 report extension (P35.8–P35.9, on beta/testdb 2026-11-24):** P16 account balances and P41 cash statements show actual deposit receipts and refunds as separate held-deposit cash movements, not as income or expense. Amounts retained after a deduction would appear separately as income reclassifications and do not change cash totals. P27 metrics are unchanged.

- `EXP-21` (P41.1) A new Accounts **Statements** tab shows two views for a chosen range of up to two years, both downloadable as CSV and PDF.
  - The receipts-and-payments statement lists money held at the start (cash, bank and deposit accounts), opening balances of accounts added in the range, receipts by income type, payments by category, and money held at the end. The lines add up.
  - The month-by-head table lists income types and categories against every month, including empty months. Reversals reduce their head in the month they were made. The PDF prints months in blocks of up to six.
- `EXP-22` (P41.2) A "Financial position summary — not a balance sheet" for a chosen date lists:
  - cash/bank balances by account and their total;
  - fund balances and Unallocated, when fund tracking is active;
  - member dues still owed, when Billing is on;
  - unpaid vendor bills, when Vendors is on;
  - fixed deposits from the register, shown separately and never added to totals.

  Dues and vendor bills appear only for today; for a past date they show "Not available for a past date". Each line names its source; a missing source shows "Not available", never zero. There are no fixed assets, depreciation, accruals, net-worth line or solvency/compliance wording.

- `EXP-23` (P41.4) A five-financial-year comparison shows income and expenditure by head for the current year to date and the four previous years. Years before the books started show "Not available"; the first partial year is labelled "part year". Percentage change appears only between complete years when the earlier value is positive; otherwise it shows a dash. The year-to-date column has no percentage change.
- `EXP-24` (P41.5) A non-certifying audit tracker opens only after an admin acknowledges, once per society, that it does not replace an auditor, accountant or legal advice. Per financial year, admins record:
  - the auditor and firm, appointment date and decision reference or document;
  - queries with number, date, area, question, an assignee from the society's admins or committee, due date, response and response date;
  - report received, placed-before-AGM and filed dates;
  - the opinion copied from the report (unmodified, qualified, adverse, disclaimer or other) with its text;
  - objections with owner, due date, correction note and evidence document.

  Statuses (open, answered, overdue, resolved) are calculated from recorded facts. Automatic year-end checks show whether all twelve months are closed, any bank statement item has been unmatched for more than 30 days, every fixed deposit is linked and reconciled, and a petty-cash count is dated 25 March–7 April. Records are kept permanently: edits keep earlier values and nothing is deleted. Committee members read only. Auditors get no app access. There are no notifications, generated opinions, certifications, submissions or postings.

- `EXP-25` (P41.6) An AGM report draft for a chosen financial year assembles the year's finances (income and expenditure plus receipts and payments), the multi-year comparison, funds, audit status and opinion, the year-end financial-position summary, and up to 10 admin-written plain-text sections. Each section title is up to 120 characters and each body up to 10,000. All sections are on by default; admins switch them off in the society's Accounts settings. Every figure names its source and year. The draft is labelled "Draft — not a statutory report", uses the EXP-24 acknowledgement, and is viewed by admins and committee and downloaded as PDF. It is never published in the app and contains no member-level data.
- `EXP-26` (P41.7) The Statements tab adds four figures:
  - average monthly expenditure over the last 12 complete months, or fewer with the count stated;
  - months of spending covered by current cash and bank balances, "Not available" when the average is zero;
  - each category's share of expenditure in the range;
  - change in income and expenditure against the same dates a year earlier, shown as a dash when the earlier value is not positive.

  They appear only in Accounts, never on the P27 dashboard, and accept no manual targets, weights or scores.

**P42 expense control additions (D-80 — approved 2026-11-23; on beta/testdb, not on main or live).** EXP-27–EXP-29 cover P42.1, P42.3 and P42.4. P42.2 budget alerts were the later B7 slice under D-83 and are on beta/testdb 2026-11-24. None of these features creates, changes or deletes an Accounts entry, bill, budget, fund allocation, vendor payment or contract, and none adds an approval step (D-44 and D-54 unchanged). Access follows P16 unless stated: admins manage, committee read-only, residents and guards none. The existing Reports page, Statements tab, their exports and the P27 dashboard are unchanged.

- `EXP-27` (P42.1) Each expense category may hold four optional details:
  - a group of up to 60 characters, typed by an admin, with existing groups suggested and matched ignoring capitals;
  - a cost nature: `Fixed`, `Variable` or `Periodic`;
  - an owner, who must be an active admin or committee member when saved; if they later lose that role, the name stays, marked "no longer an admin or committee member";
  - a description of up to 500 characters.

  Details can be edited on active and inactive categories, and each edit keeps the previous values with who and when. Category IDs, names, active state and historical entries never change. The details appear on the category list and as filters in the vendor spend report. No budget, year-to-date, percentage or alert field is added.

- `EXP-28` (P42.3) A read-only **vendor spend report** in Accounts covers any range of up to 24 months, defaulting to the current financial year. It uses posted expense payments less their reversals and excludes own-account transfers and income.
  - **Matching order:** a P47.7 bill-payment link counts for its linked amount. Then an admin-confirmed payee mapping applies. Anything left is shown under the typed payee as "Not linked to a vendor".
  - **Payee mappings:** an admin maps a typed payee, matched ignoring capitals and extra spaces, to one vendor. The mapping applies to past and future posted expenses with that payee. Removing it needs a reason and keeps the history, and committee can view mappings. An unmapped payee with an exact vendor-name match is shown only as a suggestion until an admin confirms it.
  - **Figures:** for each vendor or payee, the total, share of the range's spending, active months, average per active month, a month-by-month table and a category breakdown. The report can be filtered by category, group and cost nature, and it reconciles to the Accounts expense total for the range.
  - **High share:** shown when a vendor or payee is 40% or more of the range's spending, labelled "a reporting signal, not a finding".
  - **Approved quotes:** a separate column, "Approved quotes — not payments", totals the selected quotes on P24 purchase requests approved in the range. It is never added to totals. The column and mappings are hidden when the Vendor module is off; payees still show.
  - **Downloads:** CSV and PDF downloads match the screen. They are generated when requested and not stored.
- `EXP-29` (P42.4) A **Savings** tab in Accounts tracks cost-saving initiatives:
  - **Initiative details:** title (up to 120 characters), description, type (`Renegotiation`, `Energy saving`, `Reduced consumption`, `Vendor change`, `Process change`, `Other`), an optional owner following the EXP-27 rule, an optional category and vendor, baseline annual cost and expected annual saving.
  - **Status:** `Idea`, `Approved`, `Implementing`, `Realised` and `Dropped`. Status can move between the first four; Realised needs at least one evidence record. Dropped needs a reason, and returning from Dropped to Idea also needs a reason.
  - **Evidence:** an amount, date and note, with an optional link to an Accounts entry, vendor bill or vendor contract and an optional private PDF, JPG or PNG of at most 5 MiB. Admins and committee can see evidence, and it is kept permanently. A wrong record is voided with a reason, never deleted.
  - **Realised to date:** the total of records that are not voided, always shown separately from the expected saving.
  - **No financial effect:** estimates and statuses create no income, expense reduction, budget change, contract change or Accounts entry. The tracker is on screen only, with no downloads, and all history is kept.

**P40.9 repair forecast (D-82 — implemented 2026-11-23; on beta/testdb, not on main or live).** EXP-30 covers P40.9 inside Accounts (`expense`), which must be enabled; fund tracking (EXP-12) is needed only for the fund gap. Admins manage; committee members read; residents and guards have no access. The forecast is an estimate only. It creates no Accounts entry, fund allocation, bill, levy, budget or work approval.

- `EXP-30` (P40.9) A **Repair forecast** under Accounts → Funds lists major repair items:
  - **Item details:** name (up to 120 characters), category (`Structure`, `Waterproofing`, `Painting`, `Lifts`, `Plumbing`, `Electrical`, `Fire safety`, `Other`), optional last done year, repeat every N years (1–50), today's cost, the item's own inflation % (0–20, up to two decimals) and optional notes up to 500 characters.
  - **Next due year:** last done year plus the repeat period. When the last done year is unknown, the admin enters the next due year. A due year before the current financial year shows as `Overdue` and is counted in the current year.
  - **10-year table:** for each of the current and next nine financial years, each due item's estimated cost is today's cost × (1 + inflation %)^(years from now), rounded to the rupee. An item repeats within the 10 years when its cycle allows. Every figure is labelled "Estimate".
  - **Fund gap:** the admin may pick one active fund (EXP-12). The table shows that fund's current recorded balance against the cumulative estimate and labels any shortfall "Estimated gap". Without active fund tracking, the gap shows "Fund balance not available". The balance is never projected forward.
  - **Start a project:** when Major repairs & redevelopment (`major_works`) is enabled, an admin can start a P50 project from an item (MWK-1). The project copies the name, category and estimate and keeps the link, and the item shows "Project started". The admin updates the last done year; nothing changes automatically.
  - Items are archived with a reason, never deleted, and kept permanently with their change history.

**P41.3, P42.2 and P42.5 budgets (D-83 — approved 2026-11-23).** P42.5 (EXP-31/EXP-32), P41.3 (EXP-33/EXP-35) and P42.2 (EXP-34) are on beta/testdb. EXP-31–EXP-35 cover a limited budget plan inside Accounts (`expense`), which must be enabled. This changes GAP-M13-01 from Option A to Option B: the budget is a separate plan; actuals come from posted Accounts entries plus, under D-84/P35.8–P35.9, retained amenity-deposit deductions as non-cash Other income. Held deposit receipts/refunds remain cash movements, not budget income or expense. Admins manage; committee members read; residents see only the EXP-35 summary; guards and housekeeping supervisors have no access. A budget creates no Accounts entry, bill, fund allocation or approval, never blocks or approves spending, and adds no P27 dashboard figure. There are no growth-rate proposals or delegated spending authority (Option C was not chosen).

- `EXP-31` (P42.5) **Yearly budget.**
  - **Year and states:** one budget per society for each financial year (April–March), `Draft` or `Approved`. An admin can discard a draft with a reason; an approved budget is never deleted.
  - **Heads:** each expense category, plus four types of money coming in: maintenance collections (confirmed Billing payments), donations, interest and other income. Amounts are whole rupees, zero or more.
  - **Starting figures:** blank, or **Copy last year**, which fills each head with last financial year's actual figures net of reversals. Under D-84, retained deposit deductions are included in Other income; held receipts/refunds are not budget income. An optional increase or decrease from −50% to +100% (up to one decimal) can be applied, rounded to the rupee. There is no default percentage, and every figure stays editable while in draft.
  - **Spreading across months:** each head is `Equal monthly` (default), `Quarterly` (April, July, October, January), `Half-yearly` (April, October), `First month` (April) or `Month by month` (typed for each month, which sets the yearly total). Rounding remainders go to the last month that receives an amount.
  - **Approval:** an admin marks the draft `Approved` by recording who approved it (`Committee` or `General body`), the approval date (not in the future), an optional meeting or document link and an optional note up to 500 characters. Homeish does not check the approval. Approved figures are locked, with no undo; corrections use EXP-32.
- `EXP-32` (P42.5) **Budget changes.** After approval, an admin records each change as an increase or decrease on one head, with a reason (5–500 characters), the same approval details as EXP-31 and a starting month. The amount is spread equally from that month to March. A decrease may not exceed the head's current plan for those months. A move between heads is saved as one decrease and one increase. A mistaken change is cancelled with a reason (a move is cancelled as a pair), and cancelling is refused if it would leave a head below zero. Both stay in the history. A category created during the year has no budget until a change adds one. The original budget, every change and the current budget are always shown.
- `EXP-33` (P41.3) **Budget against actual.** A **Budget** tab in Accounts shows, for a chosen financial year and an approved budget, the actual figures from posted Accounts entries. Under D-84, it also counts retained deposit deductions as non-cash Other income on the deduction date; this does not create a second cash entry. Held deposit receipts/refunds remain cash-flow movements, not budget income/expense. As on the Statements tab (EXP-21), reversals count in the month they happen and own-account transfers are excluded.
  - **Year summary by head:** original budget, changes, current budget, plan to date, actual to date, difference and % used. Heads with actual figures but no budget show "Not budgeted". The difference is shown in words: for money in, actual minus budget, so above budget is "Better than budget"; for spending, budget minus actual, so a negative figure is "Over budget".
  - **Month by head:** budget and actual for every month.
  - **Monthly cash flow:** money held at the start of the year (cash, bank and deposit accounts, as in EXP-21), any opening balances of accounts added during the year, money in, money out, net for the month and running net. Under D-84, held-deposit receipts and refunds are shown separately but included as actual cash movements; retained-deposit income is a non-cash reclassification and is not included in cash totals. It is labelled as cash flow, separate from budget differences and from any surplus. Months not yet finished use the society's forecast setting: the budget (default), the average of the last three complete months (or fewer, saying how many), or no forecast. Every forecast figure is labelled "Estimate".
  - **Plan to date:** the current plan for the months up to and including the current month.
  - **Downloads:** admins and committee download CSV (protected against spreadsheet formulas) and PDF matching the screen. They are generated when requested and not stored.
- `EXP-34` (P42.2) **Warnings and projections** for spending heads in an approved budget:
  - **Projected year-end:** current yearly budget × (actual to date ÷ plan to date), rounded to the rupee and labelled "Estimate". It shows "Not available" when the plan to date is zero; for a finished year it shows the actual figure. Projected overrun (projected minus current budget) is shown only when positive.
  - **Burn rate:** actual to date ÷ plan to date, shown as a percentage.
  - **Warning levels:** `On track` below the society's Watch level; `Watch` at or above it; `Over plan` above 100% of plan to date, or when the projected year-end is above the current budget. The Watch level defaults to 90% and an admin can set 50%–100% in Accounts settings.
  - Warnings appear on screen only. There are no notifications, and nothing blocks, approves or delays spending.
- `EXP-35` (P41.3) **Budget summary for residents.** When the Accounts setting **Share budget summary with residents** is on (default on) and the year has an approved budget, residents (owners, tenants and family members with active access) see a **Budget** page. It shows each head's current budget, actual to date and % used, and totals for money in and spending. It never shows drafts, change details or reasons, warnings, projections, individual entries or payees, and has no download. When the setting is off or no budget is approved, the page says "No budget has been shared yet".
- `EXP-36` (P40.8b–P40.8c, D-87; approved 2026-11-23; on beta/testdb 2026-11-24) The fund report adds a derived **Reconciled** or **Needs review** status per bank account and month: Reconciled when the month is closed, the opening is not flagged, no suggested split is pending and every deposit is linked with no difference. Admins may type each month's bank-statement closing balance; the difference is shown but does not block, and edits need a reason and keep history. Each fund may have an optional target amount and date, showing progress, gap and a monthly amount needed labelled "Estimate". Labels are Negative balance, Below target, Target met and Behind schedule; there is no score. Admins download a CSV (audited); committee members view on screen.
- **Accounts settings added:** cash-flow forecast method (`Budget`, `Average of last 3 months`, `None`; default `Budget`), Watch level (default 90%) and Share budget summary with residents (default on). Each change is audited.
- Budgets and changes are kept permanently, and every write is audited.

<a id="prd-directory"></a>

Builds on Core unit occupants (owner, tenant, family). **P17 kickoff decisions (approved 2026-11-14):** resident-visible directory shows name and unit by default, phone is hidden unless the person opts in; admins and committee may still see verified contact phones regardless of resident-directory phone opt-in; committee directory access is read-only; guards see the unit for a matched vehicle but never phone; there is no vehicle-per-unit cap; when Core ends an occupancy, directory/vehicle access is deactivated immediately and personal directory data is deleted one year after its recorded `ended_at`, except required audit records. Guard lookup uses the existing standard authenticated-action rate-limit policy. A society's supported maximum size is not yet known, so database-side pagination is required before fetching directory lists. **D-48 (approved 2026-11-14):** when an active resident moves to another unit in the same society, transfer active vehicles and emergency contacts to the new unit, audit each transfer, and require vehicle re-verification; keep visibility preferences attached to the person.

- `DIR-1` Residents manage household membership through Core and add emergency contacts and vehicles (type, registration number, optional sticker/tag number) for their unit; admin can add and verify.
- `DIR-2` Each person controls resident-directory visibility of their name and unit (visible by default) and phone (hidden by default); admin and committee can see verified contact phone data regardless of that directory preference.
- `DIR-3` Guards can search vehicles by registration number to identify resident vehicles and their unit; guards never see phone numbers.
- `DIR-4` Registration numbers are normalised and unique per society among active vehicles.
- `DIR-5` Vehicle and emergency-contact data are deactivated when the occupant moves out and erased after one year; only required audit records are retained.
- `DIR-6` Emergency-contact numbers are visible to the active household, admin and committee; guards do not have directory access (D-46).

<a id="prd-tenancy"></a>

- `TEN-1` A resident or admin raises a move-in or move-out request with date, time window, and lift/loading-bay booking if the society uses it.
- `TEN-2` Tenant move-in requires a rental agreement and consent from any one active owner of the unit, with no admin bypass. Society-configurable police-verification proof is optional/off by default; it is required only when that society enables the requirement. No Aadhaar or other government ID copies may be collected (D-50).
- `TEN-3` Move-out shows a dues clearance check from `billing` when enabled. Any positive outstanding unit balance blocks the normal completion and NOC path; the P51/D-78 conditional handover may proceed only through its separately approved evidence, party-consent and admin-approval rules, with a fresh dues recheck. A failed check blocks for retry. When Billing is disabled, explicitly show **Not checked** and allow the applicable workflow without claiming clearance. An admin issues the NOC PDF. There is no move fee or deposit in this version (D-50, amended for new P51 issues).
- `TEN-4` Approval schedules the move and notifies guards; it does not change occupancy or access. An admin confirms actual completion to atomically add or end the tenant occupancy in Core. Use existing Core invitations, but do not activate the new tenant occupancy before completion. No backdated requests initially; move-out needs no separate owner consent (D-50).
- `TEN-5` In-app agreement-expiry reminders to owner and admin at 30 days, 7 days and expiry. Reuse an existing amenity booking when applicable; do not automatically reserve a lift/loading bay (D-50).
- `TEN-6` P36 summarizes actual move, agreement expiry, required proof and NOC information in existing authorized private move details. A completed historical move is not proof of current occupancy. Committee and guard schedules keep their existing projections; no new identity, agreement or proof fields are exposed there.

**P51 and P35.10–P35.12 transfer and clearance (D-78 — implemented, verified and on beta/testdb 2026-11-22).** TEN-7–TEN-11 are implemented in the existing `tenancy` module. TEN-9 replaces TEN-3's no-override rule and D-50's one-year deletion for newly issued certificates in this scope; existing NOCs retain their original meaning and retention. Nothing in it pays, waives, moves or deletes money owed, and nothing changes Core ownership or occupancy beyond the existing TEN-4 move completion. A society admin acknowledges a warning once per society before using transfer cases, conditional handover or the new certificates. The warning says these records are not legal advice, are not proof of transfer of legal title, and do not replace checking the state co-operative act or the society's bye-laws. Owner UAT, qualified legal wording review, main release and live enablement remain pending.

- `TEN-7` Admins record owner sale/transfer cases for a unit. The outgoing party is one or more current active owners. The buyer is a typed name with optional phone and email, optionally linked to an invited member. Each case also records the received date. Stages move forward only: Received → Documents checked → Committee decision → Dues cleared/handover agreed → Completed, or the case ends as Rejected or Withdrawn with a reason. Each stage records its date, and the screen shows elapsed days. A case is an application tracker only. Completing it does not change who owns the unit in the app, and admins still change Core ownership separately.
- `TEN-8` Admins record one committee decision per case: Approved, Approved with conditions, Rejected or Deferred. Each decision has a resolution reference and date, an optional link to a P23 meeting, and conditions, each with a responsible party, follow-up date and done flag. There are no automatic reminders. A Rejected decision ends the case as Rejected. A case moves past Committee decision only with an Approved or Approved with conditions decision.
- `TEN-9` For both tenant move-out and owner transfer, Billing on and nothing owed counts as cleared. If verified money is owed, the case is blocked unless an admin approves a conditional handover. The handover covers either specific unpaid bills with their amounts (the default) or the unit's total outstanding balance, as chosen in Tenancy settings. It names the party who agrees to pay. For a tenant move-out, the required agreeing parties are the outgoing tenant and the unit owner. For an owner transfer, they are the seller and the buyer. Evidence follows the society setting: an admin note (the default), an uploaded signed agreement, or in-app consent from parties with an account plus an upload for anyone without one. At completion and at issue, dues are checked again. If more is owed than was approved, the action is blocked until a new approval is given. A failed check blocks for retry. With Billing off, the outcome is "Not checked", never cleared. Other open checklist items never block. A handover does not pay, waive or erase the unit balance, which stays with the unit under D-29.
- `TEN-10` Admins issue three certificate kinds. A **Clearance NOC** requires verified no dues. A **Conditional NOC** lists the outstanding amounts as at the check time, the responsible party, the approving admin and date, and the approval reference. A **Not-checked NOC** applies when Billing is off. Each new certificate gets a per-society, per-financial-year number (for example `NOC/2026-27/0001`) and records the issuing admin's name and typed designation, the purpose, the case or move, the parties, the unit and the dues snapshot. The exact PDF is stored and never regenerated or relabelled. A mistake is corrected by issuing a new number and marking the earlier one "Superseded", with a reason. A request is not an issued certificate. NOCs issued before this change keep their wording, missing number and D-50 deletion date.
- `TEN-11` Admins manage. Committee members read case stages, decisions and certificate numbers, kinds and dates, with buyer names but no buyer contact details, agreement files or certificate files. Parties see only their own case, its handover and its certificates: the outgoing owners, the linked buyer member, and for move-out the tenant and unit owners. Guards have no access. Transfer cases, handovers, agreement uploads and new certificates are kept permanently, and edits keep previous values. Uploaded agreements are private PDF/JPG/PNG files of at most 5 MiB each.

**P52 tenancy additions (D-79; implemented on beta/testdb):**

- `TEN-12` Existing P18/Core records remain authoritative. Show derived move progress and a checklist view without duplicating occupancy, tenant identity or deposit records.
- `TEN-13` Optional verification tracking is off by default and stores `pending`, `verified` or `rejected`, plus date and reference only. Agreement type (`rental`, `leave_and_licence`, `company_lease`, `paying_guest` or `other`) and dates may be recorded with the existing P18 move; no full identity copies are collected, and metadata does not establish legal compliance. P18 access and retention continue to apply.

**P18 privacy and NOC policy (D-50, approved 2026-11-15; amended by D-78 for new P51 certificates):** private PDF/JPG/PNG uploads, at most 5 MiB per file, readable only by the tenant, active unit owners and admins. Committee is read-only for request status, not tenant files; guards see unit/date/time/status only. Delete tenant uploads and the original P18 NOC files one year after move-out, or after 30 days for rejected/cancelled requests. New P51 certificates follow TEN-10/TEN-11 permanent issued-document history instead, while old NOCs keep the D-50 deletion rule. Preserve Core occupancy history and financial records; existing audit retention applies. This is a narrow exception to the earlier police-proof storage exclusion, not permission to collect general identity documents.

**Approved NOC template:** "[Society] has no objection to the approved move-out of [resident] from [unit] on [move date]. Dues status at issue: [cleared as of timestamp / not checked because Billing is disabled]. Issued by [admin] on [issue date]. This records the society's move-out approval."

**NOC font boundary (owner-approved D-50 follow-up, 2026-11-15):** preserve all text supported by the installed PDF font, with canonical NFC normalisation; never strip accents or substitute question marks in names/labels. If a rendered field contains unsupported characters, clearly block NOC issuance before upload, without changing the saved names. Full-script font support remains a follow-up; no new dependency is authorised. This applies to the new tenancy NOC, not a behaviour change to existing Billing/Expense PDFs.

<a id="prd-document"></a>

#### 5.10.4 Document Repository (`document`) — P3-4

- `DOC-1` Admin uploads society documents (bylaws, minutes, audit reports, NOCs, circulars) into folders with an audience: all residents, owners only, committee only.
- `DOC-2` Versions are kept; documents are archived, not deleted.
- `DOC-3` Residents can download unit-specific documents issued to their unit (for example a NOC).
- `DOC-4` Access uses signed private-file links; download events are audited for committee-only documents.

**P19 owner decisions (D-51, approved 2026-11-15):** admin-managed folders, seeded with Bylaws, Minutes, Audit reports, Circulars and NOCs, which admins can rename, add and archive. Each folder has one audience: all residents, owners only, or committee and admins. Files are PDF/JPEG/PNG up to 5 MB. **Every** P19 download is audited, not only committee-only documents. Residents cannot upload or request documents. Unit-issued documents are visible to all occupants or owners only, chosen per document; P18 NOCs appear read-only in the unit's documents when Tenancy is enabled. P19 versions are kept, P19 documents are archived and never deleted, and access uses signed private links. P18 NOC files remain subject to D-50 retention and deletion.

**P44 buildable scope (DOC-5–DOC-7, DOC-9, D-75; on beta/testdb 2026-11-22):** The ordinary-record, reminder, NOC, register, amendment and locked house-rule scope is implemented and verified on the beta branch and `homeish-testdb`; owner UAT and main/live approval remain pending. The compatibility rollback reader is no longer needed: D-99 sets the redesign's first live release as the rollback floor. DOC-8 (P44.5, D-86) followed on beta/testdb 2026-11-24. These extend P19 in the existing Documents screens; D-51 remains in force for its existing behavior.

- `DOC-5` Admins maintain source-linked authority, reference, issue and verified expiry/perpetual details for P19 society-folder or unit documents, or available P18 tenancy NOCs, not P14 AMCs. Unknown is not perpetual. Society-local on-screen dates and optional admin-only in-app reminders at 30, 7 and 0 days do not certify legal validity. A missed reminder catches up once at the latest missed milestone; without an active admin, it remains pending.
- `DOC-6` Admins maintain a source-linked governing-document/register index with recorded state and optional clause/page, format, location, custodian and review date. Committee reads ordinary authorized details; physical location and custody are admin-only. No legally required list, interval or completeness claim is supplied.
- `DOC-7` Admins record separately dated, evidence-backed amendment meeting, filing and Registrar-approval facts. Incomplete drafts are allowed; verified milestones require authorized P19, available P18 NOC or P23 evidence as applicable. Retained authorized older or archived P19 evidence may support a historical milestone when clearly labelled as historical. A recorded vote, filing or approval is not an app determination of legal effect.
- `DOC-8` (P44.5, D-86 implemented 2026-11-23, on beta/testdb 2026-11-24; uses the CORE-33 acknowledgement) one admin-only official correspondence, filing and notice/hearing log with the fields in the P44 plan. Evidence must be linked to P19 files uploaded in folders created admin-only and never widened; linked current or archived evidence prevents widening. Unit-issued documents and P18 NOCs do not qualify. This adds an `admin_only` folder audience, changing DOC-1/D-51 only for this log. P43.4 links are optional. Admin-only; optional in-app reminders, off by default, 30 and 7 days before a date. Kept permanently unless the society turns on a data cleanup rule. No court-case tracker, sending, filing, legal advice, penalty or financial action.
- `DOC-9` Admins prepare house-rule text linked to a P19 society-folder source, with recorded approval/effective dates; drafts may be incomplete. Unit documents and tenancy NOCs cannot be rule sources. The selected text limit is 5,000 characters. Build publishing behind a closed gate; actual publication and legal-effect claims wait for applicable qualified legal review and a separately approved unlock. Thereafter an admin publishes explicitly only after verifying the source, approving body as recorded in P23, passed meeting decision and recorded approval/effective dates. The rule follows the source document's audience without exposing restricted meeting evidence; withdrawn and superseded rules remain distinguishable. No penalty amount field, fines or enforcement.

**P44 planning choices (D-75, implemented on beta/testdb 2026-11-22):** Admins edit ordinary records; committee reads ordinary details only when authorized for every linked source. Drafts without linked evidence are visible to both, with a clear warning about sharing; there is no separate private-draft option. Ordinary sources include P19 society-folder and unit documents and P18 tenancy NOCs while available. P19's existing admin/committee access to unit documents remains; committee members can read an NOC-linked record only when independently entitled as its tenant or a current active owner. Corrections, archive and restore need a reason; previous values and custody details are private to admins, while the general audit records who, when and which fields changed without confidential text. Ordinary records and their private history are archived indefinitely for now, including NOC-linked records after the NOC file is deleted; they may retain personal details entered by admins and need retention review before live use. P18 NOC files keep their own deletion schedule and must not be copied to extend it; P19 file retention is unchanged. Case retention follows D-86 (permanent by default, optional data cleanup rule). Reminder settings are separate and off by default for document expiry and, later, cases; no push, email or SMS. A source change flags review, hides affected published rules and retains a clearly labelled last-sourced-date reminder only while the original source remains available. Disabled modules expose no data or related background work; P18 file-retention cleanup remains active. Existing issued file links may remain usable for up to five minutes after access is removed; previously downloaded copies cannot be recalled.

- `DOC-10` (P64.2, on beta/testdb under [D-100: App interaction polish](#d-100) from 2026-12-05) **On-demand Documents forms.** In the existing writable admin workspace, open add/edit folder, edit document details, publish document and publish new version only when requested. The publish forms retain their private file pickers and audience/notification information. Long governance and official-case forms stay in their current page context. Saving closes the form only on confirmed success. A failed save retains values and any usable upload for retry; leaving an unfinished form requires an explicit discard. Audiences, uploads, version history, notifications, download audit and role access are unchanged.

<a id="prd-parking"></a>

- `PRK-1` Admin defines parking slots (level, number, type: car/two-wheeler/visitor/EV) and allocates them to units.
- `PRK-2` Waitlist for unallocated requests in request order.
- `PRK-3` Residents issue visitor parking passes linked to a visitor entry when `visitor` is enabled.
- `PRK-4` Guards and residents report wrong parking with an optional photo; the slot holder and admin are notified.

**P52 parking addition (D-79; implemented on beta/testdb):** `PRK-5` Admins record a parking slot's operational condition (`Available`, `Needs attention`, or `Out of service`). Admins and committee see read-only vacancy and vehicle-count summaries from P20. No vehicle-expiry field, parking fee or change to allocation, waitlist, visitor-pass or existing access behavior is added.

**P52 facilities addition (D-79; implemented on beta/testdb):** `FAC-1` Admins record factual amenity-use or facility-issue activity against an existing P15, P28, P14 or P13 source. Admins and committee see a source-linked report; entries require a source and inherit its retention. Optional P16 data is read-only and follows P16 access. Issues needing service continue through P13. No second booking, asset, service or accounting ledger, and no new charge, is created.

**P20 owner decisions (D-52, approved 2026-11-15):** slot types car, two-wheeler, visitor and EV, each with a label and optional location note. Admins may allocate any number of slots to a unit, with no fees. One first-in, first-out waitlist per slot type; allocating out of order needs a written, audited reason. Admins and the unit's residents may optionally link the unit's directory vehicles to a slot: a car or EV slot holds at most one four-wheeler plus any number of two-wheelers, a two-wheeler slot holds two-wheelers only, and visitor slots are never allocated. Without Directory there are no links. Residents create visitor passes of up to 24 hours, optionally linked to a visitor entry; passes are unavailable when Visitor is off. Wrong-parking reports pick a slot or type a vehicle number and notify the matched unit (slot holder or directory vehicle) and admins; a reporter outside that unit is not told which unit matched. Report photos are kept for 3 days by default (admin-configurable 1–90).

<a id="prd-sos"></a>

Delivered through in-app notifications and Realtime only (D-41); no SMS, WhatsApp, calls or push dependency.

- `SOS-1` Resident raises an SOS (medical, fire, security, other) with one confirmed tap from the home screen.
- `SOS-2` On-duty guards and admin/committee receive an in-app alert that stays visible until acknowledged, with the guard alert sound used for gate alerts.
- `SOS-3` Responders acknowledge, update and close the alert; every step is timestamped and audited.
- `SOS-4` Society emergency contacts (hospital, fire, police, security agency) are listed for all residents.
- `SOS-5` Abuse protection: rate limit per unit and a required close reason. The UI states clearly that Homeish does not replace emergency services.

**P21 owner decisions (D-53, approved 2026-11-15):** residents and guards can raise an SOS (medical, fire, security, other); the unit is attached automatically, with an optional short note. Admins configure recipients: signed-in guards (on by default), admins (on), committee (off) and residents (off, same floor, same block or whole society). There is no on-duty or shift concept; "on-duty guards" means users with the guard role. Delivery is in-app and Realtime only (D-41). Recipients see a persistent banner on any screen until they mark it seen or the alert ends, and guard devices repeat the alert sound every 30 seconds. Acknowledge, update and close are timestamped and audited. Close reasons are Resolved, False alarm, Duplicate, Test and Other, with a note required for False alarm and Other. The raiser may cancel before acknowledgement ("Raised by mistake"). One open SOS per unit and at most three per unit per hour. Emergency contacts are admin-managed and seeded with India 112, 108 (ambulance), 101 (fire) and 100 (police).

<a id="prd-poll"></a>

A native Homeish module ported from the Civic Pulse voting design (D-40). Civic Pulse remains a separate standalone product.

- `POL-1` PUBLIC polls: single or multi-select options, named responses visible to authorized management, a voter may change their selection until closing.
- `POL-2` PRIVATE elections: offices and candidates; only aggregate totals are ever stored or shown; participation is recorded separately from choices (application-level privacy, not cryptographic anonymity).
- `POL-3` Lifecycle: Draft, Scheduled, Active, Completed, Cancelled; the vote is frozen once active; deadlines enforced in the database.
- `POL-4` Entitlement: one vote per unit, cast by the unit's designated voting representative. Owners vote by default; tenant voting is a society setting, off by default (D-42).
- `POL-5` Results shown in-app after completion; management downloads PDF/CSV exports with the Civic Pulse privacy rules (PRIVATE exports list who voted, never choices).
- `POL-6` Zero duplicate, partial or post-deadline ballots, enforced atomically in the database.

**P22 owner decisions (D-60, approved 2026-11-16):** one vote per unit, cast by its representative. The default representative is the unit's active primary occupant if eligible, otherwise the earliest active owner; an admin or an active owner of that unit can choose another eligible occupant, and every change is audited. The voter list and representative names are frozen when a vote is scheduled or immediately activated. Tenant voting is a society setting (off by default, D-42); while a vote is a draft the admin can override it for that vote only, and the vote's value (the override, otherwise the society setting at that moment) is fixed when the vote is scheduled or immediately activated, together with the voter list; family members never vote. A vote covers the whole society by default, or blocks the admin chooses. Everyone living in a voting unit sees the vote and its permitted totals; only the representative votes. Residents see live totals of an open public poll; a private election shows turnout only until it completes. Private elections include "None of the above", which is counted but never wins. The admin can extend the deadline, complete early or cancel (from scheduled or open) with a required reason. Committee members see turnout counts while voting is open (never choices, never names) and results, roster and exports after completion; admins see who has voted once it opens. PDF and CSV exports are for admins and committee, completed votes only, with no email addresses; private exports list who voted, never choices. In-app notifications only: to the representatives when a vote opens, when results are available and when a scheduled or open vote is cancelled. Two years after a vote completes or is cancelled, per-person records (named responses, participation and voter list) are deleted; totals are kept. The load test target is 500 units with 100 concurrent voters.

**P46 official elections (D-81 — approved 2026-11-23; on beta/testdb, not on main or live).** POL-7–POL-11 cover P46.1–P46.3 inside the `poll` module, which must be enabled. Official elections reuse the P22 secret-ballot engine as a separate election type; everyday polls, representatives, tenant voting, exports, notifications and the two-year P22 retention (D-60) are unchanged, and P23 meetings are unchanged. The app counts the votes; the returning officer declares the result. Homeish does not verify the society's law, bye-laws or authority, does not calculate legal deadlines and does not state that a notice, nomination or election is legally valid. Qualified local review is recommended but is not an in-app prerequisite (accepted risk, owner decision 2026-11-19). Admins manage; committee members read management views without the who-voted list; guards and housekeeping supervisors have no access.

- `POL-7` (P46.1) **Switching on and tracking official elections.**
  - Official voting is a `poll` setting, off by default. To switch it on, an admin chooses the society's legal type (`Apartment association` or `Housing co-operative`) and confirms: "Our registered rules allow online voting for committee elections and I am authorised to switch this on." No proof is uploaded. The admin, time and legal type are audited and shown on every election. It cannot be switched off while an official election is between Nominations open and Declared.
  - An election has a title, the snapshotted legal type, and posts, each with a name and number of seats. Stages: `Planning` → `Nominations open` → `Scrutiny` → `Candidates published` → `Voting` → `Counted` → `Declared` → `Closed`; `Cancelled` from any stage before Declared, with a required reason. A post whose accepted candidates do not exceed its seats is not balloted (POL-9); if no post needs a ballot, the election moves from Candidates published to Counted.
  - A schedule list holds activities with an owner, planned and actual dates, status (`To do`, `Done`, `Not needed`) and an optional note. Dates are the society's own plan: the app shows them and never derives legal deadlines or judges notice sufficiency.
  - Notices are links to existing Notice (`notice`) or Meeting (`meeting`) records, or Document (`document`) evidence, when those modules are enabled; there is no second notice system.
- `POL-8` (P46.1b) **Returning officer and other officers.**
  - Each election has at most one returning officer, required before Voting. They may be an active society member (any role) or an outside person invited by email for that election only. A returning officer can never be a candidate in that election. On accepting, they confirm "I am not a candidate and have no conflict of interest", which is audited. A resident returning officer still votes if they are their unit's voter.
  - Admins may also record assistants or observers by name and role only; they get no access and no contact details are stored.
  - An outside returning officer signs in with the existing email code. They see only that election's returning-officer screens, with no resident, billing or other society data, and are never a society member. Their access ends 30 days after the declaration, or when all disputes are closed if later. An admin can revoke or replace a returning officer at any time before Declared, with a reason.
- `POL-9` (P46.2) **Voter list and nominations.**
  - The voter list is built from units with at least one active owner. Each listed unit has one voter: the earliest active owner unless an admin names another active owner of that unit. An admin may remove a unit with a required reason (for example, unpaid dues under the society's rules); the app never removes units from billing data by itself. Tenants and family members never vote. Every change is audited.
  - The list, with voter and unit-label snapshots, locks when nominations open and cannot change afterwards.
  - Candidates always nominate themselves; nobody can nominate another person. Any active owner of a listed unit may stand for one or more posts during the nomination window set by the admin, and may withdraw before it closes.
  - A `poll` setting (off by default) adds supporters: when on, a self-nominated candidate may name a proposer and a seconder from the voter list, who each confirm in the app; nominations without supporters are still accepted. The candidate is never placed on the ballot by supporters.
  - In Scrutiny, the returning officer — or an admin while no returning officer is appointed — accepts or rejects each nomination with a reason for rejection. Accepted candidates are published to all residents.
  - A post whose accepted candidates do not exceed its seats is declared elected unopposed by the returning officer and left off the ballot.
- `POL-10` (P46.2b) **Voting, counting and declaration.**
  - Voting is online in the app only, for the locked voters, between admin-set start and end times. Each voter picks up to the number of seats for each balloted post, or "None of the above", once. Only per-candidate totals are stored, and who voted is stored separately (application-level secrecy, as POL-2; not cryptographic anonymity). Nobody, including admins and the returning officer, can see how a person voted.
  - The returning officer can extend voting or cancel with a reason; an admin can cancel with a reason before Voting. Counting runs automatically at close. NOTA is counted but never wins.
  - Ties are resolved by the returning officer, who records the method (for example, drawing lots) and a reason.
  - When one person wins more than one post, by default the candidate chooses which post to keep within 3 days; each other post then goes to the next-highest candidate for it who is not already elected, never NOTA. If the candidate does not choose in time, or the refill is tied or has no candidate, the returning officer decides and records why. A `poll` setting lets an admin make the returning officer decide in every such case.
  - The returning officer declares the result. A declaration is final in the app and is never edited; disputes are recorded beside it (POL-11).
  - Declared results and turnout are visible to everyone in the society. The who-voted list is visible to admins and the returning officer only; committee members see totals and turnout.
  - In-app notifications go to voters when nominations open and when candidates are published, voting opens and the result is declared; to named supporters for confirmation; and to a candidate who must choose a post.
- `POL-11` (P46.3) **Outside elections, disputes, costs and summary.**
  - Admins can record an election held outside the app (for example, on paper): date, posts, winners, optional vote counts and evidence linked from Documents. It is labelled "Recorded result — held outside the app".
  - Any listed voter may raise a dispute about an official election within the dispute window after declaration (a `poll` setting, default 5 days, 1–30). A dispute has text up to 2,000 characters and an optional private PDF, JPG or PNG file up to 5 MiB. Statuses: `Open` → `Under review` → `Resolved` or `Rejected`, with a required resolution note. Admins and the returning officer see all disputes; the raiser sees their own; committee members see counts only.
  - Admins may link posted Accounts (`expense`) entries to an election, when that module is enabled, to show its total cost. No entry, ledger or approval is created or changed.
  - An election summary on screen and as a PDF, generated on request and not stored, for admins, committee members and the returning officer, shows posts, results, turnout, timeline, dispute count and total cost — never who voted or how anyone voted.
  - Elections, voter lists, who-voted records, nominations, supporter confirmations, scrutiny decisions, tie and post-choice records, disputes and outside results are kept permanently. Ballot choices are never stored.

<a id="prd-meeting"></a>

- `MTG-1` Admin schedules a meeting (AGM, SGM, committee) with agenda, venue/online link and notice period check.
- `MTG-2` Attendance by unit with a quorum indicator.
- `MTG-3` Resolutions can be linked to a `poll` vote when enabled.
- `MTG-4` Minutes and action items with owners and due dates; published minutes are stored in `document` when enabled.

**P23 owner decisions (D-61, approved 2026-11-16):** meeting types are AGM, SGM and committee meeting. By default AGM and SGM invite every active unit and a committee meeting invites the committee members; the admin can change the invitees of a meeting while it is still upcoming — whole society, chosen blocks, chosen floors or chosen units (unit meetings), or chosen committee members (committee meetings). Notice periods are society settings (defaults: AGM 14 days, SGM 7 days, committee 3 days); a shorter notice shows a warning only and does not block or need a reason. Quorum is a society setting shown as an indicator that never blocks: a percentage of invited units present for AGM and SGM (default 33%) and a percentage of invited committee members present for committee meetings (default 50%). Attendance is recorded per unit (per member for committee meetings): the admin marks it, and a unit may attend by proxy, recorded by the admin with the proxy's name and counted toward quorum. During a meeting the admin can open and close self check-in; while it is open, any active owner or tenant occupant (not family members) of an invited unit can mark the unit present once, and the admin can correct or undo any mark. The admin records each resolution's outcome (passed, failed or deferred, with optional for, against and abstain counts); when `poll` is enabled the admin can also create a pre-filled draft poll from a resolution or link an existing poll, and the completed poll's result is shown with the resolution. Admins and committee members can draft minutes; the admin can edit any draft, including one written by the committee, and only the admin publishes. Published AGM and SGM minutes are visible to residents of invited units; committee-meeting minutes are visible to admins and committee members only. When `document` is enabled, publishing also saves a PDF of the minutes in the document repository with the same visibility. Action items have an owner and a due date; a society setting decides whether owners can be any active society member (default) or only admins and committee members. Owners get a notification when assigned and one daily reminder while an item is overdue. Notifications are in-app plus push, to invitees when a meeting is scheduled, rescheduled or cancelled and when minutes are published. Meetings, attendance, resolutions and minutes are kept permanently as society records.

- `MTG-5` (P43.5, owner decision 2026-11-21) Admins and committee members see a read-only **Meeting summary** for the last 6 months, the last 12 months or the current financial year: meetings scheduled, held and cancelled; quorum met; average attendance; resolutions by outcome; action items open, overdue and done; held meetings whose minutes are not yet published; and each person's open and overdue action items with the next due date. It is factual only — no score or ranking. A headline tile also appears on Analytics.

**P45 requirements (MTG-6/7; implemented on beta/testdb 2026-11-22; owner UAT and live enablement pending):**

- `MTG-6` Admins may give each agenda item an optional duration of 1–1,440 minutes. When a meeting start time is set, the app derives advisory item start/end estimates in agenda order. A blank duration leaves that item's end and all later item times unknown; without a meeting start time, no estimates are shown. Estimates never change the scheduled meeting time, block scheduling, or claim legal sufficiency or statutory timing.
- `MTG-7` Admins manage society-shared agenda templates with an ordered list of up to 50 titles, optional descriptions and suggested durations, tagged for one or more meeting types (AGM, SGM, committee). Admins can filter templates by the meeting type, apply one to a draft as an editable copy, and edit or archive/restore templates. If the draft already has agenda items, replacing them requires confirmation. Later template edits or archiving never change agendas already copied into meetings. Committee members remain read-only and cannot manage or use these templates.

<a id="prd-vendor"></a>

- `VEN-1` Vendor directory with category, contact, GST number (optional), documents and a rating from admin/committee.
- `VEN-2` Purchase request with up to several quotes; approval by a society-configured number of committee approvers.
- `VEN-3` Approved purchases create an expense draft when `expense` is enabled.
- `VEN-4` No vendor logins (Section 14.3).

**Owner decisions (2026-11-16, D-54):** one quote is enough below ₹25,000 and three quotes are needed from ₹25,000; the threshold and quote count are society settings, and an admin can override the quote rule with an audited reason. The number of committee approvals is a society setting from 0 to 5 (default 1); with 0, an admin approves alone and the approval is audited. The person who raised a request can never approve it. Vendor ratings are 1–5 stars with an optional comment, visible to admins and committee only.

**P47 vendor additions (D-71 approved for Batch 2 implementation):**

- `VEN-5` Optional vendor PAN (10-character Indian PAN format, stored uppercase), payment terms from 0 to 365 days (0 means due immediately) and onboarded date; a blank terms value uses five days when a bill is created. Blacklisting requires a reason and audit record. Blacklisting warns on new purchase requests and service-request assignment but does not block them or alter past records. PAN is admin-only; existing committee access to other vendor data is unchanged.
- `VEN-6` Admin-managed general vendor contracts record scope, start/end dates, annual value, payment frequency, auto-renewal (a label only), notice days, one optional private document and optional staff-day defaults. **Renew** creates a linked successor; admins may edit a contract with history or terminate it early with a date and reason, and nothing is deleted. Renewal reminders follow the 60/30/7 steps counted back from the notice deadline (end date − notice days), or from the end date when no notice days are set, and go in-app to admins and committee. AMC contracts remain in P14 and are displayed alongside, never duplicated.
- `VEN-7` AMC schedules may record AMC type, an asset type chosen from the asset register's categories, and 1–12 services per year. Space services by `round(365 / services per year)` days from the last logged visit; before any visit is logged, next service remains unscheduled. Existing free-text frequency is not guessed or converted.
- `VEN-8` Admins record one monthly agency staff-day check per contract and month: sanctioned/actual days, shortfall, contracted amount, deduction, payable and bill-raised variance. The contract's default sanctioned days and per-missing-day rate are copied into each check and can be changed there. The rate is applied to the shortfall, capped at the contracted amount; without a rate, an admin may enter a reasoned manual deduction, also capped at the contracted amount. Changing a saved check needs a reason and keeps the earlier values. The check creates no bill or payment.
- `VEN-9` Admins manage work orders linked to an approved P24 purchase request, one non-cancelled work order per request; committee members can view them. Numbers run per society and calendar year (`WO-YYYY-0001`); the record tracks description, value, issue date, optional due date, completion date and status, with days open derived and delay derived only when a due date is set. Description and due date may be edited with history; value and vendor are fixed; status only moves forward (Issued may go straight to Completed), and cancelling needs a reason.
- `VEN-10` Admins manage vendor invoices owed; committee members can view them. At bill creation, the due date is the invoice date plus the vendor's saved payment terms, or five days if no terms are saved; the effective terms are snapshotted. The Due Soon window is seven calendar days through the due date, and overdue begins the following day. Outstanding is the invoice amount less linked P16 cash-book payments; partial payments are allowed. Show payment status (`Pending`, `Partly paid`, `Paid`) separately from the due-state warning (`Due Soon`, `Overdue`); a partly paid overdue bill keeps `Partly paid` and also shows `Overdue`. A bill cannot be manually marked paid or paid outside the existing P16 entry flow. Any unreversed money-out entry from a posted expense can be linked, whatever its payee; one entry may be split across bills and a bill may have several entries, never above the bill's outstanding or the entry's unlinked amount. A reversed entry stays linked but stops counting. An admin may unlink a wrongly linked payment with a reason; the link stays in history but stops counting. Invoice numbers are unique per vendor among non-cancelled bills. A bill can be edited with history until a payment counts; after that it can only be cancelled, with a reason, once no linked payment counts.
- `VEN-11` Vendor/contract summaries show source-linked active vendors, contract value, renewals due (unrenewed general and AMC contracts in Due Soon or Urgent), ratings, open work orders, overdue AMC services and bills owed: society totals on the vendor list and one vendor's figures on its page. Do not add a P27 metric for this summary.
- AMC status changes to Upcoming, Active, Due Soon, Urgent and Expired. Society admins can change the expiry windows on the AMC admin page; defaults are Due Soon within 60 days and Urgent within 30 days, and Urgent must remain shorter than Due Soon. Existing 60/30/7 reminder days do not change. The P27 "Contracts expiring" metric keeps its fixed 30/60-day meaning, and a separate "AMC renewal bands" metric follows the society's windows.

<a id="prd-patrol"></a>

- `PAT-1` Admin defines patrol checkpoints with printable QR codes and patrol schedules.
- `PAT-2` Guards scan checkpoints during a round; missed checkpoints are flagged.
- `PAT-3` Incident reports with category, description, photos and follow-up; serious incidents notify admin immediately.
- `PAT-4` Shift handover notes between guards.

**Owner decisions (2026-11-16, D-55):** admins print an A4 sheet of QR codes, one per checkpoint, each with a short typed code underneath. Guards scan with the phone's built-in browser QR reader (no new library) or type the code. Admins set rounds per shift (for example every 2 hours) with a grace period; a checkpoint not scanned within its round is flagged as missed. Incident severity is low, medium, high or critical; high and critical notify admins immediately. Up to 3 photos per incident, kept 90 days by default (society setting 30–365).

<a id="prd-metering"></a>

- `MTR-1` Admin defines meters (water, electricity, DG/gas) per unit or common area, with a rate per unit of consumption.
- `MTR-2` Readings entered by staff, admin or resident (with photo); readings lower than the previous one need a reason.
- `MTR-3` Consumption charges are added to the next bill when `billing` is enabled.
- `MTR-4` Consumption reports and unusual-usage flags.

**Owner decisions (2026-11-16, D-56):** meter types are water, electricity, DG and gas, per unit or common area. A flat rate per meter type for now; slab rates later. Admins and guards enter readings directly (staff records cannot sign in); residents submit a reading with a photo, and an admin approves it before it is used. Monthly cycle: approved readings up to the bill date are added as a charge on the next bill, and a reading is never billed twice. Utility charges are billed automatically when the monthly bills are generated, with an admin "Run utility billing" action as a catch-up. Each unit gets a separate "Utility charges – Mon YYYY" bill, and the society's round-to-the-rupee setting applies to it.

<a id="prd-analytics"></a>

- `ANL-1` One dashboard for admin and committee: dues ageing, collection trend, expense vs income, request SLA performance, amenity use, visitor trends, and only sections for enabled modules.
- `ANL-2` Aggregate figures only; no personal data beyond what the viewer can already see.

**P27 owner decisions (D-62, approved 2026-11-16):** the product offers a catalogue of summary metrics, two or three per module, each labelled with its module and a short plain description. A metric is shown only while its module is enabled. The admin chooses in society settings which metrics the dashboard shows; the six ANL-1 metrics are on by default (when their module is enabled) and every other metric is off until the admin turns it on. Admins and committee members see the same dashboard, including financial figures, as aggregates only. Trends are monthly for the last 3, 6 or 12 months (default 12); money sections can also show the current financial year (April–March). Figures are totals and buckets only, never lists of units or people, and each section links to its module's screen for detail. Figures are calculated live from the module data each time the page loads (no copied summary tables) and must meet the target scale. Only the admin can export the dashboard as CSV or PDF. The metric catalogue is drafted with the build and reviewed by the owner before release.

**P27 metric catalogue (draft — owner review before release).** ★ marks the six metrics on by default. "Money" metrics can use the current financial year instead of the month range. "Today" metrics are a snapshot and ignore the range.

| Module          | Metric                     | What it shows                                                         | Default | Money |
| --------------- | -------------------------- | --------------------------------------------------------------------- | ------- | ----- |
| core            | Unit occupancy             | Occupied vs vacant units today, and owners vs tenants living in them. |         |       |
| core            | Member sign-ups            | New active members per month.                                         |         |       |
| billing         | Dues ageing                | Unpaid dues grouped by age: 0–30, 31–60, 61–90 and 90+ days.          | ★       |       |
| billing         | Collection trend           | Amount billed vs collected each month.                                | ★       | Yes   |
| billing         | Collection rate            | Share of each month's bills paid in full.                             |         | Yes   |
| expense         | Expense vs income          | Money in vs money out each month.                                     | ★       | Yes   |
| expense         | Spend by category          | Where the money went, by expense category.                            |         | Yes   |
| service_request | Request SLA performance    | Requests resolved within vs after their SLA each month.               | ★       |       |
| service_request | Open requests              | Requests still open, by category.                                     |         |       |
| service_request | Time to resolve            | Average days from raised to resolved, per month.                      |         |       |
| amenity         | Amenity use                | Confirmed bookings per amenity over the selected months.              | ★       |       |
| amenity         | Booking cancellations      | Cancelled vs confirmed bookings per month.                            |         |       |
| visitor         | Visitor trends             | Visitor entries per month.                                            | ★       |       |
| visitor         | Busy gate hours            | Visitor entries by hour of day over the selected period.              |         |       |
| delivery        | Deliveries                 | Deliveries received per month.                                        |         |       |
| delivery        | Uncollected deliveries     | Deliveries still waiting at the gate today.                           |         |       |
| staff           | Staff attendance           | Share of expected staff days marked present, per month.               |         |       |
| staff           | Active staff               | Active staff by type.                                                 |         |       |
| housekeeping    | Supplies used              | Housekeeping supplies issued per month.                               |         |       |
| housekeeping    | Low stock                  | Items at or below their reorder level today.                          |         |       |
| amc             | Contracts expiring         | AMC contracts ending in the next 60 days.                             |         |       |
| amc             | AMC renewal bands          | AMC contracts in the society's Urgent and Due Soon windows today.     |         |       |
| amc             | Service visits             | AMC visits completed per month.                                       |         |       |
| notice          | Notices published          | Notices published per month.                                          |         |       |
| notice          | Notice read rate           | Average share of recipients who opened a notice, per month.           |         |       |
| directory       | Registered vehicles        | Active vehicles by type.                                              |         |       |
| directory       | Vehicles awaiting check    | Vehicles waiting for verification today.                              |         |       |
| tenancy         | Move-ins and move-outs     | Completed move-ins vs move-outs per month.                            |         |       |
| tenancy         | Pending tenancy requests   | Move requests waiting for a decision today.                           |         |       |
| document        | Documents added            | Documents published per month.                                        |         |       |
| document        | Document downloads         | Document downloads per month.                                         |         |       |
| parking         | Parking occupancy          | Allocated vs free parking slots today.                                |         |       |
| parking         | Parking reports            | Parking complaints raised vs resolved per month.                      |         |       |
| sos             | Emergency alerts           | SOS alerts raised per month.                                          |         |       |
| sos             | Alert response time        | Average minutes until an alert was acknowledged, per month.           |         |       |
| vendor          | Purchase requests          | Purchase requests by status.                                          |         |       |
| vendor          | Approved purchases         | Value of approved purchases per month.                                |         | Yes   |
| patrol          | Patrol completion          | Checkpoints scanned vs missed per month.                              |         |       |
| patrol          | Incidents                  | Incidents per month by severity.                                      |         |       |
| metering        | Utility consumption        | Consumption per meter type per month.                                 |         |       |
| metering        | Readings awaiting approval | Resident readings waiting for an admin today.                         |         |       |
| asset           | Assets                     | Active assets by category.                                            |         |       |
| asset           | Warranties expiring        | Assets whose warranty ends in the next 90 days.                       |         |       |
| home_services   | Service providers          | Visible providers by category.                                        |         |       |
| home_services   | Provider ratings           | Average rating and number of ratings per category.                    |         |       |
| poll            | Votes held                 | Votes completed per month.                                            |         |       |
| poll            | Voting turnout             | Average turnout of completed votes, per month.                        |         |       |
| meeting         | Meetings held              | Meetings held per month by type.                                      |         |       |
| meeting         | Meeting attendance         | Average share of invitees present, per month.                         |         |       |
| meeting         | Action items               | Open, overdue and done action items today.                            |         |       |

#### 5.10.13 Later-wave modules and enhancements (P5)

- <a id="prd-asset"></a>**Asset Register (`asset`, P5-1):** common assets (lifts, pumps, generators, CCTV) with location, purchase/warranty details, AMC link and maintenance history.
- <a id="prd-community"></a>**Resident Community & Marketplace (`community`, P5-2):** moderated discussion groups, buy/sell/give-away and lost-and-found listings; admin moderation, reporting and removal; no payments.
- <a id="prd-event"></a>**Events & RSVPs (`event`, P5-3):** event announcements, RSVP with guest count, optional contribution recorded as a billing charge when enabled.
- <a id="prd-home-services"></a>**Home-Services Directory (`home_services`, P5-4):** society-curated local service providers (plumber, electrician) with resident ratings; no provider logins or bookings.
- <a id="prd-sla-escalation"></a>**SLA escalation (P5-5, `service_request`):** requests past their SLA escalate to the next level (admin → committee, D-59) at configurable intervals.

**Owner decisions (2026-11-16, D-57 to D-59):**

- **Asset Register (D-57):** each society defines its own asset categories. Admins add and edit assets; committee members can view; residents and guards cannot see the register. Maintenance history combines entries recorded by hand with AMC service visits, which are shown only when `amc` is enabled. No depreciation.
- **Home-Services Directory (D-58):** admins add providers directly; committee members can suggest a provider, which becomes visible to residents only after an admin approves it. Residents rate a provider 1–5 stars, one rating per resident per provider, which they can change, with an optional short comment; an admin can hide a comment. Other residents see comments without names; admins and committee members see who wrote each rating. A hidden comment still counts in the average, but its text is visible only to admins and to the resident who wrote it.
- **SLA escalation (D-59):** when a request misses its SLA it escalates to admins; if it is still open after a further number of days (default 2, set per category) it escalates to the committee. Escalation runs with the existing daily job, so steps count in whole days. Every escalation always creates an in-app notification; each society's admin chooses whether an email is also sent (so the choices are in-app, or in-app plus email), so a failed email never loses an escalation. If a society has no committee members, the committee escalation is still recorded and nobody is notified. Each escalation adds an entry to the request's timeline, and the resident who raised the request can see that it was escalated (no separate notification and no recipient names). There is no assignee step: escalation starts with admins. The committee wait counts from the day the request escalated to admins.

**Owner decisions (2026-11-17, D-63):**

- **Events & RSVPs (D-63):** see §5.10.13 for the approved event and RSVP rules, including audience-change withdrawals, full refunds and notifications.

**Owner decisions (2026-11-17, D-64):**

- **Resident community & marketplace (D-64):** see §5.10.13 for the approved moderation, mute, listing expiry and notification rules.

- <a id="prd-multilanguage"></a>**Multi-language (P5-6, Core; D-66):** English and Hindi for all society-facing screens, including resident, guard, admin, committee and housekeeping supervisor journeys, login/registration, account settings, navigation, validation, error/empty states and accessibility labels. Gujarati, Kannada, Tamil, Telugu and Bengali (Bangla) are recorded as possible future Pro languages, not implemented or scheduled features (D-90). User-entered content, names, addresses and identifiers are not translated or transliterated.

**P33 owner decisions (2026-11-17, D-66; approved scope, not implementation):**

- **Boundaries:** developer console and technical logs, public marketing/privacy pages and the browser-only synthetic demo illustration remain English. The working demo (D-97) follows the normal language rules above, and its made-up records include Hindi text. Stored in-app notification text, push messages, emails including authentication emails, PDFs, CSV exports and printed documents remain English in this build. Translate surrounding controls and explain English-only outputs where needed; never rewrite historical messages or documents.
- **Selection:** default English, with no automatic browser-language switching. A visible selector before login and in account settings offers English and, when allowed by D-67, Hindi. Save a signed-in person's preference to their profile across devices, roles and societies. Keep an explicit signed-out/shared-gate device choice separately; it must not overwrite another guard's account preference. Keep the current page; confirm before switching with unsaved form changes. If saving fails, retain the previous language and show a clear error.
- **Formatting:** use 0-9 digits, Indian number grouping, INR/rupee amounts, translated month names and a 12-hour clock. Preserve existing society time-zone rules, calculations, stored values, identifiers and technical error/reference codes.
- **Translation and resources:** locally AI-drafted, plain Hindi is approved for local/beta review, not professionally reviewed or approved for live societies. Use typed dictionaries and existing React/Intl tools, a forward-only profile-preference migration and existing settings/routes. Official locally bundled Noto Sans Devanagari font files with their SIL Open Font License 1.1 are approved. No new npm dependency, translation vendor, paid service or route structure is approved. Missing translations must fail checks, not silently fall back to English.
- **Release boundary:** owner language review and explicit approval are required before enabling Hindi for live societies. Implementation, commits, pushes and hosted migrations still require their own approval.
- **Language availability gate (D-67):** English is always available. Hindi requires both the developer-enabled Language Support module and an admin-enabled society setting; both are off by default. Admins can change the society setting, while committee members can only view it. Disabling either gate makes signed-in society screens use English without changing saved preferences. Signed-out device choice remains separate.
- **Future regional languages (D-90; deferred, no implementation or planning):** Gujarati, Kannada, Tamil, Telugu and Bengali (Bangla) may be considered for a future Pro version if enough societies show interest and willingness to pay. They are not available, promised or assigned to a phase. Do not treat staged font assets as working language support. Reconsideration requires owner-approved product scope, translation review, accessibility review, technical design and a separate implementation/release decision.

- **Multi-society overview and operators (P5-7, Core) — deferred (D-65):** not planned for now; the need is not yet confirmed. The scope options and open questions are kept in [deferred-features.md](roadmap/deferred-features.md#multi-society-overview-and-operators-was-p34). Users with memberships in several societies keep using the existing society switcher (DESIGN 11.2).

**P35 core additions (D-71 approved 2026-11-20 for P35.1–P35.7 and P35.13):**

- `CORE-19` Society reference profile: name, address, city, contact email and contact phone are shown from the existing society record, not copied; one profile record per society stores only the new reference fields. Missing values show "Not added", never zero. Admins edit the profile; committee members see ordinary fields, including office-bearer names. Society PAN, bank identifiers and office-bearer personal mobile numbers are admin-only. Bank details are limited to bank name, last four account digits and IFSC; no full bank account number or unsupported value is collected.
- `CORE-20` Office bearers: admins type the chairman, secretary and treasurer names and mobile numbers; the mobiles are admin-only.
- `CORE-21` Advisory setup checklist: the required fields are name, society type, registration number and date, address, city, state, PIN, official email, phone and financial-year start. Registration authority, statutory members and auditor are required only when the society type is Co-operative housing society. The checklist never blocks any action.
- `CORE-22` Capability adoption tracker: one row per Homeish module from the module registry, with status (Not started, Exploring, In use, Mastered), priority (High, Medium, Low), responsible owner, review date and notes. Admins edit; committee members read. Each row shows whether the module is switched on or off for the society, read-only (MOD-7). It does not track usage, enable or toggle modules, or grant access.
- `CORE-23` Action plans: a society may have many named, standalone action plans; admins and committee members create, edit and see all of them. Admins alone may remove tasks with confirmation and a reason; the task row and audit remain, removed tasks disappear from normal lists and summaries, and linked meeting actions are untouched. A new plan may optionally start from a sample plan of the toolkit Foundation/Systems/Growth tasks, all editable. A task owner may be any active society member, including residents; an owner who is not an admin or committee member can only view their own assigned tasks (view-only). Assigning a task sends the owner an in-app notification; there are no overdue alerts. Evidence links continue to obey the source file's existing access rules. Plan and task saves retain an accessible success message after closing their form. Task labels use “Responsible person” and “Work held up”, with contextual Hindi rather than property/security wording.
- `CORE-24` Help: about 25 app-authored articles in English and Hindi, searchable and filtered by role and module, covering only features that are built and enabled for the society. Hindi articles are shown only when Hindi is available to the society (D-67); otherwise English only. There are no personal notes, new CMS or search service.
- `CORE-25` Letters: admins and committee members can make 11 letter types: dues reminder, dues final notice, member welcome, complaint acknowledgement, rule-violation warning, hall booking confirmation, vendor work order (from P47 work orders), water/power shutdown, general circular, festival/event announcement and annual newsletter. Each letter is pre-filled only from records that user may already see, its text is editable before download, and it is previewed and then downloaded as an English PDF using the existing PDF rendering. The PDF is not stored and no sending channel is added; a log entry records who made which letter type, for which record and when.
- `CORE-26` Dues reminders and final notices use neutral, factual wording with no penalties or legal threats. Any other statutory or rights-affecting wording needs separate legal approval before use.

**P53 core additions (D-71 approved 2026-11-20 for P53.2–P53.3):**

- `CORE-27` Admins record and edit member contacts that are not service requests; committee members read only. Fields: date, optional unit, type, channel, direction, summary up to 300 characters, admin/committee handler, optional follow-up date, Open/Follow-up/Closed status and an optional link to an existing request instead of a copy. Residents never see entries; changes are audited. An entry is not proof of delivery or receipt. Saves retain an accessible success message after closing their form. Entries are deleted three years after closing.
- `CORE-28` Communication dashboard: a separate admin and committee page, not a P27 metric, showing one month's figures counted only from app records: notices posted, removed and planned; meetings scheduled; events published; SOS alerts raised; service requests received and resolved with average days to resolve (P49.3 definitions); and contacts logged, closed, open and follow-ups overdue. Sections for disabled modules are hidden. No totals are typed in, and channels the app does not store (WhatsApp, paper notices) are not counted.

**P36 unit records (approved for local implementation):**

- `CORE-29` Admins can draw each building (block) as a layout of floors (Ground, up to 99 floors above and 5 basements below) with up to 20 spots per floor. A spot is a unit spot, parking, amenity, shop/commercial, service room or blank gap; a floor can instead be one whole-floor parking, amenity, shop or service space, and a unit spot can be a duplex spanning the floor above. Adding a building from the layout creates the block. In Unit 360, admins place an existing active unit on a free unit spot, which also sets its block and floor; any later block or floor change removes the placement. Spots with placed units cannot be removed or retyped, and a block with placed units cannot be archived. Committee members can view layouts read-only. The layout is not to scale, does not create units and does not imply occupancy.
- `CORE-30` The admin-only Unit 360 workspace shows current Core occupancy and live records from enabled, authorized modules; unavailable information is not zero or cleared. Admins can record carpet, built-up and optional balcony/terrace area in square feet with a source and dated verification history. New or corrected measurements start Pending; admins can mark them Verified or Re-measure. The measured areas never replace the billing area.
- `CORE-31` Admins can manually record one open vacant or locked follow-up per unit, with start date, assigned society admin, optional inspection date and next follow-up date. Edits and closure are audited. Closed follow-ups are kept for 12 months; recurrence opens a new record. Do not collect contact details, reasons or free-text notes, or change occupancy, access or billing.
- `CORE-32` (P36.7a–P36.7b, D-85; approved 2026-11-23; on beta/testdb 2026-11-24) Admins record and close a unit **handover** for a tenant move-in, tenant move-out (linked to TEN-4), owner transfer (linked to P51) or a standalone check on any unit. A society-edited checklist (starting with keys, access cards, parking sticker, meters and fittings) is copied when the handover is created; each item is answered Yes, No or N.A. with an optional note. Meter readings link existing approved P26 readings or are recorded through the normal P26 flow. Optional private photos or documents (JPG, PNG or PDF, up to 5 MiB). The parties may acknowledge, which never blocks closing. Completing a move-out or P51 case with an unfinished handover shows a warning, and the override is audited. Admins manage; committee members see a summary without photos; parties see their own; guards have no access. Handovers are kept permanently with their history and never change occupancy, ownership, bills, dues or NOCs.
- `CORE-33` (P43.4, D-86 implemented 2026-11-23; on beta/testdb 2026-11-24) Admins keep a **compliance register** of society obligations they enter from their own sources (title, authority, frequency, due date, responsible member, status, completion date, optional evidence file and note), with history. Before first use an admin acknowledges once per society that the register is not legal advice or certification; legal review is recommended, not required. Committee members read. The app does not decide which obligations apply or calculate legal deadlines.

**Navigation and workspace consolidation (D-91 approved 2026-11-24, details D-93; P54–P56 locally implemented, not released):**

- `CORE-34` Menus are grouped by topic (DESIGN 5.3): seven admin groups and, after the four phone tabs, four resident groups. Phone tabs are fixed per role (resident Home, Visitors, Bills, Requests; admin Dashboard, Visitors, Billing, Requests), not the first four menu entries. Grouping changes no page, permission or module setting; disabled or unpermitted pages and empty groups are hidden. Each admin group has a group page listing its switched-on features; a feature shows a count only when something is waiting for action (for example payments to confirm), never a plain total. **Sidebar refinement (owner approved 2026-12-05):** use one group heading, linked only where a group page already exists, with a separate arrow as the only expand/hide control. The current page's group opens on navigation, may be collapsed manually and keeps its heading highlighted while collapsed; other groups retain their state. No new group pages; the More list keeps its single headings. See DESIGN 5.3. _Amended by D-96 (CORE-44): each feature may also show one short status line._
- `CORE-35` A person who is a resident and also an admin or committee member in the same society switches between "My home" and the society work area with one place picker in the top bar. The work-area entry uses the society's own name for its managing body (CORE-40). The same picker replaces the separate society switcher for people in several societies, so there is one switch for society, place and flat. After sign-in a person lands where they were last on that device; the first time, people with a work role land in the work area. Each person can set a fixed starting place in their profile instead. People with only one of these roles and one society never see the switch. Switching never merges data: resident pages show only their own flat's records, society pages show the society's.
- `CORE-36` (P56) A resident linked to two or more flats sees one flat at a time by default and switches flats in the same place picker. Every resident page tied to a flat follows the chosen flat: bills, payments, visitors, deliveries, requests, household, vehicles and meters. In their profile they can change this default to "all my flats together", where each item is labelled with its flat. The choice belongs to the person, not the society.
- `CORE-37` Dashboards and resident Home show quick-action tiles. Default tiles per role (admin, committee, resident) are set by the developer in the developer portal for all societies, and the developer may override them for one society (P54.12). The starting admin defaults are Post a notice, Record a payment, Generate monthly bills, Add an expense and Create a poll; the resident defaults are Pre-approve a guest, Pay or view my bill, Raise a request and My household. Changing a default never changes the tiles of a person who has pinned their own. Each person can pin up to 8 tiles, remove, reorder and reset to the default (P55.3); phones show the first 4. Tiles show only actions the person is allowed to do in enabled modules; a pinned action that later becomes unavailable is hidden, not shown disabled. The same list feeds the top-bar **+** quick-create menu, which lists every action the person may do.
  - **Dashboard content (P54):** the admin dashboard shows four figures (Visitors today, Open requests, Collected this month, Outstanding); overdue requests, overdue flats and payments to confirm appear in Needs attention, and visitors still inside stays on the Visitors page. **Coming up** lists the next 7 days, at most 5 items, from meetings, events, bill due dates, amenity bookings, AMC renewals and poll closing dates, each only when its module is on; residents see society dates plus only their own bookings and dues. The activity feeds stay at the bottom of both pages.
  - **Graphs (P54.8):** admin: maintenance collected per month for the last 6 months, from the existing monthly collection report. Resident: water use when metering is on, otherwise their own bill amounts for the last 6 months; no graph when neither module is on. A resident can switch between the graphs available to them on the graph card, and the choice is remembered for them.
  - **Guards and housekeeping supervisors** get the same look, a greeting band, their own quick-action tiles and Coming up, while keeping their big-button gate flow and screens.
- `CORE-38` (P55.6) Admins and committee members see a read-only **feature list** of every Homeish module with a one-line description and whether it is switched on for their society. On switched-off modules, admins (not committee members) can press "Ask for this feature" and add an optional note of up to 500 characters. The request reaches only the developer portal, which shows a count of new requests; no email is sent. A society may send any number of requests, including repeat ones for the same feature. Each request records who asked and when and has a status of New, Agreed or Declined, set by the developer and shown to the admin on the feature list. The developer decides offline with the society (it may be an upgrade or a paid feature). Nothing on this page switches a module on or off (MOD-1, MOD-7).
- `CORE-39` (P55.5) A new society's admin dashboard shows a **Getting started** card with seven steps, each shown only when its module is on: society details filled (name, address, contact; CORE-21), towers and flats added, at least one guard added, residents joined, UPI payment details added, at least one committee member added, and a bank or cash account with an opening balance added. "Residents joined" is done when at least 75% of flats have one joined resident; the developer can change this percentage per society in the developer portal. Each step ticks itself from real records and links to where it is done; nobody ticks a step by hand. The card goes away when every step is done, or when the admin hides it; the admin can bring it back from Settings. It covers only what the society does for itself. The developer portal keeps a separate onboarding record per society (P55.8), which admins never see (MOD-7): agreed modules, go-live date, contact person's name, phone and email, private notes of up to 1,000 characters, a stage (Agreed, Setting up, Live or Paused) and the admin's Getting started progress, read-only. The contact details are visible only to the developer, can be edited or cleared at any time, and are deleted with the society. The adoption tracker (CORE-22) stays a separate page.
- `CORE-40` (P54.13) Each society names its own managing body. The admin chooses it in Settings from Association, Committee, Managing committee or Board, or types their own word or phrase of 1–24 letters or spaces. The default is "Association". The name appears in the place picker and wherever screens say "Committee". It changes wording only, not roles or permissions, and every change is audit-logged. Like the custom unit label (CORE-17), it is the society's own decision (MOD-7).
- `CORE-41` (P55.1) A search box in the top bar finds pages and actions for everyone, filtered by permission and switched-on modules. Admins and committee members can also find people, flats and vehicles by name or number. Guards can find flats and vehicle numbers only, never phone numbers. Residents search pages and actions only. Record results follow the same access rules as the pages they open and never reach across societies.
- `CORE-42` (P55.7) A read-only society **calendar** appears in both My home and the work area. It shows only dates already held by meetings, events, amenity bookings and bill due dates, so nothing is entered twice. Residents see society-wide dates plus only their own bookings and dues. Each date opens its source record.
- `CORE-43` (P56) **Bulk import** uses one shared flow: download a CSV template, upload, preview every row with its errors, then save all rows or none. Each upload is recorded in the audit log and limited to 2,000 rows. CSV is the only file type; Excel users choose "Save as CSV". Imports cover flats/units and residents (upgrading today's CSV imports), opening dues, vehicles, staff and assets. Each opening-dues row becomes one charge on that flat named "Opening dues as on <date>", payable and waivable with a reason like other charges (BIL-4), and shown as its own line in reports rather than as that month's billing; a society can import opening dues only once, then that import locks. Admins import from their own pages. The developer can also import for any society from the developer portal through the portal's own server actions (not admin screens, MOD-7), and these imports are recorded as the developer's in the audit log.

**Everyday polish and admin confidence (D-96 approved 2026-11-25; P58/P59 verified locally, P60 implemented locally):**

- `CORE-44` (P58.1) Each feature tile on an admin group page may show **one short status line** under its name, for example "₹42,000 collected this month", "Last notice 2 days ago" or "3 visitors inside now". The waiting-for-action count from CORE-34 stays. A status line uses only figures the person may already see on that feature's own page, respects switched-on modules and permissions, and is left out (not shown as zero or an error) when the figure cannot be read. P58 starts with Billing, Notices and Visitors; other useful lines remain future release work.
- `CORE-45` (P58.2) **Done screens.** After two actions, the person sees a result screen (DESIGN 6.11) instead of a plain message: **Admin publishes a notice** (what was posted, who it reaches, and View notice, Post another and Back to Notices) and **Admin generates bills** (how many bills, for which month, total amount, and View bills and Back to Billing). A scheduled notice says when it will go out. No new Share reminder action is added. Other candidates are recorded for later in the deferred-features register.
- `CORE-46` (P59.4) **Undo a settings change.** For 30 days, an admin can undo a change to an admin-editable society setting from the change history (LOG-9): only the latest change to that setting, only when nothing changed it since, and only when the admin may still edit that setting (MOD-8). Undo restores the previous value through the existing module-specific settings function and writes a normal audit event. Undoing an undo is allowed under the same rules. Undo never applies to money, payments, bills, messages or notifications already sent, people or roles, modules, or UPI/payment details; the latter are history-only to avoid sending money to a previously used destination.
- `CORE-47` (P59.5) **Role preview.** An admin can open a read-only picture of what a Guard, a Resident, a Committee member or a Housekeeping supervisor sees in their society: the menu, phone tabs, Home tiles and which actions are available, built from the same registry, permission maps and switched-on modules. It shows no real person's data and nothing in it can be opened, pressed or saved. It never signs the admin in as anyone else.
- `CORE-48` (P60.1) **Reports hub.** One page in the admin work area lists every existing report and export (for example monthly collection, dues follow-up, as-of collection, expenses, visitor log, CSV exports) with a one-line description, each linking to its existing page. Only reports the person may open in switched-on modules are listed. It adds no new report.
- `CORE-49` (P60.3) **What's new.** The developer writes short release notes in the developer portal (title, a few lines, optional link to the related page, publish date). Admins and committee members see them in-app on a What's new page with an unread dot; no push notification and no email. Posts can be edited, withdrawn and explicitly republished by the developer; every title/body/link/publish change is audit-logged.
- `CORE-50` (P60.5) **"+" on phones.** On phones, the quick-create **+** (CORE-37) moves from the top bar into the bottom tab bar for roles that have a tab bar; on laptops it stays in the top bar. The compact bar keeps the first three fixed role tabs, places **New** in the freed fourth slot and puts the former fourth tab into More. Guards and housekeeping supervisors, who have no tab bar, keep it where it is today.

**Look and gate contact (D-98 approved for planning 2026-11-26; P62 on beta/testdb before the P61 seed and UAT, owner UAT pending):**

- `CORE-51` (P62.6, on beta/testdb) **Light or dark look.** Everyone can choose **Light**, **Dark** or **Same as my phone** on their profile page. The public homepage also has a two-option **Light / Dark** switch, approved 2026-12-06 under [D-101](#d-101); it does not offer **Same as my phone**. The homepage switch saves the explicit choice in the same device-only theme cookie. To return to **Same as my phone**, choose it on the profile page. A new person starts on Same as my phone; guard and housekeeping screens start on Light, because dark screens are harder to read in sunlight, and can be switched. The choice is saved on the device only, not in the database, so it is set again on a new phone or browser. It changes appearance only (DESIGN 2.6, DD-13); every screen, status and amount reads the same in both.
- `CORE-52` (P62.8, on beta/testdb) **Call the gate.** An admin can save up to three named gate or security desk phone numbers (for example Main gate, Back gate) with the society's gate settings. Each change is audited. Residents then see a **Call gate** button on their Home and Visitors screens, and admins, committee members and housekeeping supervisors see it on their Home; guards do not. Pressing it opens the phone's dialler (a normal `tel:` link); with more than one number the person picks which gate. Nothing is routed through Homeish: no intercom, call masking or phone provider (D-41, §14.3).
- `CORE-53` (P62.16, on beta/testdb from 2026-12-03) **Jump to anything.** Admins and committee members can press **Ctrl+K** (**⌘K** on Mac) or the search button in the top bar to open a quick-jump box, type a few letters and go straight to a screen, a quick action (for example New notice), a selected unit or a resident by name in their own society (names only where that person can already see the residents list; owner, 2026-12-02). Selecting a unit or resident must open that record, not only its general list. It lists only what that person can already open with the modules switched on for the society; it gives no new access, changes no data and searches no other society. Arrow keys choose and Enter opens. Built from the existing workspace catalogue in the BoardUI Command Palette pattern (DESIGN DD-15). The current beta implementation can route unit and resident results to general list pages; selected-record navigation remains an acceptance gap.
- `CORE-54` (P62.19, on beta/testdb from 2026-12-03; owner UAT pending) **Society contact and app footer.** Residents, admins, committee members and housekeeping supervisors see the current society's contact details (name, address, city, email and phone, showing only the values the developer has saved) with links to **Help** and the **Privacy policy** and the credit line "Homeish by Abhishek Patel". On laptops and other wide screens this is a footer under the page, with Help and Privacy policy in one centred row; there the top bar also shows the Homeish logo with the society's name under it in place of the tagline (owner, 2026-12-06). On phones and tablets, where the bottom tab bar shows, it sits at the end of the **More** list so it never competes with the tab bar, and Help is not listed twice there. The phone opens the dialler (`tel:`) and the email opens the person's mail app (`mailto:`). It follows the place picker, so it always shows the society being viewed, and it reads only the society record that members can already see. Guard screens and the developer console have no footer. If the details cannot be loaded, the links still show and the contact block is left out, never shown as blank values. No new setting, table or permission.

**App interaction polish (P64, on beta/testdb under [D-100](#d-100) from 2026-12-05):**

- `CORE-55` **Consistent day-to-day interactions.** Use Homeish confirmations for the shared action-form flow, preserve the main list action and group additional actions in one named menu on applicable rows. Warn before losing meaningful unsaved edits, and use a brief success message only for low-risk saves. Errors and important results stay visible. Show a matching loading placeholder when a page actually waits for server data; leave static pages alone. Existing access, safeguards, guard gate and SOS workflows stay unchanged.

<a id="prd-major-works"></a>

#### 5.10.14 Major Repairs & Redevelopment (`major_works`) — P50

**P50 major repairs and redevelopment (D-82 — implemented 2026-11-23; on beta/testdb, not on main or live).** MWK-1–MWK-8 cover P50.1–P50.6. This is a new optional module, off by default. It needs no other optional module and links to Accounts (`expense`), Vendors (`vendor`), Meetings (`meeting`) and Polls (`poll`) only when those are enabled. Admins change records. Committee members read every record and score quotes. Residents see only the repair-project list (MWK-1) and, for owners, their own unit's consent status (MWK-7). Guards and housekeeping supervisors have no access. Homeish never approves work, creates a bill, levy, receivable or Accounts entry, verifies or endorses a developer, or states that a legal consent threshold is met. Qualified local review is recommended but is not an in-app prerequisite (accepted risk, owner decision 2026-11-22).

- `MWK-1` (P50.1) **Repair projects.**
  - A project has a title (up to 120 characters), location, category (the EXP-30 list), priority (`Low`, `Medium`, `High`, `Urgent`), estimate, planned start and end dates, actual start and end dates, progress % (0–100) and notes up to 2,000 characters. It may link to the EXP-30 forecast item it started from.
  - Status: `Planned` → `Quoting` → `Approved` → `In progress` → `Completed`; `On hold` from Quoting, Approved or In progress and back; `Cancelled` from any status before Completed. On hold and Cancelled need a reason.
  - Moving to Approved records the approval the society gave elsewhere: an approving body (`Committee`, `General body`, `Other`), date and an optional link to a passed Meetings resolution. The app records it and never approves anything itself.
  - Residents (owners, tenants and family) see each project's title, location, status, progress and planned dates — no money, quotes, audits, files or notes.
- `MWK-2` (P50.1) **Budget and spend.**
  - Each project has a budget source. `Typed` (default): the admin types the approved budget. `Linked sanctioned work`: the admin links one P40.4 sanctioned-work record (EXP-15), whose amount becomes the budget. Switching keeps the typed amount in the history, and the screen shows any difference.
  - Spend so far comes only from posted Accounts entries. In Typed mode, admins tag posted expense entries to the project. Tags across projects cannot exceed an entry's amount, and reversals reduce them. In Linked mode, spend is the sanctioned work's linked spending, and any project tags are kept but not counted.
  - When Accounts is off, the budget still shows, and spend shows "Not available". Overspend shows a warning and never blocks anything.
- `MWK-3` (P50.1b) **Structural audits.**
  - Admins record each structural audit: date, auditor name, findings summary up to 2,000 characters, rating (`Fine`, `Minor repairs`, `Major repairs`, `Unsafe`), an optional private report (PDF, JPG or PNG, up to 10 MiB), repair status (`Not needed`, `Pending`, `In progress`, `Done`) with optional linked projects, and the next due date.
  - Admins get an in-app reminder 30 days before the latest audit's next due date, and once on the day it becomes overdue. Audits are kept permanently. A wrong audit is voided with a reason, never deleted.
- `MWK-4` (P50.2) **Quotes and committee scoring.**
  - A project holds up to three quotes. When Vendors is enabled, the admin may link one vendor purchase request, and its live quotes are shown (P24); otherwise, or in addition up to three in total, the admin types quotes: vendor name, amount, scope note and an optional private file. Each quote has a "Like-for-like scope" tick. The app shows the lowest, the highest and each quote's % above the lowest.
  - Admins and committee members set 2–8 criteria with whole-number weights totalling 100, until the admin opens scoring; the criteria then lock. While scoring is open, each admin and committee member privately scores each included quote 0–10 per criterion and may change their scores. After the admin closes scoring, everyone with access sees each quote's weighted average (0–10) and how many people scored. Individual scores are never shown to anyone.
  - The app never labels a winner or ranks quotes as a recommendation. The admin may leave a quote, or the whole project, out of scoring with a reason. The admin separately records the chosen quote, the reason and an optional resolution link.
- `MWK-5` (P50.3) **What-if funding scenarios.**
  - Admins create named scenarios for a project: the amount to raise (typed, or the project's estimate or budget less a typed or chosen-fund amount), and a split by unit area (`units.area_sqft`) or equal per unit across active units. Units without an area are listed, and the scenario stays incomplete until the admin fixes them or switches to equal. Amounts round to the rupee, and the rounding difference is shown.
  - Admins and committee members see scenarios; residents do not. A scenario never creates a bill, charge, receivable, notice, receipt or levy, and it is labelled "What-if only — not a levy".
- `MWK-6` (P50.4) **Redevelopment proposals.**
  - Admins record proposals: developer name, received date, stage (`Received` → `Under review` → `Shortlisted` → `Selected`; `Rejected` or `Withdrawn` from any earlier stage, with a reason), a decision due date, and offer terms: extra area %, monthly rent per unit, corpus per unit, timeline in months, bank guarantee amount and other terms up to 1,000 characters, each optional. Private evidence files (PDF, JPG or PNG, up to 10 MiB each) may be attached.
  - Offers show side by side, labelled "As stated by the developer — not verified by Homeish". Admins and committee members only.
- `MWK-7` (P50.5) **Consent and milestones.**
  - Each unit with at least one active owner has one consent status per proposal: `Pending`, `Consents` or `Does not consent`. The record shows how it was recorded (`In-app poll` or `Recorded by admin`), the date, who recorded it and an optional private signed-form file. Admins and committee members see all records; each owner sees only their own unit's status and method, never files or other units.
  - A `major_works` setting, **consent method**: `Poll answer counts as consent` (default) or `Admin-recorded consent only`. Before the first consent poll, or before switching to the poll method, the admin confirms once: "Our bye-laws and applicable rules allow this consent method, and I accept responsibility for it." The confirmation is audited.
  - When Polls is enabled, an admin can create a draft consent poll from a proposal. It is a named public poll (POL-1) with the options "I consent" and "I do not consent", for the whole society, with tenant voting off for that poll; it follows the normal poll schedule and notifications. When it completes under the poll method, each voting unit's answer fills that unit's consent record unless an admin-recorded entry already exists. Under the admin-recorded method, the answers are shown beside the tally as "Indicative only" and never change a record. Copied answers stay after the poll's two-year purge (D-60).
  - The tally shows counts and % of eligible units for each status. It never says that a legal or statutory threshold is met.
  - Milestones are a dated checklist per proposal: title, planned date, actual date, status (`To do`, `Done`, `Not needed`) and a note.
- `MWK-8` (P50.6) **Summary and retention.**
  - An on-screen summary for admins and committee members shows, for each active project, budget against spend (MWK-2), progress, delay (past the planned end and not completed), overdue audits and the number of open proposals by stage. It never shows consent details or files, adds no P27 metric and has no download.
  - Residents (owners, tenants and family) get a simplified summary: the MWK-1 project list with each project's status, progress and planned dates, and no money, audits, quotes, delays or redevelopment information.
  - Projects, audits, quotes, scores, scenarios and their history are kept permanently. An admin may archive a proposal in Selected, Rejected or Withdrawn; its consent records, milestones and files are purged by the daily job 8 years after archiving, and the purge is audited with counts.

---

## 6. Core User Journeys (End-to-End)

1. **Society Onboarding (Developer → Admin)**: Developer creates society → enables modules → creates first Admin by email → Admin signs in, sets up blocks/units (CSV) → adds guards → invites residents.
2. **Resident Onboarding**: Receives email invite → email code login → confirms profile and unit → sees home with enabled modules.
3. **Visitor at the gate**: Guard logs visitor → resident notified → approve → entry → check-out.
4. **Monthly billing cycle**: Admin generates bills → residents notified → pay via UPI (admin confirms) or offline → receipts → reminders → late fee → dashboard review.
5. **Raise & resolve a request**: Resident raises → admin assigns → status updates → resident confirms → rating.
6. **Debugging an issue**: Resident sees error with reference ID → shares with developer → developer finds it in Log Viewer → resolves/marks.
7. **Module toggle**: Developer disables `delivery` for Society X → guards/residents no longer see it → data retained → re-enabled later with history intact.

---

## 7. Non-Functional Requirements

| ID     | Category           | Requirement                                                                                                                                                                                                                                                                                                       |
| ------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NFR-1  | Platform           | **[D-23 — Approved 2026-11-09]** One responsive installable web app (PWA) for guard, resident, admin and developer; native apps later if needed. Push notifications on iPhone work only after the app is added to the home screen.                                                                                |
| NFR-2  | Performance        | p95 page/API response < 500 ms for typical reads, < 1 s for writes (excluding third-party); bill generation for 1,500 units completes < 2 min (can run as background job).                                                                                                                                        |
| NFR-3  | Availability       | Target 99.5% monthly (MVP). Gate flows (visitor/delivery) are the most critical.                                                                                                                                                                                                                                  |
| NFR-4  | Scalability        | Support 100 societies / 100,000 users in the first year with no re-architecture. **[A-22]**                                                                                                                                                                                                                       |
| NFR-5  | Multi-tenancy      | Single shared database, `society_id` on every tenant record, enforced server-side on every query. **[D-24]** **[D-24 — Approved 2026-11-09 with the technology choice]** shared database, kept separate per society by database rules.                                                                            |
| NFR-6  | Security           | OWASP Top 10 compliance; HTTPS only; role checks server-side; rate-limited OTP and login; encrypted secrets (payment keys); input validation; secure file uploads (type/size limit, scanned/validated).                                                                                                           |
| NFR-7  | Privacy            | Collect minimum personal data; comply with India DPDP Act principles **[A-23]**: consent at sign-up, data export/deletion on request (admin-triggered via developer), privacy policy + terms.                                                                                                                     |
| NFR-8  | Payments           | No card or bank credentials stored. The society UPI ID and payee name are the only payment identifiers stored and are treated as sensitive (change-audited, committee notified). Payments are confirmed only by an authorised admin; duplicate UTRs are blocked; amounts shown are always computed on the server. |
| NFR-9  | Data integrity     | Financial and entry records are append-only/immutable; soft-delete elsewhere. Store exact instants and use IST for display and business dates.                                                                                                                                                                    |
| NFR-10 | Backup/Recovery    | Daily automated backups, 30-day retention; RPO ≤ 24h, RTO ≤ 4h (MVP).                                                                                                                                                                                                                                             |
| NFR-11 | Observability      | See `LOG-*`. Health check endpoint; uptime monitor.                                                                                                                                                                                                                                                               |
| NFR-12 | Accessibility & UX | Large tap targets for guard UI; WCAG AA contrast; readable on low-end Android; works on 3G-class networks (lightweight pages).                                                                                                                                                                                    |
| NFR-13 | Localization       | MVP English only **[A-24]**; P33 adds English/Hindi for the scope in D-66 with the D-67 availability gates. Gujarati, Kannada, Tamil, Telugu and Bengali (Bangla) are deferred possible future Pro languages under D-90, subject to demand and willingness to pay.                                                |
| NFR-14 | Compatibility      | Latest 2 versions of Chrome/Safari/Edge; Android 9+; iOS 15+.                                                                                                                                                                                                                                                     |
| NFR-15 | Offline            | Not supported in MVP; clear "no connection" state shown. **[D-25 — Approved 2026-11-09]**                                                                                                                                                                                                                         |
| NFR-16 | Testing            | Automated tests for permission checks, billing calculations, tenant isolation, module toggle enforcement; manual UAT per module before release.                                                                                                                                                                   |
| NFR-17 | Maintainability    | Each module is isolated (own routes, data tables, permissions, settings) with a single registration point in the module registry.                                                                                                                                                                                 |
| NFR-18 | Cost control       | Prefer managed services; avoid custom infrastructure not required for MVP.                                                                                                                                                                                                                                        |

---

## 8. Roles and Permissions

### 8.1 Roles

| Role                            | Scope         | Notes                                                                                                  |
| ------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------ |
| `developer` (Superadmin)        | Platform-wide | Not tied to any society; separate login; **only** role with module toggles, society config, log viewer |
| `admin` (Society Admin/Manager) | Society       | Full operational control inside society                                                                |
| `committee`                     | Society       | Read-mostly oversight + approvals/notices; no operational data entry unless also admin **[A-25]**      |
| `guard`                         | Society       | Gate operations only                                                                                   |
| `housekeeping_supervisor`       | Society       | Housekeeping inventory only (P2)                                                                       |
| `resident_owner`                | Unit          | Owner of a unit                                                                                        |
| `resident_tenant`               | Unit          | Tenant of a unit                                                                                       |
| `resident_family`               | Unit          | Family member; limited by primary contact (no payments by default **[A-26]**)                          |

A user can hold multiple roles within a society (e.g., committee + resident). Permissions are the union.

**Returning officer (P46, D-81; on beta/testdb):** not a role. It is an assignment to one official election, held by a society member or an outside person invited by email for that election. It grants only that election's nomination scrutiny, tie, post-choice, declaration, who-voted and dispute screens (POL-8), and an outside returning officer gets no society membership or other data. Owners vote and nominate only when they are the listed voter or an active owner of a listed unit (POL-9).

### 8.2 Permission Matrix

Legend: **C**reate, **R**ead, **U**pdate, **D**elete/cancel, **A**pprove, `own` = own unit/records only, `–` = no access.

| Capability                                                          | developer    | admin           | committee                                                                        | guard                   | HK supervisor | owner          | tenant         | family              |
| ------------------------------------------------------------------- | ------------ | --------------- | -------------------------------------------------------------------------------- | ----------------------- | ------------- | -------------- | -------------- | ------------------- |
| Create/configure society, toggle modules                            | CRUD         | –               | –                                                                                | –                       | –             | –              | –              | –                   |
| View error logs                                                     | R/U(resolve) | –               | –                                                                                | –                       | –             | –              | –              | –                   |
| View audit logs                                                     | R            | R (own society) | R                                                                                | –                       | –             | –              | –              | –                   |
| Manage blocks/units                                                 | R            | CRUD            | R                                                                                | R                       | –             | –              | –              | –                   |
| Manage residents / roles                                            | R            | CRUD            | R                                                                                | –                       | –             | R own unit     | R own unit     | –                   |
| Approve self-registrations                                          | –            | A               | A (if enabled)                                                                   | –                       | –             | –              | –              | –                   |
| **Visitor**: log entry                                              | –            | C               | –                                                                                | C/U                     | –             | –              | –              | –                   |
| Visitor: approve/deny own                                           | –            | –               | –                                                                                | –                       | –             | A own          | A own          | A own (if approver) |
| Visitor: pre-approve                                                | –            | –               | –                                                                                | –                       | –             | C own          | C own          | C own               |
| Visitor: view history                                               | –            | R all           | R all                                                                            | R today/all             | –             | R own          | R own          | R own               |
| Visitor: blacklist                                                  | –            | CRUD            | R                                                                                | R                       | –             | –              | –              | –                   |
| **Delivery**: log                                                   | –            | C               | –                                                                                | C/U (override, collect) | –             | –              | –              | –                   |
| Delivery: respond                                                   | –            | –               | –                                                                                | –                       | –             | A own          | A own          | A own               |
| Delivery: view                                                      | –            | R all           | R all                                                                            | R all                   | –             | R own          | R own          | R own               |
| **Billing**: define charges/generate bills                          | –            | CRUD            | R                                                                                | –                       | –             | –              | –              | –                   |
| Billing: confirm/reject UPI payments, record payments, waive, fine  | –            | CRUD            | R; may approve waivers only when the society setting is enabled (off by default) | –                       | –             | –              | –              | –                   |
| Billing: view own dues, submit UPI payment details                  | –            | –               | –                                                                                | –                       | –             | R/submit own   | R/submit own   | R own               |
| Billing: change society UPI details (audited, committee notified)   | –            | U               | R                                                                                | –                       | –             | R (view only)  | R (view only)  | R (view only)       |
| Billing: dashboards/reports                                         | –            | R               | R                                                                                | –                       | –             | –              | –              | –                   |
| Billing P38: payment plans, recovery actions and as-of report       | –            | CRUD            | R                                                                                | –                       | –             | –              | –              | –                   |
| Billing P43: monthly collection report / CSV download               | –            | R / download    | R                                                                                | –                       | –             | –              | –              | –                   |
| Billing P43: dues follow-up list with contacts (audited)            | –            | R / download    | –                                                                                | –                       | –             | –              | –              | –                   |
| Vendor/contract additions (P47)                                     | –            | CRUD            | R                                                                                | –                       | –             | –              | –              | –                   |
| Society reference profile (P35)                                     | –            | CRUD            | R (ordinary fields only)                                                         | –                       | –             | –              | –              | –                   |
| Capability adoption register (P35)                                  | –            | CRUD            | R                                                                                | –                       | –             | –              | –              | –                   |
| Committee action plans (P35; removal retains history)               | –            | CRUD            | CRUD                                                                             | R own task              | R own task    | R own task     | R own task     | R own task          |
| Searchable help (P35)                                               | –            | R               | R                                                                                | R                       | R             | R              | R              | R                   |
| Correspondence drafts (P35)                                         | –            | C (CORE-25)     | C (CORE-25)                                                                      | –                       | –             | –              | –              | –                   |
| Notice drafts and scheduling (P53; withdraw, never delete)          | –            | CRU/withdraw    | CRU/withdraw own notices                                                         | –                       | –             | –              | –              | –                   |
| Notice planning fields and proposals (P53)                          | –            | RU/review       | R/propose on any notice                                                          | –                       | –             | –              | –              | –                   |
| Member contact log (P53)                                            | –            | CRU             | R                                                                                | –                       | –             | –              | –              | –                   |
| Communication dashboard (P53)                                       | –            | R               | R                                                                                | –                       | –             | –              | –              | –                   |
| **Service request**: create                                         | –            | C               | –                                                                                | –                       | –             | C own          | C own          | C own               |
| SR: assign/update status                                            | –            | CRUD            | RU, comment, answer escalations                                                  | –                       | –             | –              | –              | –                   |
| SR: view                                                            | –            | R all           | R all                                                                            | –                       | –             | R own + common | R own + common | R own + common      |
| SR: rate/reopen                                                     | –            | –               | –                                                                                | –                       | –             | U own          | U own          | U own               |
| SR: log for a unit, set intake source (P49)                         | –            | C               | –                                                                                | –                       | C             | –              | –              | –                   |
| SR: put on hold, change priority (P49)                              | –            | U               | –                                                                                | –                       | –             | –              | –              | –                   |
| SR: daily common-area check (P49; admins manage points)             | –            | CRUD            | R                                                                                | U                       | U             | –              | –              | –                   |
| **Staff**: register/manage                                          | –            | CRUD            | R                                                                                | R (entry only)          | –             | C/R own staff  | C/R own staff  | R own staff         |
| Staff: mark entry/exit                                              | –            | U               | –                                                                                | U                       | –             | –              | –              | –                   |
| Staff: performance notes (P48, society staff)                       | –            | CRUD            | R                                                                                | –                       | –             | –              | –              | –                   |
| **Housekeeping**: items & stock                                     | –            | CRUD            | R                                                                                | –                       | CRUD          | –              | –              | –                   |
| **AMC**: manage                                                     | –            | CRUD            | R                                                                                | –                       | –             | –              | –              | –                   |
| **Notice**: post                                                    | –            | CRUD            | CRU/withdraw own notices (author check in the database)                          | –                       | –             | R              | R              | R                   |
| **Amenity**: book                                                   | –            | CRUD            | R                                                                                | –                       | –             | C/D own        | C/D own        | C/D own             |
| Amenity deposits (P35.8–P35.9, D-84)                                | –            | CRUD            | R                                                                                | –                       | –             | R own unit     | R own unit     | R own unit          |
| Official elections (P46): settings, tracker, voter list, costs      | –            | CRUD            | R (no who-voted list)                                                            | –                       | –             | –              | –              | –                   |
| Official elections (P46): nominate self, vote, dispute              | –            | –               | –                                                                                | –                       | –             | C own          | –              | –                   |
| Official elections (P46): results and turnout after declaration     | –            | R               | R                                                                                | –                       | –             | R              | R              | R                   |
| Repair forecast (P40.9)                                             | –            | CRUD            | R                                                                                | –                       | –             | –              | –              | –                   |
| Budgets (P42.5, P41.3, P42.2): plan, changes, comparisons, CSV/PDF  | –            | CRUD / download | R / download                                                                     | –                       | –             | –              | –              | –                   |
| Budget summary for residents (EXP-35, when shared)                  | –            | R               | R                                                                                | –                       | –             | R              | R              | R                   |
| Unit handovers (CORE-32): template, record, close                   | –            | CRUD            | R summary (no photos)                                                            | –                       | –             | R own          | R own          | –                   |
| Compliance register (CORE-33)                                       | –            | CRUD            | R                                                                                | –                       | –             | –              | –              | –                   |
| Official case log (DOC-8) and data cleanup rules                    | –            | CRUD            | –                                                                                | –                       | –             | –              | –              | –                   |
| Fund reconciliation status, statement balances and targets (EXP-36) | –            | CRUD / download | R                                                                                | –                       | –             | –              | –              | –                   |
| Billing: bill email setting (BIL-27)                                | –            | U               | –                                                                                | –                       | –             | –              | –              | –                   |
| Billing: share a bill (BIL-27)                                      | –            | Any unit        | –                                                                                | –                       | –             | Own unit       | Own unit       | Own unit            |
| Billing: interest settings and rate history (BIL-18)                | –            | CRUD            | R                                                                                | –                       | –             | –              | –              | –                   |
| Major works (P50): projects, audits, quotes, scenarios, proposals   | –            | CRUD            | R; score quotes                                                                  | –                       | –             | –              | –              | –                   |
| Major works (P50): repair-project list (status and progress)        | –            | R               | R                                                                                | –                       | –             | R              | R              | R                   |
| Major works (P50): own unit's redevelopment consent status          | –            | R all           | R all                                                                            | –                       | –             | R own          | –              | –                   |
| Export data (CSV)                                                   | –            | Yes             | Yes (reports they can view)                                                      | –                       | –             | –              | –              | –                   |

**Rules**

- `PERM-1` All permission checks are server-side; UI hiding is convenience only.
- `PERM-2` Disabled module ⇒ all its permissions are void for that society.
- `PERM-3` Tenant sees only data created during their tenancy. **[A-27]**
- `PERM-4` Admin cannot see developer-only config or logs, nor modify their own society's module state.
- `PERM-5` Role changes are audit-logged.
- `PERM-6` Developers cannot impersonate or view the app as a society user. Support uses logs and reference IDs. **[D-27 — Approved 2026-11-09]**

#### Full permission map by module (from code)

This is the complete list of what each role may do in every module, generated from the per-module permission maps in `src/core/modules/index.ts`. The unit test `tests/unit/permission-docs.test.ts` fails if this table and the code differ. To refresh the table after a deliberate code change, run `UPDATE_PERMISSION_DOCS=1 npm run test -- tests/unit/permission-docs.test.ts`.

How to read it:

- ✓ means the role holds the permission; – means it does not. A disabled module voids all of its permissions (PERM-2).
- **Resident** covers owners, tenants and family members. The finer limits in the matrix above (own unit only, tenant-period data, owner-only consent, household manager) are applied by server functions and database row rules, not by this map. The same applies to other "own" limits, such as committee members changing only their own notices.
- **Developer** is not a society role and has no row here. Developer-only configuration lives in the developer console and is never exposed to admins (MOD-7, PERM-4).
- The matrix above states the intended product rules in plain words; this map is what the code grants. Where they disagree, the difference is an open item for the owner; neither is changed silently. The 2026-11-24 review (D-94) settled five such differences.

<!-- permission-map:start -->

| Module            | Permission                       | Admin | Committee | Guard | HK supervisor | Resident |
| ----------------- | -------------------------------- | ----- | --------- | ----- | ------------- | -------- |
| `core`            | `society:read`                   | ✓     | ✓         | ✓     | –             | –        |
| `core`            | `structure:read`                 | ✓     | ✓         | ✓     | –             | ✓        |
| `core`            | `structure:manage`               | ✓     | –         | –     | –             | –        |
| `core`            | `structure:layout:read`          | ✓     | ✓         | –     | –             | –        |
| `core`            | `jobs:read`                      | ✓     | –         | –     | –             | –        |
| `core`            | `membership:read`                | ✓     | ✓         | –     | –             | –        |
| `core`            | `membership:manage`              | ✓     | –         | –     | –             | –        |
| `core`            | `guards:read`                    | ✓     | ✓         | ✓     | –             | –        |
| `core`            | `guards:manage`                  | ✓     | –         | –     | –             | –        |
| `core`            | `gate:settings`                  | ✓     | –         | –     | –             | –        |
| `core`            | `gate_contacts:read`             | ✓     | ✓         | –     | ✓             | ✓        |
| `core`            | `gate_contacts:manage`           | ✓     | –         | –     | –             | –        |
| `core`            | `guard:identify`                 | –     | –         | ✓     | –             | –        |
| `core`            | `contacts:read`                  | ✓     | –         | ✓     | –             | –        |
| `core`            | `household:read`                 | –     | –         | –     | –             | ✓        |
| `core`            | `household:manage`               | –     | –         | –     | –             | ✓        |
| `core`            | `audit:read`                     | ✓     | ✓         | –     | –             | –        |
| `core`            | `audit:undo`                     | ✓     | –         | –     | –             | –        |
| `core`            | `role_preview:read`              | ✓     | –         | –     | –             | –        |
| `core`            | `updates:read`                   | ✓     | ✓         | –     | –             | –        |
| `core`            | `home:read`                      | –     | –         | ✓     | –             | ✓        |
| `core`            | `dashboard:read`                 | ✓     | ✓         | –     | –             | –        |
| `core`            | `analytics:read`                 | ✓     | ✓         | –     | –             | –        |
| `core`            | `analytics:manage`               | ✓     | –         | –     | –             | –        |
| `core`            | `analytics:export`               | ✓     | –         | –     | –             | –        |
| `core`            | `reports:read`                   | ✓     | ✓         | –     | –             | –        |
| `core`            | `society_profile:read`           | ✓     | ✓         | –     | –             | –        |
| `core`            | `society_profile:manage`         | ✓     | –         | –     | –             | –        |
| `core`            | `adoption:read`                  | ✓     | ✓         | –     | –             | –        |
| `core`            | `adoption:manage`                | ✓     | –         | –     | –             | –        |
| `core`            | `action_plan:manage`             | ✓     | ✓         | –     | –             | –        |
| `core`            | `action_plan:delete_task`        | ✓     | –         | –     | –             | –        |
| `core`            | `action_plan:own`                | ✓     | ✓         | ✓     | ✓             | ✓        |
| `core`            | `help:read`                      | ✓     | ✓         | ✓     | ✓             | ✓        |
| `core`            | `letters:make`                   | ✓     | ✓         | –     | –             | –        |
| `core`            | `contact_log:read`               | ✓     | ✓         | –     | –             | –        |
| `core`            | `contact_log:manage`             | ✓     | –         | –     | –             | –        |
| `core`            | `compliance:read`                | ✓     | ✓         | –     | –             | –        |
| `core`            | `compliance:manage`              | ✓     | –         | –     | –             | –        |
| `core`            | `communication:read`             | ✓     | ✓         | –     | –             | –        |
| `visitor`         | `visitor:list`                   | ✓     | ✓         | ✓     | –             | ✓        |
| `visitor`         | `visitor:create`                 | ✓     | –         | ✓     | –             | –        |
| `visitor`         | `visitor:decide`                 | –     | –         | –     | –             | ✓        |
| `visitor`         | `visitor:override`               | –     | –         | ✓     | –             | –        |
| `visitor`         | `visitor:check_in`               | ✓     | –         | ✓     | –             | –        |
| `visitor`         | `visitor:preapproval:create`     | –     | –         | –     | –             | ✓        |
| `visitor`         | `visitor:preapproval:cancel`     | ✓     | ✓         | –     | –             | ✓        |
| `visitor`         | `visitor:frequent:manage`        | –     | –         | –     | –             | ✓        |
| `visitor`         | `visitor:blacklist:read`         | ✓     | ✓         | ✓     | –             | –        |
| `visitor`         | `visitor:blacklist:manage`       | ✓     | –         | –     | –             | –        |
| `visitor`         | `visitor:settings:manage`        | ✓     | –         | –     | –             | –        |
| `delivery`        | `delivery:list`                  | ✓     | ✓         | ✓     | –             | ✓        |
| `delivery`        | `delivery:create`                | ✓     | –         | ✓     | –             | –        |
| `delivery`        | `delivery:respond`               | –     | –         | –     | –             | ✓        |
| `delivery`        | `delivery:override`              | –     | –         | ✓     | –             | –        |
| `delivery`        | `delivery:collect`               | –     | –         | ✓     | –             | ✓        |
| `delivery`        | `delivery:preference:read`       | ✓     | ✓         | –     | –             | ✓        |
| `delivery`        | `delivery:preference:manage`     | –     | –         | –     | –             | ✓        |
| `delivery`        | `delivery:announce`              | –     | –         | –     | –             | ✓        |
| `delivery`        | `delivery:settings:manage`       | ✓     | –         | –     | –             | –        |
| `billing`         | `billing:charges:read`           | ✓     | ✓         | –     | –             | –        |
| `billing`         | `billing:charges:manage`         | ✓     | –         | –     | –             | –        |
| `billing`         | `billing:settings:manage`        | ✓     | –         | –     | –             | –        |
| `billing`         | `billing:bills:read`             | ✓     | ✓         | –     | –             | ✓        |
| `billing`         | `billing:bills:manage`           | ✓     | –         | –     | –             | –        |
| `billing`         | `billing:ledger:read`            | ✓     | ✓         | –     | –             | ✓        |
| `billing`         | `billing:payments:read`          | ✓     | ✓         | –     | –             | ✓        |
| `billing`         | `billing:payments:manage`        | ✓     | –         | –     | –             | –        |
| `billing`         | `billing:payments:submit`        | –     | –         | –     | –             | ✓        |
| `billing`         | `billing:payment_details:read`   | ✓     | ✓         | ✓     | ✓             | ✓        |
| `billing`         | `billing:payment_details:manage` | ✓     | –         | –     | –             | –        |
| `billing`         | `billing:monthly_report:export`  | ✓     | –         | –     | –             | –        |
| `billing`         | `billing:dues_follow_up:read`    | ✓     | –         | –     | –             | –        |
| `service_request` | `request:list`                   | ✓     | ✓         | –     | –             | ✓        |
| `service_request` | `request:create`                 | ✓     | –         | –     | –             | ✓        |
| `service_request` | `request:categories:manage`      | ✓     | –         | –     | –             | –        |
| `service_request` | `request:assign`                 | ✓     | –         | –     | –             | –        |
| `service_request` | `request:update`                 | ✓     | ✓         | –     | –             | ✓        |
| `service_request` | `request:reject`                 | ✓     | –         | –     | –             | –        |
| `service_request` | `request:close`                  | –     | –         | –     | –             | ✓        |
| `service_request` | `request:rate`                   | –     | –         | –     | –             | ✓        |
| `service_request` | `request:upvote`                 | –     | –         | –     | –             | ✓        |
| `service_request` | `request:comment`                | ✓     | ✓         | –     | –             | ✓        |
| `service_request` | `request:assignees:list`         | ✓     | –         | –     | –             | –        |
| `service_request` | `request:report`                 | ✓     | ✓         | –     | –             | –        |
| `service_request` | `request:log`                    | ✓     | –         | –     | ✓             | –        |
| `service_request` | `request:hold`                   | ✓     | –         | –     | –             | –        |
| `service_request` | `request:priority`               | ✓     | –         | –     | –             | –        |
| `service_request` | `request:rounds`                 | ✓     | –         | ✓     | ✓             | –        |
| `service_request` | `request:rounds:manage`          | ✓     | –         | –     | –             | –        |
| `service_request` | `request:escalation:respond`     | ✓     | ✓         | –     | –             | –        |
| `staff`           | `staff:list`                     | ✓     | –         | –     | –             | ✓        |
| `staff`           | `staff:manage`                   | ✓     | –         | –     | –             | –        |
| `staff`           | `staff:review`                   | ✓     | –         | –     | –             | –        |
| `staff`           | `staff:settings:manage`          | ✓     | –         | –     | –             | –        |
| `staff`           | `staff:register`                 | –     | –         | –     | –             | ✓        |
| `staff`           | `staff:attendance`               | ✓     | –         | –     | –             | ✓        |
| `staff`           | `staff:day_block`                | –     | –         | –     | –             | ✓        |
| `staff`           | `staff:gate`                     | –     | –         | ✓     | –             | –        |
| `staff`           | `staff:notes:read`               | ✓     | ✓         | –     | –             | –        |
| `staff`           | `staff:notes:manage`             | ✓     | –         | –     | –             | –        |
| `housekeeping`    | `stock:list`                     | ✓     | ✓         | –     | ✓             | –        |
| `housekeeping`    | `stock:manage`                   | ✓     | –         | –     | ✓             | –        |
| `amc`             | `amc:list`                       | ✓     | ✓         | –     | –             | –        |
| `amc`             | `amc:manage`                     | ✓     | –         | –     | –             | –        |
| `notice`          | `notice:list`                    | ✓     | ✓         | –     | –             | ✓        |
| `notice`          | `notice:create`                  | ✓     | ✓         | –     | –             | –        |
| `notice`          | `notice:manage`                  | ✓     | ✓         | –     | –             | –        |
| `notice`          | `notice:plan`                    | ✓     | –         | –     | –             | –        |
| `notice`          | `notice:propose_plan`            | –     | ✓         | –     | –             | –        |
| `notice`          | `notice:archive`                 | ✓     | ✓         | –     | –             | –        |
| `amenity`         | `amenity:list`                   | ✓     | ✓         | –     | –             | ✓        |
| `amenity`         | `amenity:manage`                 | ✓     | –         | –     | –             | –        |
| `amenity`         | `amenity:book`                   | ✓     | –         | –     | –             | ✓        |
| `amenity`         | `amenity:cancel`                 | ✓     | –         | –     | –             | ✓        |
| `directory`       | `directory:list`                 | ✓     | ✓         | –     | –             | ✓        |
| `directory`       | `directory:manage`               | ✓     | –         | –     | –             | –        |
| `directory`       | `directory:manage_household`     | –     | –         | –     | –             | ✓        |
| `directory`       | `directory:lookup_vehicle`       | –     | –         | ✓     | –             | –        |
| `expense`         | `expense:list`                   | ✓     | ✓         | –     | –             | –        |
| `expense`         | `expense:manage`                 | ✓     | –         | –     | –             | –        |
| `expense`         | `expense:approve`                | –     | ✓         | –     | –             | –        |
| `expense`         | `expense:budget:read`            | –     | –         | –     | –             | ✓        |
| `tenancy`         | `tenancy:list`                   | ✓     | ✓         | –     | –             | ✓        |
| `tenancy`         | `tenancy:create`                 | ✓     | –         | –     | –             | ✓        |
| `tenancy`         | `tenancy:consent`                | –     | –         | –     | –             | ✓        |
| `tenancy`         | `tenancy:manage`                 | ✓     | –         | –     | –             | –        |
| `tenancy`         | `tenancy:files`                  | ✓     | –         | –     | –             | ✓        |
| `tenancy`         | `tenancy:guard`                  | –     | –         | ✓     | –             | –        |
| `document`        | `document:list`                  | ✓     | ✓         | –     | –             | ✓        |
| `document`        | `document:manage`                | ✓     | –         | –     | –             | –        |
| `parking`         | `parking:list`                   | ✓     | ✓         | –     | –             | ✓        |
| `parking`         | `parking:manage`                 | ✓     | –         | –     | –             | –        |
| `parking`         | `parking:request`                | –     | –         | –     | –             | ✓        |
| `parking`         | `parking:visitor_pass`           | –     | –         | –     | –             | ✓        |
| `parking`         | `parking:report`                 | –     | –         | ✓     | –             | ✓        |
| `parking`         | `parking:guard`                  | –     | –         | ✓     | –             | –        |
| `sos`             | `sos:raise`                      | –     | –         | ✓     | –             | ✓        |
| `sos`             | `sos:list`                       | ✓     | ✓         | ✓     | –             | ✓        |
| `sos`             | `sos:respond`                    | ✓     | ✓         | ✓     | –             | –        |
| `sos`             | `sos:manage`                     | ✓     | –         | –     | –             | –        |
| `vendor`          | `vendor:list`                    | ✓     | ✓         | –     | –             | –        |
| `vendor`          | `vendor:manage`                  | ✓     | –         | –     | –             | –        |
| `vendor`          | `vendor:request`                 | ✓     | ✓         | –     | –             | –        |
| `vendor`          | `vendor:approve`                 | ✓     | ✓         | –     | –             | –        |
| `vendor`          | `vendor:rate`                    | ✓     | ✓         | –     | –             | –        |
| `patrol`          | `patrol:list`                    | ✓     | ✓         | –     | –             | –        |
| `patrol`          | `patrol:manage`                  | ✓     | –         | –     | –             | –        |
| `patrol`          | `patrol:guard`                   | –     | –         | ✓     | –             | –        |
| `metering`        | `metering:list`                  | ✓     | ✓         | –     | –             | ✓        |
| `metering`        | `metering:manage`                | ✓     | –         | –     | –             | –        |
| `metering`        | `metering:record`                | ✓     | –         | ✓     | –             | –        |
| `metering`        | `metering:submit`                | –     | –         | –     | –             | ✓        |
| `asset`           | `asset:list`                     | ✓     | ✓         | –     | –             | –        |
| `asset`           | `asset:manage`                   | ✓     | –         | –     | –             | –        |
| `home_services`   | `home_services:list`             | ✓     | ✓         | –     | –             | ✓        |
| `home_services`   | `home_services:manage`           | ✓     | –         | –     | –             | –        |
| `home_services`   | `home_services:suggest`          | –     | ✓         | –     | –             | –        |
| `home_services`   | `home_services:rate`             | –     | –         | –     | –             | ✓        |
| `poll`            | `poll:vote`                      | –     | –         | –     | –             | ✓        |
| `poll`            | `poll:list`                      | ✓     | ✓         | –     | –             | –        |
| `poll`            | `poll:manage`                    | ✓     | –         | –     | –             | –        |
| `meeting`         | `meeting:attend`                 | –     | –         | –     | –             | ✓        |
| `meeting`         | `meeting:list`                   | ✓     | ✓         | –     | –             | –        |
| `meeting`         | `meeting:minutes`                | ✓     | ✓         | –     | –             | –        |
| `meeting`         | `meeting:manage`                 | ✓     | –         | –     | –             | –        |
| `event`           | `event:attend`                   | –     | –         | –     | –             | ✓        |
| `event`           | `event:list`                     | ✓     | ✓         | –     | –             | –        |
| `event`           | `event:manage`                   | ✓     | ✓         | –     | –             | –        |
| `community`       | `community:participate`          | –     | –         | –     | –             | ✓        |
| `community`       | `community:moderate`             | ✓     | –         | –     | –             | –        |
| `language`        | `language:read`                  | ✓     | ✓         | –     | –             | –        |
| `language`        | `language:manage`                | ✓     | –         | –     | –             | –        |
| `major_works`     | `major_works:list`               | ✓     | ✓         | –     | –             | –        |
| `major_works`     | `major_works:manage`             | ✓     | –         | –     | –             | –        |
| `major_works`     | `major_works:score`              | ✓     | ✓         | –     | –             | –        |
| `major_works`     | `major_works:resident_read`      | –     | –         | –     | –             | ✓        |

<!-- permission-map:end -->

### 8.3 Portals and apps

Homeish follows a "web portal for everyone, app for daily tasks" pattern (inspired by MultiSchoolERP, noted 2026-11-15):

| Surface                           | Who uses it                                           | Status                                                                                                                                           |
| --------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Developer console (web)           | `developer` (SuperAdmin)                              | Built; separate login and URL (CORE-4, D-04)                                                                                                     |
| Society portal (web, installable) | Admin, committee, HK supervisor, residents and guards | Built; one responsive installable web app (D-23)                                                                                                 |
| Homeish Android app (future)      | Residents and guards                                  | Reference draft only; one app with screens chosen by role, wrapper first and native only if needed (IMPLEMENTATION_PLAN, "Future — Android App") |

The web portal remains the complete product for every role. The Android app is not committed until the owner changes D-23.

---

## 9. Pages / Screens

### 9.1 Public / Auth

| ID   | Screen                                  | Notes                                      |
| ---- | --------------------------------------- | ------------------------------------------ |
| S-01 | Login (email)                           | Email input, rate-limited                  |
| S-02 | Email code verification                 | Resend timer, attempts limit               |
| S-03 | Society picker                          | Only if user belongs to multiple societies |
| S-04 | Self-registration (select society/unit) | Pending-approval state screen              |
| S-05 | Developer login                         | Separate route, email + password + MFA     |

### 9.2 Shared

| ID   | Screen                                                                        |
| ---- | ----------------------------------------------------------------------------- |
| S-10 | Home / Dashboard (role-specific; shows only enabled modules)                  |
| S-11 | Notification inbox                                                            |
| S-12 | Profile & my unit/household                                                   |
| S-13 | Error screen with reference ID; module-disabled screen; no-access screen; 404 |

### 9.3 Developer Console (developer only)

| ID   | Screen                                                                    |
| ---- | ------------------------------------------------------------------------- |
| D-01 | Societies list (status, plan, module count)                               |
| D-02 | Society detail & edit                                                     |
| D-03 | **Society Config → Modules** (toggle per module, module settings)         |
| D-04 | Society users & roles (create first admin)                                |
| D-05 | **Error Log Viewer** + detail                                             |
| D-06 | Audit log viewer (pick one society first, D-96)                           |
| D-07 | Platform health summary (error counts by society/module, recent critical) |
| D-08 | Usage overview, counts per society for this copy only (LOG-10, P60.4)     |
| D-09 | What's new posts (CORE-49, P60.3)                                         |
| D-10 | Demo data: reset schedule, Reset now, last run (DEMO-6, P61)              |

### 9.4 Admin / Committee

| ID   | Screen                                                                                                                                                                                                       |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A-01 | Admin/committee dashboard (today's counts, items needing attention, society activity, admin actions — only enabled modules)                                                                                  |
| A-02 | Blocks & units management (+ CSV import)                                                                                                                                                                     |
| A-03 | Residents list, invite, approvals                                                                                                                                                                            |
| A-04 | Guards & staff accounts                                                                                                                                                                                      |
| A-05 | Visitor log (filters), blacklist                                                                                                                                                                             |
| A-06 | Delivery log, uncollected parcels                                                                                                                                                                            |
| A-07 | Billing: charge types, bill generation + preview, bills list, ledger per unit, record payment, fines, late fee config view, reports (incl. monthly collection, P43.2) and dues follow-up (admin only, P43.3) |
| A-08 | Service requests list/detail/assign, categories                                                                                                                                                              |
| A-09 | Staff registry & attendance (P2)                                                                                                                                                                             |
| A-10 | Housekeeping items, stock in/out, low stock (P2)                                                                                                                                                             |
| A-11 | AMC list/detail/visit log (P2)                                                                                                                                                                               |
| A-12 | Notices (P2), Amenity (P2)                                                                                                                                                                                   |
| A-13 | Vendors and contracts: vendor details, general contracts, AMC schedule, agency staff-day checks, work orders and bills owed (P47)                                                                            |
| A-14 | Dues additions: payment-plan tracker, internal recovery follow-ups and as-of collection report (P38)                                                                                                         |
| A-15 | Society reference profile, capability-adoption tracker and committee action plans (P35)                                                                                                                      |
| A-16 | Searchable app help and authorized correspondence preview/download (P35)                                                                                                                                     |
| A-17 | Change history with 30-day settings undo (LOG-9, CORE-46; P59)                                                                                                                                               |
| A-18 | Role preview (CORE-47, P59)                                                                                                                                                                                  |
| A-19 | Reports hub (CORE-48, P60)                                                                                                                                                                                   |
| A-20 | What's new (CORE-49, P60)                                                                                                                                                                                    |

### 9.5 Guard

| ID   | Screen                                                                         |
| ---- | ------------------------------------------------------------------------------ |
| G-01 | Gate home (big actions: New Visitor, New Delivery, Validate Code, Staff Entry) |
| G-02 | New visitor form → waiting/response screen                                     |
| G-03 | Validate pre-approved code                                                     |
| G-04 | Inside now / today's list with check-out action                                |
| G-05 | New delivery form + uncollected parcels                                        |
| G-06 | Staff entry/exit (P2)                                                          |

### 9.6 Resident

| ID   | Screen                                                          |
| ---- | --------------------------------------------------------------- |
| R-01 | Home (quick actions for enabled modules)                        |
| R-02 | Visitor approval (from notification), pre-approve form, history |
| R-03 | Delivery response, preference setting, history                  |
| R-04 | Dues, bill detail, pay, receipts, ledger                        |
| R-05 | New service request, my requests, detail/thread, rating         |
| R-06 | My staff, attendance (P2)                                       |
| R-07 | Notices, Amenity booking (P2)                                   |
| R-08 | Household members management (owner/primary only)               |

---

## 10. Data Requirements

### 10.1 Entities (conceptual — no schema design here)

| Entity                                | Key fields                                                                                                                                                                                                 | Module           |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Society                               | id, name, custom unit label, address, city, timezone, currency, status, plan, created_at                                                                                                                   | core             |
| ModuleConfig                          | society_id, module_key, enabled, settings(JSON), updated_by, updated_at                                                                                                                                    | core             |
| Block                                 | society_id, name                                                                                                                                                                                           | core             |
| Unit                                  | society_id, block_id, number, floor, type, area, status                                                                                                                                                    | core             |
| User                                  | id, name, email (unique, used to sign in), mobile (optional), photo, font preference, status                                                                                                               | core             |
| Membership                            | user_id, society_id, unit_id (nullable), roles, relationship, is_primary, is_approver, status, joined/left dates                                                                                           | core             |
| Notification                          | user_id, society_id, type, title, body, entity_ref, read_at                                                                                                                                                | core             |
| AuditLog                              | society_id, actor_id, action, entity, entity_id, before/after, timestamp, request_id                                                                                                                       | core             |
| ErrorLog                              | id/reference_id, society_id, user_id, role, module, route, message, stack, severity, app_version, device, status(open/resolved/ignored), request_id, timestamp                                             | core             |
| VisitorEntry                          | society_id, unit_id, name, mobile, purpose, vehicle, count, photo, status, approved_by, in/out times, source (walk-in/pre-approved), guard_id                                                              | visitor          |
| PreApproval                           | society_id, unit_id, created_by, visitor name, window, code, status, used_at                                                                                                                               | visitor          |
| BlacklistEntry                        | society_id, mobile, reason, added_by                                                                                                                                                                       | visitor          |
| Delivery                              | society_id, unit_id, company, type, photo, status, decision, decided_by, received/collected times                                                                                                          | delivery         |
| DeliveryPreference                    | unit_id, rule                                                                                                                                                                                              | delivery         |
| ChargeType                            | society_id, name, method, amount, active                                                                                                                                                                   | billing          |
| Bill / BillLine                       | society_id, unit_id, period, due_date, lines, total, status                                                                                                                                                | billing          |
| LedgerEntry                           | unit_id, type(debit/credit), amount, ref, reason, created_at                                                                                                                                               | billing          |
| Payment                               | society_id, unit_id, amount, mode, utr_reference (unique per society), proof_file (optional), status (awaiting confirmation / confirmed / rejected), reject_reason, submitted_by, confirmed_by, receipt_no | billing          |
| PaymentDetails                        | society_id, upi_id, payee_name, qr_image (optional), updated_by, updated_at (history via AuditLog)                                                                                                         | billing          |
| FineRule / LateFeeRule                | society_id, rule config                                                                                                                                                                                    | billing          |
| ServiceRequest                        | society_id, unit_id (nullable), category, location type, description, priority, status, assignee (user or vendor name/phone), SLA due, rating                                                              | service_request  |
| RequestComment, RequestAttachment     | request_id, author, text/file                                                                                                                                                                              | service_request  |
| PriorityTarget, InspectionPoint       | see 5.4 (SRQ-11, SRQ-19)                                                                                                                                                                                   | service_request  |
| RoundCheck, EscalationResponse        | see 5.4 (SRQ-16, SRQ-19)                                                                                                                                                                                   | service_request  |
| Staff, StaffUnitLink, StaffAttendance | see 5.5                                                                                                                                                                                                    | staff            |
| StaffPerformanceNote                  | see 5.5 (STF-15)                                                                                                                                                                                           | staff            |
| InventoryItem, InventoryTransaction   | see 5.6                                                                                                                                                                                                    | housekeeping     |
| AMC, AMCVisit                         | see 5.7                                                                                                                                                                                                    | amc              |
| Notice, Amenity, Booking              | see 5.8/5.9                                                                                                                                                                                                | notice / amenity |

### 10.2 Data Rules

- `DAT-1` Every tenant table has `society_id`, created_at/by, updated_at/by.
- `DAT-2` Money stored as integer minor units (paise) with currency code.
- `DAT-3` Ledger and payment records never deleted or edited; reversed by new entries.
- `DAT-4` Visitor/delivery/staff-entry records retained for **[A-28]** 1 year by default (configurable), then anonymized/archived.
- `DAT-5` Files (photos, PDFs): max 5 MB per file, allowed types JPG/PNG/PDF, stored in object storage with access via signed, expiring URLs, scoped per society.
- `DAT-6` Personal data (phone, name, photo, vehicle) accessible only per role matrix; masked in logs.
- `DAT-7` Unit and user deactivation = soft delete; history preserved.
- `DAT-8` Data export/deletion request process for a user is handled by developer on request (MVP, manual). **[A-29]**
- `DAT-9` Data initially loaded via CSV: Units (block, number, floor, type, area) and Residents (name, email, phone optional, unit, relationship, role). Validation errors reported per row, with a downloadable error report.

---

## 11. Integrations

| Integration                                  | Purpose                                 | Phase         | Notes                                                                                                                                  |
| -------------------------------------------- | --------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Email provider (Brevo)                       | Login codes, receipts, developer alerts | MVP           | **[D-28 — Approved 2026-11-09: Brevo]** Sender domain must be verified (SPF/DKIM) for reliable delivery; provider is swappable (INT-2) |
| Push notifications                           | Visitor/delivery/bill alerts            | MVP           | FCM/Web Push per NFR-1 decision                                                                                                        |
| UPI deep link and QR                         | Resident pays the society directly      | MVP (billing) | No payment gateway or webhooks in MVP; a gateway can be added later without changing the ledger                                        |
| Error tracking                               | Capture and alert on exceptions         | MVP           | **[D-09 — Approved 2026-11-09]** Sentry plus in-app ErrorLog                                                                           |
| Object storage                               | Photos & documents                      | MVP           | Managed cloud storage                                                                                                                  |
| SMS / WhatsApp                               | Mobile OTP login and critical alerts    | Post-MVP      | India DLT registration needed for SMS (lead time); provider chosen later                                                               |
| PDF generation                               | Receipts/invoices                       | MVP           | Server-side                                                                                                                            |
| Accounting (Tally/Zoho)                      | —                                       | Out of scope  |                                                                                                                                        |
| Intercom / boom-barrier / RFID / CCTV / ANPR | —                                       | Out of scope  |                                                                                                                                        |
| Government verification (police/Aadhaar)     | —                                       | Out of scope  |                                                                                                                                        |

Integration rules:

- `INT-1` All external calls are wrapped with timeout, limited retries, and logged on failure with the request ID.
- `INT-2` Provider-specific code is isolated behind a single internal interface so providers can be swapped.
- `INT-3` Webhooks are signature-verified and idempotent.

---

## 12. Loading, Empty, and Error States

### 12.1 Global patterns

| State                   | Behavior                                                                                                                         |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Loading (lists/pages)   | Skeleton placeholders; no blocking spinners for > 300 ms operations; buttons show in-progress and disable to avoid double submit |
| Empty                   | Friendly message + the primary action (if the role may perform it)                                                               |
| Error (recoverable)     | Inline message + **Retry**; form data preserved                                                                                  |
| Error (unexpected, 5xx) | "Something went wrong" + **Reference ID** + copy button + retry; logged per `LOG-1`                                              |
| Validation error        | Field-level, plain language                                                                                                      |
| Permission denied       | "You don't have access to this" + back to home                                                                                   |
| Module disabled         | "This feature isn't enabled for your society" + contact admin                                                                    |
| Offline / network lost  | Banner "No connection"; actions disabled; auto-retry on reconnect                                                                |
| Session expired         | Redirect to login preserving destination                                                                                         |
| Society suspended       | Banner with contact info; read-only per **[D-07]**                                                                               |

### 12.2 Screen-specific states

| Screen                        | Loading                             | Empty                          | Error                                                                                                     |
| ----------------------------- | ----------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Visitor log                   | Skeleton rows                       | "No visitors today"            | Retry; guard sees prominent "Can't reach server — try again or call resident"                             |
| Visitor waiting (guard)       | "Waiting for resident…" with timer  | —                              | Timeout state with options per `VIS-4`; notification-send failure shows "Couldn't notify — call resident" |
| Pre-approval code entry       | Inline validating                   | —                              | "Invalid / expired / already used" distinct messages                                                      |
| Delivery list                 | Skeleton                            | "No deliveries"                | Retry                                                                                                     |
| Dues                          | Skeleton                            | "No dues — you're all paid up" | Retry; submission rejected: shows the admin's reason with a **Resubmit** action                           |
| Payment awaiting confirmation | Status chip "Awaiting confirmation" | —                              | Shows submitted reference and date; "The admin will confirm after checking the bank statement"            |
| Bill generation               | Progress indicator, background job  | "No units to bill"             | Per-unit failures listed; completed units retained; safe re-run (idempotent)                              |
| Service requests              | Skeleton                            | "No requests yet. Raise one"   | Upload failure per-photo retry                                                                            |
| Notifications                 | Skeleton                            | "You're all caught up"         | Retry                                                                                                     |
| CSV import                    | Row progress                        | —                              | Row-level error report                                                                                    |
| Developer log viewer          | Skeleton                            | "No errors for this filter"    | Retry                                                                                                     |
| Module config                 | Skeleton                            | —                              | Save failure keeps toggle unchanged and shows reason                                                      |

---

## 13. Edge Cases and Business Rules (explicit)

- A unit with no active approver: visitor entry shows "No resident to notify"; guard follows `VIS-4` policy.
- Multiple approvers respond simultaneously: first response wins; the others see the final status.
- Same email, multiple societies: allowed; roles are per society.
- Resident leaves (move-out) with dues: admin can still view/collect dues; the ledger stays attached to the unit; new occupant does not inherit individual-level history. Outstanding unit dues are billed to the current owner. **[D-29 — Approved 2026-11-09]**
- Bill generated twice for the same period: blocked (`BIL-2`).
- Resident submits a UTR the admin cannot find in the statement: admin rejects with a reason; resident may resubmit. Same UTR submitted twice: blocked (`BIL-16`). Resident pays the wrong amount: admin confirms the actual amount received (partial/advance rules `BIL-8`, `BIL-9`) or rejects with a reason.
- Module disabled mid-flow (e.g., visitor pending): pending items freeze; guard sees module-disabled; on re-enable they expire if past timeout.
- Deleting a unit with history: blocked; deactivate only.
- Time zones: use IST for all displays and business dates, regardless of browser or server timezone. Preserve the exact instant of previously recorded timestamps. Other zones are a future Pro feature. **[Owner-approved 2026-11-21]**
- Pre-approval code reuse: single-use by default; multi-use within window optional per invite (**[A-30]** MVP single-use only).

---

## 14. MVP Scope, Out of Scope, Success Criteria

<a id="prd-mvp"></a>

**In scope**

- Core: OTP auth, society/blocks/units, residents, roles, in-app notifications, module registry & developer config, error log + audit log + log viewer, CSV import.
- Visitor management (walk-in, pre-approval by code, history, blacklist warning).
- Delivery management (allow/leave/deny, parcel collection).
- Billing (charges, bill generation, UPI payments with admin confirmation, direct payment recording, fines, late fee, reminders, dashboards, receipts).
- Service requests (create, assign, track, rate).
- English only, responsive web (PWA) per **[D-23]**.

**Release gating**: each module released only after its acceptance criteria and UAT pass; modules can ship independently behind the module toggle.

### 14.2 Post-MVP (planned, not in MVP)

Staff, Housekeeping inventory, AMC, Notice board, Amenity booking (in that order, per D-02/D-21/D-22).

Expansion waves P3–P5 (D-38, Section 3 and Section 5.10): expenses, directory, tenancy, documents, parking, SOS; then polls, meetings, vendors, patrol, metering, analytics; then asset register, community, events, home services, SLA escalation and multi-language. The multi-society view is deferred (D-65).

Before the demo seed and UAT (D-98, P62): the "Holo" look on every screen, a light/dark choice (CORE-51), guest pass sharing (VIS-11) and a call-gate button (CORE-52).

### 14.3 Explicitly Out of Scope (until you request)

- Native iOS/Android apps (unless D-23 changes it)
- Full double-entry accounting (general ledger, trial balance, balance sheet), budgeting beyond the limited budget plan added in D-83 (EXP-31–EXP-35), payroll, and paying vendors from within the app (D-39 limits `expense` to simple bookkeeping)
- In-app SaaS subscription billing for societies
- Hardware integrations (intercom, boom barriers, RFID, ANPR, CCTV)
- Offline mode (unless D-25 changes it)
- SMS, WhatsApp or phone-call alerts, including for SOS (D-41)
- Payments inside the marketplace or events
- Vendor/technician/service-provider logins
- White-label per-society branding beyond logo
- Developer impersonation of users
- AI features, chatbots
- Public APIs / third-party developer access

### 14.4 Success Criteria

**Product (pilot of 2–3 societies, 90 days after MVP go-live)**

| Metric                                                                   | Target                 |
| ------------------------------------------------------------------------ | ---------------------- |
| Resident activation (signed in at least once / invited)                  | ≥ 70%                  |
| Visitor entries logged digitally vs. total gate traffic (guard-reported) | ≥ 90%                  |
| Median visitor approval response time                                    | < 60 s                 |
| UPI payments confirmed by admin within 24 h of submission                | ≥ 90%                  |
| Service requests resolved within SLA                                     | ≥ 80%                  |
| Admin time to run monthly billing                                        | < 30 min for 300 units |
| Monthly active residents / activated                                     | ≥ 60%                  |
| Pilot society NPS or satisfaction (admin)                                | ≥ 8/10                 |

**Technical**

| Metric                                              | Target              |
| --------------------------------------------------- | ------------------- |
| Unhandled errors with reference ID captured         | 100%                |
| Median time to locate an error from reference ID    | < 2 min             |
| Zero cross-tenant data leaks (tests + review)       | 0                   |
| Module toggle takes effect                          | < 1 min, UI and API |
| Payments awaiting confirmation for more than 3 days | 0 at weekly review  |
| Uptime                                              | ≥ 99.5%             |

---

## 15. Risks

| Risk                                           | Mitigation                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Guards resist adoption / slow data entry       | Minimal-field forms; simple large-button UI; pilot training                                 |
| Login emails land in spam or are delayed       | Verify sender domain (SPF/DKIM), use a reputable provider, show resend and support guidance |
| Wrong or fraudulent UPI ID entered in settings | Audit log, committee notified, "last changed" shown to residents (BIL-15)                   |
| Admin workload confirming payments manually    | Review queue with filters; revisit a payment gateway after pilot                            |
| Notifications unreliable on iOS web push       | Guard can call the resident; add SMS/WhatsApp alerts post-MVP (D-06)                        |
| Scope creep with many modules                  | Enforce module boundaries and this PRD's out-of-scope list                                  |
| Data privacy (visitor/staff PII)               | Minimum data, access by role, retention rules                                               |
| Poor network at gate                           | Clear error states; revisit D-25                                                            |

---

## 16. Assumptions Register

| ID   | Assumption                                                                                                                                        |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| A-01 | Visitors, domestic staff, and vendors are not app users in MVP                                                                                    |
| A-02 | India market: INR, +91, UPI                                                                                                                       |
| A-03 | Society size 50–1,500 units, multi-block supported                                                                                                |
| A-04 | Guards use a shared device or their own Android phone                                                                                             |
| A-05 | `delivery` independent of `visitor`                                                                                                               |
| A-06 | Session length 30 days                                                                                                                            |
| A-07 | One user can belong to multiple societies                                                                                                         |
| A-08 | Module settings are developer-only in MVP                                                                                                         |
| A-09 | Error logs kept 90 days; audit logs 2 years                                                                                                       |
| A-10 | Frequent visitors are P2 (delivered in MVP+ 2026-11-14)                                                                                           |
| A-11 | Any approver for the unit can approve; first response wins                                                                                        |
| A-12 | Blacklist only warns the guard (does not auto-block)                                                                                              |
| A-13 | Unit-level delivery preference setting                                                                                                            |
| A-14 | Delivery pre-announce is P2 (delivered in MVP+ 2026-11-14)                                                                                        |
| A-15 | Payments allocated to oldest dues first                                                                                                           |
| A-16 | Advance payments kept as credit                                                                                                                   |
| A-17 | Bills immutable once published; corrections via adjustments                                                                                       |
| A-18 | Vendors are text records, not users                                                                                                               |
| A-19 | Domestic staff add flow requires admin approval by setting; default is required, and matching profiles require review before linking              |
| A-20 | Per-day staff block is P2; the block applies only to the requesting resident's unit                                                               |
| A-21 | AMC–service request link is P2                                                                                                                    |
| A-22 | Scale: 100 societies, 100k users in year 1                                                                                                        |
| A-23 | DPDP Act principles apply                                                                                                                         |
| A-24 | English only in MVP                                                                                                                               |
| A-25 | Committee is read-mostly                                                                                                                          |
| A-26 | Family members can't pay dues by default                                                                                                          |
| A-27 | Tenants see only data from their tenancy period                                                                                                   |
| A-28 | Entry records kept 1 year                                                                                                                         |
| A-29 | Data deletion requests handled manually by developer                                                                                              |
| A-30 | Pre-approval codes are single-use                                                                                                                 |
| A-31 | In shared gate-account mode, the RWA admin chooses whether guards identify themselves by picking their name or by a personal PIN (approved, D-30) |
| A-32 | UPI app deep links work on most Android UPI apps; iPhone support varies, so QR and copy-UPI-ID are always available                               |
| A-33 | Admin confirms UPI payments manually from the bank/UPI statement; there is no bank integration                                                    |
| A-34 | Email is the unique login identity in MVP; mobile numbers are optional profile data                                                               |
| A-35 | Login methods are separated from user identity so mobile OTP, passwords and social login can be added later without migrating users               |
| A-36 | Expansion modules link to other optional modules only when those are enabled; none requires another optional module                               |

---

## 17. Decisions Requiring Your Approval

Items marked **High** block design/build of the affected module; resolve them before that module starts.

| ID                    | Decision                                          | Recommendation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Priority |
| --------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| D-01                  | Product name                                      | **Approved 2026-11-09:** Homeish, tagline "A little more like home." (chosen the same day because the originally requested `.vercel.app` address was unavailable; existing logo mark kept)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Closed   |
| D-02                  | MVP module set & order                            | **Approved 2026-11-09:** Core + Visitor + Delivery + Billing + Service Request; Staff/HK/AMC next                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Closed   |
| D-03                  | Login method                                      | **Approved 2026-11-09:** email + code now; mobile OTP, passwords and Google later                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Closed   |
| D-04                  | Developer login security                          | **Approved 2026-11-09:** email + password + TOTP MFA, separate route                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Closed   |
| D-05                  | Resident onboarding                               | **Approved 2026-11-09:** email invite or society-code request with admin approval                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Closed   |
| D-06                  | Notification channels in MVP                      | **Approved 2026-11-09:** in-app + push + email; SMS/WhatsApp post-MVP                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Closed   |
| D-07                  | Suspended society behavior                        | **Approved 2026-11-09:** read-only access                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Closed   |
| D-08                  | SaaS subscription billing in-app                  | **Approved 2026-11-09:** no in-app billing; invoice outside Homeish                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed   |
| D-09                  | Error tracking approach                           | **Approved 2026-11-09:** Sentry plus Homeish ErrorLog                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Closed   |
| D-10                  | No-response visitor policy                        | **Approved 2026-11-09:** guard may allow by society setting, with a required reason and audit entry                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed   |
| D-11                  | QR vs code for pre-approvals                      | **Approved 2026-11-09:** QR and the same readable 6-digit code in MVP                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Closed   |
| D-12                  | Billing calculation methods                       | **Approved 2026-11-09:** fixed per unit, per sq ft, custom per unit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed   |
| D-13                  | Late fee rule                                     | **Approved 2026-11-09:** fixed amount or percentage after grace period; no compounding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Closed   |
| D-14                  | Payment gateway                                   | **Approved 2026-11-09:** none in MVP; UPI direct to society, admin confirms                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Closed   |
| D-15                  | Funds flow (society account vs platform)          | **Approved 2026-11-09:** direct to the society's UPI account                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Closed   |
| D-16                  | Gateway fee bearer                                | Not applicable in MVP (no gateway)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Closed   |
| D-17                  | Common-area requests visibility                   | **Approved 2026-11-09:** all residents may read; no resident edits or comments in MVP; upvoting delivered in MVP+ 2026-11-14                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Closed   |
| D-18                  | ID proof handling for staff                       | **Approved 2026-11-09:** optional ID type + last four digits; no full document                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Closed   |
| D-19                  | Payroll for society staff                         | **Approved 2026-11-09:** out of scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Closed   |
| D-20                  | Housekeeping = inventory only                     | **Approved 2026-11-09:** stock tracking only; no cleaning schedules or QR area logs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed   |
| D-21                  | Add Notice Board module                           | **Approved 2026-11-09:** include as P2-4                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Closed   |
| <a id="d-22"></a>D-22 | Add Amenity Booking module                        | **Approved 2026-11-09:** include as optional P2-5                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Closed   |
| D-23                  | Client platform                                   | **Approved 2026-11-09:** installable web app (PWA) for all roles                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Closed   |
| D-24                  | Tenancy model                                     | **Approved 2026-11-09 (with stack approval):** shared database, separated per society                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Closed   |
| D-25                  | Offline support for guards                        | **Approved 2026-11-09:** not in MVP                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed   |
| D-26                  | Committee approval for waivers                    | **Approved 2026-11-09:** admin-only by default; optional society setting enables committee approval                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed   |
| D-27                  | Developer impersonation                           | **Approved 2026-11-09:** no impersonation or view-as access                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Closed   |
| D-28                  | Message provider                                  | **Approved 2026-11-09:** Brevo for email now; SMS provider decided later (post-MVP)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed   |
| D-30                  | Guard identification in shared gate-account mode  | **Approved 2026-11-09:** RWA admin chooses per society: pick name or personal PIN                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Closed   |
| D-31                  | Protection of society UPI details                 | **Approved 2026-11-09:** admin edits; audited; admins and committee notified; residents see last-changed date                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Closed   |
| D-32                  | How a UPI payment is marked paid                  | **Approved 2026-11-09:** resident submits UTR (optional screenshot); admin confirms or rejects                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Closed   |
| D-33                  | First-ten society offer                           | **Approved 2026-11-09:** first ten live societies pay no Homeish subscription; production hosting remains separately funded; decide later pricing before society eleven is invited                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Closed   |
| D-34                  | Public website, society subdomains and beta       | **Approved 2026-11-09:** public marketing root; interactive synthetic demo with periodic resets; future society subdomains, Maplewood address reserved but disabled, onboarding via the create-society script (post-MVP); separate beta Vercel project/branch; beta-to-main release flow                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Closed   |
| D-35                  | Percentage late-fee precision and limit           | **Approved 2026-11-10:** allow up to two decimal places, greater than 0% and capped at 100%; fixed fees use whole paise; late fees remain off by default                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Closed   |
| D-36                  | Billing due date and area-charge rounding         | **Approved 2026-11-10:** each society chooses a due day (1–31 or last day of the month) and rounds per-square-foot charges to the nearest rupee or paise, half up; defaults are the 10th and nearest rupee                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Closed   |
| D-29                  | Dues ownership on tenant/owner change             | **Approved 2026-11-09:** balance stays with the unit and is billed to the current owner                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Closed   |
| D-37                  | Staff registration, gate and block behavior       | **Approved during P12 kickoff:** approval required by default; matching profiles create a pending link; day blocks are unit-only; guards do not see phone or ID details; entry/exit is explicit with one open attendance; society shifts are one status per person/date                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Closed   |
| D-38                  | Expansion module roadmap                          | **Approved 2026-11-14:** add the P3 (must-have), P4 (high value) and P5 (good to have) waves in Section 3/5.10; build may run in parallel with pilot hardening; no expansion module is enabled for a live society before the pilot go-live gates close                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Closed   |
| D-39                  | Expenses & accounts depth                         | **Approved 2026-11-14:** simple bookkeeping (expenses, receipts, cash/bank books, income-vs-expense reports); no double-entry ledger. **Approved and implemented in D-77 (2026-11-22):** also allow read-only receipts-and-payments, month-by-head and multi-year views and a limited financial-position summary that is not a balance sheet; still no double-entry, balance sheet, depreciation or accruals. P41.1, P41.2 and P41.4–P41.7 are on beta/testdb; owner UAT and live enablement remain pending                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Closed   |
| D-40                  | Polls & voting source                             | **Approved 2026-11-14:** port Civic Pulse's voting rules, privacy design, lifecycle and exports into a native `poll` module on Homeish's shared database; Civic Pulse continues as a standalone product                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Closed   |
| D-41                  | SOS delivery channels                             | **Approved 2026-11-14:** in-app notifications and Realtime only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Closed   |
| D-42                  | Voting entitlement                                | **Approved 2026-11-14:** one vote per unit by its designated representative; tenant voting is a society setting, off by default                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Closed   |
| D-43                  | Phase-kickoff decisions for each expansion module | Open: resolved at the start of each phase (IMPLEMENTATION_PLAN Section 2.4 and each phase's "Kickoff decisions"), as was done for P12–P15                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | High     |
| D-44                  | P16 expenses & accounts kickoff decisions         | **Approved 2026-11-14:** standard categories; cash and one or more bank accounts with opening balances; committee approval over ₹50,000 (society-configurable); closed months locked and admin reopen with audited reason; financial year 1 April–31 March                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Closed   |
| D-45                  | P17 directory kickoff decisions                   | **Approved 2026-11-14:** residents see name/unit by default, phone hidden unless opted in; guard vehicle lookup shows unit but no phone; no per-unit vehicle cap; deactivate at move-out and erase personal directory data after one year, retaining required audit records                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Closed   |
| D-46                  | Emergency-contact visibility                      | **Approved 2026-11-14:** active household, admin and committee may view contacts; guards cannot view contacts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Closed   |
| D-47                  | P17 directory follow-up policies                  | **Approved 2026-11-14:** admin/committee may see verified phone data despite resident-directory opt-out; committee is read-only; Core occupancy end deactivates directory access immediately and the one-year purge clock uses recorded `ended_at`; use the standard authenticated-action lookup rate limit; add database-side pagination because maximum society size is unknown                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Closed   |
| D-48                  | Directory records on an in-society unit move      | **Approved 2026-11-14:** transfer active vehicles and emergency contacts to the new unit with audited changes; clear vehicle verification for re-verification; keep visibility preferences attached to the person                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Closed   |
| D-49                  | Homepage delivery and deferred demo connection    | **Approved 2026-11-15:** implement H1 and H2 locally; defer separate demo setup until the product is ready, then connect it in a separately authorised task. Preserve host boundaries. Owner subsequently approved the delivered copy and three synthetic screenshots. **2026-12-04:** P61 superseded the disabled state; the public site has one connected **Try demo** entry and the demo owns society/role selection. Full owner UAT and public-demo/main release remain pending.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Closed   |
| <a id="d-50"></a>D-50 | P18 tenancy workflow, privacy and five-hour scope | **Approved 2026-11-15:** T1 first, then complete verified P18 slices within five hours, local only. Rental agreement required; police proof configurable/off by default; no government ID copies; private 5 MiB PDF/JPG/PNG with the access/retention policy in §5.10.3. Admin approval schedules; admin actual completion changes Core occupancy. Any one active owner consents to move-in, no bypass; no separate consent for move-out. No move fees/deposits. Positive dues block completion/NOC with Billing enabled, no override; disabled Billing is explicitly not checked. Approve the NOC template and 30/7/0-day in-app expiry reminders above. **D-78 (2026-11-22; on beta/testdb with P51):** allows an admin-approved conditional handover and permanent numbered certificates for new issues only (TEN-9–TEN-11)                                                                                                                                                  | Closed   |
| D-51                  | P19 document repository kickoff decisions         | **Approved 2026-11-15:** see §5.10.4. Seeded admin-managed folders with per-folder audience; PDF/JPEG/PNG up to 5 MB; every download audited; no resident uploads; unit documents for all occupants or owners only; tenancy NOCs read-only; versions kept, archive never delete; signed links.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Closed   |
| D-52                  | P20 parking kickoff decisions                     | **Approved 2026-11-15:** see §5.10.5. Car/two-wheeler/visitor/EV slots; unlimited allocation, no fees; FIFO waitlist per type with audited skip reason; optional directory vehicle links under the capacity rule; visitor passes up to 24 hours linked to visitor entries; reports notify the matched unit and admins; photos kept 3 days by default (1–90).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Closed   |
| D-53                  | P21 SOS kickoff decisions                         | **Approved 2026-11-15:** see §5.10.6. Residents and guards raise; configurable recipients (guards and admins on, committee off, residents off/floor/block/society); in-app and Realtime only (D-41); persistent banner and 30-second guard sound; audited acknowledge/update/close with reasons; raiser cancel before acknowledgement; one open per unit and three per unit per hour; seeded India emergency contacts; no shift concept.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Closed   |
| D-54                  | P24 vendors and purchase approvals decisions      | **Approved 2026-11-16:** see §5.10.9. 1 quote below ₹25,000, 3 from ₹25,000 (society settings) with audited admin override; 0–5 committee approvals (default 1), 0 means admin approves alone; requester never approves; 1–5 star ratings visible to admin and committee. <a id="d-54"></a>                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Closed   |
| D-55                  | P25 guard patrol decisions                        | **Approved 2026-11-16:** see §5.10.10. Printable A4 QR sheet with typed codes; built-in browser QR reader, no new library; rounds per shift with grace period and missed-checkpoint flags; low/medium/high/critical severity, high and critical notify admins immediately; up to 3 photos per incident kept 90 days (30–365). <a id="d-55"></a>                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Closed   |
| D-56                  | P26 utility metering decisions                    | **Approved 2026-11-16:** see §5.10.11. Water, electricity, DG and gas meters per unit or common area; flat rate per meter type (slabs later); admins and guards record, residents submit with photo for admin approval; monthly cycle, approved readings billed once, automatically with bill generation, on a separate rounded utility bill. <a id="d-56"></a>                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Closed   |
| D-57                  | P28 asset register decisions                      | **Approved 2026-11-16:** see §5.10.13. Society-defined categories; admin edits, committee views, residents and guards cannot see; history is manual entries plus AMC visits when `amc` is enabled; no depreciation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed   |
| D-58                  | P31 home-services directory decisions             | **Approved 2026-11-16:** see §5.10.13. Admins add providers; committee suggestions need admin approval; residents rate 1–5 stars once per provider (editable) with an optional comment that an admin can hide; raters named to admins and committee only; hidden text admin and author only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Closed   |
| <a id="d-59"></a>D-59 | P32 SLA escalation decisions                      | **Approved 2026-11-16:** see §5.10.13. Missed SLA escalates to admins, then to committee after N more days (default 2, per category) on the daily job; always in-app, admin may add email; timeline entry visible to the requester.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed   |
| D-60                  | P22 polls and voting decisions                    | **Approved 2026-11-16:** see §5.10.7. Primary occupant (else earliest owner) represents the unit, changeable by admin or owner with audit; tenant voting from the society setting, overridable per draft vote, frozen at schedule or immediate activation; whole society or chosen blocks; NOTA; live public totals; deadline extension, early completion and cancellation with reasons; committee turnout counts only while open; no emails in exports; in-app notifications; per-person records deleted after 2 years, totals kept; load test 500 units and 100 concurrent voters. <a id="d-60"></a>                                                                                                                                                                                                                                                                                                                                                                          | Closed   |
| D-61                  | P23 meetings and AGM decisions                    | **Approved 2026-11-16:** see §5.10.8. AGM/SGM invite all units and committee meetings invite committee members by default, editable by blocks, floors or units; notice periods are society settings with a warning only; quorum percentages are society settings shown as an indicator; admin-recorded attendance, proxies counted, admin-controlled resident self check-in; manual resolution outcomes plus optional `poll` link; committee drafts minutes, admin publishes, PDF to `document` when enabled; action-item owner scope is a society setting; in-app plus push; records kept permanently. <a id="d-61"></a>                                                                                                                                                                                                                                                                                                                                                       | Closed   |
| D-62                  | P27 analytics dashboard decisions                 | **Approved 2026-11-16:** see §5.10.12. Catalogue of 2–3 metrics per module chosen by the admin (ANL-1 six on by default); committee sees financial aggregates; monthly 3/6/12-month trends plus current financial year for money; totals and buckets only with links to module screens; live calculation; admin-only CSV/PDF export; catalogue reviewed by the owner before release. <a id="d-62"></a>                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Closed   |
| D-63                  | P30 events and RSVPs decisions                    | **Approved 2026-11-17:** see §5.10.13 for the event and RSVP rules, including audience-change withdrawals, full refunds and notifications.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Closed   |
| D-64                  | P29 community and marketplace decisions           | **Approved 2026-11-17:** see §5.10.13 for the moderation, mute, listing expiry and notification rules.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Closed   |
| <a id="d-65"></a>D-65 | P34 multi-society overview and operators          | **Deferred 2026-11-17:** the need is not confirmed, so P34 is not planned. The owner's latest preferred scope (a read-only, totals-only overview for existing admins and committee members; no outside operator accounts), the earlier operator options and the open questions are kept in [deferred-features.md](roadmap/deferred-features.md#multi-society-overview-and-operators-was-p34). Revisit only when the owner brings it back.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Deferred |
| D-66                  | P33 English/Hindi kickoff scope                   | **Approved 2026-11-17:** see the P33 owner decisions in §5.10.13. Society-facing screens only; English outputs; profile/device preferences; owner review before live Hindi.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Closed   |
| D-67                  | P33 Hindi availability gate                       | **Approved 2026-11-17:** English is always available; Hindi requires the developer-enabled Language Support module and an admin-enabled society setting, both off by default. Admins manage the setting; committee members read it. Turning either gate off forces signed-in society screens to English without changing saved preferences. Signed-out device choice remains separate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Closed   |
| <a id="d-68"></a>D-68 | P48 staff-record additions                        | **Approved 2026-11-19:** see STF-13–STF-15 in §5.5. Society staff only; Left shows as blocked; notes written by admins, read by admins and committee, editable with audit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Closed   |
| <a id="d-69"></a>D-69 | P39 accounts additions                            | **Approved 2026-11-19:** see EXP-7–EXP-11 in §5.10.1. Running balances, RV/PV voucher numbers per financial year with one-time numbering of old entries, 30-day reconciliation ageing, an app-user petty-cash custodian with handover counts, and financial-year net flow. No new postings.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Closed   |
| <a id="d-70"></a>D-70 | P49 helpdesk additions                            | **Approved 2026-11-19:** see SRQ-10–SRQ-20 in §5.4. Changes SRQ-1/3/5/6/9 and D-59: four priorities, a category × priority target table, a per-society choice of committee wait, On Hold, reports, feedback, intake source, daily checks and vendor picking. Existing societies keep the per-category committee wait; new societies start per priority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Closed   |
| <a id="d-71"></a>D-71 | B2 toolkit additions (P35 core, P38, P47, P53)    | **Owner-approved for Batch 2 implementation:** P47 and P38.2–P38.4; see §§5.3, 5.10.9 and 5.10.13. Includes 60/30-day AMC/contract bands, the seven-day invoice Due Soon window, five-day vendor-terms fallback, capped staff-day deductions, yearly work orders, P16-linked partial payments, AMC visit intervals with no pre-first-visit due date, and P38/P35 access and workflow boundaries. Partly paid overdue bills show both labels. P47 phase details approved 2026-11-19: label-only auto-renew, notice-deadline reminders, split P16 payment links, edit-with-history rules and an added default-off "AMC renewal bands" P27 metric. P38.1 remains blocked pending external review. P38 plans have no in-app approval or financial effect; recovery actions stay internal, and the as-of report excludes advance/unallocated credit. P35 core approved 2026-11-20 (CORE-19 to 26); P35.8–P35.12 stay open. P53 approved 2026-11-20 (NTC-4, NTC-5, CORE-27, CORE-28). | Closed   |

---

**<a id="d-72"></a>D-72 — P37 billing additions (Approved 2026-11-20):** Supplements the original D-12 decision with the fourth charge method in BIL-1. Adopts the first-of-month occupancy, confirmed actual tenant move-in, estimate and reports contracts in BIL-22–BIL-24. P37.5 bill email and sharing are on beta/testdb under BIL-27/D-88; no new delivery provider is approved.

**<a id="d-73"></a>D-73 — P39.5 and P40 manual fund tracking (Approved for local implementation 2026-11-21):** See EXP-12–EXP-19. The owner selected manual tools with a warning instead of requiring a professional review inside the app, including for redevelopment transfers. This decision did not claim legal or accounting approval or authorize release or live use. Beta was approved separately; live use remains unapproved. P40.9 was built with P50 under D-82 and is on beta/testdb.

**<a id="d-74"></a>D-74 — P40 plan recheck refinements (Approved 2026-11-21):** After the plan was checked against the code, the owner chose: (1) suggested fund splits for Billing collections from bill charge lines, and optional suggested funds per expense category and income type, always confirmed by an admin (EXP-12, EXP-13); (2) a cutover on the first day of a month whose previous month is closed (EXP-12); (3) a new Accounts transfer between the society's own accounts with a deposit account type, so fixed deposits are held in Accounts and never double counted (EXP-17, EXP-20). This narrows GAP-M11-04-A only for paired own-account transfers; journal entries, a general ledger and trial balance remain excluded. EXP-20's exact contract was confirmed at the coding go-ahead. (4) P40.1 is split into P40.1a–P40.1c. This decision did not authorize release or live use; beta was approved separately and live use remains unapproved.

**<a id="d-75"></a>D-75 — P44 document-governance kickoff (Approved 2026-11-22 for the buildable scope; on beta/testdb):** See DOC-5–DOC-9 and the choices in §5.10.4. DOC-5–DOC-7 and DOC-9 are implemented, including the selected P18 NOC sources, retained P44 records after NOC-file deletion, one latest-milestone catch-up and publishing code that remains locked. DOC-8 and the private case log followed under D-86 and are on beta/testdb 2026-11-24. The later publication unlock, owner UAT, main release and live use remain separate gates. The compatibility rollback reader is closed by [D-99](#d-99).

**<a id="d-76"></a>D-76 — P45 agenda timing and templates (Implemented on beta/testdb 2026-11-22):** The released beta scope adds optional duration estimates and reusable, society-shared templates tagged by meeting type. Blank durations stop the estimate chain; admins alone manage and use templates; applying copies items into an editable draft and asks before replacing an existing agenda; archived templates can be restored. Copies do not change when templates are edited. Timing is advisory only and does not assert legal sufficiency or statutory defaults. Owner UAT, main release and live enablement remain separate approvals.

**<a id="d-77"></a>D-77 — P41 financial reports kickoff (Implemented on beta/testdb 2026-11-22):** The owner chose a receipts-and-payments statement and month-by-head table on a new Statements tab (EXP-21), a limited financial-position summary with all five lines (EXP-22), a five-year comparison (EXP-23), an audit tracker covering appointment, queries, report and opinion, objections and year-end checks (EXP-24), an AGM report draft with six switchable sections shared as PDF only (EXP-25), and four derived finance figures (EXP-26). This updates D-39 only to allow these read-only views. As with D-73, EXP-24/EXP-25 are behind an acknowledged warning; professional accountant, auditor and legal review is recommended but not an in-app prerequisite. P41.3 budget schedules remain blocked for B7. The owner accepted the eight planning defaults in the implementation plan's P41 kickoff decisions on 2026-11-22. The approved B5 scope is implemented and verified on beta/testdb; owner UAT, main release and live use remain separate approvals.

**<a id="d-78"></a>D-78 — P51 and P35.10–P35.12 transfer and clearance kickoff (Implemented on beta/testdb 2026-11-22):** The owner chose to build behind an acknowledged warning, following the P41 pattern, with qualified legal review recommended but not an in-app prerequisite. The buyer is a typed name, optionally linked to an invited member. Cases are tracker-only and never change Core ownership. The owner chose five forward stages plus Rejected/Withdrawn, and two Tenancy settings. Handover covers specific bills by default, or the total balance. Agreement evidence is an admin note by default, an uploaded signed agreement, or in-app consent plus upload. Certificates get per-society, per-financial-year numbers and a typed signatory designation. Cases, handovers and new certificates are kept permanently. Admins manage, committee reads, and parties see only their own records. The owner accepted the twelve planning defaults in the implementation plan's P51 kickoff decisions. TEN-7–TEN-11 now change TEN-3 and D-50 for new issues in this scope. Existing NOCs keep their meaning and retention. Owner UAT, qualified legal wording review, main release and live use remain separate approvals.

**<a id="d-79"></a>D-79 — P52 tenant, parking and facilities kickoff (Implemented on beta/testdb 2026-11-22):** The owner selected the planned five-task, approximately eight-block scope. P18 progress remains derived from existing records; verification tracking is optional/off by default, stores `pending`, `verified` or `rejected` plus date/reference, and collects no full ID copies. Agreement type is `rental`, `leave_and_licence`, `company_lease`, `paying_guest` or `other`. Parking gains operational condition and read-only vacancy/vehicle-count summaries, without fees or vehicle-expiry fields. P15 gains a resident month calendar with availability-only as the default; admins may select name or name-and-unit visibility, subject to Directory being enabled and its resident visibility preferences. This is a new P52-only exception to D-22; the existing booking picker remains anonymous for other units. Same-amenity overlap is only an integrity warning. Facility activity requires a link to a P15/P28/P14/P13 source and inherits that source's retention; P13 remains the service workflow. No deposit accounting, duplicate ledgers, new module or dependency is authorized. Owner UAT, main release and live enablement remain separate approvals.

**<a id="d-80"></a>D-80 — P42 expense control kickoff (Proposed 2026-11-22; approved for local coding 2026-11-23):** For P42.1, P42.3 and P42.4, the owner chose:

- **Category details (EXP-27):** an admin-typed category group with existing groups suggested, and an optional owner linked to an active admin or committee member.
- **Vendor spend report (EXP-28):**
  - admin-confirmed payee-to-vendor mappings in addition to P47.7 bill-payment links;
  - a separate approved-quote column;
  - a 40% "High share" reporting signal;
  - CSV and PDF downloads.
- **Savings tracker (EXP-29):** admins manage and committee views; evidence may include a link and an optional private file.

The owner accepted the fourteen planning defaults in the implementation plan's P42 kickoff decisions. The scope is re-sized to about 5 blocks. This keeps GAP-M13-01/04/08 Option A: no budget source, no second approval tracker and no duplicate metrics. P42.2 was the later B7 slice and is on beta/testdb 2026-11-24. Main release and live use each need separate approval.

**<a id="d-81"></a>D-81 — P46 official elections kickoff (Proposed 2026-11-22; approved for local coding 2026-11-23):** Building on the 2026-11-19 decisions (app count, returning-officer declaration, secret ballot, admin-prepared locked voter list, admin confirmation instead of uploaded proof), the owner chose:

- reuse of the P22 secret-ballot engine as a separate official election type, with P22 polls unchanged;
- a legal type (Apartment association or Housing co-operative) picked when switching on, shown on every election;
- one voter per unit, the earliest active owner unless the admin names another owner; admin removal with a reason, never automatic from dues;
- self-nomination only, by any active owner of a listed unit, for one or more posts; optional proposer/seconder support (setting off by default) that never replaces self-nomination; final acceptance by the returning officer, or an admin while none is appointed;
- a returning officer who may be any society member or an outside person invited for one election, who may still vote if a listed voter, but may never be a candidate;
- online-only voting with NOTA; ties resolved and recorded by the returning officer; unopposed declarations;
- when someone wins several posts, the candidate chooses and the app refills the other posts (default), or the returning officer decides (setting);
- results and turnout for all residents, the who-voted list for admins and the returning officer;
- voter disputes within a dispute window (default 5 days, admin-set); recorded outside-app results; linked election costs; permanent retention.

The owner accepted the twenty-four planning defaults in the implementation plan's P46 kickoff decisions. The scope is re-sized to about 12 blocks. This changes POL-4's entitlement only for official elections and adds an election-scoped sign-in for outside returning officers to CORE-9's closed sign-up. It does not change D-60, D-61 or D-42 for existing polls and meetings, and M02 legal membership work remains deferred. Coding, hosted migration, release and live use each need separate approval.

**<a id="d-82"></a>D-82 — P50 major repairs and redevelopment with the P40.9 forecast (Implemented 2026-11-23; on beta/testdb, not on main or live):** Building on the 2026-11-19 batch decisions (new optional module, committee-set scoring criteria, the app never picks a winner, what-if-only levies, redevelopment limited to admins and committee), the owner chose:

- planning P40.9 and P50 together; module key `major_works`; admins change records and committee members read and score;
- residents see repair-project status and progress only; owners see only their own unit's consent status;
- a typed project budget by default, with an optional switch to a linked P40.4 sanctioned-work record; spend only from tagged posted Accounts entries;
- structural audits with a private report and 30-day due reminders;
- quotes from a linked Vendor purchase request, or typed up to three; private per-member scores shown only as averages after scoring closes;
- what-if scenarios split by unit area or equal per unit, for admins and committee only;
- side-by-side developer offers labelled as unverified;
- consent by an owners-only in-app poll by default, with a society setting for admin-recorded consent only, after a one-time admin accepted-risk confirmation; no statutory threshold claim;
- a 10-year repair forecast under Accounts → Funds with each item's own inflation %, a "Start a project" link and a fund gap;
- a full summary for admins and committee, plus a simplified resident version (status and progress only); permanent repair records and an 8-year purge of archived redevelopment records.

The owner accepted the nineteen planning defaults in the implementation plan's P50 kickoff decisions. P50 is re-split into eight tasks, about 15 blocks, and P40.9 stays M. This adds module 25 and extends POL-1 only with draft consent polls created from a proposal; D-60, D-42 and EXP-15 are otherwise unchanged. Coding, hosted migration, release and live use each need separate approval.

**<a id="d-83"></a>D-83 — Budgets: P41.3, P42.2 and P42.5 (Approved 2026-11-23; on beta/testdb):** P42.5, P41.3 and P42.2 are on beta/testdb. The owner changed GAP-M13-01 from Option A to Option B: a limited yearly budget plan with recorded changes, kept separate from the books. Actuals come from posted Accounts entries, plus the retained-deposit income reclassification that D-84 adds with P35.8–P35.9; that reclassification is not a second cash entry. The owner chose:

- budgets for spending by expense category and for money in by type (maintenance collections, donations, interest, other);
- blank starting figures, or a copy of last year's actuals with an optional admin-typed percentage and no default;
- month spreading chosen per head (equal monthly by default, quarterly, half-yearly, first month or month by month);
- approval recorded by an admin (committee or general body, date, optional meeting or document link), with no in-app vote;
- changes recorded as increases and decreases with reasons and approval details, a move between heads saved as a pair, and the original and current budget both shown;
- three cash-flow forecast methods (budget by default, last three months' average, none), chosen per society in Accounts settings;
- a projected year-end at the current pace against plan; on-screen warnings only;
- admins manage and committee members read, with CSV and PDF downloads; residents see a summary of the approved budget.

The owner accepted the seventeen planning defaults in the implementation plan's budget kickoff decisions (P42). This adds task P42.5 (L); with P41.3 (M) and P42.2 (M) the budget work is about 7 blocks in B7. It narrows the PRD's out-of-MVP and §14.3 budgeting exclusions only for EXP-31–EXP-35. D-39 and P16 bookkeeping, D-44 and D-54 approvals and the P27 catalogue are unchanged (GAP-M13-04 A and GAP-M13-08 A stand). Coding, hosted migration, release and live use each need separate approval.

**<a id="d-84"></a>D-84 — Amenity deposits: P35.8–P35.9 (Implemented 2026-11-23; on beta/testdb 2026-11-24):** The owner selected the full optional deposit lifecycle, off by default. The deposit is separate from the P15 amenity fee and from P39 fixed deposits. Payments/refunds happen outside Homeish and are recorded by an admin. The owner chose a per-amenity amount with an admin override only before booking confirmation; multiple partial receipts/refunds; and resident visibility of deduction evidence. In the default per-amenity confirmation mode, deposit-required bookings wait for full payment; the society can choose immediate confirmation instead. Cancellation returns all deposit money received, while the amenity fee's existing full ledger credit remains separate. D-84 adds held-deposit cash movements in P16 and a separate income reclassification for amounts retained; it does not add a full liability ledger, payment gateway or automatic refund. This is a narrow D-39 exception, with accountant review recommended before real use. The forward-only migration, P16/P41 report changes and private resident-authorized evidence are on beta/testdb 2026-11-24; main release and live use are not approved.

**<a id="d-85"></a>D-85 — Unit handover: P36.7a–P36.7b (Implemented 2026-11-23; on beta/testdb 2026-11-24):** Adopts CORE-32. Handover covers tenant move-in, tenant move-out, owner transfer and standalone checks. Admins record and close; the society edits a checklist template that is copied into each handover. Meter readings reuse P26 by reference. Photos are optional and private. Party acknowledgement is optional and never blocks. An unfinished handover only warns when a move-out or P51 case completes, and the override is audited. Records are permanent and never change occupancy, ownership, money or NOCs. Owner UAT, main release and live use remain separate.

**<a id="d-86"></a>D-86 — Compliance register and official case log: P43.4 and P44.5 (Approved 2026-11-23; on beta/testdb 2026-11-24):** Adopts CORE-33 and unblocks DOC-8 on an accepted-risk route: a once-per-society acknowledgement that the app is not legal advice or certification, with legal review recommended rather than required. P43.4 keeps its 2026-11-21 scope; P44.5 is admin-only with in-app reminders off by default at 30 and 7 days. Both are kept permanently by default; a shared **Settings → Data cleanup** tab lets admins opt in to deleting completed or closed items older than 1–20 years with their files, audited.

**<a id="d-87"></a>D-87 — Fund reconciliation and targets: full P40.8 (Implemented 2026-11-23; on beta/testdb 2026-11-24):** Adopts EXP-36: derived Reconciled/Needs review status, typed monthly statement closing balances (non-blocking, reasoned edits with history), optional fund targets with an "Estimate" monthly amount and plain labels without a score. Admins download CSV (audited); committee views on screen. Accounting meaning stays with the society's accountant. Owner UAT, main release and live use remain separate.

**<a id="d-88"></a>D-88 — Bill email and sharing: P37.5 (Approved 2026-11-23; on beta/testdb 2026-11-24):** Adopts BIL-27. Automatic bill email on publish (summary, sign-in link and bill PDF attached) is on by default, including for existing societies, and can be switched off by an admin. Sharing uses the phone's share menu or a click-to-chat/email link started by the user; the app audits only that sharing started. D-06 is unchanged and no provider is added.

**<a id="d-89"></a>D-89 — Interest on overdue bills: P38.1 (Implemented 2026-11-23; on beta/testdb 2026-11-24):** Rewrites BIL-18 with the owner's chosen rules: off by default, once-per-society acknowledgement, late fee/interest/both, a yearly rate up to the 24% app limit with history, simple daily interest on regular and utility bills from the effective date, one monthly interest bill per unit for the previous month, never recalculated and waived only through BIL-4. The owner chose to plan this without the earlier required accountant/legal review; that review remains strongly recommended before real use.

**D-90 — Future regional interface languages (Owner-directed 2026-11-23; deferred):** Gujarati, Kannada, Tamil, Telugu and Bengali (Bangla) are possible future Pro languages if societies show sufficient interest and willingness to pay. This decision authorises recording the idea and staging its licensed font assets only. It does not approve translations, UI availability, pricing, a plan, a phase, application/schema changes or a launch commitment.

**<a id="d-91"></a>D-91 — Navigation and workspace consolidation (Approved 2026-11-24 as part of the beta redesign; P54–P55 locally implemented, not released):** After comparing Homeish with the Multi School ERP and AcadLynk demos, the owner chose topic-grouped menus with fixed phone tabs (CORE-34), a place picker for people with two roles (CORE-35), a calm look with small colour accents, quick-action tiles and one small dashboard graph (CORE-37, DESIGN DD-10), and all ten navigation ideas in [navigation-ideas-options.svg](./proposals/navigation-ideas-options.svg), built in three phases ([IMPLEMENTATION_PLAN P54–P56](./IMPLEMENTATION_PLAN.md#overview-redesign)). **P54:** topic groups, fixed tabs, the two-role picker, admin group pages, the new dashboard and Home layout with default quick-action tiles and the graph. **P55:** search for pages and actions, **+** quick-create with personal tile pinning, tabs inside a feature, a setup checklist, a feature list for admins and a society calendar. **P56:** the flat picker (CORE-36) and bulk import. Five overlaps are settled: the **+** menu and the tiles share one action list (greeting buttons dropped); the hat and flat switches are one picker; the calendar only shows dates already held by Events, Meetings, Amenities and Billing due dates, so nothing is entered twice; group pages show only switched-on features, the feature list (CORE-38) shows every module as on or off with a request button for off ones, and switching modules stays with the developer (MOD-1, MOD-7); and setup progress is split, with a self-ticking **Getting started** card for the admin (CORE-39) and an onboarding progress view for the developer, while the adoption tracker (CORE-22) stays as its own page. The details of every P54–P56 item were agreed with the owner on 2026-11-24 and are recorded in D-93. This decision does not approve hosted migrations, release to main or live use.

**<a id="d-92"></a>D-92 — Developer portal and admin settings are separate (Approved 2026-11-24):** The owner set the rule in MOD-7. What the developer agrees offline with a society (onboarding, which modules it uses, developer-only module settings) lives only in the developer portal. What a society decides for itself lives only in its own admin Settings pages. Admins may see which modules are on or off (CORE-22, CORE-38) and ask for a switched-off one, but can never change developer configuration. The developer portal may use the same look and components but not admin functionality. P54.9 checks every existing admin screen and server action against this rule and adds tests; any gap found is fixed in P54.

**<a id="d-93"></a>D-93 — Redesign details for P54–P56 (Approved 2026-11-24; locally implemented, not released):** The owner answered every open question for the redesign phases. The answers are written into the requirements below and P54–P56 are implemented locally, with owner acceptance and release still separate. **P54:**

- default tiles per role, set by the developer in the portal for all societies with optional per-society overrides; people who pin their own tiles are never affected (CORE-37);
- four admin figures, with the other figures moved to Needs attention or their own pages; the Coming up sources and the two graphs; the activity feeds stay at the bottom (CORE-37);
- a place picker that also replaces the society switcher, uses the society's own name for its managing body (default "Association", set by the admin, CORE-40), and remembers the last place with a profile override (CORE-35);
- group-page counts only for waiting items (CORE-34);
- guards and supervisors get the new look plus a greeting band, tiles and Coming up, while keeping their gate flow;
- a per-society developer choice of which module settings admins may edit, starting from today's choices (MOD-8).

**P55:**

- search over pages and actions, plus records by role (CORE-41);
- the **+** menu lists every allowed action;
- tabs inside Accounts, People, Gate, Meetings & notices and Upkeep;
- a pin limit of 8;
- a seven-step Getting started card with a 75% residents-joined threshold the developer can change per society, plus a developer-only onboarding record whose contact details are deleted with the society (CORE-39);
- admin-only feature requests with any number of open requests and visible statuses (CORE-38);
- a calendar in both places (CORE-42).

**P56:**

- every flat-specific resident page follows the chosen flat (CORE-36);
- one CSV import flow for six lists with a 2,000-row limit, opening dues entered as a one-time charge per flat, and imports by admins and by the developer through the portal's own actions at any time (CORE-43).

The owner chose to let the developer import from the portal. This is an onboarding service and does not open admin screens to the portal, so it is consistent with MOD-7. This decision does not approve hosted migrations, release to main or live use; accountant review of the opening-dues charge is recommended before real use.

**<a id="d-94"></a>D-94 — Five permission differences between §8.2 and the code (Decided 2026-11-24):** The documentation review compared the §8.2 matrix with the permission map generated from the code. The owner settled each difference:

- **Service requests — the code is right.** Committee members may update a request, comment and answer escalations; the §8.2 row now says so.
- **Action plans — the code is right.** Committee members have full create, read, update and remove rights on action plans, as admins do.
- **Visitor pre-approval — the code is right.** Owners, tenants and family share one resident permission; the finer own-unit and approver limits stay in the server functions and database rules.
- **Deliveries — §8.2 is right (guards create and update).** Guards can already log a parcel, override a resident's answer with a reason and mark it collected. [P54.16](./IMPLEMENTATION_PLAN.md#p54-16) checks whether any other guard update is needed and adds the missing guard-collection database test.
- **Notices — §8.2 is right (committee changes only its own notices).** The database already refuses edits, pins, withdrawals and publishing by a committee member who is not the author; admins can change any notice. P54.16 adds the missing database test that proves this.

No permission was changed by this decision. Any later code change refreshes the generated map in the same change.

**<a id="d-95"></a>D-95 — Public homepage refresh 2: P57 (Approved 2026-11-24; P57.1–P57.5 locally implemented, P57.6 blocked):** After comparing the public homepages of AcadLynk and Multi School ERP with Homeish's, the owner chose a full refresh after the redesign (P54–P56), recorded as WEB-1 to WEB-8 in §4.0.1:

- a five-fact list;
- modules grouped by the app's topics;
- role cards and a new-design gallery;
- setup steps;
- an honest "right for you?" section;
- three ways to get in touch (disabled demo button, a **Talk to us** email link whose address the developer sets in the portal, and an enquiry form saved for the developer and emailed to that address, kept until deleted, with trap-field and developer-configurable rate-limit spam protection);
- role demo buttons only once the demo exists.

This replaces the 2026-11-14 choice of a demo-only call to action and the deferred enquiry destination. There is no price wording; prices are deferred to a future Pro decision and D-33 is unchanged. D-49 still governs the demo. The privacy policy must be updated before the form goes live. This decision does not approve hosted migrations, release to main or live use.

**<a id="d-96"></a>D-96 — Everyday polish, admin confidence and homepage additions: P58–P60 (Approved for planning 2026-11-25; P58 and P59 verified locally, P60 implemented locally):** After a third look at Multi School ERP, AcadLynk and MHM Studios, the owner picked ideas from proposal Samples 1–3 in [docs/proposals](./proposals/) and asked for them as three new phases, all to be built:

- **P58, quick wins:** group-page status lines (CORE-44), done screens for publishing a notice and generating bills only (CORE-45), the notice reach count (NTC-6) and three homepage sections (WEB-9 to WEB-11).
- **P59, admin confidence:** change history (LOG-9), settings undo for 30 days (CORE-46) and role preview for Guard, Resident, Committee member and Housekeeping supervisor (CORE-47).
- **P60, more ways in:** reports hub (CORE-48), developer switch to hide a module from residents (MOD-9), What's new posts (CORE-49), developer usage overview (LOG-10, D-08) and the phone **+** in the tab bar (CORE-50).

**P60 kickoff decisions recorded 2026-11-25:** every optional module can be hidden from residents independently; no package/dependency is forced and Core stays available. What's new is visible to admins and committee members. Usage includes joined people, visitors/requests/bills/notices in the last 30 days and modules switched on; active-in-7/30 is omitted because no existing activity timestamp is tracked. Compact navigation keeps three direct tabs, moves the fourth into More and uses that slot for New.

The owner's answers, recorded so that they are not reopened:

- **Change history:** admins always see their own society's history; the developer may switch committee viewing on per society (off by default). It covers settings, roles and people, payment confirmations and bill runs, with ID numbers, private notes, phone numbers and email addresses hidden. The developer can see every society but picks one society first.
- **Raw audit-log access:** admins and committee members cannot read raw `audit_logs` rows directly. Their access is only through the filtered, redacted change-history function; the developer retains full access. P59 must check all existing readers before removing this direct access.
- **Undo:** 30 days, admin settings only; never money, bills, messages already sent or modules.
- **Role preview:** a read-only picture; nothing can be opened or done from it.
- **Done screens:** only the two actions above for now; the other candidates are listed in the deferred-features register.
- **Reach count:** people and flats only, no phone-notification count.
- **Hide a module from residents:** decided by the developer in the portal.
- **Usage overview:** in the developer portal, per copy of Homeish, counts only. It is not the admin "my societies" overview, which stays deferred under D-65.
- **Phone "+":** in the tab bar on phones, in the top bar on laptops.
- **Homepage:** five new close-up screenshots with invented data. The "how your society runs" idea (#14) was dropped because P57 already covers it.

**Earlier rules this changes, by owner choice:**

- CORE-34 and D-93 said group pages show only waiting counts and never plain totals; CORE-44 now also allows one status line per tile.
- D-06 and LOG-4 kept the audit log developer-only; LOG-9 opens a narrower, allow-listed and redacted view to admins (and to committee members where switched on). The developer audit viewer now asks for a society first.
- The dashboard's **Admin actions** list keeps its rule of action, role and time only, never names. The separate change-history page, opened deliberately by the owner's choice, shows who made each change in that society.

Kickoff questions, with recommendations, are listed in each phase of the [implementation plan](./IMPLEMENTATION_PLAN.md#p58). P62 was merged to beta at `a19ee507` and its two migrations were applied to `homeish-testdb` on 2026-12-02. Beta CI and CodeQL passed, and the beta health/security-header checks are green. Owner UAT remains pending; this does not approve main or live use.

**<a id="d-97"></a>D-97 — Working demo, UAT data and scheduled reset: P61 (Approved for planning 2026-11-25; coding after every planned module is built):** The owner asked for UAT and a working demo with as much made-up data as possible, covering every UAT case. Requirements are DEMO-1 to DEMO-10 in §4.0.2. The owner's answers, recorded so that they are not reopened:

- **Order:** build and test locally, seed testdb (empty at the start) for UAT on the beta demo, then resume `homeish-demo` and run the same scripts there; testdb keeps its demo data for the beta demo. Live is never touched.
- **Only demo data:** a permanent demo label on demo societies plus reserved `@demo.homeish.invalid` accounts. Scripts and resets touch nothing else, so testdb can later hold other data safely.
- **Hosting (revised 2026-11-25):** three Vercel projects. `homeish` (`main`) serves the website, live societies and `homeish-live`. `demo-homeish` (`main`) serves the public demo from `homeish-demo`. `beta-homeish` (`beta`) serves beta and the beta demo, both on testdb. No project ever holds two databases' keys, so the earlier plan to switch databases by address on `homeish` (and its accepted risk) is dropped (ARCHITECTURE AD-15). Addresses are flat `-homeish.vercel.app` names, because Vercel refused nested free addresses when checked (§4.0). The beta address shows the marketing page too (DEMO-9), and every developer portal gets a read-only Environments card (DEMO-10). **Region (owner confirmed 2026-11-25):** Vercel server-side functions use Mumbai (`bom1`) and all Supabase projects use South Asia/Mumbai (`ap-south-1`). New Homeish projects in either service must use Mumbai too; Vercel static assets remain globally served. Vercel changes take effect on a new deployment.
- **Data:** Green Meadows Residency (50 flats, every released module, English first) and Gulmohar Apartments (30 flats, MVP modules plus Language Support, Hindi first). The owner first chose "core modules only, Hindi first". Because D-67 shows Hindi only when Language Support is on, the owner confirmed on 2026-11-25 that Gulmohar also gets Language Support; every other extra module stays off.
- **Sign-in:** "Try as" buttons that sign in straight away, for admin, committee member, resident (owner), tenant, guard and housekeeping supervisor. They work on both demo addresses, only for demo accounts, and last until the next reset.
- **Uploads:** allowed everywhere and deleted at every reset.
- **Reset:** every Monday at about 5:00 AM IST on both demos, switched on or off and with weekdays chosen in each demo's developer portal, plus **Reset now**. (The first answer, manual resets only on testdb, was changed on 2026-11-25 so both demos behave the same.) A reset may delete normally permanent records, but only in demo-labelled societies.
- **Owner follow-up (2026-11-25):** confirmed DEMO-10's read-only Environments card details and the beta demo reset schedule enabled by default, matching the public demo.
- **Old illustration:** removed once the working demo is checked and open.

**Earlier rules this changes, by owner choice:**

- AD-14's "demo seed/reset scripts refuse to run unless the target is `homeish-demo`" now also allows local and testdb, limited to demo-labelled data. Its separate `demo-homeish` project stays (AD-15).
- D-34's nested addresses (`demo.`, `beta.`, `<society>.homeish.vercel.app`) become flat `-homeish.vercel.app` names until a custom domain exists. The slug `demo-beta` is reserved, like `demo` and `beta`, so no society can take a demo address.
- D-49 and WEB-8: the **Try demo** entry is switched on only after the working demo is checked; society and role selection stay inside the demo picker.
- CORE-1's email-code-only sign-in gains one demo-only exception (DEMO-4). Developer impersonation stays forbidden (D-27): "Try as" signs in to made-up accounts only.
- DBD-2 and the append-only rules gain one narrow exception for demo-labelled societies inside the reset (DATABASE DBD-6).
- The P33 language boundary (§5.10.13, D-66) now applies only to the browser-only illustration.

The free plan keeps only two databases running at once. Once live runs, testdb and `homeish-demo` cannot both be up, so the beta demo and the public demo cannot run at the same time on the free plan. **Supabase Pro (answered 2026-11-25):** upgrading is a billing change in the Supabase dashboard; project addresses and keys stay the same, so the app needs no configuration change. Upgrade before the first society pays or relies on daily backups, and when both demos must run alongside live. Whether live goes to its own paid organisation or the whole organisation is upgraded is decided at that time. This decision does not approve coding, hosted migrations, release to beta or main, or live use. P61 holds the tasks; every planning question is answered, so only coding remains.

**<a id="d-98"></a>D-98 — Holo look rollout and competitor quick wins: P62 (Approved for planning 2026-11-26; on beta/testdb 2026-12-02 before the P61 seed and UAT, owner UAT pending):** The owner found the app's look too plain next to premium consumer apps and asked for a design and feature set that beats MyGate, NoBrokerHood and ADDA. The new "Holo" look (DESIGN DD-13) is built first on the resident home. A comparison with those three apps' public feature pages showed that Homeish already matches most of their resident and gate features and goes further on governance (major repairs, elections, AGM, budgets, compliance, patrol). The owner asked for the recommended next steps to be planned before UAT and the demo, so that the seed data and the UAT script cover them. **Replaced in part by:** [D-101: Two-option homepage theme switch](#d-101) — P62.17's homepage theme options only.

- **Holo look everywhere:** app frame (top bar, side menu, phone tab bar), admin and committee home, the remaining resident screens, then guard and housekeeping screens with the new colours but no holographic card and no looping motion, so they stay readable in sunlight (DESIGN 1.2 rule 3).
- **Light or dark look** chosen by each person (CORE-51).
- **Share a guest pass** through the phone's share sheet (VIS-11).
- **Call the gate** with one tap (CORE-52).

**Removed the same day, by owner choice:** a child exit alert (first planned as VIS-12 / P62.9) was taken out of the plan because the owner is not sure it is useful. Nothing was built and the ID VIS-12 is retired. See [deferred-features.md](./roadmap/deferred-features.md#child-exit-alert).

**What stays deferred, by owner choice:** paying bills inside the app (all three competitors offer it), phone push, WhatsApp/SMS alerts and an offline guard app remain deferred ([deferred-features.md](./roadmap/deferred-features.md)). In-app payment is revisited after the pilot with a cost estimate, because competitors lean on it most. Native apps, gate hardware, full double-entry accounting and payroll stay out of scope (§14.3).

**Earlier rules this changes, by owner choice:** DESIGN DD-01 (light theme only) and DD-06 (blue "Gate Register" look) are replaced by DD-13. No permission, module key or out-of-scope rule changes; the call button stays inside D-41 (a plain `tel:` link, no phone provider).

**Kickoff answers and release (owner, 2026-11-27 / beta 2026-12-02):** the resident-home slice is the approved baseline. The look covers every screen: resident, admin and committee, guard, housekeeping, developer console, sign-in, profile and the public homepage. Holographic cards sit on resident home dues, the resident Bills total and the admin home collections figure. Every page rises in except guard and housekeeping screens, which get no entrance animation. The developer console follows the Light/Dark choice and stays visibly different from admin screens through a green/teal holo, a teal top edge and a teal badge. CORE-51, CORE-52 and VIS-11 above record the theme, call-gate and share answers. Unforeseen consequential questions during the build stop for the owner. P62 is on beta/testdb, not main or live, and owner UAT remains separate.

**Added 2026-12-02, before UAT (owner); on beta/testdb from 2026-12-03:** Homeish's chart cards (P62.13, DESIGN DD-14); the shared BoardUI-style component kit in Holo colours with Remix icons (P62.14, DD-15); the existing-screen blocks (stat cards, alert feed, notification inbox, file upload, amenity calendar and time slots, selection cards, progress meters and static figures, sign-in card, accordions and TanStack Data Table; P62.15); and quick jump for admins and committee (CORE-53, P62.16). The compact date picker, full admin/committee table coverage and selected-record quick-jump destinations remain acceptance gaps; see [P62](./IMPLEMENTATION_PLAN.md#p62). Option sheets: [chart-card-options.svg](./proposals/chart-card-options.svg), [ui-kit-options.svg](./proposals/ui-kit-options.svg). No permission, module key or out-of-scope rule changes.

**Added 2026-12-03 for the homepage (P62.17, on beta/testdb from 2026-12-03):** keep the approved copy and behaviour, replace the old visual treatment with the app-style Holo header and two-option Light/Dark switch, one Holo facts card, shared Accordion and Beta chip, Remix/module icon tiles, token motion and matching light/dark screenshots. The switch saves an explicit device-only theme choice; selecting **Same as my phone** again is available on the profile page. No route, table, setting, enquiry rule or demo-state change. The homepage switch choice was confirmed by [D-101](#d-101); owner UAT remains pending.

**P62.18–P62.19 footers (on beta/testdb from 2026-12-03; owner UAT pending):** one shared public footer (WEB-12) and an in-app footer with the society's contact details (CORE-54). The approved scope is all five public pages; Privacy policy, Contact, Sign in and Demo links; credit line "Homeish by Abhishek Patel"; removal of "Not open for live society use."; footer on wide screens and at the end of More wherever the tab bar shows (phones and tablets); contact block, Help, Privacy policy and credit in the app; no footer for guards or the developer console. No route, table, permission or dependency change.

**<a id="d-99"></a>D-99 — P44 rollback floor (Approved 2026-12-03; P44.8 verified locally):** D-75 left a compatibility-only rollback build open: an older build that reads the saved `expiry_reminders_enabled` setting and keeps `admin_only` folders private. A recheck found that such a build can never be used. `main` and live still run the 2026-11-18 build, which predates both P44 and the redesign; the redesign starts live from an empty database (DEPLOYMENT 3), and builds from before it cannot run against its schema. The owner chose to close the gate by decision:

- The redesign's first live release is the lowest rollback point. Going below it means fixing forward, never redeploying a pre-redesign build.
- Every later release keeps the expand/contract rule: it keeps reading settings keys and folder audiences that an earlier redesign build may have saved, and never widens an `admin_only` folder to make older code work.
- No compatibility reader and no switch to turn P44 off are built. P44.8 added regression tests only where none existed (saved reminder setting, admin-only folder privacy) and corrected the remaining documents.

No permission, module key, setting or out-of-scope rule changes. Owner UAT, `main` promotion and live use remain separate.

**<a id="d-100"></a>D-100 — App interaction polish (Approved for build 2026-12-05; P64 on beta/testdb):** After the local browser audit, the owner selected CORE-55 and the Documents pilot DOC-10 for a separate [P64 phase](./IMPLEMENTATION_PLAN.md#p64). Use the existing Holo components and [DD-16: App interaction patterns](./DESIGN.md#dd-16).

- Match confirmation emphasis to the action rather than using one style for everything. Preserve required reasons and safeguards. Keep the main row action visible and group secondary actions without changing access.
- Pilot on-demand forms in Documents only, including document and version uploads. Keep long governance and official-case forms on the page. Close after successful save; keep the form and its values after failure.
- Protect meaningful unsaved edits across the agreed forms, not search or filters. A toast replaces inline success for low-risk saves only; errors, money, approvals and other important outcomes remain persistent. Placeholders are only for pages that visibly wait for server data.

Guard gate and SOS stay unchanged. Other form-dialog candidates, wide-screen side panels and general layout-density changes are outside this phase. There is no new module, permission, route, data contract or dependency. Synthetic local verification and beta PR checks passed on 2026-12-05; the phase is on beta/testdb. Owner UAT and main release remain separate.

**<a id="d-101"></a>D-101 — Two-option homepage theme switch. **Replaces:** [D-98: Holo look rollout and competitor quick wins](#d-98) — only P62.17's earlier **Light / Dark / Same as my phone** homepage-switch choice. Approved 2026-12-06. The public homepage switch offers **Light** and **Dark** only and saves that explicit choice in the existing device-only theme cookie. To return to **Same as my phone**, use the three-option control on the profile page. CORE-51's profile choices and behavior are unchanged. Owner UAT and main release remain separate.

**<a id="d-102"></a>D-102 — Homepage screen gallery and enlarged screenshots. **Replaces:** the "no carousel, lightbox or animated images" homepage rule from [D-95](#d-95) and P62.17 — for the screenshot gallery and enlarged views only. Approved 2026-12-06 (owner chose option 2), implemented locally. Visitors who do not open the demo can still see each person's pages. The gallery offers a choice of people with their screens: Resident Home, Pay Maintenance, Guest Pass and Service Request; Admin Dashboard, Payment Review, Analytics and Notice Board; plus one screen each for guards, committee members and housekeeping supervisors. It moves to the next screen every 6 seconds only while at least half of it is visible. It stops for good once the visitor interacts with it, has a visible Pause/Play control, and never moves on its own when the device asks for reduced motion. Any homepage screenshot can be enlarged in the shared dialog. **Screenshot cleanup (owner chose option B and the "pair" hero, 2026-12-06):** to remove repeats, the hero reuses the gallery's Admin Dashboard (desktop) with Resident Home (phone) overlapping its corner instead of the payment-details image; only the guard, committee and housekeeping role cards keep a screenshot; and the five "One day in your society" steps show module icons instead of close-up screenshots, replacing that part of [D-95](#d-95) and WEB-10. **One role section (owner, 2026-12-06):** the separate "A Look at the New Homeish Design." section and the role cards are merged into one gallery inside "One App. The Right View for Every Person." (`#roles`) with five person tabs; the "Product Preview" menu link goes; the "What Comes Next" list is removed (future work is discussed offline); and "Problems Homeish Solves" keeps its full list, with a draggable, keyboard-operable before/after divider on each card and no Previous/Next (WEB-9; owner revised the earlier one-at-a-time carousel the same day). The gallery shows dot indicators under the screens instead of a visible scroll bar. The page shows six screenshots at once (hero 2, the open tab's gallery screens up to 4), and unused image files are removed. Screenshots use invented but realistic names, a fictional society (Green Meadows Residency) and matching light and dark sets. The word "synthetic" does not appear on the public page; the section still says the images are fictional and not a connected demo. No route, table, tracking, external embed or dependency is added. Owner UAT and main release remain separate.

## 18. Glossary

- **Society/Apartment**: a residential community managed as one tenant.
- **Unit**: a flat/house.
- **Primary contact**: main person responsible for a unit.
- **Approver**: occupant authorized to approve visitors/deliveries.
- **AMC**: Annual Maintenance Contract.
- **Module**: independently enableable feature area.
- **Reference ID**: code shown on an error to find its log entry.
