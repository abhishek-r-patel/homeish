# UAT script (P10.7)

Run this script on the beta demo (`https://demo-beta-homeish.vercel.app`)
against `homeish-testdb` before owner sign-off or any real-society enablement.
Use synthetic data only. Record each step as Pass, Fail (with the reference ID
or a screenshot) or Not run. Hosted six-role Auth smoke and the Admin/Resident
entry smoke pass; the full owner UAT remains open.

## Setup

> Open `https://demo-beta-homeish.vercel.app`, choose a society and use
> **Try as**. Do not create a society or invent accounts. Email-code sign-in,
> delivered email and phone push are intentionally not part of this demo;
> test those separately on an approved real-address UAT account and mark the
> demo row **Not run**.

1. **Reset.** Open the beta developer portal and use **Reset now**, or run
   `scripts/demo-reset.mjs` through the testdb profile. Confirm the dialog and
   wait for the schedule card to show **succeeded**.
2. **Primary society.** Use **Green Meadows Residency** in Bangalore for every
   feature. It has 50 flats, English first and all released modules.
3. **Limited society.** Use **Gulmohar Apartments** in Pune for Hindi and the
   switched-off-module experience. It has 30 flats, Hindi first, Visitors,
   Deliveries, Billing, Service requests and Language Support only.
4. **Roles.** Start on the demo picker and choose Admin, Committee member,
   Resident (owner), Tenant, Guard or Housekeeping supervisor. Use a
   separate browser profile or sign out before changing roles.
5. **Evidence (owner, 2026-12-09).** For each module, capture the key moments
   of each role's journey (about 4–8 screenshots): the starting screen for
   each role that uses the module, the form or action screen, the result, one
   empty or error state where the module has one, and every failure. Capture
   Resident, Tenant, Guard and Housekeeping screens at phone width and Admin
   and Committee screens at desktop width. Save them in
   `docs/uat-screenshots/p67/<module-key>/`, numbered in journey order (for
   example `01-resident-list.png`), and link the folder from the module
   progress tracker. Screenshots support the written results but do not
   replace them.

### Seeded role and record index

| Use this for                | Seeded value                                                                   |
| --------------------------- | ------------------------------------------------------------------------------ |
| Main resident/admin society | Green Meadows Residency, slug `green-meadows`                                  |
| Hindi/limited society       | Gulmohar Apartments, slug `gulmohar`                                           |
| Main flat                   | `A-01A`                                                                        |
| Second flat                 | `A-01B`                                                                        |
| Main resident               | `Demo Resident 1` / fixed **Resident (owner)** Try-as account                  |
| Main tenant                 | fixed **Tenant** Try-as account                                                |
| Individual gate accounts    | Demo Guard 1–4 in Green Meadows                                                |
| Shared gate account         | Gulmohar Guard 1–4 picked by name                                              |
| Visitor                     | `Demo Visitor 1–6` and pre-approved demo visitors                              |
| Delivery                    | `Demo Delivery 10–15`                                                          |
| Billing                     | `Demo Maintenance 1–5`, `DEMOUPI1–3`                                           |
| Request                     | `Demo service request 1–7`                                                     |
| Staff / stock               | `Demo Maintenance Worker`, `Demo Floor Cleaner`                                |
| Notice / amenity            | `Demo water-tank maintenance`, `Demo Clubhouse`                                |
| Billing books               | `Demo Operations Bank`, `Demo Repairs`                                         |
| Private file                | `Demo private committee brief`                                                 |
| Parking / meter / asset     | `Demo Car Slot 1`, `Demo Water Meter 1`, `Demo Lift Active`                    |
| Poll / meeting / event      | `Demo poll <status>`, `Demo meeting <status>`, `Demo community event <status>` |
| Community                   | `Demo Garden Group`, `Synthetic community post *`                              |
| Major works                 | `Demo major work <status>`                                                     |

## Core platform

| #   | Role      | Step                                                                                                                                               | Expected                                                                                          |
| --- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| C1  | Developer | Sign in with password and authenticator code; open Health                                                                                          | Health shows all checks green                                                                     |
| C2  | Resident  | Register with a wrong society code                                                                                                                 | Clear error; no account linked to the society                                                     |
| C3  | Admin     | Review the seeded pending `pending.green-meadows@demo.homeish.invalid` registration, approve it, then reject a newly raised synthetic registration | Status, audit and resident feedback match                                                         |
| C4  | Resident  | Household: view members of the unit                                                                                                                | Only own unit shown                                                                               |
| C5  | Resident  | Open an admin URL (`/admin/billing`) directly                                                                                                      | No-access page, not data                                                                          |
| C6  | Any       | Profile: change font preference, copy session ID, sign out                                                                                         | Preference persists after sign-in; sign-out ends the session                                      |
| C7  | Admin     | Settings: disable Deliveries, then re-enable                                                                                                       | Nav item and Home card disappear and return without layout gaps                                   |
| C8  | Any       | Public homepage: switch from Light to Dark, reload, then switch back                                                                               | Theme and matching screenshot previews persist; only Light and Dark are offered                   |
| C9  | Any       | Profile: choose Light, Dark and Same as my phone in turn; reload after each; when available, change the device theme while following it            | Explicit choices persist; Same as my phone follows the device; no database preference is created  |
| C10 | Resident  | On Home or Visitors, select Call gate for a saved gate number                                                                                      | Device dialler opens with the selected number; do not place a call                                |
| C11 | Any       | Public homepage: watch the role gallery, switch to Admins then Guards, use Next, enlarge a screenshot and close it; enlarge each hero image too    | Gallery advances only while visible and stops after interaction; enlarged image matches the slide |
| C12 | Any       | Public homepage: in Problems Homeish Solves, drag one card's divider, then use the arrow keys on another                                           | All five problems show; each divider moves on its own and starts in the middle                    |
| C13 | Any       | Public homepage on a laptop, Light then Dark: look at the header logo, the hero actions and the screenshot card; then open the enquiry form        | Mark spans name and tagline; one action row; card as tall as the text; "(required)" shown once    |

## Visitors

| #   | Role     | Step                                                                    | Expected                                                                                                                                                                              |
| --- | -------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1  | Resident | Pre-approve a visitor for today; test Share and Copy on the active pass | A six-digit code is shown; Share opens the device share sheet where supported; Copy confirms; the message has the visitor, society, validity window and code, with QR where supported |
| V2  | Guard    | Check in with that gate code                                            | Visitor checked in; resident is notified                                                                                                                                              |
| V3  | Guard    | Log a walk-in for `A-01A` with a photo                                  | Resident 1 sees an approval request live, without refreshing                                                                                                                          |
| V4  | Resident | Approve the walk-in; repeat with a second walk-in and deny it           | Guard sees Approved / Denied with the time                                                                                                                                            |
| V5  | Resident | Save a frequent visitor; pre-approve from the frequent card; remove it  | Gate code issued; removed visitor no longer listed                                                                                                                                    |
| V6  | Guard    | Check the visitor out                                                   | Status Checked out; history shows entry and exit times                                                                                                                                |
| V7  | Resident | Try to see visitors of `A-01B`                                          | Not visible                                                                                                                                                                           |
| V8  | Admin    | Visitors dashboard and export                                           | Counts match steps above; CSV opens cleanly in a spreadsheet                                                                                                                          |
| V9  | Guard    | Turn on airplane mode and try an action                                 | Offline banner tells the guard to call the resident; no data lost                                                                                                                     |

