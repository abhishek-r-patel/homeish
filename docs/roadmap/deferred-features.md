# Deferred Features

This register records capabilities that are outside the current pilot scope. Do not add providers, packages, environment variables, database columns, placeholder implementations, or generic abstractions for these items unless the owner explicitly brings them back into scope.

## Deferred from the pilot

| Capability                                                                               | Pilot status | Repository status and guardrail                                                                                                                                                          |
| ---------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WhatsApp messaging and WhatsApp OTP                                                      | Deferred     | No active implementation or provider package was found. Do not add a provider or placeholder.                                                                                            |
| SMS messaging and SMS OTP                                                                | Deferred     | No active implementation was found. Supabase CLI configuration has SMS disabled; do not enable it or add a provider.                                                                     |
| Phone-based authentication                                                               | Deferred     | Phone fields used for profiles or society workflows are not authentication. Keep sign-in email-based.                                                                                    |
| Native-app push and new notification providers                                           | Deferred     | Keep existing optional browser alerts under [D-127: Optional browser alerts](../PRD.md#d-127). They are not guaranteed delivery or an SOS channel.                                       |
| Clerk, Auth0, Twilio, Ably, Pusher, or another authentication, email, or realtime vendor | Deferred     | Supabase Auth, Brevo, and Supabase Realtime remain the approved services. Do not add alternate providers or provider abstractions.                                                       |
| Redis, Kafka, Kubernetes, or a separate queue/cache service                              | Deferred     | The current application uses PostgreSQL and existing hosting capabilities. Reconsider only for a demonstrated pilot requirement and after owner approval.                                |
| Datadog, New Relic, or another paid monitoring service                                   | Deferred     | Continue using Sentry and existing hosting/database monitoring. No paid monitoring service is approved.                                                                                  |
| Payment processing or payment gateway                                                    | Deferred     | The current billing flow records direct society UPI payments for later admin confirmation; it does not process or move money. Do not add gateway SDKs, webhooks, or payment credentials. |
| Paid infrastructure for hypothetical future scale                                        | Deferred     | Prefer existing free tiers for the pilot. A paid service requires a demonstrated need, cost estimate, free alternative, and explicit approval.                                           |
| Additional email, authentication, or realtime providers                                  | Deferred     | Keep the current providers; no fallback or placeholder provider should be added.                                                                                                         |

These are scope decisions, not a commitment to implement later. Reconsider an item only when pilot evidence shows a concrete need and the owner approves the scope, privacy/security impact, operational burden, and any cost.

**Competitor check ([D-98](../PRD.md#d-98), clarified by [D-127](../PRD.md#d-127)):** keep payment processing, native-app push, SMS/WhatsApp providers and offline guard operation deferred. Revisit payment processing first after the pilot, with a cost estimate and a free alternative. [P62](../IMPLEMENTATION_PLAN.md#p62) delivered guest pass sharing, light/dark choice and Call gate.

The approved expansion modules (PRD D-38, Section 5.10; IMPLEMENTATION_PLAN P16–P33) are designed within these boundaries. For example, SOS uses in-app and Realtime alerts only, and expenses, events and the marketplace do not move money.

## Deferred product ideas

<a id="competitor-migration"></a>

### Migration from competing society apps

**Status: deferred by the owner — [D-107: Competitor-specific migration](../PRD.md#d-107).** Do not schedule a switching wizard, ADDA, Mygate or NoBrokerHood import presets, vendor-specific column mapping, migration comparisons or batch rollback tooling. Reconsider only on an explicit owner request. The reference proposals (including Qwen IMP-01) are not build instructions.

This does not change [P56's existing Homeish CSV templates](../IMPLEMENTATION_PLAN.md#p56-3), validation, previews, all-or-nothing imports or opening-dues lock. [P78 bank-statement entry assistance](../IMPLEMENTATION_PLAN.md#p78) is on beta/TestDB for Accounts reconciliation, not competitor migration. Ordinary onboarding, society exports, backup recovery and database migrations are separate concerns. See [the feature expansion overview](../IMPLEMENTATION_PLAN.md#overview-connected).

### Regional interface languages

**Status:** deferred 2026-11-23 (PRD D-90). English and Hindi are the only implemented interface languages. Gujarati, Kannada, Tamil, Telugu and Bengali (Bangla) may be considered as possible future Pro languages if enough societies show interest and are willing to pay for them.

The licensed Noto Sans font files are staged as future assets only. There are no translations, selectors, profile choices, plan rules, society settings, database changes or enabled UI for these five languages. Treat each language as unavailable; do not show it as coming soon inside a current product screen or imply a release date.

Reconsider this only when society demand justifies it and the owner separately approves pricing/plan treatment, translation scope, owner language review, accessibility and device acceptance, technical design and implementation work. There is no numeric demand threshold or delivery commitment.

### Multi-society overview and operators (was P34)

**Status:** deferred 2026-11-17 (PRD D-65, P5-7). The owner is not sure it is needed. Nothing is built, and no database, route or role exists for it. People who belong to several societies already use the existing society switcher. Bring this back only on an explicit owner decision, then re-plan it from the options below.

**Who is involved today.** Admins manage their own society. Committee access varies by action: for example, members can publish notices but cannot record payments. See the [permission matrix](../PRD.md) (§8.2), including review permissions that require additional conditions. The developer checks errors and logs when an admin or user reports a problem. There is no "operator" role today.

**Scope options considered.** Rough estimates only, made before any detailed design:

| Option                                         | What it means                                                                                                                                                                                                                                | Rough effort                                                      |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| A. Basic overview                              | Existing admins/committee members with several societies see each society's name, status and enabled modules on one page.                                                                                                                    | 2–3 hours                                                         |
| B. "My societies" overview (latest preference) | Option A plus totals for each society (see the list below). Read-only, totals only, no names or phone numbers. Only societies where the person is already an active admin or committee member. Opening a society uses the existing switcher. | 5–6 hours                                                         |
| C. Outside operator accounts                   | A management company or builder gets an operator account, created by the developer. Each society's admin must consent and can revoke access at any time. Operators see the overview totals only.                                             | Not estimated; needs a new role, consent flow and security review |
| D. Operators with read-only admin screens      | Option C plus read-only access to each consenting society's admin screens.                                                                                                                                                                   | 12+ hours; touches almost every permission check                  |

Owner's decisions so far: an earlier answer chose B, C and D together ("both, with read-only admin screens for operators"). Later, the owner said outside operators are not needed and preferred B. The whole item was then deferred. Treat B as the starting point if this returns.

**Figures the owner selected for option B:** flat and resident counts; pending visitor, community-post/listing and request approvals; open service requests and complaints; billing due and collected this month; enabled modules; open SOS alerts; visitor count today; plus society name and status.

**Open questions to answer before re-planning:**

1. Is there a real user who needs it? Examples include a person who is admin or committee in two or more societies, a property management company, or a builder handing over several societies. How many such users are there?
2. Is the existing society switcher enough, or do they need everything on one page?
3. Should committee members see the overview, or only admins?
4. If outside operators come back (C/D), who creates them, and does each society's admin have to approve and be able to revoke access? Is access logged and visible to the society admin?
5. What may an operator see: totals only, or read-only admin screens that include residents' personal details? Personal data shown across societies needs a privacy review.
6. Does any of this change billing or what a society pays?
7. Which figures matter most if only some are built first? Should a module that is off show "not enabled", never zero? What should a failed count show?

**Guardrails if revived:** reuse the existing memberships and switcher; check access separately for each society on every read; do not bypass tenant isolation with privileged database access; get a database-safety review before release.

**Related, not a revival:** [P60](../IMPLEMENTATION_PLAN.md#p60) delivered a developer-only usage overview with counts per society in each deployment (LOG-10). This does not grant admins cross-society access.

### Child exit alert

**Status:** removed from the plan 2026-11-26 (PRD D-98). The owner is not sure it is useful. Nothing is built, and no database table, route or setting exists for it. MyGate and NoBrokerHood offer it.

The idea: a parent lists a child of the flat and turns on "Tell me when they leave"; when a guard records that child going out, the flat's approvers get an in-app and live alert. It would store children's details, so if it returns it needs a privacy check, the least data needed (for example first name and an optional photo), a set deletion period for exit records, and an owner decision on whether the guard waits for a parent's OK. Alerts would stay in-app and Realtime only (D-41).

### More "done" screens (from P58)

**Status:** deferred 2026-11-25 (PRD D-96). P58.2 adds done screens only after an admin publishes a notice and after an admin generates bills. The owner will decide later whether these other actions also get one:

- a resident approves a visitor;
- an admin records a payment;
- a resident raises a request;
- a resident submits a payment reference.

Reconsider after owner review of the two P58 done screens on beta. Each would use the same Result screen pattern (DESIGN 6.11) and must not repeat the action on refresh.

## Historical pilot decision

[D-127: Optional browser alerts](../PRD.md#d-127) resolves the Web Push question in the [Phase 1 audit](../audits/pilot-readiness-audit.md). That audit describes the repository at the time, not current availability or live readiness.
