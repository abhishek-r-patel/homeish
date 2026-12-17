# SocietyOS — agent-ready product requirements

**Version 3.2 · 13 December 2026 · India-first · decision draft · supersedes through v3.1**

**Start here.** The first assignment is B00–B02: a public marketing experience and one interactive, multi-role demo. No provider account or spend required. Copy the prompt in section 26. Do not build all 68 modules in one pass. No customer onboarding, commercial deployment or real financial activity is authorised by this document.

**Reading paths:** Founder → 1–10, 16–19 and 25. Designer → 7, 9, 21 and 24. Engineer → 10–14 and 19–27. QA → 17, 22–27. The two CSVs are working indexes; this Markdown is authoritative.

**Priority rule:** Privacy, permissions, data integrity and the ₹0 constraint override feature convenience. Sections 19–26 govern implementation and first-slice scope. Sections 1–18 describe target behaviour and eventual services. Section 27 covers the original modules. Sections 28–35 add the operating calendar and 18 extensions, replacing older package assumptions where explicitly stated. Where a target depends on a paid capability, keep it disabled and labelled planned. Real payments, native clients, background offline writes, live safety operations and formal voting are outside the initial pilot. No guarantee of competitor parity or a free production SLA.

**V3 operations guide.** Start with sections 28–35 for actual society operations. There are 91 proposed operating templates, 62 society capability IDs and six SaaS IDs. The calendar is not a statutory checklist. Each society must validate applicability with its committee, CA and local advisers. Original B00–B02 remains the initial demo boundary. New work requires separate acceptance, not an implicit extension of that first task.

**Storage amendment:** Sections 36 and 37 govern all file handling, onboarding and backup decisions. Use society-owned Google Drive for eligible documents, restricted developer Drive for common materials and approved encrypted archives. No live connection in the initial demo.

## Contents