## Deliveries

| #   | Role     | Step                                                                    | Expected                                                   |
| --- | -------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| D1  | Resident | Pre-announce a delivery for the next two hours                          | Listed as expected; guard sees it on the Deliveries screen |
| D2  | Resident | Pre-announce a window longer than 24 hours                              | Rejected with a clear message                              |
| D3  | Guard    | Log a parcel for `A-01A` with a photo                                   | Resident 1 is notified; parcel shows Pending response      |
| D3a | Resident | Choose Leave at gate; after the guard logs a second parcel, choose Deny | Guard sees Left at gate / Denied live                      |
| D4  | Guard    | Mark the left-at-gate parcel as collected                               | Status Collected with time; resident history updated       |
| D5  | Resident | Cancel a pre-announcement                                               | Disappears from the guard's list                           |
| D6  | Admin    | Deliveries dashboard                                                    | Counts match                                               |

## Billing

| #   | Role     | Step                                                                    | Expected                                                                 |
| --- | -------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| B1  | Admin    | Add a fixed and a per-area charge; set synthetic UPI payment details    | Saved; preview shows the QR and UPI ID                                   |
| B2  | Admin    | Generate bills for the current month; preview first                     | Preview totals match; one bill per unit; regenerating does not duplicate |
| B3  | Resident | Open the bill; download or print it                                     | Amount, due date and charge lines are correct                            |
| B4  | Resident | Record a UPI payment with a reference                                   | Shows Awaiting confirmation                                              |
| B5  | Admin    | Confirm the payment; reject a second test payment with a reason         | Receipt issued for the first; resident sees the rejection reason         |
| B6  | Admin    | Add a fine and a waiver to `A-01B`                                      | Unit ledger and balance update correctly                                 |
| B7  | Admin    | After the due date (or with the daily job), check late fee and reminder | Late fee applied once; resident gets one overdue notification            |
| B8  | Admin    | Export bills and payments                                               | CSV totals match the screen; no cell starts with `=`, `+`, `-` or `@`    |

## Service requests

| #   | Role           | Step                                                | Expected                                                    |
| --- | -------------- | --------------------------------------------------- | ----------------------------------------------------------- |
| R1  | Resident 1     | Raise a private Plumbing request with a photo       | Request number shown; admin sees it as Open                 |
| R2  | Resident owner | Raise a common-area request (for example lift)      | Visible to the Tenant Try-as account                        |
| R3  | Tenant         | Upvote the common-area request; sort by votes       | Count increases once; cannot vote twice; sort puts it first |
| R4  | Admin          | Assign, comment, then resolve the private request   | Resident sees each update and is notified                   |
| R5  | Resident owner | Reopen or rate the resolved request                 | State and rating saved                                      |
| R6  | Tenant         | Try to open the owner account's private request URL | Not found / no access                                       |
| R7  | Admin          | Requests dashboard                                  | Category counts and averages match                          |

## Staff

| #   | Role  | Step                                                                                              | Expected                                             |
| --- | ----- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| ST1 | Admin | Open `Demo Maintenance Worker`, then review its pending, active, rejected and inactive unit links | Every state and the right audit history are shown    |
| ST2 | Admin | Mark Present, Absent and Leave on separate seeded attendance dates                                | Each status saves once and the monthly count updates |
| ST3 | Guard | Open the staff gate view and select the active staff member                                       | Only gate-appropriate details are visible            |

## Housekeeping

| #   | Role                    | Step                                                                 | Expected                                               |
| --- | ----------------------- | -------------------------------------------------------------------- | ------------------------------------------------------ |
| H1  | Housekeeping supervisor | Open `Demo Floor Cleaner` and compare in, out and adjustment history | Running stock is correct and history stays append-only |
| H2  | Admin                   | Review the retired `Demo Retired Mop`                                | It is visible in history but not available for new use |
| H3  | HK supervisor           | Try Gulmohar's Housekeeping page                                     | Module-disabled page; Service requests still work      |

## AMC and assets

| #   | Role      | Step                                                      | Expected                                                                         |
| --- | --------- | --------------------------------------------------------- | -------------------------------------------------------------------------------- |
| A1  | Admin     | Compare expired, current and upcoming demo lift contracts | Dates, expiry state and reminder windows agree                                   |
| A2  | Committee | Open the current contract's `Demo Technician` visit       | Visit is read-only with its synthetic summary                                    |
| A3  | Admin     | Open active, repair and retired rows under **Demo Lifts** | `Demo Lift Active`, `Demo Lift Repair` and `Demo Lift Retired` show their states |
| A4  | Admin     | Add and remove a synthetic maintenance entry              | Asset history and audit record update without changing the asset                 |

## Notices and communication

| #    | Role     | Step                                                   | Expected                                               |
| ---- | -------- | ------------------------------------------------------ | ------------------------------------------------------ |
| NTC1 | Resident | Open `Demo water-tank maintenance` from Notices        | English notice is published and read state is recorded |
| NTC2 | Admin    | Open the Hindi withdrawn notice and its block audience | Withdrawn state and Demo Block A audience are retained |
| NTC3 | Admin    | Create a notice for owners, then withdraw it           | Publish/withdraw and audience rules agree              |

## Amenities

| #   | Role     | Step                                        | Expected                                           |
| --- | -------- | ------------------------------------------- | -------------------------------------------------- |
| AM1 | Resident | Open the confirmed `Demo Clubhouse` booking | Date, guest count and no-fee state are shown       |
| AM2 | Admin    | Open the second cancelled booking           | Cancellation time, actor and reason remain visible |
| AM3 | Resident | Try an overlapping booking                  | Availability blocks the overlap clearly            |

## Directory and privacy

| #    | Role     | Step                                                  | Expected                                                               |
| ---- | -------- | ----------------------------------------------------- | ---------------------------------------------------------------------- |
| DIR1 | Resident | Review the fixed A-01A directory preference           | Name and phone are hidden while unit visibility follows the seed       |
| DIR2 | Admin    | Compare active `KADEMO0001` and inactive `KADEMO0002` | Both states are visible; only the active registration can be allocated |
| DIR3 | Admin    | Open the active and inactive emergency contacts       | Invented numbers appear only to permitted roles                        |

## Accounts and expenses

| #    | Role      | Step                                                   | Expected                                                       |
| ---- | --------- | ------------------------------------------------------ | -------------------------------------------------------------- |
| EXP1 | Admin     | Open `Demo Operations Bank` and `Demo Repairs`         | Opening balance and category totals agree with seeded expenses |
| EXP2 | Committee | Review pending, posted and rejected synthetic expenses | Decision fields and totals match each state                    |
| EXP3 | Admin     | Export the expense report                              | CSV totals match, with spreadsheet-formula protection          |

## Tenancy and documents

| #    | Role      | Step                                                               | Expected                                                             |
| ---- | --------- | ------------------------------------------------------------------ | -------------------------------------------------------------------- |
| TEN1 | Admin     | Open the five non-completed `Demo Move Tenant` rows                | Awaiting consent, review, approved, rejected and cancelled are shown |
| TEN2 | Admin     | Open a completed tenant move from the occupied Green Meadows flats | Completion history and active occupancy agree                        |
| DOC1 | Committee | Open `Demo private committee brief`                                | Allowed and downloadable through the private-file boundary           |
| DOC2 | Resident  | Try the same document URL                                          | Access denied; no path or content is exposed                         |
| DOC3 | Admin     | Archive then view an earlier document version                      | Version history is retained; no permanent file is overwritten        |

## Parking

| #   | Role     | Step                                                     | Expected                                                     |
| --- | -------- | -------------------------------------------------------- | ------------------------------------------------------------ |
| PK1 | Admin    | Open `Demo Car Slot 1` and its synthetic allocation      | Slot, unit and active allocation agree                       |
| PK2 | Resident | Review waiting, fulfilled and cancelled parking requests | Each lifecycle state is shown once with the right close data |
| PK3 | Guard    | Use vehicle lookup for `KADEMO0001`                      | The active invented vehicle and parking context appear       |

## Emergency SOS

| #    | Role     | Step                                            | Expected                                                   |
| ---- | -------- | ----------------------------------------------- | ---------------------------------------------------------- |
| SOS1 | Resident | Open raised and cancelled synthetic alerts      | Resident can see their own unit alerts and cancel state    |
| SOS2 | Guard    | Review acknowledged and closed synthetic alerts | Acknowledgement and closure details are visible            |
| SOS3 | Admin    | Open `Demo gate desk` contact                   | Invented contact is read-only in the society settings view |

## Vendors and purchasing

| #    | Role      | Step                                                                    | Expected                                            |
| ---- | --------- | ----------------------------------------------------------------------- | --------------------------------------------------- |
| VEN1 | Admin     | Open `Demo Works Contractor` and its rating                             | Synthetic vendor and private certificate are listed |
| VEN2 | Committee | Review the draft, submitted, approved, rejected and cancelled purchases | Every state, quote and decision actor is available  |
| VEN3 | Committee | Verify the approved request's approval row                              | The raiser cannot be the approver                   |

## Patrol and metering

| #    | Role     | Step                                                                          | Expected                                            |
| ---- | -------- | ----------------------------------------------------------------------------- | --------------------------------------------------- |
| PAT1 | Guard    | Scan/enter checkpoint `DEMG42`, then compare QR and typed scan rows           | Both methods appear without changing the checkpoint |
| PAT2 | Admin    | Review open and closed patrol incidents and the handover note                 | Resolution and acknowledgement remain append-only   |
| MTR1 | Admin    | Open `Demo Water Meter 1` and compare approved, pending and rejected readings | Values, status and reviewer details agree           |
| MTR2 | Resident | Try to view or add a resident reading for the wrong flat                      | Access is limited to that resident's unit           |

## Home services

| #   | Role     | Step                                                 | Expected                                                     |
| --- | -------- | ---------------------------------------------------- | ------------------------------------------------------------ |
| HS1 | Resident | Open approved `Demo Approved Plumber` and its rating | Provider and hidden synthetic comment visibility follow role |
| HS2 | Admin    | Review pending `Demo Suggested Electrician`          | Suggestion can be approved or rejected                       |
| HS3 | Admin    | Review rejected `Demo Rejected Painter`              | Synthetic review reason is retained                          |

## Polls and elections

| #   | Role      | Step                                                              | Expected                                     |
| --- | --------- | ----------------------------------------------------------------- | -------------------------------------------- |
| P1  | Admin     | Open draft, scheduled, active, completed and cancelled demo polls | Every state has the correct lifecycle fields |
| P2  | Resident  | Open an active poll and review the two made-up choices            | Selection and identity remain tenant-safe    |
| P3  | Committee | Review the completed poll result                                  | Final counts are read-only                   |

## Meetings

| #    | Role      | Step                                                               | Expected                                                 |
| ---- | --------- | ------------------------------------------------------------------ | -------------------------------------------------------- |
| MTG1 | Admin     | Open draft, scheduled, held and cancelled `Demo meeting` rows      | Every meeting state and its date fields agree            |
| MTG2 | Committee | Open the synthetic maintenance agenda for draft/scheduled meetings | Agenda is editable only where the workflow permits       |
| MTG3 | Resident  | Open the public held-meeting details                               | Only intended invitee and resolution information appears |

## Events

| #    | Role     | Step                                                            | Expected                                   |
| ---- | -------- | --------------------------------------------------------------- | ------------------------------------------ |
| EVT1 | Admin    | Open draft, published and cancelled `Demo community event` rows | Publish/cancel state fields are consistent |
| EVT2 | Resident | Open the published event and its synthetic Going RSVP           | RSVP, date, venue and unit scope match     |
| EVT3 | Resident | Change or withdraw the RSVP, then restore it                    | One active RSVP remains for the unit       |

## Community

| #    | Role     | Step                                                                     | Expected                                          |
| ---- | -------- | ------------------------------------------------------------------------ | ------------------------------------------------- |
| COM1 | Resident | Open `Demo Garden Group` and its synthetic posts                         | Visible group membership and feed load            |
| COM2 | Admin    | Compare pending, approved, hidden, rejected, removed and withdrawn posts | Each moderation state is distinct                 |
| COM3 | Resident | Browse the six seeded demo listings                                      | Listing state, contact and expiry rules are clear |

## Language and Hindi

| #     | Role     | Step                                                     | Expected                                                     |
| ----- | -------- | -------------------------------------------------------- | ------------------------------------------------------------ |
| LANG1 | Any      | Use the Gulmohar role picker and open Home               | Hindi profile preference and Hindi labels are used           |
| LANG2 | Resident | Switch to English, then back to Hindi                    | The normal switch works without changing the society         |
| LANG3 | Admin    | Turn Language Support off, refresh, then turn it back on | Hidden labels disappear and return without losing preference |

## Major works

| #   | Role      | Step                                                            | Expected                                                                                |
| --- | --------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| MW1 | Admin     | Open all `Demo major work <status>` rows                        | Planned, quoting, approved, in progress, on hold, completed and cancelled states appear |
| MW2 | Committee | Review an in-progress and on-hold row                           | Progress, reason and resume state are clear                                             |
| MW3 | Resident  | Open approved major-work details and the society budget summary | Read-only details are shown without internal scoring controls                           |

## Notifications, jobs and errors