- [1. What societies can buy](#section-1)
- [2. Essential — Shared records and resident services](#section-2)
- [3. Operations — Gate, staff and facilities](#section-3)
- [4. Complete — Finance and governance](#section-4)
- [5. Portfolio and optional modules](#section-5)
- [6. Packaging rules and service catalogue](#section-6)
- [7. Roles and data boundaries](#section-7)
- [8. SaaS control plane and onboarding](#section-8)
- [9. Public marketing site and interactive demo](#section-9)
- [10. Business rules that connect modules](#section-10)
- [11. Architecture summary](#section-11)
- [12. Database design — Relationships and constraints](#section-12)
- [13. API proposal — Version 1](#section-13)
- [14. API behaviour and reliability](#section-14)
- [15. Privacy, accessibility and service objectives](#section-15)
- [16. Delivery roadmap and prerequisites](#section-16)
- [17. Acceptance and decision register](#section-17)
- [18. Competitor baseline and validation plan](#section-18)
- [19. Zero-cost engineering decision record](#section-19)
- [20. Engineering specification for the first release](#section-20)
- [21. UX, navigation and concrete page requirements](#section-21)
- [22. Logical schema and migration order](#section-22)
- [23. Command-level API acceptance fixtures](#section-23)
- [24. Pilot data, privacy and operational readiness](#section-24)
- [25. Delivery backlog and stop conditions](#section-25)
- [26. Agent operating instructions and definition of done](#section-26)
- [27. Detailed module work cards](#section-27)
- [28. Operating calendar and accountability](#section-28)
- [29. Budget to per-flat maintenance](#section-29)
- [30. Procurement, maintenance contracts, major works and accounts](#section-30)
- [31. Homes, people and day-to-day services](#section-31)
- [32. Governance, documents and succession](#section-32)
- [33. Clubhouse, events, contributions and external trainers](#section-33)
- [34. Operating register](#section-34)
- [35. Extension register and implementation rules](#section-35)
- [36. Society-owned Google Drive and backup policy](#section-36)
- [37. Change society Google Drive](#section-37)

**Recommendation.** Sell a subscription to the association, not to individual residents. Let societies start with communications and service requests, add gate operations or finance independently, and adopt a full ERP without replacing their member register. Keep the resident experience ad-free and never sell personal data.

<a id="section-1"></a>

# 1. What societies can buy

| Package        | Buyer and promise                                         | Included at target maturity                                                              |
| -------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Essential (E)  | Small association moving off spreadsheets and chat groups | M01–08: register, notices, requests, documents, emergency contacts, controls and exports |
| Operations (O) | Staffed community with gates and shared facilities        | Essential plus M09–20: visitors, shifts, work orders, facilities and assets              |
| Complete (C)   | Committee running finance and governance in-house         | Operations plus M21–32: collections, books, procurement, audit and governance            |
| Portfolio (P)  | Management company, builder or township                   | Complete plus M33–36: delegated sites, handover, enterprise identity and integrations    |
| Optional (+)   | Any eligible plan                                         | M37–44: separately contracted capabilities with explicit dependencies                    |

**Flexible sales path.** Offer Gate (M09–13) and Finance (M21–29) separately on Essential. Gate includes a minimal duty roster. Finance includes manual consumption import, asset references and a supplier register. Do not force a hardware purchase or full Operations upgrade to collect dues.

**Commercial model for future paid plans; no payments in the free build.** Quote per contracted unit per month, with a society minimum, annual option and separately itemised migration, devices, messaging and payment charges. Count a vacant unit once; never count a co-owner, renter, guard or auditor as a second unit. Freeze the count on the invoice date, disclose changes and credit overlapping packs. Validate rates with paid pilots before publishing prices.

<a id="section-2"></a>

# 2. Essential — Shared records and resident services

Every module has a stable ID for contracts, development and acceptance tests. The final column is a minimum observable outcome, not just a screen to build.

| ID · module               | Required workflow                                                                                                                                               | Acceptance example                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| M01 Property register     | Manager creates phases, towers, floors, villas, plots, units, areas and common spaces. Import a preview with row errors, duplicate checks and version history.  | Re-importing the same file creates no duplicate units. Identical flat numbers in separate towers remain valid. |
| M02 Membership            | Verify invitations, ownership shares, joint owners, nonresident owners, tenants, dependants and delegates. Support multiple homes and dated occupancy.          | Expiring a lease removes household access without removing the owner or deleting the former tenant’s receipts. |
| M03 Directory and privacy | Members choose visible contact fields; allow mediated contact, blocks, corrections and language preferences. Keep visitor and employee information separate.    | A hidden phone number is absent from search, notifications and exports.                                        |
| M04 Notices               | Secretary drafts, schedules, translates and targets announcements by building or relationship. Track sent, delivered and acknowledged separately.               | A tenant-only circular excludes nonresident owners; failed delivery remains visible.                           |
| M05 Helpdesk              | Resident submits private or common-area requests with evidence. Triage, assign, pause with reason, escalate by service hours, reopen and rate.                  | A missed due time notifies the supervisor once; reopening preserves the timeline.                              |
| M06 Library and forms     | Publish bylaws, circulars and minutes by audience; version forms, route applications and issue downloadable letters.                                            | A superseded form stays linked to earlier submissions. Private evidence never appears in the shared library.   |
| M07 Emergency contacts    | Publish verified on-duty contacts, public emergency numbers, accessible instructions and urgent notices. Cache only the approved public subset with timestamp.  | No connection still shows contacts and freshness. The app never promises a response.                           |
| M08 Controls and reports  | Manage permission templates, review access, export scoped records, audit changes and process privacy requests. Show dues or gate widgets only where applicable. | A read-only committee member cannot invite people or access raw exports by default.                            |

**Always on.** Identity, access enforcement, data protection, audit history, essential service notices, accessibility and exit export are platform obligations. Administrators may hide optional workflows, not disable these protections.

<a id="section-3"></a>

# 3. Operations — Gate, staff and facilities

| ID · module                | Required workflow                                                                                                                            | Acceptance example                                                              |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| M09 Guests and deliveries  | Resident invites a guest or responds to a walk-in, cab or delivery request. Guard sees destination and decision, logs entry/exit or refusal. | A timed-out request stays unresolved; it is never displayed as approved.        |
| M10 Parcel custody         | Record parcel reference, flat, shelf, handoff and collection acknowledgement. Support returns and disputes.                                  | Two shifts see one custody history and one final pickup.                        |
| M11 Domestic help          | Households sponsor helpers or drivers for defined dates; allow worker correction requests, attendance and optional arrival alerts.           | Ending one household’s sponsorship leaves other valid assignments unchanged.    |
| M12 Parking and vehicles   | Maintain slot ownership, rentals, vehicle changes, visitor capacity, exceptions and disputes.                                                | Two active exclusive assignments cannot overlap on a slot.                      |
| M13 Duty and incident desk | Guard shift log, handover, patrol tasks, incident escalation and SOS acknowledgement. Show delivery failures and telephone fallback.         | A submitted alert is distinct from one acknowledged by a named responder.       |
| M14 Workforce              | Supervisor manages contracted staff, shifts, leave, replacements, attendance disputes and approved timesheet exports.                        | Approved corrections retain original entries and reasons.                       |
| M15 Housekeeping           | Schedule zone checklists, consumables, inspections, missed rounds and rework. Provide local-language task cards.                             | Failed inspection generates a linked task; the supervisor signs off separately. |
| M16 Work orders            | Convert complaints into technician jobs with priority, visit windows, labour, parts, contractor assignment and completion evidence.          | Resident sees progress, not internal staff notes or another home’s details.     |
| M17 Amenities              | Configure capacity, slots, quotas, waitlists, blackout periods, guests and cancellation. Paid bookings require M21–23.                       | Concurrent requests never exceed capacity. Expired holds return inventory.      |
| M18 Assets and AMCs        | Register lifts, pumps and other assets, warranty, annual maintenance contracts, service calendars and downtime.                              | One recurring service date produces one job, even after retries.                |
| M19 Inventory              | Track stock by store, receipts, issue to jobs, returns, minimum levels and approved adjustments.                                             | A repeated parts issue does not deduct stock twice.                             |
| M20 Moves and permits      | Coordinate move-in/out, lift reservations, fit-out permissions, contractor dates, inspection and clearance.                                  | Physical move completion does not transfer title or automatically waive dues.   |

<a id="section-4"></a>

# 4. Complete — Finance and governance

| ID · module              | Required workflow                                                                                                                                                 | Acceptance example                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| M21 Billing              | Effective-dated flat, area, unit type, tower, consumption, corpus, arrears, discount, interest and proration rules. Preview variances, approve, issue and credit. | A rerun never duplicates a period. A rule edit cannot rewrite issued invoices.                  |
| M22 Collections          | Support provider-hosted UPI, cards and net banking subject to provider approval; cash, cheque, bank transfer, part payments, advances and refunds.                | Duplicate confirmation produces one receipt. Bounced cheque reverses allocation with evidence.  |
| M23 Books                | Chart of accounts, funds, vouchers, journals, opening balances, accruals, fiscal close and controlled reversals.                                                  | Unbalanced entries and postings to locked periods fail.                                         |
| M24 Treasury             | Import bank statements, suggest matches, review exceptions, track settlement fees, cash books and fixed deposit maturities.                                       | Unmatched money stays in review rather than clearing the wrong flat.                            |
| M25 Procurement          | Supplier onboarding, quotations, bid comparison, purchase orders, goods receipt, bills, approval limits and payment evidence.                                     | A requester cannot approve their own spend. Mismatches need recorded resolution.                |
| M26 Budgets and reserves | Plan annual budgets by fund, compare commitments to actuals and model sinking-fund projects.                                                                      | Budget revisions preserve baseline and approval record.                                         |
| M27 Tax and exports      | CA-configured GST and TDS applicability, invoice fields, withholding schedules, exception review and mapped Tally exports.                                        | Export totals reconcile by period. No automatic statutory filing or universal rate assumptions. |
| M28 Audit room           | Trial balance, income and expenditure, balance sheet, receipts and payments, ageing, evidence links, queries and signed-off snapshots.                            | Auditor sees the assigned year only. Snapshot stays reproducible after later changes.           |
| M29 Metering             | Record water, power and generator readings, replacements, estimates, slab tariffs and dispute adjustments.                                                        | Lower reading requires documented reset or correction before billing.                           |
| M30 Meetings             | Committee terms, agenda, attendance, quorum, resolutions, minutes, actions and handover.                                                                          | Approved minutes change only through a recorded amendment.                                      |
| M31 Community rules      | Track policy version, alleged violation, private notice, response, appeal, decision and authorised charge.                                                        | Disputed fines do not post automatically. No public defaulter list.                             |
| M32 Participation        | Advisory polls, clubs, events, RSVP, moderated discussions, albums, reporting and blocking.                                                                       | Polls are labelled non-binding. Private reports are visible only to moderators.                 |

<a id="section-5"></a>

# 5. Portfolio and optional modules

| ID · module             | Scope and dependency                                                                                                          | Minimum acceptance                                                                                                 |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| M33 Portfolio console   | Explicit site grants, cross-site service and finance summaries, currency and period filters, site drill-down.                 | Revoked site disappears from totals, drill-down and scheduled reports.                                             |
| M34 Builder handover    | Snag lists, unit acceptance, warranties, inventories, document manifest, opening balances and association sign-off.           | Handover ends builder privileges without losing evidence.                                                          |
| M35 Enterprise controls | Single sign-on, directory provisioning, delegated administration, branded portals, service commitments and site templates.    | A disabled employee loses assigned access; site-specific restrictions survive template updates.                    |
| M36 Integration hub     | Scoped API clients, event subscriptions, delivery history, replay, sandbox and versioned connectors.                          | Replay does not duplicate a business operation.                                                                    |
| M37 Neighbour exchange  | E: buy, sell, rent, donate, lost and found, opt-in contact, expiry, moderation and abuse reports.                             | Expired listings disappear. No platform custody of purchase funds.                                                 |
| M38 Service partners    | E: opt-in home repair, cleaning, movers and rental assistance, quotes, appointments, reviews and complaints.                  | Provider gets contact details only for the chosen request. Disclose referral fees.                                 |
| M39 Device bridge       | Gate: supported parking, intercom and attendance vendor adapters, health status and compatibility register.                   | A provider outage is visible and leaves the staffed procedure available. Biometrics excluded by default.           |
| M40 Resource monitoring | M29: meter feeds, consumption trends, abnormal usage, water deliveries, solar production and waste logs.                      | Missing data is visibly different from zero use.                                                                   |
| M41 EV charging         | M12, M21–23: charger booking, session readings, tariffs, billing and dispute evidence.                                        | Repeated session import produces one charge.                                                                       |
| M42 Formal elections    | M30: independently reviewed eligibility roll, secret ballot provider, challenge window and certified results where permitted. | Block launch until legal and independent process review. Never expose voter-to-choice links.                       |
| M43 Payroll connector   | M14: approved attendance, overtime, contractor invoices and payroll export to a chosen provider.                              | Rejected shifts cannot enter the approved export. No statutory payroll engine assumed.                             |
| M44 Assisted operations | E plus relevant module: optional translation, ticket routing, document search and finance exception suggestions.              | Show sources, require human confirmation and respect source permissions. Never decide entry, money or eligibility. |

<a id="section-6"></a>

# 6. Packaging rules and service catalogue

## How switches work

1. Maintain a versioned module catalogue with stable IDs, required dependencies, conflicts, quotas, markets, availability and migration instructions. Keep release flags separate from commercial entitlements.
2. Resolve the contracted plan version, active packs, time-limited trials and explicitly approved exceptions. Intersect with market availability and society settings. A society can switch off a purchased module, not grant itself an unpaid one.
3. Check current membership, action permission, record scope and workflow state for every request, job, report and download. A purchased feature is not a user permission. Apply the same decision to navigation and APIs.
4. Show an impact preview before changes: disabled dependants, open records, effective date, price delta and retention. Require an authorised subscriber to confirm. Record before/after values and invalidate affected caches and queued jobs.
5. On downgrade stop new work at the effective date. Keep restricted history, export, dispute resolution and settlement processing available under explicit transition permissions. Never delete financial history because a pack expired. Offer a managed transition before withdrawing operational tools.

**Example.** A 120-unit society buys Essential + Gate + Finance. A tenant can approve their guest and pay assigned dues but cannot post a journal. The guard cannot see arrears. If Finance expires during a pending payment, verified settlement and receipt delivery still finish once; the next billing run is blocked. Historical access follows the retention agreement.

## Services sold alongside software

| Service                      | Deliverable and completion criterion                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Implementation and migration | Data mapping, duplicate review, opening-balance reconciliation, dry run, committee approval and cutover report.                                 |
| Training and adoption        | Role-based training, shift coverage, printed quick guides, accessible webinars, resident invitation campaign and adoption report.               |
| Managed finance              | Optional bookkeeping by named, contracted professionals under limited mandates. Independent audit remains separate.                             |
| Hardware and field support   | Site survey, supported-device quote, installation partner, connectivity checks, warranty ownership and replacement process.                     |
| Support and exit             | Ticketing, incident hotline per contract, escalation owner, service review, machine-readable export, transition assistance and deletion record. |

**Cost controls.** Meter outbound messages, storage, integrations and assisted processing separately. Notify at 80% and 100% of contracted quotas. Do not silently drop urgent messages; disclose fallback and delivery status. Never put privacy rights behind a paid upgrade.

<a id="section-7"></a>

# 7. Roles and data boundaries

Use permission templates plus scope: organisation, society, tower, unit, household, assigned job, shift, financial year and validity dates. One person may hold several roles; show the active context prominently. Explicit restrictions and separation of duties override combined grants.

| Actor                         | Permitted by default                                                                | Restricted by default                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Owner or joint owner          | Owned-unit statements, property documents, tenancy requests, eligible participation | Tenant visitor history, other owners’ private files, automatic extra votes                   |
| Tenant or resident            | Active household, allocated bills, guests, requests and bookings                    | Ownership transfer, earlier occupants’ data, owner-only resolutions                          |
| Family member or caregiver    | Explicitly delegated household actions with expiry                                  | Financial records, delegation to others, voting                                              |
| Secretary or society admin    | Member verification, notices, settings and operational assignments                  | Unilateral money release, changing posted books, unrestricted sensitive exports              |
| Committee observer            | Approved summaries, minutes and permitted read views                                | Writes, approvals, bulk download and hidden contact fields                                   |
| Chair and treasurer           | Independent approval queues, budgets, reconciliations and signed reports            | Approving own requests or changing beneficiary and approving payment together                |
| Facility manager              | Work queues, contractor schedules, assets, service performance                      | Household finances and unrestricted identity records                                         |
| Guard or shift supervisor     | Assigned site and shift, visitor desk, parcels, incidents and handover              | Dues, lease documents, bulk resident directory                                               |
| Housekeeping supervisor       | Zone schedules, replacements, inspections and rework                                | Household activity and accounting                                                            |
| Cleaner or technician         | Own assignments, checklists, parts and completion notes                             | Unassigned homes, complaints or employment records                                           |
| Accountant or CA              | Assigned books, draft entries, tax schedules and authorised exports                 | Payment release by default; independent audit of own work                                    |
| Independent auditor           | Time-limited period evidence, scoped exports and separate query thread              | Posting, editing evidence or administering access                                            |
| Helper, vendor or contractor  | Own attendance, appointments, orders or invoices                                    | Other workers, competing quotes and unrelated resident contacts                              |
| Builder or portfolio operator | Contracted handover or explicitly granted sites                                     | Automatic access to all sites or post-handover privileges                                    |
| SaaS support                  | Subscription health, service metadata and redacted diagnostics                      | Standing access to resident records; exceptional access requires approval, reason and expiry |

<a id="section-8"></a>

# 8. SaaS control plane and onboarding

**Customer structure.** A payer organisation can have several associations. Each society is an independent data boundary and legal ledger. An operator may manage multiple societies by delegation without owning their records. Keep SaaS subscription invoices entirely separate from society maintenance dues.

## Platform modules

| ID                            | Requirements                                                                                                                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S01 Sales and onboarding      | Lead source and consent, contact owner, demo appointment, qualification, quote versions, agreement, organisation verification and named authorised administrator.                                         |
| S02 Subscription lifecycle    | Draft, trial, active, past due, grace, restricted and terminated states. Support monthly or annual renewal, tax invoices, credits, cancellations, dunning, manual contracts and verified provider events. |
| S03 Catalogue and usage       | Plan versions, pack dependencies, contracted prices, renewal dates, usage records, feature preview, approved exceptions and change history. Grandfather existing contracts.                               |
| S04 Customer success          | Launch checklist, adoption funnel, account contacts, service cases, escalation, knowledge base, status page and post-incident review. Avoid raw resident content in product analytics.                    |
| S05 Platform administration   | Separate billing, support, infrastructure and compliance roles. Approve time-bound support access, export logs, handle privacy requests, manage vendors and review access periodically.                   |
| S06 Localisation and delivery | Language packs, per-channel preferences, approved templates, retries, bounce handling, quiet hours and searchable delivery status. Start with English, Hindi and one pilot-state language.                |

## First society launch sequence

1. Verify the association’s authority, contract, data-processing terms and primary and backup administrators. Configure timezone, currency, fiscal year, language, sites and module choices.
2. Import only authorised exports. Stage units, relationships, staff, vendors, charges, balances and open tickets. Return row-specific errors. Resolve ambiguous matches manually; never merge on a shared phone alone.
3. Confirm unit count, occupancy, receivables, advances, deposits and bank totals. Require accountant and committee sign-off. Keep source manifests and a rollback point, then purge staging per policy.
4. Invite a pilot tower and staff shift. Exercise a visitor request, missed notification, complaint, reversal and audit export. Run financial results alongside the previous system for a complete cycle.
5. Freeze old-system writes, reconcile final changes, invite remaining users, train support and confirm the first close. If reconciliation fails, postpone cutover and keep the previous system authoritative.

<a id="section-9"></a>

# 9. Public marketing site and interactive demo

## Conversion paths

**Public site.** Home → choose a role or problem → module detail → compare plans → try a role-based demo → request a quote or assisted pilot. Provide dedicated pages for owners, tenants, committees, gate staff, facility teams, accountants and portfolio managers. Keep sign-in separate from sales.

**Required pages.** Product overview, feature catalogue with release status, pricing and pack calculator, services, implementation guide, device compatibility, integrations, evidence-based comparison pages, trust centre, privacy, accessibility, terms, support, status and contact. Publish only consented testimonials and verifiable claims. Make public content editable with approval and revision history.

**Quote flow.** Ask for location, unit count, site count and desired modules. Show included features, missing dependencies, overlapping packs, setup charges, recurring costs, estimated usage and taxes separately. Collect a business contact only when saving or requesting a callback. Separate marketing consent. Persist quote version and route to sales with duplicate protection.

## Demo contract

Use a fictional two-tower community with 120 units, one rented flat, joint owners, an overdue invoice, a broken pump, a pending parcel and a booked hall. Start without a sales form. Offer guided tours, free exploration, language selection, role and plan switching, reset and an optional sales handoff.

| Tour                                     | End-to-end outcome                                                                                                     |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Tenant → guard → tenant                  | Invite a visitor, view the decision at the desk, record arrival, then collect a parcel. Show delayed delivery state.   |
| Resident → housekeeping → manager        | Report a spill, assign a cleaner, fail the first inspection, complete rework and reopen from the resident view.        |
| Accountant → treasurer → owner → auditor | Preview maintenance, approve, simulate a part payment, reconcile and inspect the linked voucher and remaining balance. |
| Secretary → observer                     | Publish a targeted notice, check acknowledgement and demonstrate the observer’s read-only view.                        |
| Portfolio buyer                          | Compare two sites, enable an eligible module, preview downgrade impact and carry selections into a quote.              |

**Isolation.** Separate deployment with no live credentials, database, file store or queues. Generate synthetic records in memory per session; reset after 30 minutes of inactivity or on reload. Use no demo server storage. No real messages, money, device calls or uploads. Only the separate opt-in lead form uses the live sales service. Every released module needs a resettable scenario; mark future tours as planned. Demo role switching must not exist in production.

<a id="section-10"></a>

# 10. Business rules that connect modules

## A. Owner, tenant and move-out

Ownership and occupancy are independent, dated relationships. A person may be an owner of one flat and tenant of another. Store the accountable party and permitted payer against each charge at issue time. A lease change cannot transfer arrears or disclose an earlier household’s visitor records. Resolve disagreements through a designated reviewer.

At move-out, preview open permits, bookings, balances, household delegations and helper assignments. End occupancy grants at the approved time, revoke access to unit activity and remove future invitations. Preserve a narrowly scoped personal receipt archive. Handle ownership transfer separately with evidence and independent approval.

## B. Complaint to verified repair

New → triaged → assigned → in progress → awaiting resident or parts → resolved → verified or reopened. Record owner, deadline, reason, actor and timestamp for each transition. Pause the service clock only for configured reasons. A common-area report can link to a shared incident without publishing individual comments. Rework stays linked to the original job.

## C. Invoice to bank statement

Draft → variance review → approval → issued → partially paid → paid. Credits, refunds and reversals are linked records rather than destructive edits. Distinguish provider payment success, payout settlement and bank reconciliation. A payment may cover multiple invoices; keep any excess as an attributable advance.

**Illustrative posting, before tax and fees.** For a ₹3,000 invoice, debit receivables and credit maintenance income. On verified ₹2,000 payment, debit provider clearing and credit receivables. On full settlement of that payment, debit bank and credit clearing by ₹2,000. The unit still owes ₹1,000. A repeated event must not change these totals. A CA must approve fund, tax, fee and recognition policy before launch.

## D. Shared facility booking

Hold capacity atomically → request payment if applicable → confirm or expire → complete or cancel. A late successful payment cannot displace a confirmed booking. Put it in a tracked refund or credit queue, notify the payer and retain the decision. Deposits remain liabilities until released or applied under approved policy.

## E. Committee change

Record election or appointment evidence, effective dates and replacement administrators. Require an independent reviewer for privileged changes. Expire outgoing grants, review outstanding approvals, reassign unfinished tasks and produce a handover manifest. Never share an outgoing officer’s login with a successor.

<a id="section-11"></a>

# 11. Architecture summary

Use a static Next.js web client, a separate synthetic demo build and a modular Supabase backend: native Auth, PostgreSQL with row-level security, society-owned Drive per §36, transactional SQL commands and Edge Functions. See sections 19–22 for the binding stack decision and migration plan. No separate app server, paid queue or native app is required. Keep domain logic transport-independent. Split services only when measured reliability, scale or regulatory needs justify it.

<a id="section-12"></a>

# 12. Database design — Relationships and constraints

**Model.** A user has many memberships; a society has many sites, buildings and units. Units have many dated ownership and occupancy links. A household groups occupants, not every person ever linked to the unit. A society can have several management organisations via explicit grants.

| Domain     | Principal tables and important fields                                                                                                                                                                                         |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SaaS       | organizations, societies, management_grants, plans, plan_versions, modules, dependencies, subscriptions, subscription_items, overrides, usage_events, saas_invoices, leads, quotes                                            |
| Access     | users, memberships(user_id, society_id, status), roles, permissions, role_grants(scope, starts_at, ends_at), devices, support_grants, privacy_requests, consent_records                                                       |
| Property   | sites, buildings, units(building_id, code, area, type), ownerships(unit_id, party_id, share, dates), households, occupancies, delegates, moves, vehicles, parking_slots, assignments                                          |
| Community  | notices, audiences, acknowledgements, documents, versions, applications, events, posts, moderation_cases, meetings, resolutions, polls, eligibility_snapshots                                                                 |
| Gate       | desks, shifts, visits(unit_id, state, expires_at), decisions, visit_events, parcels, custody_events, helpers, sponsorships, incidents, acknowledgments                                                                        |
| Operations | staff, assignments by job, attendance, zones, checklist_runs, tickets, ticket_events, work_orders, assets, contracts, stock_movements, facilities, slots, bookings, meters, readings                                          |
| Finance    | parties, charge_rules, runs, invoices, invoice_lines, payments, allocations, receipts, refunds, settlements, bank_lines, matches, suppliers, orders, bills, budgets, funds, fiscal_periods, accounts, journals, journal_lines |
| Platform   | audit_events, idempotency_records, provider_events, outbox, deliveries, import_batches, export_jobs, retention_rules, legal_holds                                                                                             |

## Integrity requirements

- Include society_id on every society-owned row. Enforce composite foreign keys such as (society_id, unit_id) referencing the same society’s unit. Use database row policies with transaction-local context and a non-bypass runtime role alongside server authorization. Isolate global plan data from society records.
- Use opaque IDs, UTC timestamps, local service dates, version numbers and explicit state transitions. Store INR in integer paise; use precise decimals for area, rates and meter units. Configure rounding once and record rounding differences.
- Enforce unique unit code per building, unique provider event per merchant, unique invoice per run and billable party/unit, unique receipt series per society and year. Index society with state, date, unit or assignee according to query patterns.
- Prevent overlapping exclusive bookings with database constraints; lock shared capacity during allocation. Require balanced journal lines per currency and fund at posting. Never mutate posted entries. Reconcile allocations, refunds and advances inside one transaction.

<a id="section-13"></a>

# 13. API proposal — Version 1

Base path **/api/v1**. Below, **S** means **/societies/{societyId}**. The path selects context, not authority. Publish OpenAPI contracts, generated clients, sample payloads, permission requirements and failure cases with each release.

| Method and route                                                                  | Actor, behaviour and invariant                                                                                  |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| POST /leads · POST /quotes                                                        | Public validated enquiry or estimate. Rate limit and calculate pricing from the server catalogue.               |
| POST /demo/sessions                                                               | Demo host only. New isolated fixture; reset affects this session only.                                          |
| GET /me/contexts · GET S/capabilities                                             | Return current assignments and permitted actions, never other societies’ records.                               |
| POST S/imports · POST S/imports/{id}/commit                                       | Admin previews row errors and commits a reviewed batch once.                                                    |
| POST S/occupancies · POST S/occupancies/{id}/end                                  | Approved manager; date and permission checks with change history.                                               |
| POST S/notices · POST S/notices/{id}/ack                                          | Secretary publishes; targeted member acknowledges only for self.                                                |
| POST S/visits · POST S/visits/{id}/decisions                                      | Guard submits a request; eligible active household records a decision before expiry.                            |
| POST S/parcels/{id}/handoffs · POST S/incidents                                   | Assigned staff record custody or incident. Notify through outbox.                                               |
| POST S/tickets · PATCH S/tickets/{id}                                             | Resident creates; assigned team updates allowable fields with version check.                                    |
| POST S/work-orders · POST S/inspections                                           | Supervisor assigns; authorised reviewer accepts or requests rework.                                             |
| POST S/bookings · POST S/bookings/{id}/cancel                                     | Eligible user; hold capacity or apply the stored cancellation policy.                                           |
| POST S/billing-runs · POST S/billing-runs/{id}/issue                              | Accountant previews; independent approver confirms immutable calculation version.                               |
| POST S/payment-intents · POST /webhooks/payments/{provider}                       | Payer selects invoices; derive amount limits and merchant server-side. Verify provider event before allocation. |
| POST S/journals/{id}/post · POST S/reconciliations                                | Finance permission, open period, balanced lines and reviewed matches.                                           |
| GET S/reports/trial-balance · POST S/exports                                      | Scope by year and role. Large exports become audited expiring downloads.                                        |
| POST /organizations/{id}/subscription-previews · POST /organizations/{id}/changes | Subscriber reviews and confirms a priced, versioned offer; provider state governs paid activation.              |

Endpoints are representative contracts, not the complete OpenAPI specification. Use the same policy layer for internal jobs, mobile and partner clients.

<a id="section-14"></a>

# 14. API behaviour and reliability

## Example: create a resident request

```http
POST /api/v1/societies/s_42/tickets
Content-Type: application/json
Idempotency-Key: <generated-request-id>

{"unitId":"u_17","category":"plumbing","area":"kitchen",
 "summary":"Kitchen tap leaking","visibility":"private"}
```

```json
{
  "id": "t_812",
  "state": "new",
  "version": 1,
  "dueAt": "2027-01-12T11:30:00Z",
  "requestId": "req_89"
}
```

Return **201** for creation. Derive reporter, society, service deadline and assignment from verified context. Reject unrecognised writable fields. A repeated key with the same actor, society, route and payload returns the original response; conflicting reuse returns **409**. Recheck access before returning stored responses.

## Contract standards

- Use authenticated web sessions with secure cookies and request forgery protection; mobile credentials use platform-protected storage. Require stronger verification for privileged mutations. Never trust client role, balance, payee, plan or approval claims.
- Cursor pagination, stable ordering, bounded page sizes, allowlisted filters and field-level response projections. Use version or If-Match for updates. Provide structured errors with code, message, field errors and request ID, without sensitive details.
- Use 401 for absent authentication, 403 for disallowed action, 404 for unavailable resource, 409 for state conflict, 422 for business validation and 429 for request limits. Return 202 and a status link for long operations.
- Publish versioned events such as ticket.assigned, invoice.issued, payment.allocated and membership.ended. Include event ID, society ID, type, record reference, version and timestamp. Minimise payloads. Consumers handle duplicates and out-of-order delivery. Retry temporary failures with backoff, quarantine unresolved failures and provide reviewed replay.

## Money movement boundary

Separate subscription collection from society collections. Prefer a regulated provider settling directly to each verified society account. Confirm merchant onboarding, payment options, refunds, disputes and settlement reports before engineering the adapter. Do not pool resident funds in the SaaS operating account.

Persist the intended operation before contacting the provider. Verify event authenticity, account, environment, currency, amount and reference against that operation. Persist the event and apply one business transition atomically. A success redirect is not proof. Reconcile uncertain outcomes with the provider before retrying. Retain exceptions for operator review.

<a id="section-15"></a>

# 15. Privacy, accessibility and service objectives

## Pre-launch controls

- Map each data purpose, responsible entity, processor, recipient and retention period. Review the Digital Personal Data Protection Act, 2023, Rules, 2025, applicable commencement dates and amendments with Indian counsel. Do not claim certification or blanket compliance.
- Provide understandable notices in supported languages, appropriate permission or consent records, withdrawal where applicable, correction, erasure, nomination and grievance handling. Minimise children’s data and obtain required guardian approvals. Offer alternatives to residents without smartphones.
- Establish separate retention rules for visitor records, incident evidence, employee data, leases, accounting records, backups and demo fixtures. Purge on schedule unless a documented hold applies. Do not collect identity scans, biometrics or continuous location by default.
- Encrypt data in transit and at rest. Use private files, malware scanning, short-lived authorised downloads, masked logs, audited changes and restricted bulk export. Review suppliers and rehearse incident assessment, notifications and recovery with named owners.
- Validate state society law, bylaws, governance, GST/TDS, payroll, electronic voting, messaging registration and payment obligations by launch market. No automated legal decision, tax filing or substitute for emergency services.

## Long-term production targets — not free-tier commitments

| Quality        | Target and verification                                                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Availability   | 99.9% monthly for core API; measure duty desk separately and assess 99.95% before offering a higher SLA. Track provider delivery independently.                                          |
| Responsiveness | At agreed production test load, p95 server reads under 400 ms and writes under 800 ms excluding external completion. Queue large exports. Measure on low-cost Android and slow networks. |
| Capacity       | Future controlled test: 50 societies, 25,000 units, 100 concurrent staff and a 5,000-unit billing run. Add a 5× arrival burst and simultaneous booking test. Report measured limits.     |
| Recovery       | Target maximum 15 minutes of lost data and four-hour service restoration. Test database and file restoration quarterly, including access policies and payment reconciliation.            |
| Accessibility  | WCAG 2.2 AA target. Test keyboard, screen reader, text enlargement, non-colour status, large touch targets and local-language layouts. Provide assisted and printed alternatives.        |
| Observability  | Track latency, failed notifications, unsynced work, settlement exceptions, queue age and ledger balance. Assign escalation owners and publish service status.                            |

<a id="section-16"></a>

# 16. Delivery roadmap and prerequisites

**Pilot hypothesis.** Begin in one state with three design partners: a small self-managed association, a staffed multi-tower society and one using an external CA. Capture current costs, billing effort, complaint closure and resident adoption before switching.

| Stage                 | Deliverable                                                                                                                                      | Exit gate                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| 0 · Discovery         | Interview each role, shadow one shift and monthly close, classify competitor evidence, collect authorised redacted samples and choose providers. | Signed pilot charter, state legal review, scope, budget, success baseline and data-processing terms.       |
| 1 · Foundation        | S01–06 essentials, M01–08, public site, initial tours, import preview, permission matrix, admin console and support runbook.                     | Two isolated test societies, accessible onboarding, role revocation, downgrade and export tests pass.      |
| 2 · Operational pilot | M09–17 and M20 core flows, offline fallback trials, duty escalation, role-based mobile experience and free facility bookings.                    | Live shift handover, connectivity loss, parcel dispute and concurrent booking scenarios accepted by staff. |
| 3 · Finance pilot     | M21–24 and M28 minimum books, CA-approved opening import, provider settlement, refunds, audit evidence and paid bookings.                        | Complete parallel billing cycle and month-end close with zero unexplained variance.                        |
| 4 · Complete release  | M18–19, M25–27, M29–32, extended reports and remaining tier workflows.                                                                           | Each released module has buyer documentation, demo, acceptance tests, migration path and trained support.  |
| 5 · Expansion         | M33–36 and M37–44 by contracted demand. Separate market, device, legal and vendor gates.                                                         | Prove delegation and isolation across sites. Launch add-ons individually only after readiness review.      |

**Staffing proposal.** Product lead, product designer/researcher, technical lead, two full-stack engineers, mobile engineer, QA automation engineer and implementation lead. Budget fractional infrastructure, privacy counsel, practising CA, accessibility and field-training specialists. Add dedicated finance engineering before parallel close.

**Cost model.** Separate fixed engineering and support costs from per-society onboarding, hosting, storage, messages, provider fees, devices and field visits. For each pilot calculate subscription revenue less service costs and onboarding recovery time. Set price floors and annual discounts only after measuring these inputs.

**Scope discipline.** Do not sell a module because its menu exists. Maintain planned, pilot and generally available states per market. Defer custom hardware, native payroll, fund custody, formal ballots and automated decisions until separately approved.

<a id="section-17"></a>

# 17. Acceptance and decision register

## Non-negotiable release tests

| Test                         | Expected outcome                                                                                                                                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AT01 Cross-society isolation | A user in two societies sees only the selected context in search, attachments, exports, jobs and notifications. No unintended record crosses boundaries.                                            |
| AT02 Role expiry             | A tenant, former officer or auditor loses affected access at expiry even with an existing session. Personal receipts remain available under policy.                                                 |
| AT03 Separation of duties    | A person with two roles cannot approve their own expenditure. An observer cannot mutate data.                                                                                                       |
| AT04 Commercial changes      | Simulate plan upgrade, trial expiry, failed renewal, duplicate confirmation and downgrade with open work. No duplicate charge, lost evidence or unauthorised activation.                            |
| AT05 Accounting              | Check area, proration, vacancy, rounding, credits, cheque bounce, partial payment, refund, locked periods and replay. Trial balance and bank reconciliation tie to independently prepared fixtures. |
| AT06 Operations              | Two users compete for the final booking, a shift changes during parcel handoff and a future offline task syncs twice. Capacity, custody and task counts stay correct.                               |
| AT07 Privacy and exit        | Correct a directory entry, honour a withdrawal, expire a visitor record, preserve a legal hold and restore an authorised export.                                                                    |
| AT08 Demo isolation          | Two buyers can reset independently. Simulated payments, notifications and role selection never touch production.                                                                                    |
| AT09 Continuity              | Restore a backup, replay pending deliveries and confirm balances and permissions. Verify emergency contact access during network interruption.                                                      |

## Pilot scorecard

Proposed targets: 70% of occupied units activate within 30 days; 90% of eligible complaints receive first response within agreed service hours; reduce monthly billing preparation time by 30% against baseline; zero unexplained financial variance. Track staff task completion, delivery failure, adoption by role, demo-to-qualified-lead conversion, paid renewal, support effort and gross margin separately.

## Decisions needed before engineering commitment

1. **Founder and sales:** first state, language, property segment, design partners, ad-free policy, charging unit, support hours and pilot budget.
2. **Committee and CA:** legal payer, state and bylaw rules, approval thresholds, fiscal year, sample invoices, opening balances and authoritative books during pilot.
3. **Engineering and operations:** devices, connectivity, identity options, regional hosting, provider eligibility, escalation ownership and backup targets.
4. **Legal and privacy:** data roles, retention schedule, employee and visitor notice, minors, vendor agreements and jurisdiction-specific voting restrictions.

<a id="section-18"></a>

# 18. Competitor baseline and validation plan

Public vendor pages reviewed on 13 December 2026. “ADDA” is the assumed third competitor. The examples below describe public positioning, not independent product tests, exact tier inclusion or proof of exhaustive parity.

| Vendor                                        | Advertised examples                                                                                                                                                           | Proposed coverage and verification                                                                                                                                                   |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Mygate](https://mygate.com/)                 | Member app, visitor approvals, facilities, helpdesk, configurable maintenance, journal vouchers, reconciliation, tax workflows, Tally and portfolio management.               | M01–09, M17–18, M21–29, M33. Compare formula edge cases, export mapping, settlement handling and actual multi-site permissions.                                                      |
| [NoBrokerHood](https://www.nobrokerhood.com/) | Visitors, cabs, deliveries, domestic help attendance and ratings, utility payments, communication, SOS, complaints, multilingual staff experience and training.               | M04–05, M09–15, M21–23, M29, S06. Validate language depth, assisted procedures, service discovery and training. Public worker ratings deliberately deferred pending fairness review. |
| [ADDA](https://adda.io/)                      | Ad-free community, private network, marketplace, forms, helpdesk assistance, Gatekeeper, moves, device integrations, Books, fixed deposits, assets and enterprise management. | M03–06, M09–13, M17–29, M32–39, M44. Verify exact report inventory, supported hardware, moderation and management-company workflows.                                                 |

## How to establish real parity

Maintain one row per scenario and competitor: source and date, market, plan, prerequisite, role, steps, expected result, evidence, our module, release, owner and gap. Use **advertised → demonstrated → pilot verified** for evidence and **planned → built → accepted** for delivery. Unknown does not mean absent. Request permission for demonstrations and use synthetic examples.

Ask each vendor to demonstrate joint ownership with a departing tenant, disputed arrears, late settlement after booking expiry, offline shift handover, inventory tied to a complaint, restricted auditor export, committee transition and full data exit. Compare service hours, migration effort, messaging fees, device lock-in, reporting depth and renewal terms alongside software.

**Differentiation bets to validate, not exclusivity claims:** independently purchasable gate and finance packs; explainable bills with rule snapshots; time-limited audit rooms; multilingual inspection and rework; downgrade previews; portable exit records; and a hands-on committee demo without a compulsory sales call.

**Reference points for review:** [MeitY data protection framework](https://www.meity.gov.in/data-protection-framework), [Reserve Bank of India](https://www.rbi.org.in/), [GST portal](https://www.gst.gov.in/) and [WCAG 2.2](https://www.w3.org/TR/WCAG22/). Obtain current legal and accounting advice before launch.

<a id="section-19"></a>

# 19. Zero-cost engineering decision record

**Cost rule Z01.** The demonstrable deliverable must run without a subscription, credit card, free trial, custom domain, paid AI, paid SMS or payment processor. Use synthetic data for the public demo. A small hosted pilot is conditional on account eligibility, remaining quotas and verified email delivery. ₹0 means incremental software and infrastructure charges within those limits, not labour, devices, connectivity, professional advice, app stores or a guaranteed production service. No paid fallback, overage plan or trial without explicit written owner approval.

**Z02. One implementation, three modes.** The public site and guided sandbox work independently of all cloud services. Local development uses the Supabase CLI, an available compatible local container runtime and the local mail inbox. The hosted pilot uses one Supabase Free project if available. Do not create accounts to evade caps. No customer data in preview branches. Production is a later go/no-go decision, not a configuration flag that turns the demo into a live product.

| Need                                | Selected default                                                                                                                                                                                         | Free boundary and behaviour when unavailable                                                                                                                                                                                                                                                            |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public site and installable web app | Next.js App Router with static export, React, strict TypeScript, Tailwind and accessible shadcn primitives. Cloudflare Pages Free, provider subdomain.                                                   | Static hosting only; target under 500 builds/month, 20,000 files, 25 MiB per file. No Pages Functions, server actions, server-only routes, middleware, runtime SSR or server image optimizer in the exported app. Publish production only on accepted merges.                                           |
| Vercel                              | Optional deployment of same static export for eligible use only.                                                                                                                                         | Do not rely on Hobby for commercial SaaS, customer pilots, business demos or marketing unless the applicable terms expressly permit the intended use. General examples of fair use are not a licence. If Vercel becomes mandatory, resolve terms and budget first.                                      |
| Data and accounts                   | Supabase Free PostgreSQL, Auth, RLS, Storage, Edge Functions. Supabase CLI migrations, generated TS types, no ORM.                                                                                       | Planning ceilings: 500 MB database/project, 1 GB files, 5 GB uncached egress, 50,000 monthly active users, 500,000 function invocations/month. Check org-wide usage, cached traffic and rate limits separately. Inactive projects may pause after a week. Never generate artificial keep-alive traffic. |
| Updates and background work         | SWR on-demand revalidation. Supabase Realtime only for scoped duty updates if quota allows. Database outbox plus bounded SQL jobs via pg_cron where available; approved operator dispatch otherwise.     | Plan for at most 2 million realtime messages/month and 200 peak connections before lower local caps. No constant polling or idle subscriptions. On failure show stale timestamp and manual refresh. No external queue subscription.                                                                     |
| Auth mail and notices               | Brevo Free transactional SMTP for Supabase Auth, Brevo transactional API for opted-in notices via server function only. In-app inbox is primary.                                                         | Combined limit assumption 300 recipients/day. Auth sender verification and project limits are separate. Without a suitable verified sender, keep hosted signup closed and use local inbox for testing. Default Supabase SMTP is not general-user delivery.                                              |
| Monitoring                          | Sentry Developer Free, one named maintainer, errors only, disabled by default until privacy review. Local structured logs and release smoke checks always.                                               | Assume up to 5,000 errors/month. Set internal limit 2,000. Disable session replay, attachments, tracing and personal data. App remains functional without DSN. Never share a seat.                                                                                                                      |
| Source and checks                   | Git, existing private repository or GitHub Free; pnpm lockfile, TypeScript, ESLint, Vitest, Testing Library, Playwright, axe-core and pgTAP.                                                             | Run locally first. Optional Linux CI within remaining included minutes and storage; no paid runners, paid visual testing or hosted build dependency.                                                                                                                                                    |
| Content, design and languages       | Repository-reviewed Markdown public content, static translations, Lucide, system fonts or self-hosted licensed fonts, CSS print styles.                                                                  | No paid CMS, CDN fonts, design subscription or PDF API. Restrict Markdown rendering to trusted content and safe links.                                                                                                                                                                                  |
| Files and reports                   | Society-controlled Drive under §36; private Supabase Storage is optional only after approval. Plain text, CSV and printable HTML first. Local encrypted backup archive with approved owner-held storage. | No file uploads in first slice. No external scanner, OCR, document signing or cloud backup purchase. Stop uploads when limits approach. Do not treat an untested export as recovery.                                                                                                                    |
| Communications and collections      | Inbox, contact directory, manual bank file/receipt review and manual SaaS contract approval.                                                                                                             | SMS, WhatsApp, calls, native push providers, live gateway, embedded maps, hardware APIs, enterprise federation, AI and recurring debits are off. Do not collect card details or imply manual records move money.                                                                                        |

## Z03. Quota ledger and operating thresholds

Start with **one invited society, at most 50 units, 100 active accounts and ten simultaneous duty clients**. The public demo's 120 synthetic units and the eventual 25,000-unit load model are not hosted pilot allowances. Use the lower of these internal thresholds and remaining provider allowance across all projects. Provider dashboard is authoritative. Record date, plan, owner, quota unit, reset timezone, current use, forecast and corrective action at least weekly and before bulk operations.

| Meter                        | Warn / internal stop                      | Action at stop                                                                                                                                                             |
| ---------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL                   | 250 / 350 MB                              | Block imports, nonessential analytics and new onboarding. Preserve headroom for completing work and export. Escalate before loss of writes.                                |
| Optional Supabase files only | 400 / 650 MB                              | Reject new files with size explanation. Retain text-only requests and authorised downloads.                                                                                |
| Uncached transfer            | 2 / 3.5 GB per month                      | Stop bulk previews and repeated reports. Paginate and coordinate required exports manually.                                                                                |
| Edge invocations             | 200k / 350k per month                     | Suspend optional dispatch and new public intake; preserve active pilot capacity.                                                                                           |
| Realtime                     | 50 / 100 connections or 1M messages       | Turn off subscriptions; keep explicit refresh. Track provider rejection independently.                                                                                     |
| Brevo                        | 150 / 180 optional sends per provider day | Reserve 120 for identity and transactional use. This is an internal target, not provider-enforced reservation. Defer optional mail when combined consumption is uncertain. |
| Builds                       | 250 / 400 monthly                         | Disable branch previews and batch releases. Keep emergency capacity.                                                                                                       |
| Sentry                       | 1,000 / 2,000 events monthly              | Suppress repeated fingerprints; pause optional reporting. Retain redacted local diagnostics.                                                                               |

**Sizing example.** 100 accounts making 20 API reads each day for 30 days at 25 KB per response consume about 1.5 GB before files, retries and overhead. Just 100 people downloading a 2 MB file ten times adds 2 GB. Prefer summary lists, pagination, compression and explicit downloads. Two email notices to 100 people exceed the optional daily mail budget; deliver both in-app and send one digest, not two broadcasts.

**Degradation contract.** Forecast 30-day usage from the last seven days; manual review suffices. Recheck at application admission and at job execution where measurable. Unknown usage disables optional bulk tasks, not authorisation. On provider suspension display service unavailable and dated public contacts, never fake persistence. Escalate to owner with measured usage, mitigation and next plan cost. No unapproved migration or upgrade.

## Z04. Provider evidence and recheck list

Planning references dated 13 December 2026; limits, availability and terms change. Verify each against the actual account before enabling a service. Document any lower limit as an override. Do not claim all free services have contractual uptime, backups or guaranteed India-only processing.

- [Vercel terms](https://vercel.com/legal/terms) · [Hobby](https://vercel.com/docs/plans/hobby) · [fair use](https://vercel.com/docs/limits/fair-use-guidelines)
- [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [static hosting pricing](https://developers.cloudflare.com/pages/functions/pricing/) · [service terms](https://www.cloudflare.com/terms/)
- [Supabase pricing](https://supabase.com/pricing) · [usage](https://supabase.com/docs/guides/platform/manage-your-usage) · [SMTP](https://supabase.com/docs/guides/auth/auth-smtp) · [backups](https://supabase.com/docs/guides/platform/backups) · [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Brevo plans](https://www.brevo.com/pricing/) · [Sentry plans](https://sentry.io/pricing/) · [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

<a id="section-20"></a>

# 20. Engineering specification for the first release

## ARC01. Deployment boundaries

```text
Public static pages ──> reviewed content and plan manifests at build time
Demo static origin ──> in-memory synthetic adapter only, reset on refresh
Pilot static origin ──> Supabase Auth ──> authenticated requests
                       ├─> PostgREST scoped views and RPC ──> RLS PostgreSQL
                       └─> Edge Functions /api/v1 ──> SQL transaction + outbox
                                                       └─> optional Brevo
Approved error codes only ──> optional Sentry
```

Build the demo and pilot from shared components but separate entry points, deployment variables and provider adapters. Demo build must not contain a pilot URL, service credentials or real provider calls. Demo role switching changes only a fictional actor, not a real account. The optional live contact link exits the demo, does not copy demo records and opens the public form. No live form until S01 is configured. With no inbox, offer a downloadable requirements brief, not a fake submission.

**Static routing constraint.** Use exportable paths such as `/app/tickets/?id=…` and `/app/units/?id=…` for unknown IDs. No person names, email addresses or contact numbers in URLs. For public content pre-generate a known list of slugs. Direct refresh of every route must work. Private pages contain an empty signed-out shell before session validation. The client is never the authority for security. Service worker, if enabled, caches only versioned public assets and the offline help page, never API responses, documents or account-specific HTML.

**Interfaces.** Generate database types. Expose typed clients for `Identity`, `Access`, `Directory`, `Work`, `Communications`, `Commerce`, `Finance`, `Files`, `Delivery` and `Telemetry`. Demo and real clients must pass the same business fixture suite where applicable; do not silently return synthetic results in real mode. Keep calculations in pure tested functions, authoritative enforcement in SQL or server code, and formatting in components. Use one migration history, not manual dashboard-only schema edits.

| Suggested area                                                | Responsibility                                                                                                                          |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `app/(public)`, `app/demo`, `app/app`, `app/ops`              | Exportable route shells, public content, demo navigation, pilot workspace and restricted console; build inclusion controlled by target. |
| `features/{domain}`                                           | Screens, forms, schemas, permission-aware commands and translations. No direct provider calls in presentational components.             |
| `lib/contracts`, `lib/adapters`, `lib/policy`                 | DTOs, errors, generated client types, mode selection and display capabilities. Never embed privileged policy secrets.                   |
| `supabase/migrations`, `supabase/functions`, `supabase/tests` | Schema, RLS, functions, grants, queues, privileged commands and database tests.                                                         |
| `fixtures`, `tests/e2e`, `docs/decisions`                     | Synthetic scenarios, deterministic clock, role journeys and approved architecture exceptions.                                           |

**Configuration.** Client allowlist: build target, public origin, pilot Supabase URL and publishable key, optional public Sentry DSN and release ID. Service credentials, Brevo key, SMTP password and deployment tokens remain in the appropriate backend secret manager. Use separate deploy environments and exact allowed origins. Validate presence per capability. Missing database configuration closes the pilot; missing mail disables mail; missing telemetry is harmless. Do not request secrets in chat or expose privileged keys in the static build.

## ARC02. Supabase-specific rules

- Native Supabase Auth only. Invite-only email/password, verified email, recovery and sign-out. Require TOTP MFA for privileged operations before a real pilot. No public self-assignment, SMS login or shared staff identity. Staff lacking suitable individual email use a formally provisioned identity or remain on supervised non-app procedures pending a decision.
- Scope application reads through RLS and security-invoker views. Enable RLS before grants on every exposed table; default deny. The authenticated user may not directly edit grants, subscriptions, audit, journal, outbox or financial facts. Privileged operations go through narrowly granted transactional RPCs. Use an explicit safe search path, qualified references and minimum execute grants. Recheck actor and target inside each mutation.
- Prefer user-context calls. Elevated credentials only for tightly scoped backend tasks, never a general proxy. Check current membership and term, not just cached JWT claims. Constrain storage separately; naming a path after the society does not confer authority. Require short-lived download authorisation, cap link life to 60 seconds and proxy especially sensitive downloads where immediate revocation is essential.
- Cache keys include environment, actor, society, grant version, resource and filters. Clear in-memory queries on sign-out, society change or revocation. Avoid persistent business-data caches. Shared device returns to a locked sign-in screen after inactivity. Never queue an approval in an offline browser.
- Use database constraints and one RPC transaction for multi-row invariants. Edge Functions validate DTOs and map errors but must not implement a transaction by chaining unrelated HTTP writes. Persist outbox with the business write. Workers claim bounded batches with expiring leases, recheck the recipient, retry transient failures at 1, 5 and 30 minutes, then require a reviewed retry. Suppress duplicates by business key. Uncertain external results require reconciliation, not blind resend.

<a id="section-21"></a>

# 21. UX, navigation and concrete page requirements

**UX01. Shared shell.** Show society, role, active home or shift, current language, inbox, help, sign-out and freshness. Use bottom navigation with at most five destinations on mobile and a grouped sidebar on desktop. One primary action per work screen. Distinguish unavailable, not purchased and not permitted; show upgrade links to buyers only. Never flash inaccessible details while resolving permissions.

| Route group                                       | Audience            | Required content and actions                                                                                                                                                                                       |
| ------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/`, `/solutions/`, `/modules/`, `/pricing/`      | Public              | Plain value statement, role-specific outcomes, module and release filter, pack comparison, inclusion rules, unknown rates labelled quote required, clear try-demo action. No fabricated customer logos or savings. |
| `/trust/`, `/services/`, `/support/`, `/contact/` | Public              | Actual data handling, support availability, implementation steps, accessibility, privacy, terms, contact purpose and opt-in. No unsupported certificates.                                                          |
| `/demo/`                                          | Buyer               | Scenario picker, sticky fictional-data label, actor and tier selector, progress, previous action, restart, reset all and return to product. Explain a denied action without changing permission.                   |
| `/app/`, `/app/select/`                           | Member              | Identity confirmation, available contexts, pending membership, no-access recovery and account settings. Force explicit selection for multiple societies.                                                           |
| `/app/home/`                                      | Owner or tenant     | Due amount only when authorised, household notices, open requests, bookings and recent activity; separate owner and occupant tabs only when both apply.                                                            |
| `/app/manage/`                                    | Secretary           | Pending reviews, unassigned tickets, overdue actions, expiring terms, unit occupancy and notice reach. Each count opens the same filtered list.                                                                    |
| `/app/desk/`                                      | Guard               | On-shift identity, pending decisions, arrivals, parcels, incidents and handover. Large labelled controls and visible connection status. No finance widgets.                                                        |
| `/app/tasks/`                                     | Staff               | Today, overdue, grouped zones, task instructions, report issue, submit proof where allowed and inspection feedback. Supervisor adds team calendar and rework.                                                      |
| `/app/books/`                                     | Finance             | Period lock indicator, draft runs, variance list, allocations, bank exceptions, approval queue, tax export and drill-through to source records.                                                                    |
| `/app/audit/`                                     | Auditor or observer | Scoped year selector, evidence manifest, report filters, query history, expiry and explicit export permission. No edit affordances.                                                                                |
| `/app/portfolio/`                                 | Delegated operator  | Granted sites, data completeness, period filters, comparable totals and drill-down with explicit context switch.                                                                                                   |
| `/ops/`                                           | Platform employee   | Leads, contracts, usage, service status, privacy cases and support grants. Separate operator policy; no resident impersonation.                                                                                    |

**UX02. Universal state checklist.** Design loading, empty with permitted next action, populated, filtered-zero, validation, saving, success, duplicate submission, conflict, quota reached, offline, stale, unauthorised, expired and error with reference. Preserve non-sensitive input during recoverable errors. Confirm destructive actions with concrete impact. A successful notification never substitutes for the persisted state. On narrow layouts replace dense tables with labelled rows or an accessible scroll region.

**UX03. Accessibility and locale tests.** Check 320, 390, 506, 768 and 1440 CSS pixels, 200% zoom, keyboard-only navigation, visible focus, screen-reader labels, 44 px primary touch targets, reduced motion, high contrast and light/dark mode. INR in Indian groupings, explicit dates such as 13 Dec 2026, timezone Asia/Kolkata by default, never ambiguous numeric dates. Allow Unicode names and local scripts. Keep English fallback visible for missing translations; review safety and finance translations before publication.

**UX04. Data entry.** Trim and normalise labels, not legal identity documents. Validate again on the server. Plain text only for resident entries. Lead: contact email ≤254 characters, society name 2–120 optional, site and unit counts positive integers, selected module codes from active catalogue. Ticket: summary 5–160, details ≤2,000, category, unit or common area, private default. Notice: title 3–120, body 1–5,000, target required, expiry after publication. Phone optional in international format where needed. CSV templates carry schema version, UTF-8 header and row examples; first import cap 250 rows and 1 MB. CSV export neutralises spreadsheet formulas in untrusted text fields.

<a id="section-22"></a>

# 22. Logical schema and migration order

This is a design contract, not SQL to run. Use UUID primary keys, `timestamptz` instants, `date` for business days, positive integer versions, `created_at`, `created_by` and explicit state. Society-owned tables require `society_id` and unique `(society_id,id)` for composite references. Global account records and payer contracts have separate policies. Never copy contact data into unit rows. Dates and booking ranges use inclusive start and exclusive end. Avoid hard deletes of referenced business facts.

| Migration group        | Tables and minimum columns beyond shared fields                                                                                                                                                                                                                                                                                                            | Checks and query paths                                                                                                                                                                                                         |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D01 Tenancy            | organizations(name, status), societies(name, timezone, currency, fiscal_start_month), mandates(org_id, society_id, starts_at, ends_at, rights)                                                                                                                                                                                                             | One active payer agreement per society at a time; multiple constrained management mandates possible. Index org and end date.                                                                                                   |
| D02 Identity           | profiles(auth_user_id, display_name, locale), memberships(user_id, state, starts_at, ends_at), roles(code), permissions(action), role_permissions, grants(membership_id, role_id, scope_type, scope_id, valid_range, approved_by)                                                                                                                          | Profile linked to auth.users. Unique membership per user and society with term history. Scope must reference same society. No grant outside issuer authority. Index user, society and active state.                            |
| D03 Plans              | modules(code, status), module_edges(parent, required), plan_versions(code, version, effective_date), inclusions, contracts(org_id, plan_version, starts_at, ends_at, status), contract_sites, packs, overrides, module_settings, quotas                                                                                                                    | Unique module code and plan version. Prevent dependency cycles. Contract allocation lists sites explicitly; snapshots not overwritten.                                                                                         |
| D04 Property           | sites(name), buildings(site_id, code), units(building_id, code, normalized_code, area, area_unit, type, state), parties(kind, profile_id), households(unit_id, valid_range), ownerships(unit_id, party_id, share_bps, valid_range), occupancies(household_id, party_id, relationship, valid_range)                                                         | Unique building and normalized unit code. Shares total ≤10,000 basis points at any time; incomplete register marked provisional. Lock unit to approve changes. Support joint occupancy; exclusive lease conflicts need review. |
| D05 Invitations        | invitations(contact_ref, unit_id, proposed_relationship, expires_at, state), membership_reviews(invitation_id, decision, reviewed_by, reviewed_at, reason), preferences(member_id, purpose, visible_fields, delivery_choices)                                                                                                                              | Verified contact and independent approval required. One accepted outcome per invitation. Never store reusable invitation secrets in application logs.                                                                          |
| D06 Platform records   | audit_events(actor_id, action, entity, entity_id, outcome, reason_code, request_id, recorded_at), idempotency(actor_id, route, key, payload_hash, result_ref), outbox(event_type, record_ref, dedupe_key, available_at, lease_until, attempts, state), deliveries(event_id, recipient_id, channel, status, provider_ref)                                   | Append-only audit for application roles. Unique scoped operation key, event dedupe key and delivery tuple. Partial index pending jobs by available_at. Keep minimal metadata, not full private payloads.                       |
| D07 Resident workflows | notices(title, body, audience_rule, revision, publish_at, expires_at), recipients(notice_id, member_id, acknowledged_at), tickets(reporter_id, unit_id, location, category, summary, visibility, status, assignee_id, due_at), ticket_events(ticket_id, event_type, audience, note), contacts(service, number, verified_at)                                | Unique notice revision/recipient. Index active ticket by assignee and due date. Do not expose internal notes through resident joins.                                                                                           |
| D08 Operations         | desks, shifts(desk_id, staff_id, range), visits(unit_id, expires_at, status), visit_events(visit_id, type, at), parcels(unit_id, state), custody_events(parcel_id, from_ref, to_ref), jobs(ticket_id, worker_id, due_at, status), inspections(job_id, revision, result), bookings(facility_id, range, seats, state, hold_until)                            | Index current desk, open parcel and worker/date. Single valid transition per version. Use exclusion for exclusive reservations and a locked capacity row for shared slots.                                                     |
| D09 Finance            | periods(start, end, status), accounts(code, class), funds(code), rules(version, basis, effective_range), runs(period_id, input_hash, state), invoices(unit_id, liable_party_id, number, total_paise), lines(invoice_id, rule_version, base_paise, tax_paise), payments(amount_paise, source_ref, state), allocations(payment_id, invoice_id, amount_paise) | Bigint paise, never floating-point money. Independent payer and liable party. Store tax and calculation snapshots. Lock payment and invoices in consistent order. Check totals at commit.                                      |
| D10 Ledger             | journals(period_id, source_type, source_id, action, reverses_id, approved_by, posted_at), journal_lines(journal_id, account_id, fund_id, debit_paise, credit_paise), bank_lines(account_id, import_id, row_id, amount_paise), matches, receipts, advances, refund_requests                                                                                 | One source/action posting, one permitted reversal, balanced by currency and fund. Enforce immutability with transaction routines and database protections. Store bank import row identity independently of value.              |
| D11 Operations support | leads(contact_ref, source, consent_version, status), support_cases(org_id, severity, state), privacy_requests(subject_ref, due_at, status), exports(requester_id, filter_hash, expires_at, status), holds(record_ref, reason, review_at)                                                                                                                   | No anonymous select on leads. Revalidate export scope at generation and download. No raw contacts in analytics.                                                                                                                |

**Migration gate.** Apply each group to a clean local database and a prior-version fixture. Run constraint, scope and rollback tests. Use expand → migrate → reconcile → switch readers → retire old fields in a separate approved change. Keep grants and policies in the same migration that exposes a table. Never run destructive migrations or production seeds automatically. D08–11 are logical groups, not an instruction to build all at once; introduce D11 lead and privacy tables when required by the active task.

## Permission matrix for high-impact actions

Default deny. A row lists candidate roles, **not** blanket access. For each allow test include wrong site, expired grant, unrelated record, disabled feature, missing second approval where applicable, and direct API invocation. Test every associated list, count, report, search and download, not just the detail view.

| Permission           | Candidate                                          | Required scope and conditions                                                                       |
| -------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `membership.approve` | Secretary                                          | Own society; verified claim; cannot self-elevate; privileged changes require independent reviewer.  |
| `directory.read`     | Member                                             | Same society, active relationship, opt-in visible fields only.                                      |
| `notice.publish`     | Secretary                                          | Authorised audience, current term, released workflow.                                               |
| `ticket.read`        | Requester, assigned staff, scoped manager          | Requester or assigned queue; exclude private internal notes for requester.                          |
| `ticket.assign`      | Manager                                            | Valid assignee at site; explicit assignment privilege.                                              |
| `visit.decide`       | Current occupant or delegate                       | Same active household, unexpired pending decision. Ownership alone insufficient.                    |
| `parcel.handoff`     | On-duty guard                                      | Assigned desk, eligible recipient, expected custody version.                                        |
| `inspection.sign`    | Supervisor                                         | Assigned zone, not performer of inspected work.                                                     |
| `invoice.read`       | Liable party, permitted payer, scoped finance role | Party on invoice at issuance or valid finance mandate; no entire tenant history by unit alone.      |
| `invoice.issue`      | Finance approver                                   | Not preparer; same frozen inputs and open period.                                                   |
| `payment.confirm`    | Treasurer                                          | Independent statement evidence and distinct recorder; no client-supplied paid status.               |
| `journal.post`       | Authorised finance approver                        | Balanced draft, open year, not maker or current independent auditor.                                |
| `audit.query`        | Auditor                                            | Assigned period and separate query scope; does not grant source edit.                               |
| `report.export`      | Explicit export grantee                            | Purpose and field allowlist, expiry and recheck. Observer has no default export.                    |
| `contract.change`    | Authorised buyer                                   | Current payer organisation and approved commercial version. Not implied by society admin.           |
| `support.access`     | Named operator                                     | Approved case, time limit, allowed fields, reason, notification and audit. No global impersonation. |

<a id="section-23"></a>

# 23. Command-level API acceptance fixtures

Use `/functions/v1/api/v1` as the hosted Supabase Edge API prefix for external HTTP contracts; the logical versioned API in section 13 follows the `api` function name. Direct Supabase RPC calls may implement first-party commands without a second HTTP wrapper. Document one authoritative implementation and error mapping per action. The per-module resource names in section 27 are logical collections; do not generate public CRUD automatically.

| Scenario    | Input and authority                                                                                                   | Expected result and persisted evidence                                                                                                                       |
| ----------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Register    | Admin imports `A,101,850` twice with same import key, then a batch containing a duplicate and missing building.       | First creates one unit; repeat returns same result; invalid preview returns row errors and no writes. Preserve batch counts and hash.                        |
| Membership  | Secretary ends tenant at 18:00 IST, with a future booking and unpaid tenant receipt.                                  | Show impact, confirm effective time, revoke access at 18:00, resolve future booking per policy, retain own receipt only.                                     |
| Notices     | Publish to 10 current members. One leaves before delayed dispatch, one opts out of email.                             | 10 original audience rows, nine still eligible for in-app access and at most eight optional emails. One acknowledgement per member.                          |
| Helpdesk    | Resident submits ticket as in section 14; manager assigns worker using version 1; stale second update uses version 1. | Create returns ID and due date. Assignment returns version 2. Stale write returns 409 and no second assignment. Notify assignee once.                        |
| Household   | A-101 owner lives elsewhere. Active tenant and owner both request a visitor decision.                                 | Tenant may decide while pending; nonresident owner receives no authority by title alone. Only one terminal decision.                                         |
| Booking     | Remaining capacity 2; concurrent requests for 2 and 1 seats.                                                          | At most two seats held. Unsuccessful request receives capacity conflict or waitlist, never an unconfirmed payment demand.                                    |
| Area charge | Approved 850 sq ft at ₹2.50 per sq ft plus ₹250 fixed, no tax in synthetic case.                                      | Lines 212,500 and 25,000 paise; total 237,500 paise. Preserve unit, rate and basis snapshot.                                                                 |
| Proration   | ₹3,000 fixed for 30-day month, 15 active days, policy actual calendar days.                                           | ₹1,500 charge. Round per configured line rule; tests include leap February, zero days and vacancy rules.                                                     |
| Settlement  | ₹3,000 invoice; verified ₹2,000 received; provider later settles ₹1,980 net and ₹20 approved fee.                     | Open ₹1,000; debit bank ₹1,980 and fee ₹20, credit clearing ₹2,000. Repeated notification has no effect. This is a future-provider fixture, not a live call. |
| Advance     | ₹3,200 paid against ₹3,000 open balance.                                                                              | Apply ₹3,000, recognise ₹200 separately as advance, no negative receivable. Refund or future allocation needs a linked decision.                             |
| Downgrade   | Complete changes to Essential while M17 booking and a payment remain open.                                            | Preview dependencies, effective timestamp and resolution queue. No new paid booking after expiry; valid pending money can settle once.                       |

**Error envelope:** `{ "error": { "code": "STALE_VERSION", "message": "This record changed. Reload before saving.", "requestId": "req_92", "fields": {} } }`. Stable codes: `AUTH_REQUIRED`, `NOT_ALLOWED`, `NOT_FOUND`, `MODULE_DISABLED`, `DEPENDENCY_MISSING`, `STALE_VERSION`, `INVALID_TRANSITION`, `DUPLICATE_REFERENCE`, `PERIOD_LOCKED`, `LIMIT_REACHED`, `PROVIDER_UNAVAILABLE`. Include machine-readable retry timing where known. Never return private policy detail to unauthorised callers.

**List contract.** Default 25 rows, maximum 100. Cursor encodes sort value and ID; stable tie-breaker; filters revalidated, page totals scope-checked. Dates ISO 8601 with explicit offset; integer monetary values transported as decimal strings where precision could be lost. Retry reads with bounded backoff. Never retry a write automatically without its original idempotency key.

<a id="section-24"></a>

# 24. Pilot data, privacy and operational readiness

## Deterministic seed pack

- `D-A` Lotus Court: two towers A and B, 60 homes each; 90 owner-occupied, 20 rented, 10 vacant. `D-B` Lake View: separate 12-home negative-control society with the same display unit A-101. All names fictional, contacts under `example.test`, no usable credentials or external phone numbers. Dates relative to a frozen demo clock.
- A-101 rented: nonresident owner, tenant and household delegate ending tomorrow. B-202 has two joint owners. A-102 is vacant. Include a user belonging to both sites with different roles, a former tenant, an expired auditor and a read-only committee observer. Never provision these identities in live builds.
- Create one overdue ₹3,000 invoice, a ₹2,000 unverified payment, ₹200 advance on a separate unit, one closed period, one disputed reading, a busy hall, a pending parcel, a failed cleaning inspection and an open common pump complaint. Seed raw records and derive summaries from them. Do not hardcode inconsistent dashboard totals.
- Demo reset reinstates the same IDs, clock and counts. Switching actor preserves shared scenario progress; switching plans cannot erase data. Close or reload discards changes. Two separate browser sessions never share writes. Simulated actions visibly say “Demo only”.

## Retention and recovery decisions

| Data                                            | Proposed pilot default, pending legal approval                                                                                                                                          | Owner and release condition                                                      |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Demo                                            | Browser memory only; discard at reset or reload. No personal data requested.                                                                                                            | Product; confirm no network writes or tracking.                                  |
| Leads                                           | Remove unconverted enquiries 90 days after last contact unless justified otherwise. Keep consent evidence per approved policy.                                                          | Sales and privacy lead; documented purpose and withdrawal.                       |
| Import files                                    | Discard raw staging within seven days after acceptance or rejection. Keep redacted outcome.                                                                                             | Implementation lead; source owner confirms handoff.                              |
| Visitor and parcel metadata                     | Propose 30 days after closure, except approved incident holds. No identity scans.                                                                                                       | Committee and counsel; agree purpose, notice, access and retention before use.   |
| Diagnostics                                     | No raw payloads or identifiers. Target 14 days or shorter available retention.                                                                                                          | Engineering; review provider processing location and settings.                   |
| Finance, minutes, employment and audit evidence | No arbitrary automatic deletion. Determine legally required periods, hold policy, retrieval and deletion before real import.                                                            | CA and counsel must sign the schedule.                                           |
| Backups                                         | Approved encrypted daily database export on active pilot days and before migrations; include private objects and configuration manifest separately. Limit access and document rotation. | Named custodian; prove restore on isolated environment before any personal data. |

**Continuity.** The zero-cost pilot has no promised SLA or point-in-time recovery. Manual once-daily backup can lose up to a day or more if a run fails. Retain the prior system as authoritative, especially for emergencies and finance. Before a real cutover, independently verify recovery of database, users, object bytes, indexes, policies and provider configuration. Redo privacy deletions after restore, reconcile external outcomes and compare record counts, ledger totals and file hashes. If recovery cannot meet the contracted requirement, defer launch or obtain a separately approved budget.

**Incident handling.** P0: unintended disclosure, unexplained ledger difference or loss of an essential workflow. Pause affected writes, switch to approved manual process, assign incident owner, preserve relevant evidence with restricted access, notify responsible contacts, obtain legal escalation guidance and reconcile before reopening. P1: important flow degraded with workaround. P2: non-blocking issue. Record detection, impact, owner, communication, resolution and prevention. Do not promise 24/7 response without staffing.

<a id="section-25"></a>

# 25. Delivery backlog and stop conditions

Stages are gates, not schedules. The stage tag in section 27 indicates the first implementation slice, not full commercial readiness. A module may require further work before its entire section 2–8 scope is released. Planned dependencies do not implicitly ship. Work top-down by approved task, not by numerical module ID.

| Task                       | Depends on                   | Deliverable                                                                                                                                                                    | Evidence required before moving on                                                                                                            |
| -------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| B00 Baseline               | None                         | Inspect repository, record tool versions and current scripts, confirm no paid dependency, define mode boundaries, module registry and contract tests.                          | Clean local checks and explicit unavailable-provider states. No external provisioning.                                                        |
| B01 Public and demo shell  | B00                          | Static home, features, plans, services, trust, demo shell, responsive navigation, language-ready labels, fake-data banner and local requirements brief.                        | Direct route reloads, no unsupported pricing claims, keyboard access and working reset.                                                       |
| B02 First vertical slice   | B01                          | D-A/D-B fixtures. Tenant reports a spill, supervisor assigns, cleaner submits, supervisor rejects once then accepts, tenant verifies. Observer sees summary only.              | State shared across actors, timeline and counts consistent, denied actions tested, no network mutations. **Stop for review here by default.** |
| B03 Remaining demo         | B02 approval                 | Implement remaining tours in section 9, tier and pack simulator, guest decision, simulated partial payment, audit and portfolio scope. Unbuilt modules clearly marked planned. | Replay every tour twice; reset deterministic; demo bundle independent of real project.                                                        |
| B04 Real foundation        | B03, approved Supabase setup | Local and hosted migrations D01–06 as needed, verified identity, MFA, invite approval, context switch, RLS, operator separation, catalogue and audit.                          | Two-site role tests through real user contexts, migration/restore evidence and verified sender before invitations.                            |
| B05 Resident pilot         | B04                          | M01–05, M07–08 and minimum S01, S03, S05–06. Persist the B02 request workflow without pretending all housekeeping functionality is ready.                                      | Import dry run, notice test, ticket timings, isolated membership expiry, privacy requests and verified no-charge budget.                      |
| B06 Service administration | B05                          | M06 text version, S02, S04, supported plan changes, quota dashboard, manual support and export. Add uploads only after storage approval.                                       | Downgrade scenario, scoped export, disabled-provider behaviour and service escalation accepted.                                               |
| B07 Operations             | B06                          | Stage 2 modules, starting with duty roster and requests, then staff work and free bookings. Online only until offline design decision.                                         | Staff usability trial, manual fallback, correct concurrency and incident status.                                                              |
| B08 Books                  | B06, CA approval             | M23 → M21 → M22 manual → M24 → M28. Run in shadow mode.                                                                                                                        | Reconciled opening balances, monthly parallel close, no unexplained differences, source evidence and exit test.                               |
| B09 Complete               | B07 and B08                  | Stage 4 operational and finance expansions, governance and community.                                                                                                          | Signed category-specific checks, updated fixtures and documentation for each newly available feature.                                         |
| B10 Optional growth        | B09 and individual approval  | One stage 5 module at a time. Confirm provider, legal, data and cost eligibility first.                                                                                        | Independent decision for every new paid service, device capability or regulated workflow.                                                     |

**Within-stage order.** Build shared scope and policy before domain UI. For Gate pack supply minimum shift identity without requiring full M14. For Finance pack require M23 posting core for M21 issuance and M22 allocations; use manually approved consumption inputs before M29. For paid facilities require M17, M21–23 and a separately approved payment procedure. M41 additionally requires M12. M42 needs M30. M44 never bypasses source permissions. An optional module remains hidden where prerequisites are not released.

<a id="section-26"></a>

# 26. Agent operating instructions and definition of done

## Paste this first task into the build chat

> Use the attached SocietyOS v3.2 Markdown PRD as the source of truth. Implement B00–B02 only in the existing project. Start with the static public marketing experience, transparent module and tier comparison, and a functioning isolated demo of the spill-to-inspection workflow in section 25. Use the deterministic fixtures and shared domain contracts; demo actions are simulations, not production login. Do not provision accounts, take payments, enable outbound email, collect personal data, use paid tools or deploy publicly. Use an export-compatible Next.js architecture with no paid framework dependencies. Check desktop and mobile layouts, role boundaries, reset, state transitions and direct page refresh. Provide changed files, results, costs, known gaps and the next task. Stop for review before B03.

## Rules for subsequent assignments

1. Read sections 19–26, the requested B-task and referenced M/S contracts. Declare which acceptance IDs are in scope. Preserve published contracts unless an explicit change is approved. Never treat planned functionality as released.
2. Inspect existing code and migrations. Reuse installed conventions. If a provider, credential, legal approval or cost boundary blocks progress, complete independent work, report the exact blocker and do not fabricate success. A private key is never a chat input.
3. Each real feature includes storage, grants, validation, domain transitions, error handling, accessible UI, audit and recovery, migrations, test fixtures and a matching demo scenario. A menu, static card or success toast alone is not a feature.
4. Run relevant unit, database and browser checks plus type checking and static export verification. For a UI-only demo omit database tests explicitly. Record proof for happy path, wrong actor, stale state, empty/error states, duplicate action and provider absence. Do not use real data in fixtures, screenshots or logs.
5. Return a completion manifest: task ID, module IDs, implemented acceptance IDs, routes, schema changes, flags, tests run and outcomes, blocked cases, quota impact, rollback procedure and next recommendation. Never mark a skipped test as passed. Do not publish or purchase anything without owner approval.

**Definition of release.** Product owner accepts the workflow, engineering confirms least privilege and reproducible migrations, operations confirms fallback and recovery, and finance or legal signs relevant rules. A release-ready module has an owner, customer-facing explanation, documented eligibility, working disable path, export or transition plan and a usage estimate. Target features in the long-term catalogue are not commitments to build them in the first assignment.

<a id="section-27"></a>

# 27. Detailed module work cards

Each ID maps to the catalogue above. `REQ` is the business requirement, `AC1` the minimum outcome, `AC2` additional edge cases. Stage 1B follows 1. Route keys refer to logical resource collections, not unrestricted CRUD. Each event is a domain fact emitted only on its named transition. The actor is a principal user, not an exclusive permission grant. The unchanged global requirements in sections 6, 7, 19 and 22 apply even when not repeated.

## M01 — Property register

**Essential · Stage 1 · B05 · Admin**

- **M01-REQ:** Manager creates phases, towers, floors, villas, plots, units, areas and common spaces. Import a preview with row errors, duplicate checks and version history.
- **Resource:** `units`. **Inputs and attributes:** Site, building, floor, unit code, area and unit of measure, type, possession date, status.
- **Workflow:** Stage CSV → resolve row errors → preview totals → commit → archive.
- **Domain event:** `units.imported`.
- **M01-AC1:** Re-importing the same file creates no duplicate units. Identical flat numbers in separate towers remain valid.
- **M01-AC2:** Whitespace and case variants collide within a building. Block archive while an active lease exists. A rejected batch commits nothing.

## M02 — Membership

**Essential · Stage 1 · B05 · Secretary**

- **M02-REQ:** Verify invitations, ownership shares, joint owners, nonresident owners, tenants, dependants and delegates. Support multiple homes and dated occupancy.
- **Resource:** `memberships`. **Inputs and attributes:** Verified account, relationship, unit, household, valid dates, reviewer, verification reference.
- **Workflow:** Invite → verify contact → review claim → approve → suspend or end.
- **Domain event:** `membership.changed`.
- **M02-AC1:** Expiring a lease removes household access without removing the owner or deleting the former tenant’s receipts.
- **M02-AC2:** Two joint owners can coexist. Conflicting occupancy goes to review. Expired invitation cannot create a grant.

## M03 — Directory and privacy

**Essential · Stage 1 · B05 · Member**

- **M03-REQ:** Members choose visible contact fields; allow mediated contact, blocks, corrections and language preferences. Keep visitor and employee information separate.
- **Resource:** `directory`. **Inputs and attributes:** Display name, household, opt-in fields, language, mediated contact choice.
- **Workflow:** Private → opt in per field → preview as neighbour → revoke.
- **Domain event:** `directory.changed`.
- **M03-AC1:** A hidden phone number is absent from search, notifications and exports.
- **M03-AC2:** A revoked number disappears from search and subsequent notifications. Directory participation is not needed to pay dues.

## M04 — Notices

**Essential · Stage 1 · B05 · Secretary**

- **M04-REQ:** Secretary drafts, schedules, translates and targets announcements by building or relationship. Track sent, delivered and acknowledged separately.
- **Resource:** `notices`. **Inputs and attributes:** Subject, body, translated versions, audience rule, publish time, expiry, acknowledgement flag.
- **Workflow:** Draft → preview recipient count → publish → acknowledge → archive.
- **Domain event:** `notice.published`.
- **M04-AC1:** A tenant-only circular excludes nonresident owners; failed delivery remains visible.
- **M04-AC2:** Intersect audience snapshot with current access. Exclude members who moved out after scheduling. A correction links the original.

## M05 — Helpdesk

**Essential · Stage 1 · B05 · Resident**

- **M05-REQ:** Resident submits private or common-area requests with evidence. Triage, assign, pause with reason, escalate by service hours, reopen and rate.
- **Resource:** `tickets`. **Inputs and attributes:** Unit or common location, category, plain-text summary, severity, visibility, assignee, service deadline.
- **Workflow:** Submit → triage → assign → resolve → verify or reopen.
- **Domain event:** `ticket.assigned`.
- **M05-AC1:** A missed due time notifies the supervisor once; reopening preserves the timeline.
- **M05-AC2:** Only requester and assigned staff see private threads. At 16:30 with two service hours left on a 09–17 calendar, deadline is 10:30 next service day.

## M06 — Library and forms

**Essential · Stage 1B · B06 · Secretary**

- **M06-REQ:** Publish bylaws, circulars and minutes by audience; version forms, route applications and issue downloadable letters.
- **Resource:** `documents`. **Inputs and attributes:** Category, title, content or private file reference, version, audience, expiry, approvers.
- **Workflow:** Upload or compose → review → publish → supersede → archive.
- **Domain event:** `document.published`.
- **M06-AC1:** A superseded form stays linked to earlier submissions. Private evidence never appears in the shared library.
- **M06-AC2:** Disable uploads until scanning and storage policy pass. Existing applications preserve the form version and answers. Reject mismatched content type.

## M07 — Emergency contacts

**Essential · Stage 1 · B05 · Manager**

- **M07-REQ:** Publish verified on-duty contacts, public emergency numbers, accessible instructions and urgent notices. Cache the last approved list with timestamp.
- **Resource:** `emergency-contacts`. **Inputs and attributes:** Service, public number, duty alias, last verification, language, alternate.
- **Workflow:** Draft → second check → publish → flag stale → replace.
- **Domain event:** `contact.verified`.
- **M07-AC1:** No connection still shows contacts and freshness. The app never promises a response.
- **M07-AC2:** Display verification date. Offline copy includes only public numbers. Never show a success banner for an undelivered message.

## M08 — Controls and reports

**Essential · Stage 1 · B04–B05 · Admin**

- **M08-REQ:** Manage permission templates, review access, export scoped records, audit changes and process privacy requests. Show dues or gate widgets only where applicable.
- **Resource:** `access-reviews`. **Inputs and attributes:** Grantee, role, scope, reason, expiry, approver, export fields.
- **Workflow:** Request → review impact → approve or reject → attest → revoke.
- **Domain event:** `grant.revoked`.
- **M08-AC1:** A read-only committee member cannot invite people or access raw exports by default.
- **M08-AC2:** Prevent removal of last active administrator. Export excludes sensitive fields unless separately approved. Revoked grants stop queued exports.

## M09 — Guests and deliveries

**Operations / Gate · Stage 2 · B07 · Guard**

- **M09-REQ:** Resident invites a guest or responds to a walk-in, cab or delivery request. Guard sees destination and decision, logs entry/exit or refusal.
- **Resource:** `visits`. **Inputs and attributes:** Destination, category, minimal guest alias, arrival window, sponsoring household, decision expiry.
- **Workflow:** Requested → approved or declined or expired → arrived → departed.
- **Domain event:** `visit.decided`.
- **M09-AC1:** A timed-out request stays unresolved; it is never displayed as approved.
- **M09-AC2:** A decision on the wrong household fails. Late decisions cannot reopen expired requests. Guard sees no private phone number.

## M10 — Parcel custody

**Operations / Gate · Stage 2 · B07 · Guard**

- **M10-REQ:** Record parcel reference, flat, shelf, handoff and collection acknowledgement. Support returns and disputes.
- **Resource:** `parcels`. **Inputs and attributes:** Destination, carrier, masked reference, shelf, custody holder, acknowledgement.
- **Workflow:** Received → notified → collected or returned → dispute if needed.
- **Domain event:** `parcel.collected`.
- **M10-AC1:** Two shifts see one custody history and one final pickup.
- **M10-AC2:** A second collection reports conflict. Staff changes preserve chain of custody. No public parcel labels.

## M11 — Domestic help

**Operations / Gate · Stage 2 · B07 · Resident**

- **M11-REQ:** Households sponsor helpers or drivers for defined dates; allow worker correction requests, attendance and optional arrival alerts.
- **Resource:** `sponsorships`. **Inputs and attributes:** Worker alias, consenting household, assignment type, schedule, start and end, correction note.
- **Workflow:** Propose → accept → activate → pause or end.
- **Domain event:** `sponsorship.ended`.
- **M11-AC1:** Ending one household’s sponsorship leaves other valid assignments unchanged.
- **M11-AC2:** One worker associated to three units can end one relationship without exposing the other households. Corrections retain previous values.

## M12 — Parking and vehicles

**Operations / Gate · Stage 2 · B07 · Manager**

- **M12-REQ:** Maintain slot ownership, rentals, vehicle changes, visitor capacity, exceptions and disputes.
- **Resource:** `parking`. **Inputs and attributes:** Slot code, designation, vehicle reference, assigned unit, start, end, visitor capacity.
- **Workflow:** Request → allocate or queue → transfer → release.
- **Domain event:** `parking.allocated`.
- **M12-AC1:** Two active exclusive assignments cannot overlap on a slot.
- **M12-AC2:** Adjacent intervals are valid. Overlapping exclusive allocations fail. Release never changes historical entry logs.

## M13 — Duty and incident desk

**Operations / Gate · Stage 2 · B07 · Shift supervisor**

- **M13-REQ:** Guard shift log, handover, patrol tasks, incident escalation and SOS acknowledgement. Show delivery failures and telephone fallback.
- **Resource:** `incidents`. **Inputs and attributes:** Desk, shift, incident type, restricted notes, duty recipient, timestamps.
- **Workflow:** Open → notify → acknowledge → hand over → close with reason.
- **Domain event:** `incident.acknowledged`.
- **M13-AC1:** A submitted alert is distinct from one acknowledged by a named responder.
- **M13-AC2:** Require named acceptance on shift transfer. Late or unavailable delivery must surface a manual contact option. Not a dispatch guarantee.

## M14 — Workforce

**Operations · Stage 2 · B07 · Supervisor**

- **M14-REQ:** Supervisor manages contracted staff, shifts, leave, replacements, attendance disputes and approved timesheet exports.
- **Resource:** `shifts`. **Inputs and attributes:** Worker, contractor, zone, shift range, leave, replacement, attendance, correction.
- **Workflow:** Plan → publish → check in → check out → approve or dispute.
- **Domain event:** `shift.approved`.
- **M14-AC1:** Approved corrections retain original entries and reasons.
- **M14-AC2:** Reject overlapping active shifts. Supervisor cannot approve own attendance change. Night shift totals span midnight correctly.

## M15 — Housekeeping

**Operations · Stage 2 · B07 · Housekeeping lead**

- **M15-REQ:** Schedule zone checklists, consumables, inspections, missed rounds and rework. Provide local-language task cards.
- **Resource:** `inspections`. **Inputs and attributes:** Zone, checklist version, frequency, worker, supplies, result, reviewer.
- **Workflow:** Schedule → perform → inspect → rework or sign off.
- **Domain event:** `inspection.failed`.
- **M15-AC1:** Failed inspection generates a linked task; the supervisor signs off separately.
- **M15-AC2:** Missed rounds escalate once. Failed item requires reason and linked rework; previous inspection remains visible.

## M16 — Work orders

**Operations · Stage 2 · B07 · Technician**

- **M16-REQ:** Convert complaints into technician jobs with priority, visit windows, labour, parts, contractor assignment and completion evidence.
- **Resource:** `work-orders`. **Inputs and attributes:** Ticket, location, trade, visit window, assignee, labour minutes, parts, internal note.
- **Workflow:** Assign → accept → visit → pause or complete → verify.
- **Domain event:** `work_order.completed`.
- **M16-AC1:** Resident sees progress, not internal staff notes or another home’s details.
- **M16-AC2:** Show the requesting household only public update fields. Reject assignment outside the contractor term. Parts become available with M19.

## M17 — Amenities

**Operations · Stage 2 · B07 · Member**

- **M17-REQ:** Configure capacity, slots, quotas, waitlists, blackout periods, guests and cancellation. Paid bookings require M21–22.
- **Resource:** `bookings`. **Inputs and attributes:** Facility, start, end, guest count, capacity, hold deadline, policy version, fee.
- **Workflow:** Hold → confirm or expire → check in → finish or cancel.
- **Domain event:** `booking.confirmed`.
- **M17-AC1:** Concurrent requests never exceed capacity. Expired holds return inventory.
- **M17-AC2:** Two people requesting last seat yield one confirmation. Waitlist promotion respects original order. Paid options disabled without eligible finance modules.

## M18 — Assets and AMCs

**Operations · Stage 4 · B09 · Manager**

- **M18-REQ:** Register lifts, pumps and other assets, warranty, annual maintenance contracts, service calendars and downtime.
- **Resource:** `assets`. **Inputs and attributes:** Tag, location, warranty, service vendor, contract dates, recurrence, out-of-service dates.
- **Workflow:** Register → service due → create work order → complete → retire.
- **Domain event:** `asset.service_due`.
- **M18-AC1:** One recurring service date produces one job, even after retries.
- **M18-AC2:** Changing a renewal date reschedules only future jobs. Unique occurrence prevents duplicate work on replay.

## M19 — Inventory

**Operations · Stage 4 · B09 · Storekeeper**

- **M19-REQ:** Track stock by store, receipts, issue to jobs, returns, minimum levels and approved adjustments.
- **Resource:** `stock-movements`. **Inputs and attributes:** Store, item, unit, movement type, quantity, job, reason, reviewer.
- **Workflow:** Receive → reserve → issue → return or adjust → reconcile.
- **Domain event:** `stock.issued`.
- **M19-AC1:** A repeated parts issue does not deduct stock twice.
- **M19-AC2:** Two simultaneous issues cannot reduce available stock below zero. Adjustment requires an independent reviewer.

## M20 — Moves and permits

**Operations · Stage 2 · B07 · Manager**

- **M20-REQ:** Coordinate move-in/out, lift reservations, fit-out permissions, contractor dates, inspection and clearance.
- **Resource:** `moves`. **Inputs and attributes:** Unit, move type, occupancy reference, date window, lift, vendor, clearance list.
- **Workflow:** Request → approve → reserve → inspect → clear or defer.
- **Domain event:** `move.cleared`.
- **M20-AC1:** Physical move completion does not transfer title or automatically waive dues.
- **M20-AC2:** A cancelled move frees the lift. A clearance cannot end a lease without a separate membership decision.

## M21 — Billing

**Complete / Finance · Stage 3 · B08 · Accountant**

- **M21-REQ:** Effective-dated flat, area, unit type, tower, consumption, corpus, arrears, discount, interest and proration rules. Preview variances, approve, issue and credit.
- **Resource:** `billing-runs`. **Inputs and attributes:** Period, charge heads, unit selector, effective rule version, base, tax profile, prorating, rounding.
- **Workflow:** Calculate → compare → freeze → independent approval → issue or void draft.
- **Domain event:** `invoice.issued`.
- **M21-AC1:** A rerun never duplicates a period. A rule edit cannot rewrite issued invoices.
- **M21-AC2:** Approved input hash must match issue. Missing area blocks an area run. Retry one period without generating another invoice.

## M22 — Collections

**Complete / Finance · Stage 3 · B08 · Cashier**

- **M22-REQ:** Support provider-hosted UPI, cards and net banking subject to provider approval; cash, cheque, bank transfer, part payments, advances and refunds.
- **Resource:** `payments`. **Inputs and attributes:** Merchant or manual channel, payer, received amount, reference, proof, effective date, allocations.
- **Workflow:** Record → verify independently → allocate → receipt → reverse or refund.
- **Domain event:** `payment.allocated`.
- **M22-AC1:** Duplicate confirmation produces one receipt. Bounced cheque reverses allocation with evidence.
- **M22-AC2:** Manual bank reference alone never confirms. Reject over-allocation. Conflicting repeated event goes to exception queue. Online processing deferred.

## M23 — Books

**Complete / Finance · Stage 3 · B08 · CA**

- **M23-REQ:** Chart of accounts, funds, vouchers, journals, opening balances, accruals, fiscal close and controlled reversals.
- **Resource:** `journals`. **Inputs and attributes:** Fund, period, voucher type, source, debit and credit lines, approval, reversal link.
- **Workflow:** Draft → check balance → approve → post → reverse through new entry.
- **Domain event:** `journal.posted`.
- **M23-AC1:** Unbalanced entries and postings to locked periods fail.
- **M23-AC2:** Zero or negative lines fail. One side per line. Closed-period corrections use an authorised open period. Every source posts once.

## M24 — Treasury

**Complete / Finance · Stage 3 · B08 · Treasurer**

- **M24-REQ:** Import bank statements, suggest matches, review exceptions, track settlement fees, cash books and fixed deposit maturities.
- **Resource:** `bank-lines`. **Inputs and attributes:** Account, file fingerprint, row identity, value date, narration, amount, settlement link.
- **Workflow:** Import → suggest matches → review → reconcile or hold.
- **Domain event:** `bank_line.matched`.
- **M24-AC1:** Unmatched money stays in review rather than clearing the wrong flat.
- **M24-AC2:** Two identical amounts remain distinct statement lines. An ambiguous match is never automatic. Fee difference requires a separate posting.

## M25 — Procurement

**Complete / Finance · Stage 4 · B09 · Procurement officer**

- **M25-REQ:** Supplier onboarding, quotations, bid comparison, purchase orders, goods receipt, bills, approval limits and payment evidence.
- **Resource:** `purchase-orders`. **Inputs and attributes:** Supplier, quotes, conflict declaration, quantity, unit price, tax, delivery, budget, approvers.
- **Workflow:** Requisition → compare → approve → order → receive → match invoice → record payment.
- **Domain event:** `order.approved`.
- **M25-AC1:** A requester cannot approve their own spend. Mismatches need recorded resolution.
- **M25-AC2:** Partial receipts keep residual quantity open. A price mismatch blocks approval. Beneficiary changes require separate review.

## M26 — Budgets and reserves

**Complete / Finance · Stage 4 · B09 · Treasurer**

- **M26-REQ:** Plan annual budgets by fund, compare commitments to actuals and model sinking-fund projects.
- **Resource:** `budgets`. **Inputs and attributes:** Year, fund, account, cost centre, cap, commitments, scenario, revision.
- **Workflow:** Propose → review → adopt → compare actuals → revise.
- **Domain event:** `budget.adopted`.
- **M26-AC1:** Budget revisions preserve baseline and approval record.
- **M26-AC2:** Replacing a purchase commitment with its posted expense does not double-count that amount. Preserve original baseline.

## M27 — Tax and exports

**Complete / Finance · Stage 4 · B09 · CA**

- **M27-REQ:** CA-configured GST and TDS applicability, invoice fields, withholding schedules, exception review and mapped Tally exports.
- **Resource:** `tax-reports`. **Inputs and attributes:** Period, effective tax profile, applicable heads, withholding details, export mapping, exceptions.
- **Workflow:** Configure → validate → preview → approve → export.
- **Domain event:** `tax_export.ready`.
- **M27-AC1:** Export totals reconcile by period. No automatic statutory filing or universal rate assumptions.
- **M27-AC2:** Unmapped ledger stops export. Compare total exported debits and credits to the approved trial balance. No built-in legal thresholds.

## M28 — Audit room

**Complete / Finance · Stage 3 · B08 · Auditor**

- **M28-REQ:** Trial balance, income and expenditure, balance sheet, receipts and payments, ageing, evidence links, queries and signed-off snapshots.
- **Resource:** `audit-rooms`. **Inputs and attributes:** Year, evidence list, snapshot ID, allowed reports, query, assignee, expiry.
- **Workflow:** Prepare → grant → raise query → respond → freeze → expire.
- **Domain event:** `audit_room.frozen`.
- **M28-AC1:** Auditor sees the assigned year only. Snapshot stays reproducible after later changes.
- **M28-AC2:** Read-only evidence, separate question permission. Year boundary and expiry enforced on every download. Corrections produce a new snapshot.

## M29 — Metering

**Complete / Finance · Stage 4 · B09 · Meter reader**

- **M29-REQ:** Record water, power and generator readings, replacements, estimates, slab tariffs and dispute adjustments.
- **Resource:** `readings`. **Inputs and attributes:** Meter, unit, service, reading date, prior and current reading, multiplier, tariff, estimate reason.
- **Workflow:** Capture → validate → approve → calculate → send to billing → correct.
- **Domain event:** `reading.approved`.
- **M29-AC1:** Lower reading requires documented reset or correction before billing.
- **M29-AC2:** A reading of 150 after 100 at multiplier 2 equals 100 units. Missing reading cannot become zero. Replacement starts a new series.

## M30 — Meetings

**Complete · Stage 4 · B09 · Secretary**

- **M30-REQ:** Committee terms, agenda, attendance, quorum, resolutions, minutes, actions and handover.
- **Resource:** `meetings`. **Inputs and attributes:** Body, agenda, eligible roll, attendance, quorum rule, resolutions, action owners, minutes.
- **Workflow:** Schedule → circulate → record attendance → decide → approve minutes → amend.
- **Domain event:** `minutes.approved`.
- **M30-AC1:** Approved minutes change only through a recorded amendment.
- **M30-AC2:** Without configured quorum mark outcomes as draft. Amendments reference prior approved minutes. Ended terms revoke authority.

## M31 — Community rules

**Complete · Stage 4 · B09 · Committee reviewer**

- **M31-REQ:** Track policy version, alleged violation, private notice, response, appeal, decision and authorised charge.
- **Resource:** `rule-cases`. **Inputs and attributes:** Rule version, incident, private evidence, respondent, hearing deadline, appeal and decision.
- **Workflow:** Notify → respond → review → appeal → finalise → optionally request charge.
- **Domain event:** `case.decided`.
- **M31-AC1:** Disputed fines do not post automatically. No public defaulter list.
- **M31-AC2:** Prevent automatic charges during appeal. Reviewer with declared conflict must recuse. Never publish allegations to neighbours.

## M32 — Participation

**Complete · Stage 4 · B09 · Moderator**

- **M32-REQ:** Advisory polls, clubs, events, RSVP, moderated discussions, albums, reporting and blocking.
- **Resource:** `community-posts`. **Inputs and attributes:** Group, author alias, post type, content, poll options or event date, audience, reports.
- **Workflow:** Draft → publish → RSVP or respond → moderate → archive.
- **Domain event:** `post.moderated`.
- **M32-AC1:** Polls are labelled non-binding. Private reports are visible only to moderators.
- **M32-AC2:** One response per eligible participant in advisory poll. Blocked user cannot initiate contact. Album uploads require file controls.

## M33 — Portfolio console

**Portfolio · Stage 5 · B10 · Portfolio manager**

- **M33-REQ:** Explicit site grants, cross-site service and finance summaries, currency and period filters, site drill-down.
- **Resource:** `portfolio-reports`. **Inputs and attributes:** Managed sites, report date, currency, indicator, grant validity, export scope.
- **Workflow:** Select authorised sites → aggregate → drill down → schedule.
- **Domain event:** `portfolio.generated`.
- **M33-AC1:** Revoked site disappears from totals, drill-down and scheduled reports.
- **M33-AC2:** Totals exclude expired mandates. Do not merge unlike currencies or fiscal periods. Site data cannot leak via cached counts.

## M34 — Builder handover

**Portfolio · Stage 5 · B10 · Builder**

- **M34-REQ:** Snag lists, unit acceptance, warranties, inventories, document manifest, opening balances and association sign-off.
- **Resource:** `handovers`. **Inputs and attributes:** Site, defects, warranty, evidence manifest, opening balances, signatories, exceptions.
- **Workflow:** Prepare → inspect → rectify → accept → transfer control.
- **Domain event:** `handover.accepted`.
- **M34-AC1:** Handover ends builder privileges without losing evidence.
- **M34-AC2:** Missing signatures block completion. Handover revokes builder scope and preserves access to contracted handover records only.

## M35 — Enterprise controls

**Portfolio · Stage 5 · B10 · Enterprise admin**

- **M35-REQ:** Single sign-on, directory provisioning, delegated administration, branded portals, service commitments and site templates.
- **Resource:** `identity-policies`. **Inputs and attributes:** Organisation, verified domain, provider reference, group mapping, allowed sites, policy version.
- **Workflow:** Draft → validate → pilot → activate → review.
- **Domain event:** `enterprise_policy.changed`.
- **M35-AC1:** A disabled employee loses assigned access; site-specific restrictions survive template updates.
- **M35-AC2:** Unmapped users receive no society role. Deprovisioning ends linked grants. Provider licensing must be approved before enablement.

## M36 — Integration hub

**Portfolio · Stage 5 · B10 · Integration admin**

- **M36-REQ:** Scoped API clients, event subscriptions, delivery history, replay, sandbox and versioned connectors.
- **Resource:** `subscriptions-api`. **Inputs and attributes:** Client, approved destination, event types, site scopes, delivery state, API version.
- **Workflow:** Register → verify → approve → deliver → retry or disable.
- **Domain event:** `integration.disabled`.
- **M36-AC1:** Replay does not duplicate a business operation.
- **M36-AC2:** A client cannot subscribe outside assigned sites. Duplicate delivery retains event ID. Disabled integration receives no queued payloads.

## M37 — Neighbour exchange

**Add-on · Stage 5 · B10 · Member**

- **M37-REQ:** E: buy, sell, rent, donate, lost and found, opt-in contact, expiry, moderation and abuse reports.
- **Resource:** `listings`. **Inputs and attributes:** Category, title, price, condition, optional photo, contact preference, expiry.
- **Workflow:** Post → moderate → enquire → close or expire.
- **Domain event:** `listing.closed`.
- **M37-AC1:** Expired listings disappear. No platform custody of purchase funds.
- **M37-AC2:** A closed listing prevents contact. Hide phone and exact unit. Rentals require appropriately authorised poster.

## M38 — Service partners

**Add-on · Stage 5 · B10 · Partner coordinator**

- **M38-REQ:** E: opt-in home repair, cleaning, movers and rental assistance, quotes, appointments, reviews and complaints.
- **Resource:** `service-requests`. **Inputs and attributes:** Category, selected supplier, quote, disclosed fee, appointment, consent, dispute.
- **Workflow:** Request → quote → select → consent → perform → review.
- **Domain event:** `service.selected`.
- **M38-AC1:** Provider gets contact details only for the chosen request. Disclose referral fees.
- **M38-AC2:** Unselected suppliers cannot see personal details. Withdrawn consent stops new sharing. Reject review for uncompleted service.

## M39 — Device bridge

**Add-on · Stage 5 · B10 · Site manager**

- **M39-REQ:** Gate: supported parking, intercom and attendance vendor adapters, health status and compatibility register.
- **Resource:** `device-status`. **Inputs and attributes:** Site, vendor, inventory reference, supported capability, last signal, health.
- **Workflow:** Register → validate compatibility → monitor → retire.
- **Domain event:** `device.status_changed`.
- **M39-AC1:** A provider outage is visible and leaves the staffed procedure available. Biometrics excluded by default.
- **M39-AC2:** Stale health is labelled unknown. Do not promise device compatibility without vendor validation. No biometric collection in initial scope.

## M40 — Resource monitoring

**Add-on · Stage 5 · B10 · Facilities lead**

- **M40-REQ:** M29: meter feeds, consumption trends, abnormal usage, water deliveries, solar production and waste logs.
- **Resource:** `resource-periods`. **Inputs and attributes:** Resource type, source, site, interval, unit, completeness, baseline, reviewer.
- **Workflow:** Import → quality check → aggregate → flag → investigate.
- **Domain event:** `resource.flagged`.
- **M40-AC1:** Missing data is visibly different from zero use.
- **M40-AC2:** Never average missing periods as zero. Label estimates and distinguish source corrections from actual usage changes.

## M41 — EV charging

**Add-on · Stage 5 · B10 · EV manager**

- **M41-REQ:** M12, M21–22: charger booking, session readings, tariffs, billing and dispute evidence.
- **Resource:** `charging-sessions`. **Inputs and attributes:** Station, vehicle alias, reservation, start and end kWh, tariff version, session reference.
- **Workflow:** Reserve → ingest session → review → invoice → dispute.
- **Domain event:** `charging.billable`.
- **M41-AC1:** Repeated session import produces one charge.
- **M41-AC2:** Reject negative consumption and deduplicate by provider and station session. Preserve tariff snapshot on dispute.

## M42 — Formal elections

**Add-on · Stage 5 · B10 · Election officer**

- **M42-REQ:** M30: independently reviewed eligibility roll, secret ballot provider, challenge window and certified results where permitted.
- **Resource:** `elections`. **Inputs and attributes:** Mandate, reviewed eligibility snapshot, provider election reference, dates, aggregate certificate.
- **Workflow:** Approve process → freeze roll → external ballot → contest window → certify.
- **Domain event:** `election.certified`.
- **M42-AC1:** Block launch until legal and independent process review. Never expose voter-to-choice links.
- **M42-AC2:** No voter-choice pairs in application records or logs. No activation without legal and independent process approval.

## M43 — Payroll connector

**Add-on · Stage 5 · B10 · Payroll reviewer**

- **M43-REQ:** M14: approved attendance, overtime, contractor invoices and payroll export to a chosen provider.
- **Resource:** `timesheet-exports`. **Inputs and attributes:** Employer, pay period, approved shifts, overtime rules, revision and export reference.
- **Workflow:** Validate → approve → export → correct in new revision.
- **Domain event:** `timesheet.exported`.
- **M43-AC1:** Rejected shifts cannot enter the approved export. No statutory payroll engine assumed.
- **M43-AC2:** Disputed and duplicate shifts block final export. A corrected revision identifies superseded payroll file.

## M44 — Assisted operations

**Add-on · Stage 5 · B10 · Assigned reviewer**

- **M44-REQ:** E plus relevant module: optional translation, ticket routing, document search and finance exception suggestions.
- **Resource:** `suggestions`. **Inputs and attributes:** Task type, permitted references, output, citations, confidence status, reviewer.
- **Workflow:** Request → suggest → review → edit or reject → explicit action.
- **Domain event:** `suggestion.reviewed`.
- **M44-AC1:** Show sources, require human confirmation and respect source permissions. Never decide entry, money or eligibility.
- **M44-AC2:** No model calls in zero-cost mode. Reject inaccessible sources. Model output never posts entries, grants access or sends notices automatically.

## S01 — Sales and onboarding

**Platform · Stage 1 · B05 · Sales coordinator**

- **S01-REQ:** Lead source and consent, contact owner, demo appointment, qualification, quote versions, agreement, organisation verification and named authorised administrator.
- **Resource:** `leads`. **Inputs and attributes:** Contact email, consent version, site count, units, city, modules, source, assigned seller.
- **Workflow:** Capture → qualify → schedule → quote → convert or close.
- **Domain event:** `lead.created`.
- **S01-AC1:** Verify the complete workflow above, including its permission boundary and persisted outcome.
- **S01-AC2:** Deduplicate retries without disclosing prior interest. Marketing consent defaults off. Do not imply a meeting is booked until confirmed.

## S02 — Subscription lifecycle

**Platform · Stage 1B · B06 · Subscriber**

- **S02-REQ:** Draft, trial, active, past due, grace, restricted and terminated states. Support monthly or annual renewal, tax invoices, credits, cancellations, dunning, manual contracts and verified provider events.
- **Resource:** `subscriptions`. **Inputs and attributes:** Payer, plan version, dates, unit snapshot, contract reference, grace end, status.
- **Workflow:** Draft → manual trial → active → grace → restricted → ended.
- **Domain event:** `subscription.changed`.
- **S02-AC1:** Verify the complete workflow above, including its permission boundary and persisted outcome.
- **S02-AC2:** Do not activate from client status. Trial expiry blocks new optional work but allows authorised export. No automatic charge in pilot.

## S03 — Catalogue and usage

**Platform · Stage 1 · B04–B05 · Platform product admin**

- **S03-REQ:** Plan versions, pack dependencies, contracted prices, renewal dates, usage records, feature preview, approved exceptions and change history. Grandfather existing contracts.
- **Resource:** `catalogue`. **Inputs and attributes:** Code, version, market, release status, dependencies, limits, overrides and expiry.
- **Workflow:** Draft → validate dependency graph → publish → preview impact → accept.
- **Domain event:** `catalogue.published`.
- **S03-AC1:** Verify the complete workflow above, including its permission boundary and persisted outcome.
- **S03-AC2:** Reject cycles, double-charging and ungated planned features. Preserve previous contract rights until their effective transition.

## S04 — Customer success

**Platform · Stage 1B · B06 · Success lead**

- **S04-REQ:** Launch checklist, adoption funnel, account contacts, service cases, escalation, knowledge base, status page and post-incident review. Avoid raw resident content in product analytics.
- **Resource:** `support-cases`. **Inputs and attributes:** Organisation, redacted description, impact, owner, severity, escalation and follow-up.
- **Workflow:** Log → classify → acknowledge → resolve → review.
- **Domain event:** `support.escalated`.
- **S04-AC1:** Verify the complete workflow above, including its permission boundary and persisted outcome.
- **S04-AC2:** Opening support case does not grant access to society records. Breached target escalates only to assigned team.

## S05 — Platform administration

**Platform · Stage 1 · B05 · Privacy lead**

- **S05-REQ:** Separate billing, support, infrastructure and compliance roles. Approve time-bound support access, export logs, handle privacy requests, manage vendors and review access periodically.
- **Resource:** `privacy-requests`. **Inputs and attributes:** Subject reference, purpose, request type, receipt time, identity review, due date, decision.
- **Workflow:** Receive → verify → locate → fulfil or explain hold → close.
- **Domain event:** `privacy_request.closed`.
- **S05-AC1:** Verify the complete workflow above, including its permission boundary and persisted outcome.
- **S05-AC2:** A legal hold blocks affected erasure only. Exports exclude third-party data. Support access requires independently approved expiry.

## S06 — Localisation and delivery

**Platform · Stage 1 · B05 · Notification operator**

- **S06-REQ:** Language packs, per-channel preferences, approved templates, retries, bounce handling, quiet hours and searchable delivery status. Start with English, Hindi and one pilot-state language.
- **Resource:** `deliveries`. **Inputs and attributes:** Recipient reference, channel, template version, language, deduplication key, scheduled time, provider outcome.
- **Workflow:** Queue → recheck eligibility → dispatch or defer → record outcome.
- **Domain event:** `delivery.updated`.
- **S06-AC1:** Verify the complete workflow above, including its permission boundary and persisted outcome.
- **S06-AC2:** Quota exhaustion leaves in-app item available. A bounced address suppresses retries. Provider acceptance is not proof of reading.

<a id="section-28"></a>

# 28. Operating calendar and accountability

**Principle.** A feature list tells the buyer what software exists. The society needs a list of obligations, named people, deadlines, evidence and escalation. The operating register in section 34 is a starter library. Enable applicable templates during onboarding, allow custom templates and record why an item is not applicable. A society without a swimming pool must never receive pool reminders. Jurisdiction-specific deadlines require dated sign-off, not assumptions.

**Task engine M45.** Every occurrence has one responsible person or staffed queue, one accountable person, optional independent verifier, backup, location, linked record, due date, business hours, evidence specification, severity, predecessor, policy version and escalation. A role is a template default, not a substitute for a named assignment. An unfilled role routes to a nominated alternate. Never route automatically to an outgoing officer.

- Support shift, daily, selected weekdays, nth business day, month-end, quarter, half-year, fiscal year, rolling interval, contract anniversary, local season, one-off and event-driven triggers. Set local holiday calendar and explicit previous/next working-day or skip policy. For the 31st choose last valid day or skip at setup. Statutory deadlines never shift without an approved rule.
- Generate a rolling 30-day horizon, extended for renewals. Unique template, scope and occurrence key. Editing a series affects future unstarted instances only. Keep exceptions, completions and cancelled dates. A missed scheduler run backfills once and flags overdue instances; do not silently mark them done. Repeated event with same source ID never duplicates work.
- States: scheduled → ready → assigned → in progress → submitted → verified → closed. Branches: blocked with reason and review date, rejected to rework, waived by authorised reviewer with evidence, cancelled with reason, reopened as linked version. Overdue is calculated independently. Completed late remains late in reports. Count waivers separately from completions.
- Default internal reminders: one day before due for routine work, at due to assignee, next working day to backup and manager. Urgent/contractual items use separately approved schedules. Budget exhaustion, absent staff or missing evidence never counts as completion. No automated emergency response promise.
- Views: My shift, Today, This week, Month close, Year planner, Expiring contracts, Approvals, Exceptions and Handover. Group by location, vendor, role and module. Show overdue days, current blocker, next action and evidence. Export scoped calendar CSV. Basic tasks in Essential; dependent automation inherits module entitlement. Manual generation and refresh must work without an external scheduler.

<a id="section-29"></a>

# 29. Budget to per-flat maintenance

## 29.1 Annual plan and editable charge catalogue

Build a planning workbook inside M48. Columns: last year budget, actual to date, forecast remainder, full-year estimate, proposed amount, increase rationale, vendor or payroll basis, start/end dates, fixed/variable, fund, site, cost centre, recoverable portion, offset income, allocation basis, source evidence and approver. Model low/base/high cases without changing accounting. Support phased occupancy, vacant or unsold units, owner-occupied, tenants, villas, shops, parking and towers with distinct service pools. Snapshot eligible units, shares and areas on effective dates.

Every head has a stable code, name, category, GL mapping, debit/credit treatment, recurrence, eligible pool, payer policy, allocation basis, inclusions, exemptions, effective dates, tax and withholding configuration, late-fee eligibility, cap, proration, rounding and evidence. New custom heads require mapping and review. **Possible does not mean permitted**: state law, society form, registered rules and valid resolutions govern what may be charged. Do not silently shift waived or legally unrecoverable amounts onto other homes.

| Head family                    | Starter subheads; each independently configurable                                                                                                                                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Staff and administration       | Manager, guards, housekeeping, gardening, supervisor, payroll contributions, relief staff, office rent, stationery, communication, software, bank charges, audit, accounting, legal and professional fees                                |
| Common utilities               | Common electricity, demand charges, backup power and diesel, water supplier, tanker, sewage, pumping, internet, solid waste, recycling, municipal costs where recoverable                                                                |
| Regular upkeep                 | Cleaning supplies, pest control, landscaping, lift service, pumps, plumbing, electrical, gates, common lighting, painting, water treatment, CCTV maintenance, pool and gym service, insurance and AMC charges                            |
| Funds and capital              | Routine repair provision, major repair fund, sinking/replacement fund, approved corpus contribution, special assessment, project instalments, contingency, authorised deficit recovery                                                   |
| Individual variable            | Metered water, electricity, backup use, HVAC, EV charging, private service recharge, additional keys/cards, booked amenities, guest accommodation, locker or additional parking                                                          |
| Policy-dependent               | Non-occupancy, transfer or admission fees, moving, renovation, permitted commercial usage, late interest, damage recovery, formally approved penalties and certification fees. Never automatically assume a charge is legal.             |
| Offsets and other income       | Approved use of interest, rent, licence income, advertising, rooftop space, trainer hire, scrap proceeds, eligible grants or prior surplus. Only unrestricted, approved amounts offset shared costs.                                     |
| Separate from operating income | Advances, refundable deposits, earnest money, retained amounts, restricted event collections, donations, unallocated receipts, withholding, refunds and disputed sums. Record their actual accounting nature; never treat all as income. |

## 29.2 Calculation order

1. Forecast each cost separately: contracted price × applicable months plus approved escalations or measured quantity × rate. Label one-offs. Separate expense recognition from cash timing. Exclude double counting, for example a repair paid from a funded reserve and the contribution funding it. Include tax costs only where applicable and not already in the source price.
2. Create funding pools by head and eligible scope. Net annual recovery is approved recoverable expense plus approved reserve contributions and deficit recovery, less eligible income offsets, sanctioned reserve draws and authorised surplus. A negative pool requires an explicit carry-forward or credit decision. Show funding shortfalls, not a forced zero balance.
3. Split into components first if a head is hybrid, for example 40% equal and 60% area. For each component divide its recoverable amount in proportion to eligible weights. Weights may be one per home, authorised area, ownership share, unit type factor, occupied days, person count where permitted, slot count, use, actual meter quantity or explicit approved amount. Zero denominator, missing area, unapproved exemption or incomplete weight set blocks approval. Do not substitute one basis for another.
4. For actual usage bill separate rate schedules, slab type, units, minimums and taxes. Do not also include the same consumption in the fixed pool. For ownership/occupancy changes split the existing unit obligation by the approved liability policy; never duplicate the whole unit charge. Document whether fixed costs continue during vacancy. Forecast uncertain occupancy separately.
5. Distribute annual paise into instalments using approved dates and frequency: monthly, quarterly, half-yearly, yearly or custom. Use exact decimals and largest remainders, with stable unit IDs and period order for ties. Example: ₹100 shared equally among three units gives ₹33.34, ₹33.33, ₹33.33. Allocate residual paise within the same pool. Statutory rounding uses the approved separate rule. Sum of unit schedules must equal approved recovery for fixed pools.
6. Publish a variance and affordability preview: unit, head, current versus proposed, change, reason, escalations, due dates, carry-forward and worksheet. Simulate first; freeze inputs, resolution, eligibility, policy and formula versions. Separate preparer from approver. Issued invoices never change on recalculation. Mid-year change creates a prospective schedule or explicitly approved credit/debit note.
7. Show gross invoice, previous outstanding, authorised charges, credit notes, unapplied advance applied this period, payments since cutoff and total payable separately. Do not post arrears twice. Grace periods, late charge basis, exemptions, disputed balances, compounding and allocation order are approved settings, not hardcoded defaults. No interest on interest by default.

## 29.3 Fully reconciled worked case — illustrative, not a legal tariff

A 100-home society forecasts ₹30,00,000 annual operating cost: ₹12,00,000 staffing, ₹6,00,000 utilities, ₹3,60,000 AMC, ₹3,00,000 repairs, ₹2,40,000 administration and ₹3,00,000 other common expenses. Add ₹4,80,000 approved reserve contribution, subtract ₹1,80,000 eligible rental income and ₹60,000 surplus. **Net ₹32,40,000 per year or ₹2,70,000 per month.** No additional variable charges or tax in this fixture.

Approved hypothetical split: ₹18,00,000 equal across 100 homes and ₹14,40,000 by 1,00,000 total sq ft. Monthly equal share ₹1,500 per home plus ₹1.20 per sq ft.

| Group  | Homes |      Area per home | Monthly per home | Annual per home | Monthly subtotal |
| ------ | ----: | -----------------: | ---------------: | --------------: | ---------------: |
| Small  |    40 |                800 |           ₹2,460 |         ₹29,520 |          ₹98,400 |
| Medium |    40 |              1,000 |           ₹2,700 |         ₹32,400 |        ₹1,08,000 |
| Large  |    20 |              1,400 |           ₹3,180 |         ₹38,160 |          ₹63,600 |
| Total  |   100 | 1,00,000 aggregate |                — |               — |        ₹2,70,000 |

A 1,000 sq ft home with ₹350 separately metered use, ₹400 previous unpaid principal and ₹500 advance applied owes ₹2,950. New charges are ₹3,050, not ₹2,950. A change of resident must not hide the original debtor. Annual actual-versus-budget difference is reported for approval, not automatically debited.

<a id="section-30"></a>

# 30. Procurement, maintenance contracts, major works and accounts

## 30.1 M46 annual maintenance contracts

Maintain supplier, linked assets, service locations, coverage and exclusions, parts and labour terms, minimum visits, response targets, service windows, price escalators, tax, insurance, retention, warranty overlap, start/end, notice period, renewal terms, contract owner and documents. Support comprehensive, labour-only, per-visit and warranty-covered work. Schedule each due visit against the contract, not merely a reminder. Distinguish planned, attended, accepted, partially completed, missed and disputed. Link report, job, downtime, service credit, next date and invoice.

Renewal review is driven by the cancellation notice deadline, not just expiry. Example: 90/60/30 days before a notice deadline, show cost history, missed visits, incidents, quotes, open claims and renew/rebid/terminate choices. Never auto-renew financially from a reminder. A contract covering four visits with only three accepted must show 75% fulfilment and a review before final release. Expiry preserves claims and history.

## 30.2 M47 vendor payable lifecycle

1. Vendor application or admin registration → verify legal name, tax applicability, approved trade, references, conflicts, bank ownership, insurance, contract dates and site scope. Keep bank details restricted and masked. A new payment destination requires separate verification and approval; pending change blocks affected disbursement.
2. Requisition against available budget → quote comparison using configured thresholds → record conflicts and exceptions → independent selection → purchase/work order. Capture scope, exclusions, quantity, price, taxes, due date, delivery, warranty, penalties, milestones and retention. Manual emergency exception requires authority, ceiling, evidence and retrospective review; never bypass financial records.
3. Supplier submits invoice to the society through a scoped portal or clerk records it. Distinguish supplier bill from resident invoice. Validate supplier, financial year, invoice series/number, date, order, delivered quantities, acceptance, tax lines and prior advances. Support partial bills, recurring bills, service certificates, credit notes, disputed items and authorised non-PO categories. Duplicate detection must flag, not discard, legitimate distinct invoices.
4. Match order, goods receipt or certified service and bill. Block mismatch until reasoned resolution. Debit appropriate expense, asset or prepayment and credit vendor payable under approved accounting policy. Paying the vendor clears the liability; do not expense it a second time. Separate withholding, retention and advance adjustments. Age from due date; show not due, 1–30, 31–60, 61–90 and 90+ days.
5. Prepare payment proposal → independent review → external bank action by authorised signers → record reference → independent bank reconciliation → remittance advice. Software records manual outcomes only at ₹0. Submitted is not settled. Handle partial payments, failures, duplicate references, cancellations and supplier refunds by linked corrections. Supplier sees only own orders, bills, dispute reasons and remittance history.

**Accrual test:** March service ₹12,000 invoiced in March, paid ₹5,000 in March and ₹7,000 in April. March expense ₹12,000, March cash outflow ₹5,000, closing payable ₹7,000. April cash outflow ₹7,000 and no duplicate expense. No tax in this fixture.

## 30.3 M57 major works

Support defect study, independent scope and bill of quantities, technical review, source of funds, approved ceiling including applicable costs, tender, comparative bids, committee/AGM resolution, work order, phased access notices, milestone certification, variations, retentions, final measurement, acceptance, defects-liability period, warranty and asset register updates. Separate contractor, inspecting professional, certifier and approving officer as configured. Classify capital asset versus expense explicitly with CA approval.

**Budget test:** approved ₹10,00,000, order ₹8,00,000, certified cost ₹3,00,000 including ₹30,000 retention. Open commitment ₹5,00,000, consumed plus committed ₹8,00,000, uncommitted ₹2,00,000. A proposed ₹2,50,000 increase must stop until a ₹50,000 or greater funded revision is approved. A payment of ₹2,70,000 does not restore budget; retention remains tracked until release. Replacement of commitment by actual cost must not double count. Track forecast-to-complete separately from budget availability.

## 30.4 M50 monthly reporting contract

All reports use society, local cutoff, period, basis, fund, building, cost centre, project, vendor and approval status where applicable. Display generation time, source version, currency, data completeness and applied filters. Export accessible HTML/print and authorised CSV. Committee sees approved summaries, accountant sees drill-down, independent auditor sees locked snapshots, resident sees own statement and published redacted summaries, supplier sees only its account. Never publish individual arrears.

| Report                            | Minimum columns and reconciliation                                                                                                                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Expense statement                 | Head, vendor, bill, service month, approved accrual, paid, unpaid, prior month, budget, variance, YTD. Tie recognised costs to expense ledger, not cash payments.                                    |
| Cash and bank                     | Opening, receipts, payments, transfers, reversals, closing, unmatched items. Internal transfers cancel in consolidated cash.                                                                         |
| Maintenance demand and collection | Opening arrears, new demand, credits, receipts applied, reversals, closing outstanding, unapplied advances, current versus historic collections, ageing. Show denominator for collection percentage. |
| Payables                          | Opening obligations, approved bills, credit notes, payments applied, non-cash settlements, retentions, closing dues, next due date and exceptions. Reconcile subledger to controls.                  |
| Budget and major works            | Original, revisions, actual, remaining open orders, remaining budget, forecast cost, overrun, approvals and funding.                                                                                 |
| Funds and deposits                | Opening balance, contributions, restrictions, application, refunds, held deposits, maturity, closing. Separate event, trainer, contractor and resident balances.                                     |
| Governance and service            | Pending NOCs, member changes, attendance, repairs, AMC due/missed, amenity occupancy, grievances, committee actions, compliance dates and response times. No personal detail in public extracts.     |

Close sequence: lock source cutoff → review unbilled work and readings → match bank and cash → verify advances, retentions and refunds → review tax, accruals and prepayments → reconcile subledgers and trial balance → approve exceptions → freeze report set → publish permitted summaries. A correction produces a linked new version; reports remain reproducible.

<a id="section-31"></a>

# 31. Homes, people and day-to-day services

## M51 relationship changes

| Scenario                                         | Before effective date                                                                                                                                                | At and after effective date                                                                                                                                                                                                   |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New tenant or renewal                            | Verify owner authority, lease dates, household, permitted documents, move rules, meter baseline and society-held deposit.                                            | Activate only approved household and dates. Renewal preserves history, not a second simultaneous bill.                                                                                                                        |
| Tenant A → tenant B                              | Inspect, capture final reading, settle society deposits separately from private rental deposits, resolve future guests, bookings, helpers, parcels and vehicle tags. | End A's grants exactly at cutoff. B gets a fresh household and no previous chats, visits or bills. Owner relationship continues. Outstanding personal receipts remain separately accessible.                                  |
| Owner A → owner B                                | Verify transfer authority via authorised reviewers, date, shares, transfer checklist, dues statement, disputed liabilities, signed settlement and records to retain. | Close old ownership and open new shares atomically. Do not treat a move or NOC as proof of title. Existing tenancy is reviewed, not automatically evicted. Preserve prior liable party unless valid reassignment is recorded. |
| Joint change, inheritance or disputed succession | Record restricted evidence and a reviewer. Do not infer title from nomination, kinship or payment.                                                                   | Keep contested rights pending until authorised decision. Preserve uncontroversial rights and complete the dated share chain.                                                                                                  |
| Vacant, investor-held or unsold home             | Record responsible party and vacancy dates.                                                                                                                          | Apply approved vacant-unit charge rules. No fictitious occupants, visitors or voting rights.                                                                                                                                  |

Move workflow: lift and loading slot, contractor and vehicle details, refundable deposit terms, condition checklist, damage evidence, keys and devices, last reading, forwarding contact permission, release or appeal. Schedule precisely one prorated total where policy allows. Test transfer on month-end, simultaneous owner/tenant changes, backdated corrections, cancelled move and overlapping claims.

## M49 repair and service marketplace

Configurable trades: plumbing, electrician, carpenter, appliance repair, sanitation, lift contractor, gardener, cleaning, pest control, internet, painter, civil work, moving and other approved categories. Each request has location, private/common responsibility, estimate, material cap, provider choice, access window, warranty, SLA, completion and dispute. A common issue reported by multiple homes links to one job without merging private messages.

- **Private direct:** resident chooses provider and approves price; resident pays provider independently. Society records only permitted appointment and outcome, not income or debt.
- **Common property:** society authorises work against budget or AMC, records supplier invoice and pays through M47. No resident recharge unless separately authorised.
- **Society-arranged private:** require resident consent to an estimate and any increase. Record vendor obligation and separately approved resident recharge linked by job. Never bill twice or issue a blanket charge for an unaccepted estimate.
- **Uncertain responsibility:** route to manager, record evidence and notify payer before commitment. Warranty revisit links original job. Emergency action follows approved local procedures and documented spending authority.

## M58 parking, visitors, domestic workers and parcels

Maintain assigned, rotating, rented, accessible, guest, EV, loading and prohibited spaces. Support no-slot households, multiple vehicles, waitlists, temporary permits, licence expiry, reassignment, unavailable capacity and fair allocation reviews. A no-parking report enters a private evidence and appeal process, not an automatic fine. Notify the authorised household privately. Never expose number plates in a community feed.

Distinguish occasional guest, overnight guest, recurring visitor, cab, food delivery, courier, worker, class attendee, event guest and contractor. Use minimal data, expiry and host-specific decisions. Support no-contact parcel policy, oversized or perishable refusal, packages for departed tenants, return to carrier, missing or damaged parcel, authorised pickup and shift transfer. Unclaimed items follow approved policy, never automatic disposal.

Maids, cooks, nannies, caregivers, nurses, drivers, gardeners and temporary substitutes can serve multiple households. Each household manages only its own sponsorship, schedule and optional attendance alerts. A substitute is a separate dated relationship. Offer worker correction and grievance procedures. Private wages and employment arrangements stay outside society payroll. No public ratings, shared blacklists or biometric default.

<a id="section-32"></a>

# 32. Governance, documents and succession

## M52 participation and elections

- **Opinion poll:** eligible audience, open/close dates, single or multiple selection, result visibility, anonymous versus named disclosure, moderation, duplicate handling and published response. A poll never becomes a binding decision by changing a label. Do not claim anonymity if identity can be linked.
- **Resolution:** agenda and notice, governing rule version, eligible roll, quorum, attendance, proxy rules where permitted, conflicts, abstentions, threshold, counted votes, signed minutes, objections and follow-up. A failed quorum cannot produce an approved spend.
- **Election:** appoint independent officer, confirm applicable rules, seats, term, eligibility cutoff, objections and revisions, nominations, scrutiny, withdrawal, final slate, lawful voting method, counting, ties, challenges, certification, vacancies and handover. Owner, tenant, delegate and joint holder rights depend on actual bylaws and law. Do not assume one login equals one vote. In free mode support administration and recording certified external results only. M42 ballot processing remains separately gated.

## M55 rulebook, certificates and NOCs

Maintain editable request templates for tenancy, transfer, loan or mortgage, renovation, moving, address or residence verification, no-dues, membership extracts, parking, utility changes and custom purposes. Each specifies permitted applicant, required evidence, allowable fees, eligibility, signer count, deadline, refusal grounds, appeal, expiry and audience. NOC requirements are jurisdiction-dependent. A no-dues statement is as of a cutoff and is not itself a transfer of title.

Request → acknowledge → review completeness → ask for missing documents → verify facts → approve or decline with reason → assign serial and freeze signed version → deliver privately → expire, revoke or reissue with link. Do not silently alter issued documents. Use print and a manually signed record unless an approved signature provider exists. No public disclosure through verification.

Rulebook hierarchy: governing documents, registered bylaws, resolutions, policies, SOPs and guidance. Store owner, version, jurisdiction, audience, effective date, resolution, acknowledgement and supersession. Archive minutes, permits, approved plans, contracts, warranties, asset manuals, insurance and audit material separately with retention. A case uses the rule effective on its incident date; an amendment never rewrites old decisions.

## M56 committee-to-committee handover

Trigger on election, resignation, removal, vacancy, term expiry or administrator transition. Create an incoming/outgoing responsibility matrix with witnesses and an independent escalation route for absent or refusing officers. Record bank mandate transitions externally; never store banking passwords, PINs or shared credentials.

Manifest: signed accounts and bank reconciliations, cash count, deposits, receivables and payables, cheque stationery inventory, contracts and AMC deadlines, keys and devices, statutory records, insurance, unresolved disputes, vendor contacts, staff obligations, project commitments, approved minutes, resident register access, digital ownership and pending approvals. Each item records expected and received state, owner, evidence, discrepancy, deadline and acceptance. Transfer digital roles by named grants, not shared passwords. End outgoing access at its lawful cutoff even if a dispute remains. Keep unresolved items open under authorised interim responsibility. Require valid succession authority before activation and preserve an approved recovery path for the last administrator.

<a id="section-33"></a>

# 33. Clubhouse, events, contributions and external trainers

## M53 events and restricted funds

Support festivals, celebrations, sports, cultural activities, community initiatives and welfare drives. Workflow: proposal and purpose → authorised budget and funding sources → hall/grounds and setup/cleanup reservations → volunteers and supplier commitments → invitations, guest list, capacity and waitlist → ticket or contribution tracking → execution → invoice matching → refunds and fund disposition → publish redacted result.

Keep voluntary donations, sponsorship, ticket proceeds, mandatory authorised assessments and refundable deposits separate. Never add an unpaid voluntary pledge to maintenance arrears. Prevent public donor disclosure without opt-in. Record campaign, restrictions, receipt number, payer, payment status, anonymous-display preference, refunds and permitted use. Track in-kind gifts separately from cash. Require legal and CA approval for charitable, foreign or tax-benefit claims. Never imply tax deductibility. Free mode records externally verified amounts only.

**Fixture:** ₹15,000 donations plus ₹10,000 sponsorship and ₹5,000 tickets equals ₹30,000 received. ₹24,000 approved expenses and ₹1,000 refunds leave ₹5,000. Keep it restricted pending a documented permitted carry-forward, refund or other authorised decision. An additional ₹2,000 refundable venue deposit is a liability, not another ₹2,000 of event income. A pledge of ₹3,000 not received changes neither cash nor dues.

## M54 amenity hire and recurring classes

Support clubhouse, party lawn, guest rooms, sports courts, pool, gym, co-working, equipment and time-shared rooms. Each resource defines capacity, shared/exclusive use, setup and teardown buffers, opening hours, blackout periods, booking windows, member quotas, guest caps, accessibility, included equipment, caretaker, tariff, taxes, cleaning, utilities, overtime, deposit, cancellation, refund and damage policy. Prevent conflicting occupancy across parent room and partition bookings. All-day events block affected class slots only after an authorised reschedule or cancellation. No silent displacement.

**Two distinct agreements are mandatory for the trainer model:**

| Relationship                                | Creditor and payer                                                      | What the society system records                                                                                                                                                                  |
| ------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Yoga, dance, music, tuition or sports class | Trainer charges participating household directly                        | Terms, enrolment, optional trainer-recorded status with consent, attendance and cancellation. No society receivable, revenue, wallet or automatic maintenance recharge.                          |
| Venue usage                                 | Society invoices trainer or academy                                     | Approved contract, actual or reserved sessions per policy, amount, tax profile, deposit, cancellation credit, verified settlement and outstanding balance. Commercial party need not own a flat. |
| Optional society-sponsored activity         | Trainer invoices society under a separate approved procurement contract | Supplier bill and approved funding source. Any participant fee needs separate authority, receipt and accounting. Never silently switch to this model.                                            |

Trainer applies → review credentials, insurance and supervision terms → sign agreement → reserve recurring series → resolve individual conflicts → invite eligible members → obtain guardian approval where needed → enrol, waitlist and record attendance → confirm sessions delivered or cancelled → generate trainer venue statement → settle, review and renew. Participant data limited to enrolled roster and necessary fields. Do not expose family details to other participants. Trial classes, drop-ins, substitutions, pauses and make-up sessions must respect capacity and access dates.

**Pricing modes:** flat monthly licence, per reserved or delivered hour, per session, authorised per-attendee amount, agreed revenue share with auditable basis, or approved minimum guarantee. Select one documented formula per contract period and explicit adjustment rules. Revenue share and third-party collection disabled until legal, tax and reconciliation review. Deposits and refundable amounts are separate.

**Fixture:** 12 participants pay the trainer ₹1,500 each directly: ₹18,000 belongs to the trainer. The trainer reserves eight one-hour classes at ₹500. One society-cancelled, non-billable session leaves seven billable sessions and a society invoice of ₹3,500 before applicable tax. A ₹2,000 deposit is a separate liability. A participant dropping out does not change the hourly venue fee. A make-up class cannot be charged twice. The society books never recognise the trainer's ₹18,000 as income.

## Additional operating areas M59–M62

- **M59 Compliance and claims:** authority, applicability, recurrence, due date, filing proof, responsible professional, insurer, incident, claim number, expected recovery, settled amount, legal hold and appeal. Policy renewal and claim closure are independent. Keep counsel material confidential.
- **M60 Utilities and environment:** daily source and consumption logs, water tankers, meter reconciliation, common electricity, generator fuel, solar, sewage treatment, waste, compost, gardening, accessibility and seasonal readiness. Reconcile opening stock plus receipts less consumption to closing quantity. Flag differences for review, never infer theft or bill automatically.
- **M61 Other society income:** common-space leases, approved advertising, antenna licences, scrap sales, laundry, lockers, guest rooms, interest and permitted rentals. Record counterparty, agreement, escalation, renewal, deposits, invoices and bank matching. Do not offset an expense twice or monetise resident data.
- **M62 Custody and special requests:** keys and access items, loaned equipment, lost and found, requests for reasonable accommodation, pet and nuisance cases. Record minimal data, custody changes, non-public proof of entitlement, return evidence and review before disposal. Avoid sensitive information on common dashboards.

<a id="section-34"></a>

# 34. Operating register

Each row is an editable obligation, not a fixed deadline. The companion CSV includes evidence, escalation, IDs, and blank assignment fields. Review sign-off belongs to the society.

## Shift

| ID · modules        | Trigger · owner                  | Work                                                                              | Closure and exception                                                            |
| ------------------- | -------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| OP001 · M13 M14     | Start and end · Shift supervisor | Confirm roster, relief, device readiness and unresolved incidents                 | Signed handover with named receiver. Missing relief to duty manager.             |
| OP002 · M09 M20 M54 | Opening · Guard                  | Check pending guest requests and expected contractors, movers and group attendees | Current desk queue with expiry times. Expired permissions to host.               |
| OP003 · M09 M11     | Throughout · Guard               | Record guests, cabs, delivery riders, scheduled workers and departures            | Event log and outstanding departures. Unresolved requests to host or supervisor. |
| OP004 · M10         | Each handoff · Guard             | Accept permitted parcels, notify homes, hand over or return                       | Custody trail and acknowledgement. Mismatch or damage to incident desk.          |
| OP005 · M10 M12 M62 | Closing · Guard                  | Review unclaimed parcels, misplaced keys, lost property and open vehicle issues   | Transfer inventory accepted by next shift. Discrepancy to supervisor.            |
| OP006 · M15         | Each round · Housekeeping lead   | Assign zones, check common areas and restrooms, inspect and reopen failed work    | Versioned checklist and inspection. Overdue round to manager.                    |

## Daily

| ID · modules        | Trigger · owner                         | Work                                                                                          | Closure and exception                                                                 |
| ------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| OP007 · M14         | Morning · Facility manager              | Confirm attendance, absences, substitutes and critical staffing                               | Coverage exceptions resolved or assigned. Shortfall to contractor supervisor.         |
| OP008 · M29 M40 M60 | Morning and evening · Utility operator  | Record water levels, supply interruptions, tanker deliveries and consumption                  | Source log, delivery proof and reading delta. Low supply or anomalous use to manager. |
| OP009 · M18 M60     | Scheduled rounds · Facility supervisor  | Review service status of lifts, pumps, lighting, generator and common equipment               | Availability log and vendor tickets. Outage to qualified service provider.            |
| OP010 · M15 M60     | Collection windows · Housekeeping lead  | Confirm waste segregation, collection, composting and missed pickups                          | Collection register. Missed pickup to contractor.                                     |
| OP011 · M17 M54     | Opening and closing · Amenity caretaker | Check clubhouse, gym, pool and shared rooms against reservations and condition                | Opening status, attendance and closure checklist. Damage to inspection queue.         |
| OP012 · M05 M16 M49 | Business hours · Helpdesk manager       | Triage private repairs and common-area complaints; assign plumber, electrician or other trade | Named assignee, liability and due time. Unassigned urgent items to manager.           |
| OP013 · M16 M19     | After each job · Technician             | Record work performed, parts used, sign-off and remaining defects                             | Completion note and stock movement. Disputed outcome to independent reviewer.         |
| OP014 · M02 M55     | Afternoon · Secretary                   | Process pending occupancy reviews, NOC applications, resident questions and permit requests   | Decision or dated deficiency request. Overdue item to alternate approver.             |
| OP015 · M22 M24     | Closing · Cashier                       | Record bank references, cheques, petty cash and counter collections                           | Numbered provisional entries and cash count. Difference to independent treasurer.     |
| OP016 · M22 M24     | Closing · Treasurer                     | Match verified collections, advances and bank movements; review exceptions                    | Daily reconciliation batch. Unidentified money to suspense.                           |
| OP017 · M13 M45     | Closing · Operations manager            | Review incidents, missed notifications, urgent repairs and outstanding commitments            | Open actions with named next owner. P0 to committee contact.                          |

## Weekly

| ID · modules        | Trigger · owner                      | Work                                                                                              | Closure and exception                                                        |
| ------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| OP018 · M30 M31 M45 | First working day · Secretary        | Review overdue decisions, committee actions, permits and grievance appeals                        | Ageing list and assignments. Stalled actions to chair.                       |
| OP019 · M18 M46     | First working day · Facility manager | Plan upcoming preventive work, planned outages, vendors and resident communications               | Approved maintenance calendar. Missed service to contract owner.             |
| OP020 · M14         | Roster cutoff · Staff supervisor     | Publish shifts, replacements, weekly offs and holiday coverage                                    | Acknowledged roster. Unfilled shifts to facility manager.                    |
| OP021 · M19 M25     | Stock day · Storekeeper              | Count consumables, reorder below minimum, reconcile parts and review expiry                       | Stock variance and requisitions. Unexplained loss to treasurer.              |
| OP022 · M21 M22     | Collections review · Accountant      | Review aged receivables, disputed dues, payment plans and failed payments privately               | Follow-up log and reminders. Unresolved hardship cases to authorised panel.  |
| OP023 · M17 M53 M54 | Booking review · Amenity coordinator | Review recurring classes, maintenance blocks, waitlists, event clashes and deposits               | Upcoming confirmed calendar. Conflicts to venue manager.                     |
| OP024 · M16 M46 M47 | Service review · Manager             | Review repeat repairs, contractor SLA, housekeeping quality and resident feedback                 | Corrective actions by vendor. Persistent failure to procurement.             |
| OP025 · M16 M60     | Site inspection · Facilities lead    | Record common-area hazards, blocked accessible routes, water leaks, pests and nuisance complaints | Defect register and assigned owner. Serious issue to qualified professional. |
| OP026 · M08 S05     | Privacy review · Privacy lead        | Review stale invitations, pending rights requests, expiring delegated access and holds            | Exception register. Urgent deadlines to secretary.                           |
| OP027 · M25 M47     | Procurement review · Treasurer       | Review open quotations, partial receipts, pending certificates and unpaid suppliers               | Purchasing exceptions. Blocked invoices to budget owner.                     |

## Monthly

| ID · modules        | Trigger · owner                           | Work                                                                                           | Closure and exception                                                                                |
| ------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| OP028 · M29         | Before billing cutoff · Meter coordinator | Close readings, verify replacements and estimates, review abnormal consumption                 | Approved meter snapshot. Missing basis to finance reviewer.                                          |
| OP029 · M02 M12 M51 | Before billing cutoff · Secretary         | Confirm ownership, tenancy, liable parties, slot changes and unit classifications              | Dated register snapshot. Contested changes held for review.                                          |
| OP030 · M21 M48     | Billing day · Accountant                  | Generate maintenance preview, validate variable items, tax profile, credits and prior balances | Variance report against approved schedule. Material variance to independent approver.                |
| OP031 · M21 M23     | After approval · Treasurer                | Issue invoices, publish statements and open payment window                                     | Invoice register reconciled to ledger. Posting mismatch blocks issue.                                |
| OP032 · M21 M22 M31 | Due date plus approved grace · Accountant | Review overdue accounts, bounced instruments, waivers, interest and notices                    | Reasoned adjustment and follow-up file. Contested charges to appeals reviewer.                       |
| OP033 · M14 M43     | Timesheet cutoff · Supervisor             | Approve attendance, overtime, substitutions and contractor service deficiencies                | Locked timesheets. Disputes to HR or vendor lead.                                                    |
| OP034 · M25 M47     | Supplier cutoff · Accounts payable clerk  | Collect bills from security, cleaning, utilities, AMCs, repairs and other suppliers            | Matched invoices and accrued missing bills. Duplicate or mismatch to procurement.                    |
| OP035 · M24 M47     | Payment cycle · Treasurer                 | Review approved supplier obligations, due dates, withholding, retentions and advances          | Authorised batch, verified payment evidence and remittances. Unverified payments remain outstanding. |
| OP036 · M24 M53     | Final working day · Accountant            | Reconcile bank, cash, settlements, advances, refundable deposits and restricted funds          | Reconciliation statements and unmatched list. Unexplained balance to CA.                             |
| OP037 · M23 M50     | Close plus review window · CA             | Book approved accruals, prepayments, depreciation, reversals and provisions                    | Adjusted trial balance. Unbalanced journal blocks close.                                             |
| OP038 · M50         | After ledger review · Treasurer           | Generate expenses by vendor, head, fund, cost centre, project and budget versus actual         | Committee finance pack and resident-safe summary. Inconsistent report totals to CA.                  |
| OP039 · M23 M28 M50 | After review · Independent approver       | Approve close checklist and lock period                                                        | Immutable close version. Open exceptions require explicit disposition.                               |
| OP040 · M30         | Committee meeting · Secretary             | Prepare agenda, attendance, decisions, minutes and completion follow-up                        | Approved minutes and action register. No quorum to reschedule.                                       |
| OP041 · M46 M59     | Contract review · Manager                 | Review AMC visits, vendor penalties, renewals, insurance and permit deadlines                  | Forward obligation register. Lapse risk to committee.                                                |
| OP042 · M54         | Class cycle · Venue manager               | Reconcile trainer room hours, cancellations, usage invoices and deposits                       | Trainer account statement separate from student fees. Disputed sessions to programme lead.           |
| OP043 · M53         | Event close review · Event treasurer      | Reconcile donations, sponsorships, ticket sales, refunds and unused balances                   | Fund-specific summary. Restricted surplus to committee decision.                                     |
| OP044 · M50 M60     | Operations review · Manager               | Publish anonymised ticket performance, downtime, utility trends and unresolved work            | Monthly operations pack. Missed targets to responsible lead.                                         |
| OP045 · M27 M59     | Compliance calendar · CA                  | Review applicable filings, tax deposits, payroll obligations and evidence dates                | Receipt or documented not-applicable decision. Due obligation to accountable officer.                |

## Quarterly

| ID · modules        | Trigger · owner                     | Work                                                                                        | Closure and exception                                                            |
| ------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| OP046 · M26 M48     | Quarter close · Committee           | Compare actuals and commitments with annual plan; forecast remaining cash and reserve needs | Reforecast and variance decisions. Shortfall to approved revision process.       |
| OP047 · M46 M47     | Quarter close · Facility manager    | Rate suppliers against delivery, quality, attendance and contract terms                     | Scorecard and corrective plan. Underperformance to renewal panel.                |
| OP048 · M18 M19 M62 | Quarter close · Inventory custodian | Verify physical assets, tools, keys and stock against register                              | Signed discrepancies and disposal requests. Missing items to independent review. |
| OP049 · M08 S05     | Quarter close · Privacy lead        | Review privileged users, leavers, audit exports, retention and backup restoration evidence  | Access attestation and restore report. Unresolved access to responsible admin.   |
| OP050 · M59         | Review meeting · Chair              | Review disputes, insurance claims, legal notices and counsel deadlines                      | Confidential action register. Deadline risk to counsel.                          |
| OP051 · M24 M26     | Review meeting · Treasurer          | Review reserve coverage, investment maturities and fixed-deposit interest                   | Investment and liquidity report. Maturity actions to authorised signers.         |

## Periodic

| ID · modules    | Trigger · owner                        | Work                                                                                                                              | Closure and exception                                                                  |
| --------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| OP052 · M59 M60 | As prescribed · Compliance officer     | Schedule applicable inspections and certifications for lifts, fire safety, electrical systems, water quality and waste facilities | Professional certificate and next due date. Expired certificate to committee.          |
| OP053 · M46     | Contract interval · Facility manager   | Arrange tank cleaning, pest control, servicing and periodic professional inspections                                              | Vendor service report and acceptance. Missing evidence to AMC owner.                   |
| OP054 · M57 M60 | Before local monsoon · Facility lead   | Coordinate drainage, waterproofing, roof and common-area inspections by qualified parties                                         | Seasonal readiness checklist and defect plan. Required capital work to project review. |
| OP055 · M60     | Before local summer · Manager          | Forecast water, electricity, backup supply and cooling capacity requirements                                                      | Approved seasonal supply plan. Shortage risk to committee.                             |
| OP056 · M07 M59 | Policy schedule · Secretary            | Plan accessibility and emergency readiness reviews, contact verification and awareness sessions                                   | Attendance and remediation tracker. Failed readiness to responsible professionals.     |
| OP057 · M61     | Rent or contract anniversary · Manager | Review common-space rentals, advertising rights, licences and escalation clauses                                                  | Revised billing instruction or expiry. Missing renewal to legal review.                |

## Annual

| ID · modules        | Trigger · owner                         | Work                                                                                                 | Closure and exception                                                                |
| ------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| OP058 · M48         | Before budget season · Treasurer        | Collect prior actuals, forecast contracts, staffing, utilities, lifecycle works and other income     | Proposed annual expense and funding model. Missing assumptions to department owners. |
| OP059 · M26 M48     | Before fiscal start · Committee         | Approve head-wise costs, reserve funding, allocation policies and collection frequency               | Signed budget and unit schedule. No approval leaves draft only.                      |
| OP060 · M23 M27     | Fiscal opening · Accountant             | Check opening balances, invoice numbering, carry-forwards, tax profile and period calendar           | Opening reconciliation signed. Variance blocks new-year close readiness.             |
| OP061 · M28 M50     | Year end · CA                           | Prepare financial statements, fund schedules, bank confirmations, ageing and audit evidence          | Signed financial package. Audit qualifications to action register.                   |
| OP062 · M30 M52 M59 | As required · Secretary                 | Arrange AGM, audited accounts circulation, nominations if due, resolutions and filings               | Meeting evidence and submission receipts. Missed statutory deadline to counsel.      |
| OP063 · M55         | Policy anniversary · Committee          | Review bylaws, fee policies, delegation limits, vendor thresholds and privacy notices                | Versioned approved policy set. Unapproved changes remain drafts.                     |
| OP064 · M46 M59 S02 | Renewal window · Manager                | Review property insurance, contract renewals, certificates, subscriptions and supplier due diligence | Renewal decisions and coverage register. Coverage gap to chair.                      |
| OP065 · M57 M26     | Asset planning · Engineer or consultant | Assess planned major repairs and reserve adequacy, compare repair versus replacement                 | Condition report and multiyear capital plan. Funding gap to committee.               |
| OP066 · M02 M52 M58 | Membership review · Secretary           | Validate ownership, occupancy, parking, voting register and opt-in emergency contact records         | Confirmed register with disputes separated. Contested entries to reviewer.           |

## Ad hoc

| ID · modules        | Trigger · owner                                        | Work                                                                                                      | Closure and exception                                                                   |
| ------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| OP067 · M20 M51     | New lease, renewal or exit · Manager                   | Verify tenant, coordinate moving slot, condition report, reading, dues and return of society deposits     | Closed old relationship and new term. Overlapping claim to independent review.          |
| OP068 · M51         | Sale, gift, inheritance or joint change · Secretary    | Verify authority and documents, review liabilities, approve title-record update and revise future billing | Dated ownership chain and handover receipt. Unresolved succession to legal review.      |
| OP069 · M42 M52     | Election or vacancy · Returning officer                | Freeze electoral roll, manage nominations, objections, ballot, result and challenge window                | Certified result and effective appointments. Disputed process to independent authority. |
| OP070 · M56         | Committee term change · Outgoing and incoming officers | Transfer documents, bank mandates, assets, permissions, contracts, disputes and open decisions            | Dual-signed handover manifest. Missing signatory to authorised escalation.              |
| OP071 · M32 M52     | Member consultation · Secretary                        | Run poll, collect suggestions, show permitted results and record committee response                       | Non-binding outcome and follow-up. Binding matter to proper resolution.                 |
| OP072 · M53         | Event proposed · Event lead                            | Approve budget, venue, volunteers, contributions, vendors and settlement rules                            | Approved event plan and final accounts. Unfunded spend to sponsor.                      |
| OP073 · M54         | Trainer applies · Programme coordinator                | Approve credentials, venue terms, timetable, fees, cancellation and capacity                              | Signed programme and session schedule. Conflicting slots to venue review.               |
| OP074 · M17 M54     | Clubhouse request · Member                             | Reserve hall, select paid extras, record deposit and pre/post inspection                                  | Final invoice, refund and release. Damage dispute to reviewer.                          |
| OP075 · M49         | Private service call · Resident                        | Request trade service, approve estimate, track work and dispute or accept bill                            | Private service record and warranty. Common-property issue to manager.                  |
| OP076 · M57 M47     | Common repair or major works · Project owner           | Scope defect, approve cap, obtain bids, order work, certify milestones and release retention              | Final cost and warranty record. Variation to independent approval.                      |
| OP077 · M20 M55     | Interior renovation · Owner                            | Request permit, approve work hours, contractor roster, debris plan and refundable deposit                 | Closure inspection and deposit disposition. Breach to private case review.              |
| OP078 · M58         | Parking violation or new vehicle · Manager             | Review slot entitlement, guest capacity, no-parking reports and objections                                | Reasoned outcome and updated allocation. Contested action to appeal.                    |
| OP079 · M11 M58     | Helper joins or leaves · Household                     | Sponsor maid, cook, nanny, driver, nurse or replacement and close assignment                              | Dated relationship and attendance correction route. Identity dispute to supervisor.     |
| OP080 · M55         | NOC or certificate request · Secretary                 | Review purpose, evidence, applicable conditions, signatures, issue or explain refusal                     | Versioned certificate and receipt. Denied request to appeal.                            |
| OP081 · M47         | New supplier or bank change · Procurement lead         | Verify identity, tax profile, service areas, conflict declarations and payout instructions                | Dual-approved supplier revision. Unverified change blocks payout.                       |
| OP082 · M18 M57 M59 | Asset breakdown or damage · Manager                    | Assess service interruption, arrange qualified repair, document claim and notify affected people          | Restoration sign-off and claim linkage. Major expense to budget owner.                  |
| OP083 · M31 M62     | Loss, grievance or nuisance · Manager                  | Register lost item, noise, pet, garbage, encroachment or conduct complaint with private evidence          | Return proof or reasoned case closure. Sensitive matter to authorised reviewer.         |
| OP084 · S05         | Data subject request · Privacy lead                    | Verify requester, locate permitted records, correct, export or apply approved erasure                     | Case outcome and evidence. Hold or dispute to counsel.                                  |
| OP085 · M34 M56     | Builder transition · Association lead                  | Compare promised assets, drawings, defects, funds, utilities and contract obligations                     | Accepted manifest with open defects. Unresolved obligations to counsel.                 |
| OP086 · S02 S05 M08 | Society exits SaaS · Subscriber and platform lead      | Freeze changes, reconcile open work, export records, verify receipt and apply retention                   | Exit manifest and deletion schedule. Unresolved legal hold to privacy lead.             |

<a id="section-35"></a>

# 35. Extension register and implementation rules

New IDs extend existing domain objects, not parallel systems. For example M46 extends M18, M47 extends M25, M48 extends M26/M21 and M51 extends M02. Keep a single invoice, party, document, job, contract and journal source. Each B-task below indicates a parent phase, not authorisation to build all extensions at once.

| Extension                             | Minimum package and phase | Lead              | Required acceptance                                                                      |
| ------------------------------------- | ------------------------- | ----------------- | ---------------------------------------------------------------------------------------- |
| M45 Operating calendar                | Essential · B05           | Manager           | Missed run backfills once. Waiver is not completion.                                     |
| M46 AMC lifecycle                     | Operations · B07          | Facilities lead   | Three visits of four show 75%. Unaccepted visit cannot auto-authorise payment.           |
| M47 Supplier bills and remittance     | Finance / Complete · B08  | Accountant        | March expense is not duplicated in April. Changed payee requires independent review.     |
| M48 Annual maintenance planner        | Finance / Complete · B08  | Treasurer         | Section 29 totals match. Missing eligibility blocks publication.                         |
| M49 Trade dispatch                    | Operations · B07          | Manager           | Private work is not society spend. Recharge requires evidence and consent.               |
| M50 Monthly management accounts       | Finance / Complete · B08  | CA                | Payables tie to control accounts. Resident copy omits individual arrears.                |
| M51 Household and title transitions   | Essential · B05           | Secretary         | New tenant sees no previous household activity. Sale does not itself end tenancy.        |
| M52 Election administration           | Complete · B09            | Returning officer | Unresolved challenge follows governing rules. Advisory vote creates no binding approval. |
| M53 Events and voluntary funds        | Complete · B09            | Event treasurer   | Section 33 leaves ₹5,000. Pledges never appear in arrears.                               |
| M54 Commercial venue and classes      | Operations · B07/B08      | Venue lead        | Society bills ₹3,500, not ₹18,000. One make-up produces one billable occurrence.         |
| M55 NOC and policy lifecycle          | Essential · B06           | Secretary         | Old version remains retrievable. Refusal includes reason and review path.                |
| M56 Committee succession              | Essential · B06           | Chair             | Outgoing access expires on time. Missing items remain open.                              |
| M57 Capital works                     | Complete · B09            | Project owner     | Section 30 variation is blocked. Retention does not release budget.                      |
| M58 Parking and worker exceptions     | Gate / Operations · B07   | Manager           | Incident creates no automatic charge. Ending one sponsorship preserves others.           |
| M59 Obligations and insurance         | Operations · B07          | Compliance lead   | Non-applicability is evidenced. Policy expiry does not close a claim.                    |
| M60 Utilities and seasonal operations | Operations · B07          | Facilities lead   | Missing data remains unknown. Variance never auto-charges residents.                     |
| M61 Other income                      | Finance / Complete · B08  | Treasurer         | Deposits excluded from operating income. Offsets counted once.                           |
| M62 Custody and special requests      | Operations · B07          | Manager           | One final return. No automatic disposal.                                                 |

## Dependency and data rules

- Essential includes M45, M51, M55 and M56 in addition to M01–08. Preserve manual checklist, document, membership and handover capability without paid integrations. Operations inherits Essential and adds M46, M49, M54 scheduling, M58–60 and M62. The Gate pack adds M58. Finance adds M47–48, M50 and M61, with minimum purchase evidence, budget input and counterparty management independent of advanced M25/M26 workflows. Complete combines both and adds M52, M53 and M57. Portfolio inherits Complete. Add-ons remain separate.
- Schedule and roster features in M54 work without financial posting. Venue invoicing requires M21–23 and M61. A trainer is an external party, not a fake flat. M49 recharges require M21–23; M46 payment workflows require M47. M53 restricted funds require books. M52 can record externally certified results without M42. M57 requires budget approval and procurement. M60 accepts manual logs without M40 telemetry. Never auto-enable a paid dependency.
- Add `society_id`, revision, creator, state and timestamps to extension records. Use composite references to parent scope. Unique active occurrence per template, scope and source; unique allocation per approved schedule, head, party, unit and period; unique billable usage per contract, session and charge type. Supplier invoice references are distinct from customer invoice numbers. Enforce currency consistency and non-overlapping effective rule versions. Store money as integer paise, not float. Keep financial subledgers linked to one balanced journal source. No person-level charge may be posted by a scheduling event alone.
- Example domain commands under the existing scoped API: `POST /task-runs/preview`, `/task-runs/generate`, `/contracts/{id}/visits/{visitId}/verify`, `/budgets/{id}/simulate`, `/budgets/{id}/approve`, `/supplier-bills/{id}/match`, `/projects/{id}/variations`, `/transfers/{id}/apply`, `/handovers/{id}/accept`, `/campaigns/{id}/close`, `/venue-contracts/{id}/usage-preview`, `/close-runs/{id}/freeze`. `GET /reports/expenses` requires period, scope and accounting basis. Apply section 14 controls. Preview endpoints have no business side effects; commits require expected version, revalidation, approved input snapshot and idempotency. Use distinct maker and approver identities where required.

## Readiness exercise for a real society

Before calling the coverage complete, compare the last 12 months of authorised, redacted records: meeting minutes, complaint categories, vendor and AMC list, general ledger heads, bank transaction types, approvals, property changes, notices, facility calendar, compliance register and seasonal incidents. Interview at least one person per active role, including night and relief staff. Map each observed responsibility to a register ID or create a custom template. For every unmapped item assign an owner and a decision: build, manual procedure, external professional or not applicable. Repeat after the first month close, first annual cycle and each committee transition. No statutory, financial or operational completeness claim until the responsible society accepts its own mapping.

<a id="section-36"></a>

## Storage tasks added to section 34

- **OP087** Daily · Backup custodian: Verify encrypted scoped export, destination authority and last good backup. Evidence: Archive manifest and verification time.
- **OP088** Weekly · Society custodian: Check Google capacity, missing files and independent document snapshot. Evidence: Quota attestation and copy verification.
- **OP089** Quarterly · Recovery lead: Restore an isolated snapshot and check permissions, records and hashes. Evidence: Signed drill report.
- **OP090** Ad hoc · Secretary: Review Drive permissions, recovery arrangements and ownership separately from app roles. Evidence: Dual-signed access and custody checklist.

# 36. Society-owned Google Drive and backup policy

**Decision 3.1 · Applies to every plan · Supersedes conflicting storage assumptions.** Keep application records in Supabase PostgreSQL. Use a separate, society-controlled Google Drive for each society’s approved documents. The developer’s dedicated Google account holds common source material and permitted encrypted backup archives only. No user should ever send the developer a Google password, recovery code or one-time passcode. Connecting Drive is separate from signing into SocietyOS. This is a design specification, not an active connection.

## 36.1 Ownership and cost boundaries

| Location                                | Allowed                                                                                                                                                                                                                                                                | Not allowed                                                                                                                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Developer Drive: common library         | Blank NOC forms, sample bylaws, empty import templates, training guides, generic checklists and reviewed product assets. Publish sanitised releases as versioned static files.                                                                                         | Filled forms, private minutes, individual invoices, account secrets, backup decryption keys or general resident uploads.                                                    |
| Developer Drive: restricted backup area | Encrypted platform configuration archives and separately encrypted per-society data exports only under written processing terms, retention and recovery authority. Prefer a separate restricted backup account or offline medium over mixing this with common content. | Plaintext database dumps, shared backup links, credentials, production connection material, mixed-society exports visible to customers, or a sole copy of critical records. |
| Society Drive                           | Approved society documents, signed minutes, vendor agreements, AMCs, published notices, certificates, handover packs and authorised supporting files. Completed copies of common templates belong here.                                                                | Files from other societies, public sharing by default, application database, secrets or records whose audience excludes the Drive owner.                                    |
| Supabase PostgreSQL                     | Relationships, balances, workflow status, permissions, document metadata, revisions, source references, checksums, retention actions, backup manifests and audit events.                                                                                               | Uploaded binaries, base64 documents, unrestricted URLs, OAuth secrets in application tables or file copies in logs.                                                         |
| Approved independent recovery medium    | Encrypted archive on an existing society-controlled offline disk or approved separate storage, with keys kept separately.                                                                                                                                              | Treating the live Drive folder, its trash or a same-account copy as disaster recovery.                                                                                      |

**Trust boundary:** A Drive owner or person with independent sharing rights can read, change, copy or delete accessible files outside SocietyOS. App roles cannot override Google permissions, revoke downloaded copies or provide a complete audit of off-platform access. Do not store confidential grievance evidence, employee files, identity scans, ballot material or records requiring stricter access in a broadly accessible society account. Use approved segregated storage, or disable the file category. This decision must be visible in onboarding, not hidden in terms.

## 36.2 Two no-cost implementation paths

**Path A — manual, first pilot.** No Google API or new infrastructure required. Society administrator creates a private folder and uploads approved files in their own Drive. SocietyOS stores a restricted reference and metadata; it never downloads the link automatically. An authorised user opens the reference in Google and must independently have Google access. Only allow approved Google Drive or Docs HTTPS references, never arbitrary URLs. Show “External file · access managed by your society”. Provide a request-access route to the custodian. Do not promise in-app preview, automated checksums, storage monitoring, permission enforcement outside the app or automated deletion in this mode. Record the custodian’s dated verification instead. Never suggest anyone-with-the-link sharing. Use only where manual permissions can be maintained. Otherwise keep metadata only.

**Path B — connected, after separate approval.** One independently authorised Google connection per society, restricted to files the app creates or explicitly permitted files. Use Google’s `drive.file` scope where supported, not unrestricted Drive access. Prefer an app-created private root; an email address, an existing folder link or a folder shared with the developer does not authorise the app to read an entire Drive. Do not assume selecting a folder grants access to all existing descendants. Import existing files individually through an approved picker or migration with explicit permissions. Use an approved managed OAuth connection only if it supports independent society grants, required scopes, revocation, background jobs and the ₹0 limit. Otherwise stay manual. Never use the developer's personal Drive grant across societies.

For a consumer My Drive, create files under the society-authorised identity, not a developer or uploader account merely sharing a folder. Verify resulting ownership and storage attribution before activation. Do not assume a service account provides free storage. If the society already has an eligible Google Workspace Shared Drive, prefer organisation ownership after validating permissions, provider support and existing licence coverage; do not require a paid Workspace subscription.

## 36.3 Onboarding and committee succession

1. **Authority:** obtain society name and ID, approved custodian, alternate, association-controlled Google account email, separate business contact, authorising resolution/reference, retention policy, category choices and backup consent. Do not use a departing officer’s personal account as the permanent owner. Avoid shared logins. Require named access, strong account protection and documented recovery under society control.
2. **Choose mode:** manual reference, connected Drive, approved alternative or metadata only. Explain privacy, storage limitations, consent withdrawal, availability and exit rights. Refusing a connection must not block billing, notices or other text-only modules.
3. **Bind account:** in manual mode record custodian confirmation without implying verified API access. In connected mode require an authorised society administrator and the account holder’s Google consent. Bind to the active society and provider identity; check account mismatch explicitly. Prohibit reuse of a personal Drive root across societies. Reject duplicate bindings until resolved. Account email changes never silently reassign documents.
4. **Validate:** record provider, owner identity, root folder ID, effective access, link-sharing state, quota if available and test date. Check a harmless sample create, read, ownership, permission review and cleanup in connected mode. In manual mode require the owner to run and attest the equivalent checks. If inherited sharing exposes files, stop. Review external sharing permissions regularly.
5. **Activate:** show status, last health check, scope, quota or “unknown”, custodian and next review. States: not configured, manual, awaiting consent, validating, active, limited, unavailable, reconnect required, migration pending, disconnected and archived. Record actor, time and reason for changes.
6. **Committee change:** review the account’s recovery arrangements, Google sharing, in-app grants, outstanding requests and backup custody. Remove outgoing officers in both systems; verify incoming access with a sample retrieval. Never transfer passwords. If ownership must change, inventory, freeze new uploads, copy under new authority, verify counts and hashes or manual evidence, rebind, test, then retire the old connection. Do not assume direct Google ownership transfer across domains. Record unresolved files and rollback reference.

## 36.4 File lifecycle and permissions

Suggested root: `SocietyOS/<opaque society ID>/` with Governance, Finance, Contracts, Assets, Meetings, ResidentRequests, Events, Handover and Archive. Use separate restricted roots when audiences differ. Never put resident names, phone numbers or flat numbers in filenames. Folder names are organisational, not permission controls.

| Actor                  | Allowed action in SocietyOS                                                                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Society custodian      | Configure approved storage, review external access, confirm migration and offboarding. Configuration authority does not confer unrestricted app records. |
| Secretary              | Publish approved circulars, rulebook and NOCs; target recipients. Cannot change backup destination alone.                                                |
| Accountant and auditor | Finance evidence for authorised periods; auditor read-only. Export requires separate explicit grant.                                                     |
| Owner or tenant        | Published documents and their authorised records only. No root folder link. Avoid manual links for access requiring immediate revocation.                |
| Vendor and staff       | Only specifically assigned evidence. No general file browsing. Keep uploads disabled until controls pass.                                                |
| Platform support       | Redacted connection health only. No automatic Drive content access.                                                                                      |

**Connected upload:** validate society, active membership, capability, record, file category, type and size. Pilot allowlist PDF/JPEG/PNG only, max 5 MB each, ten attachments per record, no executable, macro, archive or password-protected uploads. Require content validation, private quarantine and approved scanning before release. If safe processing cannot be provided for free, disable managed uploads. Stream without a permanent secondary copy. Generate opaque filenames. Confirm owner, file ID, bytes, checksum and expected permissions before marking available. Retry with the original operation ID and reconcile uncertain outcomes first. Clean up incomplete files through reviewed jobs.

**Read:** app-managed access must recheck the current record and audience, then deliver through an approved private backend or individually restricted Google permission. Never expose a public file or raw provider credentials. A backend proxy consumes bandwidth and function quotas. If it cannot stay within budget, restrict previews or use the labelled manual method for eligible records only. No invisible fallback to public URLs. For records requiring immediate revocation, use a controlled delivery path or keep the attachment disabled.

**Revision and loss:** a replacement creates a new immutable application revision and separate provider file. For signed records preserve approved bytes and checksum; use frozen PDFs instead of relying solely on editable Google Docs. Detect moved, missing, changed, trashed and newly shared files where permitted. If checks cannot run, mark unverified, not healthy. Never silently replace approved evidence. Preserve metadata while the custodian investigates. Drive is not immutable storage.

**Retention and exit:** link each document to purpose, audience, retention deadline and holds. At expiry confirm legal eligibility and approval before deletion. Distinguish unlinking, moving to trash and confirmed permanent deletion. External copies are the society’s responsibility. On cancellation export a manifest, authorised files or references, unresolved issues and backup schedule, confirm receipt, revoke the app grant and remove external sharing no longer needed. Never delete a society-owned Drive folder merely because a subscription ends.

## 36.5 Recovery design

- **Three different assets:** the database, society document bytes and common templates. A database export of file IDs cannot restore lost document bytes. Git stores reviewed public template releases and migrations, never resident data. Drive does not replace Supabase recovery planning.
- **Daily on active pilot days and before migration:** authorised operator creates a consistent scoped logical export with schema version, society ID, counts, totals, document manifest, timestamps and checksums. Encrypt before transfer using a maintained tool such as age. Keep private recovery keys outside Google Drive, with approved recovery custodians and a tested succession procedure. Archive names are opaque. Do not include passwords, session data, OAuth grants or private keys. Identity restoration and reconnection require separate approved procedures.
- **Default destination:** platform-owned backups on the developer’s restricted Drive; society business data only with explicit written approval, otherwise use society-controlled independent encrypted storage. Where approval allows developer-held archives, encrypt per society and never grant other societies access. A shared production database restoration requires a separately documented, authorised full-system backup process; scoped exports alone are not equivalent.
- **Document protection:** custodian keeps an independent encrypted copy of critical records after approval or amendment and a weekly document snapshot where feasible. Reconcile manifest against available bytes. No bulk mirroring into developer Drive by default. Maintain an offline or independently controlled copy for account loss. Flag unprotected documents explicitly.
- **Proposed rotation:** seven daily plus four weekly encrypted archives if capacity and signed retention rules allow. Check archive size before adopting this schedule. Failed backup alerts the custodian on the next review; show last verified backup time and uncovered period. Do not automatically discard the last known-good backup to make room.
- **Restore drill:** before real onboarding, quarterly and after custodian change. Use an isolated environment, verify keys and checksums, restore tables in dependency order, reapply grants and policies, verify file bytes, reconcile trial balance and counts, test sample permissions, reapply approved deletions, then document recovery duration and gaps. No real customer launch where contractual recovery needs are unmet.

## 36.6 Cost guardrails and alternatives

A standard personal Google account typically includes **15 GB shared by Drive, Gmail and Photos**, not 15 GB dedicated to the product. Existing usage, deleted items, account policies and Workspace arrangements affect space. A full account may disrupt email as well as uploads. Measure actual free space at onboarding; do not provision duplicate accounts to bypass limits. Check developer and society quotas separately. Example: 1,000 documents averaging 2 MB use about 2 GB before versions and backups. Eleven 200 MB archives use roughly 2.2 GB per society; six societies would consume approximately 13.2 GB on the developer account alone. Prefer scoped retention and independent society-held backups, not unlimited central replication.

Internal defaults: warn at 70% total usage, escalate at 85%, stop optional managed uploads at 90% or less than 1 GB remaining, whichever comes first. Unknown usage requires custodian review before bulk jobs. Free-tier API limits and storage limits are distinct. Verify current Drive API terms, request allowance, OAuth publishing and provider quotas before automation. External OAuth testing grants for Drive may expire after seven days; do not rely on a testing grant for unattended backups. No paid billing tier, scanning subscription, connector purchase or storage upgrade without explicit approval.

| Option                                                                | When suitable                                                             | Limitation                                                                                     |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Society Drive with manual references                                  | Default zero-integration pilot                                            | Society manually maintains access and recovery. Not for strict in-app-only access.             |
| Connected society Drive                                               | Automated placement and inventory after validation                        | Consent, ownership, API usage, revocation and transfer overhead.                               |
| Existing society Workspace Shared Drive or existing approved OneDrive | Society already owns a suitable environment                               | Check actual entitlements and sharing; separate connector approval. Not universally free.      |
| Supabase Free private Storage                                         | Explicitly approved small segregated files with tested RLS and processing | Shared quota, egress and recovery costs. Disabled by default; never silently used as overflow. |
| Existing encrypted offline media                                      | Independent backup without another cloud plan                             | Requires existing equipment, rotation, physical protection and restore checks.                 |
| Metadata only with printed/offline originals                          | No eligible cloud storage, consent or scanning                            | No hosted binaries. Show who holds originals and how to request them.                          |

## 36.7 Implementation contract and tests

Extend M06, M08, M56, S01, S04 and S05 without adding a paid module. Add `storage_connections` (society, mode, provider, opaque account identity, connection reference, root ID, state, health, quota observation), `storage_custodians` (role, grant and review dates), `document_versions` (document, provider file ID, version, bytes, hash, validation, visibility, retention), `storage_reviews`, `backup_runs`, `backup_items` and `restore_drills`. Store a managed connection reference, never OAuth credentials in application tables. Composite society keys, default-deny RLS and explicit resource-level grants apply. Enforce one active primary location per category and a unique provider file binding across societies. Separate platform backup metadata from society-facing records.

Scoped action proposals under section 13: `GET S/storage/status`, `POST S/storage/manual`, `POST S/storage/connect`, `POST S/storage/verify`, `POST S/storage/disconnect`, `POST S/documents/{id}/versions`, `GET S/documents/{id}/content`, `POST S/storage/migration-preview`, `POST S/backups/attest`, `POST S/restores/record`. Never accept arbitrary provider file IDs as proof of access. Scope all jobs by society, connection version, current permission and purpose. A disconnected grant stops pending jobs. Backups and exports require separate approval and audit.

| Test | Pass condition                                                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| ST01 | Entering an email alone leaves storage unconnected. Declining Drive leaves text workflows available.                                             |
| ST02 | Two societies with identical folder names cannot read or bind each other's documents. Wrong account blocks activation.                           |
| ST03 | A test upload belongs to the approved society identity, not the developer, resident or staff uploader.                                           |
| ST04 | Full account, expired consent or unavailable scanning does not create a false success, public share, automatic charge or copy elsewhere.         |
| ST05 | A moved, missing or modified signed document enters review. Repeating an upload does not duplicate bytes or metadata.                            |
| ST06 | An outgoing officer loses app access; independent Google access is separately removed and attested. Pending items remain visible until verified. |
| ST07 | A backup can be recovered without the original Google account. Restored document bytes match the manifest. Cross-society access stays denied.    |
| ST08 | Disconnect leaves original society-owned files intact. Export and retention exceptions are recorded.                                             |
| ST09 | A restricted category unavailable under the owner trust model is blocked, even if the user has an eligible subscription.                         |
| ST10 | A common blank template remains unchanged after a society creates and fills its own copy. No filled content reaches the common library.          |

**Build order:** B00–B02 remain synthetic and offline from Drive. B04 defines metadata, recovery ownership and policies. B05 captures the society email, named custodian and storage choice. B06 adds manual restricted references, health attestation and succession checklist. Connected automation is a separate approval gate after testing ownership, consent, scope, security, cost and recovery. No Google or storage connection is required to build the demo.

**Official references:** [Google account storage](https://support.google.com/googleone/answer/9004014), [Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [file ownership](https://developers.google.com/workspace/drive/api/guides/transfer-file), [Drive API usage limits](https://developers.google.com/workspace/drive/api/guides/limits), [OAuth token expiration](https://developers.google.com/identity/protocols/oauth2#expiration), [Supabase backups](https://supabase.com/docs/guides/platform/backups). Revalidate at implementation and before live rollout.

<a id="section-37"></a>

# 37. Change society Google Drive

**SocietyOS 3.2 · Essential · M06, M08, M56 · Proposed**

Settings → Documents & storage → **Change Google Drive**. Available after onboarding, without recreating the society or changing its login, billing contact, members, invoices or developer backup destination. Show the current masked account, role, capacity or last manual check, oldest dependent record, file count and outstanding migration issues. Editing a contact email never switches storage. If Google confirms the same stable account and root after a rename, revalidate access and refresh the label without copying files.

## Choose what happens to existing files

| Choice                     | Best for                                                       | What happens                                                                                                                                                                                       |
| -------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **New files only**         | Old account is nearly full but will stay under society control | Send new uploads and new versions to the new Drive. Keep prior versions mapped to the old Drive. SocietyOS treats it as read-only; this does not restrict the Google owner. It frees no old space. |
| **Move all managed files** | Replacing or retiring an account                               | Copy the registered files and retained versions to the new account, verify them and switch their references together. Do not delete originals. Unregistered personal Drive content is excluded.    |

Show the consequence before confirmation: **“You must keep the old account accessible while any documents still depend on it.”** Allow a later migration from each archive. One current write destination per society and category; multiple historical locations supported. Never switch accounts automatically on quota exhaustion. No silent use of the developer’s Drive.

## Approval and transition

1. A current authorised custodian opens a change request with reason, mode, scope and intended date. Notify the existing custodian and committee via established channels. Require a different authorised committee approver before activation. A platform support user cannot redirect files. Recheck authority on resume and cutover; invalidate approval if the destination, mode or scope changes.
2. Keep the old connection active. Register the destination as pending under the same society. Require independent Google consent in connected mode, or documented custodian verification in manual mode. Check account and root ownership, recipient access, public sharing, available space and a harmless test document. Block a destination already bound to another society. Never ask for a password.
3. Show a preview: source and destination, number and size of versions, missing or restricted items, unsupported formats, quota headroom, affected audiences and whether the old account can be retired. Unknown size or quota requires manual verification. If the entire set will not fit, block full migration and offer new files only with explicit approval.
4. **New files only:** drain pending writes, atomically change the active write location and preserve every old reference. If the old account is already unavailable, require a documented exception and recovery owner; label historical records unavailable rather than migrated. New uploads can resume once the destination is validated. No retirement sign-off until every dependency is resolved.
5. **Full migration:** inventory all in-scope versions including historical locations selected for retirement. Stage private copies under destination ownership. Do not merely move a shared folder or create shortcuts; verify storage attribution. Rebuild only approved access, not stale sharing. Leave originals authoritative until verification. During final reconciliation pause affected uploads, finish in-flight writes, compare all changes since inventory and recopy changed versions. If external changes cannot be reconciled, stop and request review. Other society functions remain available.
6. Verify each file’s destination ownership, permissions, source version, byte count and checksum where available. Google-native documents may have different IDs, revision histories, links and comments; require explicit fidelity review and retain the source when required. An exported PDF is not automatically an equivalent replacement. Missing, unsupported or disputed versions block full completion. Do not promise to update Google URLs previously shared outside SocietyOS.
7. Commit verified location mappings and the new write target in one version-checked transaction. Keep stable SocietyOS document links, original dates, relationships, audit and retention rules. Test access for intended and excluded users. Notify the committee and record counts, exceptions, approvals and timestamps in a downloadable handover report. Review any society-held backup destination separately.
8. Show dependent file and job counts before retiring a source. Block ordinary disconnection while records, holds requiring originals, pending jobs or recovery procedures still depend on it. Never obstruct an owner revoking consent in Google; mark affected files unavailable and start recovery. After a signed review and verified independent backup, allow disconnect without deletion. Any later disposal is separately authorised under section 36.

## Pilot versus automation

**Manual pilot:** the custodian copies files in Google Drive, checks ownership and access, and supplies an old-to-new mapping against exported SocietyOS version IDs. Validate the mapping for missing, duplicate and out-of-scope rows. Require dated verification and reviewer sign-off. Label this “Manually verified”, not API-verified. Do not claim automatic upload routing in manual mode: display the new destination for new references and require custodian confirmation. No paid integration required.

**Connected mode:** enable automated migration only when both independent grants, required file access, capacity, safe processing and cost limits have been demonstrated. Scope access to registered, approved files. Use resumable batches and per-version checkpoints. Show pending, copied, verified, failed and remaining bytes. Pause on revoked consent, quota exhaustion or provider limit. Retry only unfinished items after rechecking the source and destination. No temporary developer Drive or permanent extra application storage.

## Recovery and data contract

- Keep a stable document version ID separate from its storage locations. Add `document_locations` with society, version, connection, provider file ID, verification evidence and status; one authoritative location per version. Keep staged and retired locations separate. `storage_switches` records mode, source set, destination, expected configuration revision, scope, approvals and state. `storage_switch_items` records source revision, proposed location, outcome and retry count. Only one open switch per scope. All lookups and background work enforce society and current permission boundaries.
- States: draft → destination verified → previewed → approved → staging if needed → final checks → switched → reviewed. Branches: paused, cancelled before cutover, recovery required. Archive-only switches remain visibly dependent on their source. Persist audit events without live sharing links or credentials.
- Before cutover, cancellation leaves the original mappings intact. Review and remove only authorised staged copies. After cutover, do not simply restore an old pointer: inventory new writes, preserve every version and run a separately approved reverse transition. If the old account is full, leave new writes on the healthy destination or pause uploads.
- If the old account is lost, use authorised Google recovery or restore independent verified copies into the new account. Never reconstruct files from metadata alone. Report missing files by record and responsible officer. A successful change of destination does not imply successful recovery.

## Acceptance scenarios

| ID   | Expected result                                                                                                                                 |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| SW01 | Changing the contact email alone changes no storage location. Renaming the same confirmed account creates no duplicate documents.               |
| SW02 | A society with 800 prior versions switches new files only. All 800 remain mapped to A; version 801 goes to B. A cannot be marked retired.       |
| SW03 | After A → B → C, an authorised resident can still open permitted versions on each available Drive using the same SocietyOS links.               |
| SW04 | A failed copy, insufficient destination space or unresolved ownership blocks full cutover. Resume does not create duplicate versions.           |
| SW05 | An invoice added during staging is included before full cutover. An old worker cannot write to a retired destination.                           |
| SW06 | A cross-society destination, self-approval or expired officer authority blocks activation. A copied confidential file is not made public.       |
| SW07 | Loss of A allows an approved future-only switch to B with a visible recovery case. Missing originals are not reported as recovered.             |
| SW08 | Full migration preserves all approved versions and permissions. Source retirement deletes no originals. A reverse change retains later uploads. |
| SW09 | Manual mapping with a missing version fails validation. Successful manual review is clearly distinguished from automated verification.          |

**Operating register extension · OP091 · Ad hoc · Secretary and storage custodian:** On capacity warning, account replacement or ownership change, review options, approve the destination, reconcile files, test access and record remaining dependencies. Evidence: signed switch report. Escalate missing documents or unresolved permissions to the committee recovery owner.