| #   | Role      | Step                                                                                                       | Expected                                                                                                                             |
| --- | --------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| N1  | Resident  | Notifications inbox: open one, then Mark all read                                                          | Deep link opens the item; unread count clears                                                                                        |
| N2  | Resident  | **Not run in demo:** allow push and trigger a visitor approval request                                     | Mark Not run; demo notifications stay in-app                                                                                         |
| N3  | Admin     | In Structure, check a unit CSV with one bad row. Correct it, check again, save and open the import result. | The bad row shows its reason and blocks the whole save; after correction, all rows save together and the result is linked (CORE-43). |
| N4  | Developer | Health after the 18:30 UTC daily run                                                                       | Daily job fresh; no new critical errors                                                                                              |
| N5  | Any       | Open a broken link such as `/requests/00000000-0000-0000-0000-000000000000`                                | Friendly page with a reference ID                                                                                                    |

<a id="p67-everyday-uat--2026-12-09"></a>

## Everyday module UAT and hosted retest — 2026-12-09

The assistant ran the agreed everyday workflows on the beta demo using
synthetic records and the Admin, Committee, Resident, Guard and Housekeeping
roles. No real UPI payment was launched. Five functional findings were fixed
through PR #31, and the affected paths were retested on beta after deployment
and the approved TestDB migration.

| Module           | Assistant functional result                                                                                                                                                                                                                                                                                                                    | Hosted retest evidence                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Visitors         | **Pass.** Resident pre-approval, QR/manual code, frequent-visitor save/pre-approve/remove, cancellation, allow and deny passed. Guard creation, code validation, check-in and check-out passed. Admin search/filter, blacklist add/remove and settings save passed; Committee stayed read-only.                                                | [Visitor journey](./uat-screenshots/p67/visitor/)                 |
| Deliveries       | **Pass.** Resident preferences, expected delivery create/cancel, allow, leave at gate, deny and collect passed. Guard logging and timeout override passed. Admin search/filter and settings save passed; Committee stayed read-only.                                                                                                           | [Delivery journey](./uat-screenshots/p67/delivery/)               |
| Billing          | **Pass.** Resident bill, ledger, PDF, share and payment-reference validation passed; no real payment was made. Admin rejection, partial waiver and ledger audit passed; Committee stayed read-only. After the fix, waiver-only bills stayed Due, Cancel remained available, and one synthetic Maintenance bill was generated.                  | [Billing journey](./uat-screenshots/p67/billing/)                 |
| Service requests | **Partial.** Resident create-with-photo, filters, upvote/remove-upvote and comments passed. Housekeeping logged unit and common-area requests. Admin detail and lifecycle actions passed, and Committee stayed read-only. The Housekeeping form's Back control led to a missing page; that navigation is fixed locally and awaits beta retest. | [Service request journey](./uat-screenshots/p67/service-request/) |

**Findings resolved:** the admin request link now stays inside the admin shell; expired requester actions are hidden; waiver-only balances no longer count as payments; overdue resident delivery responses are no longer actionable; and demo resets restore an active synthetic Maintenance charge type. The original issue descriptions, local regression checks, GitHub gates and hosted retest results are recorded in the session's UAT checklist and the P67 status notes in IMPLEMENTATION_PLAN.md.

**Follow-up findings from journey evidence:** A future-starting visitor pass
said "expired" before its start time; the code now says "not valid yet". Billing
blocked an invalid UPI reference but exposed the validation pattern; it now
uses plain language. Those fixes are covered by focused unit tests. The
Housekeeping Service Requests Back control led to `/housekeeping/requests`,
which has no page. The shell now sends that control and breadcrumb to
`/housekeeping`, also with a regression test. All three message/navigation fixes
are local only; hosted beta retest is still required.

The P67 folders contain 7–8 journey screenshots per module across the relevant
phone and desktop roles. They are synthetic evidence, not proof that every
possible interaction has been tested; the written role-by-role outcomes remain
the functional record.

<a id="p67-core-operations-batch--2026-12-09"></a>

## Core, staff, housekeeping, notice and amenity UAT — 2026-12-09

The assistant ran the next P67 batch on the beta demo with synthetic data. The
developer-only MFA checks were excluded. Module switches and destructive
publishing actions were not used when the demo exposed no safe control or warned
that they would notify users.

| Module       | Assistant functional result                                                                                                                                                                                                                                                                                                                                                                                                                                  | Journey evidence                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Core         | **Partial.** Household showed only A-01A; the font preference persisted and was restored; public Light/Dark persisted through reload; the role gallery enlarged and closed; all five comparison sliders were usable; the enquiry form showed one "(required)" marker. A Resident opening `/admin/billing` still saw generic React `#441`, not a no-access page. Demo Admin could not disable/re-enable a module, and Profile had no session-ID copy control. | [Core journey and error](./uat-screenshots/p67/core/)       |
| Staff        | **Partial.** Admin showed the seeded active, pending-review and blocked society staff states. Guard loaded the staff gate workflow, but neither A-01A nor the seeded A-01B link exposed `Demo Maintenance Worker`, so gate-only details and check-in were not exercised. Committee Staff failed with React `#441` instead of showing a read-only page. Attendance controls were not exposed on the current Staff page.                                       | [Staff journey](./uat-screenshots/p67/staff/)               |
| Housekeeping | **Partial.** Green Meadows showed the current 13-litre cleaner stock, the retired 0-piece mop, and the append-only -1-litre adjustment; inactive-item editing remained available to authorized roles. Gulmohar correctly omitted stock while keeping Service Requests and Daily Checks. The expected stock-in/out history was not present, so the running balance could not be reconciled from a full transaction history.                                   | [Housekeeping journey](./uat-screenshots/p67/housekeeping/) |
| Notices      | **Partial.** Admin showed the published English notice with audience/read count, the withdrawn Hindi notice with its Demo Block A audience, and the owner-only draft controls. Resident opened the published notice successfully. Read-state confirmation was not exposed to the Resident, and publish/withdraw was not executed because publishing sends notifications in the shared demo.                                                                  | [Notice journey](./uat-screenshots/p67/notice/)             |
| Amenities    | **Partial.** Resident saw the confirmed A-01A Clubhouse booking with 12 guests and no fee. Admin saw the A-01B cancelled booking and reason. Committee had a read-only view. The cancelled row did not show cancellation actor/time, and the seeded calendar exposed no recurrence slots with which to attempt an overlapping booking.                                                                                                                       | [Amenity journey](./uat-screenshots/p67/amenity/)           |

The P67 code fixes are now local: Admin routes render a deliberate no-access
state for non-management roles; Committee Staff no longer calls the forbidden
unit-list operation; cancelled amenity bookings include their actor and time;
the demo seed adds an active Domestic `Demo Gate Helper` and aligns the
Clubhouse recurrence with its bookings. Hosted retest is still pending.

**Current outcome:** this batch adds fresh evidence for five more P67 rows but
does not move any of them to Pass. Its two clearest functional findings are the
generic Resident-to-Admin denial screen and the Committee Staff React error.
The other gaps need either more complete seeded history, a surfaced audit field,
or a safe test control before their script expectation can be completed.

<a id="assistant-beta-retest--2026-12-05"></a>

## Assistant beta retest — 2026-12-05

PR #11 was deployed to beta. The retest used the existing synthetic data; no
manual reset was run. The Documents loading error (`ERR-0631F1F0B6`) no longer
appears on the landing page or a selected folder for Admin, Committee or
Resident. This is a partial retest, not full module acceptance.

| Check                                      | Result  | Evidence                                                                                                                                                |
| ------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Documents pages and folder selection       | Pass    | [Admin version history](./uat-screenshots/p61-beta-documents-admin.png) and [Resident Bylaws folder](./uat-screenshots/p61-beta-documents-resident.png) |
| DOC1: open and download the committee file | Fail    | The Committee member could open the record, but [requesting the link](./uat-screenshots/p61-beta-documents-download.png) failed with `ERR-EE51B3D125`   |
| DOC2: deny the same document to Resident   | Pass    | [Document unavailable](./uat-screenshots/p61-beta-documents-resident-denied.png); no private title, file path or download link was shown                |
| DOC3: archive and view an earlier version  | Not run | Admin could view version 1, but the archive and earlier-version steps were not run                                                                      |
| LANG1: Hindi on Gulmohar Resident Home     | Pass    | [Bill due shown in Hindi](./uat-screenshots/p61-beta-gulmohar-bill-due.png)                                                                             |
| Admin Requests, Meters and Major works     | Pass    | The pages loaded on beta; the full workflow for each module was not run                                                                                 |
| TestDB integrity                           | Pass    | `npm run integrity:check:testdb` loaded the TestDB CA and passed all 13 checks with zero violations                                                     |

The 2026-12-05 DOC1 failure predates the P61.9 private PDF repair: the seed
recorded a placeholder PDF and a Storage entry, but did not upload a PDF, and
its `demo-private.pdf` path failed the normal private-file naming rule. The
integrity checker sees the Storage entry; it does not prove that the file can
be downloaded. The repair passed local PDF and access tests and merged to beta
in PR #12. Its approved migration was applied to TestDB after required checks
passed; generated types matched and the post-migration integrity check passed
all 13 checks with zero violations. The latest beta deployment completed
successfully and both beta health endpoints return 200. At the time of this
pre-repair retest, the shared demo data had not yet been reset, so the repaired
seed was not in use. DOC2 above was verified against the pre-repair record;
the post-reset results are recorded below.

All other steps were **Not run** in this earlier pass. A quiet window was
confirmed afterward for the reset documented below. No signed-in developer
session was available for the developer-only steps; owner acceptance remains
open.

## Post-reset DOC retest — 2026-12-05

After the owner-confirmed quiet-window reset and reseed, DOC1–DOC3 were retested
on beta through the normal application flows. The historical DOC1 failure above
was from before the private PDF repair.

| Check                                     | Result | Evidence                                                                                                                                                                                                          |
| ----------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TestDB reset and integrity                | Pass   | The guarded reset/reseed completed; `npm run integrity:check:testdb` passed all 13 checks with zero violations and TLS verification enabled                                                                       |
| DOC1: Committee opens and downloads file  | Pass   | The app opened the PDF in a new tab; the response was HTTP 200 `application/pdf`. The file was valid, 969 bytes and one page. [Committee document](./uat-screenshots/p61-beta-documents-committee-post-reset.png) |
| DOC2: deny the same document to Resident  | Pass   | With the same document and folder query, Resident saw “Document unavailable”; the private title and download link were not exposed                                                                                |
| DOC3: archive and view an earlier version | Pass   | Admin published and archived a synthetic version 2. Version 1 remained current and opened as a valid PDF                                                                                                          |

The archived synthetic version 2 remains visible in the shared beta demo. A
later demo reset will replace it. The remaining scripted module UAT,
coordinated developer-only checks and owner acceptance are still open; P61.10
public-demo release remains separate.

## Read-only UAT continuation — 2026-12-05

This pass stayed on the beta demo and used existing synthetic records only.
No demo records were created or changed, no reset was run, and queued bill-email
jobs were left untouched. Results below cover the checks actually completed in
this pass; write-dependent and unavailable checks remain open.

| Check                                                     | Result  | Evidence                                                                                                                                                                                                         |
| --------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AM1: Resident opens confirmed Demo Clubhouse booking      | Pass    | `/amenities?date=2026-12-08&month=2026-12` shows confirmed, 12 guests and Rs. 0.00. The home shortcut `/amenities/34d21862-73fd-4dd5-a62c-93ae997372f7` returned 404; opening the date from the calendar worked. |
| AM2: Admin opens second cancelled booking                 | Fail    | `/admin/amenities?date=2026-12-15&month=2026-12` shows cancelled status and `Synthetic schedule change`, but not cancellation time or actor.                                                                     |
| AM3: Resident tries overlapping booking                   | Not run | Would submit a booking attempt; no shared-demo writes were authorized.                                                                                                                                           |
| PK2: Resident reviews parking request states              | Pass    | `/parking` shows a waiting request, a slot allocated on 6 Nov 2026 and a cancelled request dated 3 Dec 2026.                                                                                                     |
| PK3: Guard looks up KADEMO0001                            | Fail    | `/guard/directory` found an active car registered to Unit A-01A, but showed no parking-slot context.                                                                                                             |
| P1: Admin opens seeded poll lifecycle states              | Fail    | `/admin/polls` failed with React `#441` (`ERR-19DFECDEC5`); the draft, scheduled, active, completed and cancelled poll states were unavailable.                                                                  |
| SOS1: Resident opens raised and cancelled alerts          | Pass    | `/sos` showed the resident's own raised alert and cancelled history entry.                                                                                                                                       |
| P2: Resident opens active poll                            | Fail    | `/polls/3e25a3d5-837b-4df6-9d90-73dca26ecc93` displayed “We cannot find this poll.”                                                                                                                              |
| P3: Committee reviews completed poll results              | Fail    | `/admin/polls/8c6fb08c-7b1f-4946-aa3b-3bee0e0a5584` showed “Could not load polls” with React error `#441`.                                                                                                       |
| MTG2: Committee reviews draft and scheduled agendas       | Pass    | Both meeting details showed the synthetic maintenance agenda; the Committee view stated only administrators can make other changes.                                                                              |
| MTG3: Resident opens public held-meeting details          | Fail    | `/meetings` showed no upcoming or past meetings, while the Admin list contained a held demo meeting.                                                                                                             |
| COM2: Admin compares moderation states                    | Partial | Pending, hidden, rejected and removed examples were visible. Approved was seen in the resident group feed; withdrawn and a full Admin comparison were not verified.                                              |
| COM3: Resident browses seeded marketplace listings        | Fail    | `/community/marketplace` showed only 1 listing, rather than the 6 expected; its detail showed an expiry date and no contact details.                                                                             |
| VEN2: Committee reviews purchase lifecycle                | Pass    | `/admin/vendors` listed draft, submitted, approved, rejected and cancelled requests. Approved, rejected and cancelled details showed quotes and decision history.                                                |
| VEN3: Committee verifies purchase approver                | Fail    | Opening the approved request as Committee timed out after 10 seconds; no approval row rendered.                                                                                                                  |
| VEN1: Admin opens Demo Works Contractor                   | Fail    | `/admin/vendors` listed the contractor and a 4/5 average, but its detail route failed with React `#441`; the rating and private certificate could not be verified.                                               |
| MW1: Admin reviews major-work lifecycle states            | Pass    | `/admin/major-works` listed planned, quoting, approved, in-progress, on-hold, completed and cancelled demo projects.                                                                                             |
| MW2: Committee reviews in-progress and on-hold work       | Fail    | `/admin/major-works` showed progress and the hold reason, but no resume state.                                                                                                                                   |
| MW3: Resident opens approved major work                   | Partial | `/major-works` showed the approved work's location, status, progress and dates, but offered no detail link or society budget summary.                                                                            |
| Expense report reconciliation (EXP1)                      | Fail    | The Accounts list showed a posted ₹1,250 Demo Plumbing Supplier expense, while the Apr–Dec 2026 report showed ₹0 expenditure.                                                                                    |
| EXP3: Admin exports the expense report                    | Partial | The report page showed the period and CSV/PDF download controls; the CSV contents were not checked, so totals and formula protection remain unverified.                                                          |
| A1: Admin compares lift-contract states                   | Pass    | The Admin view showed expired, current and upcoming contracts, with 60/30-day expiry reminders.                                                                                                                  |
| A2: Committee opens the current contract visit            | Pass    | The current contract had a read-only Demo Technician visit with a synthetic summary.                                                                                                                             |
| DIR2: Admin compares vehicle registrations                | Partial | `KADEMO0001` was active and verified; `KADEMO0002` was inactive. Allocation eligibility was not verified.                                                                                                        |
| DIR3: Admin reviews emergency contacts                    | Partial | B-01B had no contacts; `/admin/directory` later failed with React `#441` (`ERR-790E652D09`), so active/inactive contact visibility remains unverified.                                                           |
| EXP2: Committee reviews expense decision states           | Partial | Pending, posted and rejected expenses showed their decision actors. Totals were not compared; the report mismatch is recorded under EXP1.                                                                        |
| TEN1: Admin reviews non-completed tenant moves            | Pass    | The list showed awaiting owner consent, awaiting admin review, scheduled, rejected and cancelled. E-04A's detail confirmed `Schedule approved`; occupancy remains pending actual completion.                     |
| TEN2: Admin reviews completed tenant move                 | Fail    | B-05B showed actual completion and activated occupancy, while the same detail still marked owner consent and required proofs pending.                                                                            |
| A3: Admin reviews seeded lift assets                      | Pass    | `/admin/assets` showed `Demo Lift Active` in use, `Demo Lift Repair` under repair and `Demo Lift Retired` retired.                                                                                               |
| A4: Admin adds and removes a synthetic maintenance entry  | Not run | `/admin/assets` failed with React `#441` before the asset could be opened; no maintenance entry was added.                                                                                                       |
| NTC2: Admin reviews archived Hindi notice                 | Pass    | `/admin/notices?tab=archive` showed the Hindi notice as withdrawn with the `Demo Block A` audience.                                                                                                              |
| H2: Admin reviews retired mop                             | Partial | `Demo Retired Mop` remained inactive at 0 pieces, with no stock-transaction form. The 1 Jan–5 Dec report showed no use or transactions, so the expected history was not available to verify.                     |
| PAT2: Admin reviews patrol incidents and handover         | Pass    | `/admin/patrol` showed open and closed synthetic incidents and the handover note with its acknowledgement time and guard.                                                                                        |
| MTR1: Admin reviews meter readings                        | Pass    | `/admin/metering` showed an approved 1,025 kL reading, a pending reading and a rejected 999 kL reading with its synthetic reason.                                                                                |
| MTR2: Resident checks wrong-flat meter access             | Fail    | `/metering` returned generic React `#441` (`ERR-781837445A`) before showing meter data; the unit-access boundary could not be verified.                                                                          |
| SOS2: Guard incident alert history                        | Partial | Admin could see acknowledged, closed and cancelled synthetic alerts; transition actors and timestamps were not visible in the reviewed list.                                                                     |
| SOS3: Admin reviews gate-desk contact                     | Partial | `/admin/sos` showed the invented `Demo gate desk` contact; whether it is read-only in the society settings view was not verified.                                                                                |
| HS2: Admin reviews suggested electrician                  | Partial | `/admin/home-services` showed `Demo Suggested Electrician` pending; approval/rejection actions were not exercised.                                                                                               |
| HS3: Admin reviews rejected painter                       | Pass    | `/admin/home-services` retained the `Demo Rejected Painter` rejection reason, `Synthetic verification failed`.                                                                                                   |
| PK1: Admin reviews seeded parking slot                    | Pass    | `/admin/parking` showed `Demo Car Slot 1` allocated to A-01A since 5 Nov 2026; no vehicle was marked on the slot.                                                                                                |
| MTG1: Admin reviews meeting lifecycle states              | Pass    | `/admin/meetings` listed draft, scheduled, held and cancelled demo meetings with their displayed dates.                                                                                                          |
| EVT1: Admin reviews event lifecycle states                | Pass    | `/admin/events?filter=all` listed draft, published and cancelled events with dates, venue and status.                                                                                                            |
| EVT2: Resident views published event and RSVP             | Partial | Admin view showed the date, Demo Clubhouse, invited-flat scope and one synthetic Going RSVP for A-01A (3 people); resident access was not checked.                                                               |
| V1: Resident pre-approves a visitor                       | Pass    | Created the synthetic `P61 UAT Visitor 2`; its active single-use six-digit code rendered. The code itself was not recorded.                                                                                      |
| V2: Guard checks in pre-approved visitor                  | Not run | The code-check attempt did not confirm an entry, and the pre-approval remained active. A later Resident Visitors load failed with React `#441` (`ERR-13B94A9F8B`); stopped retrying the failing route.           |
| V3: Guard logs a walk-in visitor                          | Partial | The Guard's Today list showed synthetic `P61 UAT Walk-in Approved` and `P61 UAT Walk-in Denied` entries; photo attachment and live Resident request delivery were not verified.                                  |
| V4: Resident approves and denies walk-ins                 | Partial | The Guard's Today list showed one approved and one denied synthetic walk-in; Resident actions and the Guard's timestamps were not independently verified.                                                        |
| V5: Resident saves and removes a frequent visitor         | Not run | The Resident Visitors route previously failed with React `#441`; it was not retried and no visitor was added.                                                                                                    |
| V6: Guard checks out an inside visitor                    | Partial | Checking out synthetic `Demo Visitor 5` showed “Visitor checked out” and cleared Inside now. Resident recent activity later showed it checked out at 10:33 pm; entry time and full history were not verified.    |
| V7: Resident checks another unit's visitor list           | Not run | The Resident Visitors route previously failed with React `#441`; the A-01B visibility check was not retried.                                                                                                     |
| V9: Guard tests offline action                            | Not run | The integrated browser did not provide an airplane-mode control; no offline action was attempted.                                                                                                                |
| D3: Guard opens Deliveries                                | Fail    | `/guard/deliveries` failed with React `#441` before interaction. No parcel change was attempted; the existing `P61 UAT Parcel Co` remains shown as collected in Resident recent activity.                        |
| D3a: Resident responds to left-at-gate and denied parcels | Not run | `/guard/deliveries` previously failed with React `#441`; no new parcel was created.                                                                                                                              |
| D4: Guard marks left-at-gate parcel collected             | Not run | `/guard/deliveries` previously failed with React `#441`; collection was not attempted.                                                                                                                           |
| D1: Resident pre-announces a near-term delivery           | Partial | A synthetic 40-minute A-01A window saved and appeared under Expected deliveries; Guard visibility was not verified because `/guard/deliveries` previously failed with React `#441`.                              |
| D2: Resident submits a window over 24 hours               | Fail    | The 24-hour-plus window was rejected and no record appeared, but the only message was “Check the highlighted fields”; it did not explain the limit or identify a field.                                          |
| D5: Resident cancels a pre-announcement                   | Partial | Cancel removed the D1 pre-announcement from the Resident list; its disappearance from the Guard list was not verified because `/guard/deliveries` previously failed with React `#441`.                           |

## Additional core and module UAT checks — 2026-12-05

| Check                                                       | Result  | Evidence                                                                                                                                                                           |
| ----------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B3: Resident opens a bill and downloads it                  | Partial | Bill details showed the Rs. 3,500 charge and total, with a 10 Dec 2026 due date. The PDF link started a download, but the browser harness did not expose the file for inspection.  |
| B8: Admin exports billing CSVs                              | Fail    | Clicking **Export Collections CSV** left the button disabled; no download or success message appeared, so totals and formula-safe cells could not be checked.                      |
| C1: Developer signs in and opens Health                     | Not run | No signed-in developer session was available; no developer credentials or authenticator code were requested or used.                                                               |
| C4: Resident views household members                        | Pass    | `/household` showed only Demo Resident 1 in A-01A.                                                                                                                                 |
| C5: Resident opens an admin URL                             | Fail    | `/admin/billing` showed a generic “Something went wrong” page with React error `#441`, not the expected no-access page; no billing data was rendered.                              |
| C7: Admin disables and re-enables Deliveries                | Not run | Admin Features was read-only and Society settings exposed no module toggle; no society feature setting was changed.                                                                |
| DIR1: Resident checks directory visibility                  | Partial | Profile preferences showed name off, unit on and phone off. Searching for A-01A returned no resident entry, so visibility from another resident account was not verified.          |
| HS1: Resident opens approved plumber                        | Pass    | `Demo Approved Plumber` and its rating loaded; the resident saw the synthetic comment marked hidden.                                                                               |
| COM1: Resident opens Garden Group                           | Pass    | `/community/groups/499d58fc-e712-4eac-8bea-525b055da2b3` showed membership and the hidden, approved and pending synthetic posts.                                                   |
| NTC1: Resident opens water-tank notice                      | Partial | The published English notice opened. The page did not expose whether its read state was recorded.                                                                                  |
| NTC3: Admin publishes and withdraws a notice                | Not run | The publish form warned it sends in-app alerts and available push notifications; phone push is outside demo UAT, so no notice was created.                                         |
| LANG2: Resident switches Gulmohar language                  | Pass    | The profile saved English and then Hindi; Home returned in Hindi and the society remained Gulmohar Apartments.                                                                     |
| LANG3: Admin toggles Language Support                       | Not run | Society settings only exposed Hindi availability, not the Language Support module toggle; no setting was changed.                                                                  |
| R2: Tenant views common-area request                        | Pass    | The existing P61 synthetic common-area Lift request appeared in the Tenant request list as Open, with one upvote.                                                                  |
| R3: Tenant checks upvote and sort controls                  | Partial | The open Lift request showed 1 upvote and **Remove upvote** for the Tenant; no sort-by-votes control appeared, and duplicate-vote protection was not retested.                     |
| R4: Admin assigns, comments on and resolves private request | Not run | The synthetic P61 request detail route failed with React `#441` before any action; no request changes were made.                                                                   |
| R5: Resident reopens or rates a resolved request            | Not run | The request detail route failed with React `#441`; no rating or status change was attempted.                                                                                       |
| R1: Resident opens private request with photo               | Partial | The existing P61 synthetic Plumbing request was Open for A-01A with one photo; Admin also saw it Open. The request-creation workflow was not repeated.                             |
| V8: Admin reviews visitor dashboard                         | Partial | The Admin page listed the P61 visitor outcomes and seeded states, but exposed no export control or aggregate counts to verify the CSV expectation.                                 |
| D6: Admin reviews delivery dashboard                        | Partial | The Admin page listed P61 denied/collected and seeded delivery states; no summary counts appeared for comparison with the script.                                                  |
| R7: Admin reviews request dashboard                         | Partial | The page showed 6 open, 1 resolved and 1 closed requests, plus category averages; totals were not independently reconciled against all records.                                    |
| ST1: Admin opens maintenance worker                         | Partial | The active worker detail showed A-01B linked. Pending, rejected and inactive unit-link states and their audit history were not shown in the opened detail.                         |
| N5: Any role opens a broken request link                    | Fail    | The synthetic missing-request URL showed the generic React `#441` error page and no friendly reference ID.                                                                         |
| R6: Tenant opens owner's private request                    | Fail    | The Tenant view showed generic React `#441`, not the expected not-found/no-access page. No private request details rendered.                                                       |
| ST3: Guard opens staff gate view                            | Partial | The gate page loaded, but A-01B showed no registered domestic staff. No active domestic staff member was available to verify gate-only details.                                    |
| H1: Supervisor reviews floor-cleaner stock                  | Partial | Current stock was 13.000 litres; the 1–5 Dec report showed 0 usage and one -1.000-litre adjustment on 2 Dec. No stock-in/out entries appeared to reconcile the balance or history. |
| H3: Gulmohar housekeeping remains disabled                  | Fail    | The supervisor page showed generic React `#441` (`ERR-24A1B65A51`), not the disabled-module page. Resident `/requests` still loaded all seven seeded requests.                     |
| C6: Admin saves font preference                             | Partial | `Use device default` persisted after reload and was restored to Homeish typography. The profile exposed no session-ID control; sign-out persistence was not checked.               |

## Synthetic write-dependent UAT — 2026-12-05

This pass used only the shared beta demo and synthetic values. No real payment
was made, no external UPI app was opened, no reset was run, and queued bill-email
jobs were left untouched. The temporary event RSVP and font preference changes
were restored; the typed patrol scan was recorded and remains in demo history.
The synthetic `Demo Visitor 5` was checked out for V6 and no longer appears
under Inside now. The short-window synthetic delivery announcement was saved
and then canceled; no expected delivery remains.

| Check                                            | Result  | Evidence                                                                                                                                                                                                                                |
| ------------------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B4: Resident records a UPI payment               | Pass    | Two synthetic Rs. 1.00 submissions appeared as Awaiting confirmation. No payment was transferred.                                                                                                                                       |
| B5: Admin confirms and rejects test payments     | Partial | Rejection succeeded and the Resident saw its reason. Confirming the other submission failed twice with “This action can no longer be completed. Refresh and try again”; it remains pending with no receipt.                             |
| N1: Resident opens and marks notifications read  | Fail    | The bill notification opened its bill detail. After **Mark all as read**, eight notifications remained unread and the action stayed available.                                                                                          |
| N2: Resident receives a phone push notification  | Not run | Push is intentionally outside this demo; no device permission or push-triggering action was used.                                                                                                                                       |
| N4: Developer checks Health after daily job      | Not run | The 18:30 UTC job had not run at the time of this check, and no developer session was available.                                                                                                                                        |
| EVT3: Resident changes and restores event RSVP   | Pass    | The A-01A RSVP changed from 3 people to 2, then was restored to 3. A separate reload confirmed one active RSVP and 3 people going.                                                                                                      |
| PAT1: Guard records typed checkpoint scan        | Partial | `DEMG42` recorded Demo East Gate at 10:29 pm; the round showed 1 of 1 scanned. This browser could not scan QR codes, so the QR path was not tested.                                                                                     |
| C2: Resident registers with a wrong society code | Pass    | `BADCODE1` showed “No society matched that code. Check it and try again.” No account was created.                                                                                                                                       |
| C3: Admin reviews seeded pending registration    | Fail    | The seeded pending registration appeared, but **Approve** returned “This item could not be found.” A new-registration rejection was not attempted; the society join code was disabled.                                                  |
| B1: Admin reviews charge types and payment setup | Partial | The active synthetic `P61 UAT Area Charge` and `P61 UAT Fixed Charge` were already present. Payment Settings showed the demo UPI ID and QR image; neither was changed, and the resident bill preview was not rechecked.                 |
| B2: Admin previews December bill generation      | Partial | Previewing all 50 active units showed 0 new charges and reported every selected unit/charge combination already had a bill. No generation was run because it dispatches push notifications.                                             |
| B6: Admin adds a fine and waiver                 | Not run | Fine and waiver actions dispatch push notifications, which are outside this demo pass. No ledger writes were made.                                                                                                                      |
| N3: Admin previews a mixed-validity CSV import   | Partial | A synthetic units CSV with one valid row and one blank unit number showed the bad row and its reason, disabled **Save All**, and imported nothing, as required by CORE-43. The corrected-file save and its result link were not tested. |
| ST2: Admin saves seeded attendance statuses      | Partial | The seeded `Demo Maintenance Worker` entries for 1, 2 and 3 Dec showed Leave, Absent and Present. Saving each returned “Society staff attendance saved”; the page showed no monthly count to verify.                                    |

<a id="p67-module-progress"></a>

## P67 module progress tracker

This tracker has one row for each of the 27 keys in
`src/core/modules/module-types.ts`. `Pass` means the documented first-pass
functional slice succeeded; it does not mean every script row or possible
interaction has been tested. `Partial` means some checks are recorded but the
first-pass slice is unfinished; `Not run` means no assistant evidence is
recorded. Owner review is separate: all rows remain **Pending** until the owner
reviews the experience. Overall: **3 of 27 first-pass workflows passed, 24
partial, 0 owner-accepted**.

| ID     | Module                                    | Assistant functional UAT | Owner UI/UX review | Evidence                                                    |
| ------ | ----------------------------------------- | ------------------------ | ------------------ | ----------------------------------------------------------- |
| P67.1  | Core platform (`core`)                    | Partial                  | Pending            | [Core journey and error](./uat-screenshots/p67/core/)       |
| P67.2  | Visitors (`visitor`)                      | Pass — 2026-12-09        | Pending            | [Visitor journey](./uat-screenshots/p67/visitor/)           |
| P67.3  | Deliveries (`delivery`)                   | Pass — 2026-12-09        | Pending            | [Delivery journey](./uat-screenshots/p67/delivery/)         |
| P67.4  | Billing (`billing`)                       | Pass — 2026-12-09        | Pending            | [Billing journey](./uat-screenshots/p67/billing/)           |
| P67.5  | Service Requests (`service_request`)      | Partial                  | Pending            | [Journey and 404](./uat-screenshots/p67/service-request/)   |
| P67.6  | Staff (`staff`)                           | Partial                  | Pending            | [Staff journey](./uat-screenshots/p67/staff/)               |
| P67.7  | Housekeeping (`housekeeping`)             | Partial                  | Pending            | [Housekeeping journey](./uat-screenshots/p67/housekeeping/) |
| P67.8  | AMC (`amc`)                               | Partial                  | Pending            | Earlier contract checks above                               |
| P67.9  | Notices (`notice`)                        | Partial                  | Pending            | [Notice journey](./uat-screenshots/p67/notice/)             |
| P67.10 | Amenities (`amenity`)                     | Partial                  | Pending            | [Amenity journey](./uat-screenshots/p67/amenity/)           |
| P67.11 | Directory (`directory`)                   | Partial                  | Pending            | Earlier directory checks above                              |
| P67.12 | Accounts and Expenses (`expense`)         | Partial                  | Pending            | Earlier expense checks above                                |
| P67.13 | Tenancy (`tenancy`)                       | Partial                  | Pending            | Earlier tenant-move checks above                            |
| P67.14 | Documents (`document`)                    | Partial                  | Pending            | Earlier DOC1–DOC3 checks above                              |
| P67.15 | Parking (`parking`)                       | Partial                  | Pending            | Earlier parking checks above                                |
| P67.16 | Emergency SOS (`sos`)                     | Partial                  | Pending            | Earlier alert checks above                                  |
| P67.17 | Vendors (`vendor`)                        | Partial                  | Pending            | Earlier vendor checks above                                 |
| P67.18 | Patrol (`patrol`)                         | Partial                  | Pending            | Earlier patrol checks above                                 |
| P67.19 | Metering (`metering`)                     | Partial                  | Pending            | Earlier meter checks above                                  |
| P67.20 | Assets (`asset`)                          | Partial                  | Pending            | Earlier asset checks above                                  |
| P67.21 | Home Services (`home_services`)           | Partial                  | Pending            | Earlier home-service checks above                           |
| P67.22 | Polls (`poll`)                            | Partial                  | Pending            | Earlier poll checks above                                   |
| P67.23 | Meetings (`meeting`)                      | Partial                  | Pending            | Earlier meeting checks above                                |
| P67.24 | Events (`event`)                          | Partial                  | Pending            | Earlier event checks above                                  |
| P67.25 | Community (`community`)                   | Partial                  | Pending            | Earlier community checks above                              |
| P67.26 | Language Support (`language`)             | Partial                  | Pending            | Earlier Hindi checks above                                  |
| P67.27 | Major Works (`major_works`)               | Partial                  | Pending            | Earlier major-work checks above                             |
| P67.28 | Developer portal (MFA-only; not a module) | Not run                  | Pending            | Schedule a separate MFA session                             |
| P67.29 | Owner UI/UX acceptance (all modules)      | Not run                  | Pending            | Owner records each module review above                      |

Update a module's assistant result only after its current UAT script is run
and evidence is recorded. Record owner UI/UX review separately; do not mark a
module accepted based on assistant checks. Once required owner acceptance is
complete, update P10.7 in IMPLEMENTATION_PLAN.md and the UAT line in
DEPLOYMENT.md's go-live checklist.
