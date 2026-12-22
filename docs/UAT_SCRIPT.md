# UAT script (P10.7)

Run this script on the beta demo (`https://demo-beta-homeish.vercel.app`)
against `homeish-testdb` before owner sign-off or any real-society enablement.
Use synthetic data only. Record each step as Pass, Fail (with the reference ID
or a screenshot) or Not run. Hosted six-role Auth smoke and the Admin/Resident
entry smoke pass; the full owner UAT remains open.

[P69–P89 are released](./IMPLEMENTATION_PLAN.md#overview-connected). P67 acceptance does not cover these additions. Check [TestDB availability](./DEPLOYMENT.md#1-environments) before the walkthroughs. Record owner results separately from local tests and deployment checks.

<a id="future-connected-workflows"></a>

## Connected workflows: P81–P89 owner walkthroughs

**Owner results: Not run.** Use the beta demo with the required roles and settings. Leave unavailable scenarios marked Not run and record why. The [P69–P80 walkthroughs](#connected-workflows-owner-walkthrough-on-beta) follow below.

**Additional completion scenarios — owner results: Not run.** Use separate synthetic accounts. Refresh after each save and verify what a different role can see.

- **Committee and facilities:** edit an existing term without creating a duplicate. Replace a vacant post with an acting then permanent holder. Reject a stale edit. For damaged equipment, ignore the offer first, then accept at the original fee and deposit. A competing acceptance must refresh, not charge. Try replan and cancellation separately.
- **Utilities:** at 5% tolerance, compare 600 expected with 550 measured. Confirm one admin notice, none on retry, then another only after recovery and a fresh breach.
- **Campaign and hire:** reconcile ₹15,000 donated + ₹10,000 sponsored + ₹5,000 proven tickets − ₹24,000 spent − ₹1,000 refunded to ₹5,000 restricted. Withdraw public recognition without changing receipts. In venue hire, resolve future sessions before suspension and check a disputed amount is not overdue.
- **Privacy and Directory:** extend a 90-day hold once, reject day 181. Verify a multi-part export offline; a changed file blocks receipt. Use dated fixtures for an unanswered day-30 review and a failed private notice. Neither reveals a protected name.
- **Gate history and Away:** find a record beyond the first 100. Compare gate/category charts with text and exclude shared dates from resident totals. Extend 90 continuous days only after another resident review; no renewed passes. With Directory off, claim a private invitation and confirm that hours appear only after the requesting household confirms the neighbour and flat. Let a helper prompt expire; original hours still apply.

| Phase     | Synthetic example and expected result                                                                                                                                                                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P81       | Replace a treasurer who also holds another post. Only the treasurer's management role follows the post through manual assignment. An invitation cannot replace confirmed admin access.                                                                                                                        |
| P82       | Skip one of eight Saturdays, move a second and cancel a third. A stale move keeps the original booking. Only the cancelled date receives the applicable fee credit; deposits remain separate.                                                                                                                 |
| P83       | Preview 197 valid readings and three errors. Nothing saves until corrected; confirm once, retry and see 200 records, not 400 or a bill.                                                                                                                                                                       |
| P84       | Record a pledge, verified donation and mixed ticket payment. Only proven amounts count once. A reversal reopens review; committee totals omit donor details.                                                                                                                                                  |
| P85       | With 8 residents in 12 seats, verify no outside guests by default. Set a limit of 2 in the fixture; reject a third guest. Confirm a deposit does not pay rent.                                                                                                                                                |
| P86       | Remove a nominee's role during a review: the open case becomes inaccessible. Separately obtain a self-service society copy, check omissions, other-admin notice and revoked download.                                                                                                                         |
| P89.1a–1f | With Directory off, declare adulthood in Profile. Self-confirm residence at A-101; check notices, challenge and resolve. July evidence verified in December allows July onward; without it only from confirmation. B-202's tenant blocks owner-resident access, not Off-site status.                          |
| P88       | Compare a protected flat, verified vacancy and an unregistered household. Check one hidden row, no search or vehicle disclosure, immediate protection and a paused removal during an objection.                                                                                                               |
| P89       | Deny a helper at A and admit at B. Check each flat sees only its outcome. Delegate sharing to an off-site owner without browsing rights, then withdraw during a read. Resolution of an owner dispute must not revive a share.                                                                                 |
| P87       | Review 45 + 45 touching days, then require a separate extension for day 91. Edit one or all future dates, claim a private neighbour invitation without seeing hours, and confirm a Keep/Block pass plus Wait/Return delivery. Return all active plans and check no permission revives after module re-enable. |
| P87–P89   | Share with the only declared adult. A continuing adult declares later and can revoke. Withdraw the recipient's declaration and check adult-only listing, earlier access and caretaker permissions stop. Re-declaration restores no grants.                                                                    |

## Connected workflows: owner walkthrough on beta

Use approved synthetic accounts and fixtures only, with the applicable module and society settings. If a role, example or activation is unavailable, leave the check **Not run** and record why. Do not enable a module, change shared settings, reset data or run a job just to complete this list. Record the date, role and evidence separately from local tests.

| Phase | Try this                                                                                                                                   | Expected result                                                                                                                                                 | Owner result |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| P69   | Assign a duty needing review, submit evidence and request rework. Resubmit for independent review.                                         | Both attempts remain; the performer cannot accept their own work.                                                                                               | Not run      |
| P70   | On a desk already using verified pickup, try a replaced number, then the current number at the correct desk. Recheck after confirmation.   | The old number fails. Only a fresh “Hand over now” authorises handover, never a repeat result.                                                                  | Not run      |
| P71   | Cover part of an absent worker's shift. Fail an inspection, repeat the same issue and have another supervisor recheck it.                  | Absence and relief stay distinct. The repeat stays under one issue until a valid pass.                                                                          | Not run      |
| P72   | Open and acknowledge a notice, then replace the issued version. Compare resident, committee and admin views.                               | Opening is not acknowledgement. The new version needs a fresh response. Only admins see missing names.                                                          | Not run      |
| P73   | Record a late fixed service visit with one disputed asset, then accept a recheck.                                                          | Other fixed dates do not shift. Attendance alone cannot close the disputed stop.                                                                                | Not run      |
| P74   | Order ten units, accept eight and compare an invoice for ten. Review the difference with evidence.                                         | Two units remain in dispute until resolved. Matching does not make a payment or invent a receipt.                                                               | Not run      |
| P75   | Approve a changed estimate with an authorised household member. Have a shared-work fixer try to verify their own repair.                   | The current amount and actor are clear. A separate authorised person must verify shared work.                                                                   | Not run      |
| P76   | Correct a wrong-flat payment. Track a returned cheque through replacement and clearance. Request a waiver with independent review enabled. | Original and correction are linked. No receipt before clearance or automatic blame for a return. Only a different eligible committee member reviews the waiver. | Not run      |
| P77   | Compare rates, record approval, prepare and communicate a schedule, then preview and generate a bill.                                      | No bill before generation. The resident sees only their own calculation and the approved explanation.                                                           | Not run      |
| P78   | Preview a statement, confirm a line for 1,000, allocate 600 then 400, review the month, close and reopen with a reason.                    | Preview posts nothing. Remaining amount goes from 400 to zero. Reopening keeps the reason and review history.                                                   | Not run      |
| P79   | Review a move with a pending parcel and booking. Record permitted follow-up and inspect a record-only transfer.                            | Follow-up retains a named owner, reason and date. Open items do not extend access; the transfer does not change ownership.                                      | Not run      |
| P80   | Compare an address letter and clearance. Prepare individual worker passes, admit one worker and suspend the permit.                        | Address evidence does not certify dues. Further admission stops while checkout remains available.                                                               | Not run      |

## Local examples, not owner results

The [P76 financial examples](./IMPLEMENTATION_PLAN.md#p76-review) and [P77 financial examples](./IMPLEMENTATION_PLAN.md#p77) are local regression checks, not professional certification. The examples below do not establish signed-in beta results.

**P72 local verification examples:** a notice was replaced without carrying the old acknowledgement, a resident in two flats counted once, private suggestions enforced the daily race limit, an anonymous poll response reused result visibility, and a changed SOS phone invalidated the prior readiness check. These are disposable synthetic checks, not owner acceptance or hosted verification.

**P73 local verification examples:** the fixed four-date plan survived a late visit, one disputed stop remained unresolved, a later accepted recheck became a late completion, and a changed report invalidated only its linked decisions. Incident downtime merged overlapping periods and counted each manual cost once. These are disposable synthetic checks, not owner acceptance or hosted verification.

**P75 local verification examples:** one household member answered a private estimate while another later confirmed a visit; a family answer required current permission and the adult declaration; a fixer could not self-verify shared work; an unused pass and return followed the recorded visit and issue; and changed or disabled P73/P74 sources showed review or Not checked without changing source money or status. These are disposable synthetic checks, not owner acceptance or hosted verification.

**P77 local verification examples:** three flats divided 1,000 paise as 334, 333 and 333 in stable unit order; saving and approving a comparison created no bill; dated transfer blocked preview before communication, produced the frozen amounts after external attestation and left unrelated ordinary charges unchanged; expiry blocked only the mapped charge until an explicit, communicated return. The resident breakdown was restricted to the own bill. These are disposable synthetic checks, not owner acceptance or hosted verification.

**P78 local verification, not owner UAT:** synthetic CSV import, exact/partial/replayed allocations, a multi-account/part-year close review, reopening and resident-total withdrawal passed local disposable database and focused browser checks. Password-protected text PDF extraction is covered by the local parser/worker implementation but physical bank PDFs and owner UAT remain separate.

**P79 local verification, not owner UAT:** a future visitor, parcel, helper, vehicle, parking allocation, booking and open request remain with their authorised source; a move continues with a named admin, reason and follow-up date. A record-only sale leaves the co-owner and tenant intact, an unlinked buyer stays unresolved and no committee decision is invented. An amended renewal invalidates earlier confirmations, while a successful approval changes only the agreement dates.

**P80 local verification, not owner UAT:** an address letter does not check dues, while disabled-Billing clearance is blocked; one refusal allows one review; a permit without a passing before-check cannot issue; a suspended permit makes a prepared pass unavailable without affecting checkout history. An excess refund is blocked, while work can close independently of external settlement. Phone/desktop fixture journeys pass axe. Physical devices, screen readers, signed-in beta, owner walkthrough and rollout remain separate.

## P71B local synthetic verification

| Check       | Synthetic journey                                                                                                | Expected result                                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| P71B-LOCAL1 | Add a Lobby zone and expected time; miss one point; inspect Monday's failure and Tuesday's Same Unresolved Issue | The point is missed without becoming a failure, and two observations remain under one root issue with both checks   |
| P71B-LOCAL2 | Record a failed standalone recheck, then a pass by an independent supervisor                                     | History keeps both attempts; a routine OK never passes the recheck; the issue becomes resolved only on the pass     |
| P71B-LOCAL3 | Connect the issue to a simple Duty; submit it, fail a recheck, resubmit and pass                                 | Submission waits, failure returns the same work, the second pass closes attempt two and keeps the original due time |
| P71B-LOCAL4 | Use a review Duty and try to accept before a pass, then accept after a pass                                      | Named review is unavailable before the pass and remains independently enforced afterwards                           |
| P71B-LOCAL5 | Turn inspection push off/on, run catch-up twice, and check English/Hindi at 320px and desktop with axe           | Inbox remains intact, push follows the personal choice, reminders deduplicate, and both layouts pass axe            |

## P71A local synthetic verification

| Check       | Synthetic journey                                                                                       | Expected result                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| P71A-LOCAL1 | Link one helper to A-101 and B-202, give different weekdays, then enter for B-202 on Sunday             | Only B-202 eligible occupants receive the neutral arrival; A block or pause never denies B                   |
| P71A-LOCAL2 | Preview one month, select blank gate days, mark one manual service day and report one gate error        | No selected row is duplicated; the original gate fact stays unchanged and the flat CSV is scoped             |
| P71A-LOCAL3 | Set a usual overnight shift and a Relief Only employee; save and preview the five-week window           | Hours route to start dates, cutoff and effective dates are visible, and no read writes a shift               |
| P71A-LOCAL4 | Propose cover for part of an interval, reject an overlap, record actual absence and separate relief     | Original absence and replacement attendance remain separate; confirmed cover follows the publication policy  |
| P71A-LOCAL5 | Record actual rest, mark Present with unknown times, raise and resolve a discrepancy, then sign a month | Oldest pending week is settled; unknown is not zero; signed detail locks and CSV matches the signed snapshot |
| P71A-LOCAL6 | Compare one agency worker-day and two attended shifts without creating a bill or deduction              | Both counts are visible and only the selected contract basis feeds the comparison                            |
| P71A-LOCAL7 | Turn one personal Staff push topic off, run English/Hindi at 320px and desktop with axe                 | Inbox still contains the update; unrelated topics and another user are unchanged; axe passes                 |

## P70 local synthetic verification

| Check      | Synthetic journey                                                                   | Expected result                                                              |
| ---------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| P70-LOCAL1 | Identify a name-only guard, then open Gate Home                                     | Counts show; no named visitor or delivery rows appear                        |
| P70-LOCAL2 | Request desk handling, then receive one physical box with reference `REF-101`       | Instruction and receipt have separate versions; stock age starts at receipt  |
| P70-LOCAL3 | Open 24-hour helper access, share `001 204`, verify at the correct desk and confirm | One named receipt appears; retry says Already recorded, not a second handoff |
| P70-LOCAL4 | Start a count, mark one missing and add one unexpected reference, then sign         | Changed lines reconcile; missing/extra investigations exist                  |
| P70-LOCAL5 | Record visible damage, Keep/Return, household return, food disposal and handback    | Pickup stays blocked until one permitted terminal outcome                    |
| P70-LOCAL6 | Run at 320px in English and Hindi with keyboard/axe                                 | No accessibility violation; no number appears in Home, URL or push text      |

## P69 local synthetic verification

Run this only against disposable local PostgreSQL and fixture data. Confirm the
admin enables Duties without enrolling any starter, creates a pump check and
an evening shift, records an absence, and observes automatic cover. Recover a
missed daily run twice without duplicate occurrences. Submit late, return once,
submit the correction and accept it: the screen and CSV show one late result.
Confirm another early submission remains on time when reviewed later. Exercise
simple finish, waiver, cancellation and reopen separately from ordinary review.

Verify each optional connection (inspection, AMC expiry and low stock) once,
disable one and confirm the others continue. Re-enable it without reminder
flood. Test a shared PIN guard: unlock, lock on hide/idle, reset the PIN,
reject a name-only gate and require independence confirmation for unlinked
work. Upload JPG, PNG and PDF proof within the limit; reject a fourth, wrong
type, wrong bytes and expired file. Confirm admin, named reviewer and still
assigned worker access, including a fresh PIN for the opt-in own-proof view.

Complete English, Hindi, 320px, desktop, keyboard, dark theme, 200% text and
automated accessibility passes. Check the role homes, calendar overlay, empty,
off, denied, stale, error and retry states. Do not apply hosted migrations,
enable a real society or remove synthetic files as part of this script.

## Setup

> Open `https://demo-beta-homeish.vercel.app`, choose a society and use
> **Try as**. Do not create a society or invent accounts. Email-code sign-in,
> delivered email and phone push are intentionally not part of this demo;
> test those separately on an approved real-address UAT account and mark the
> demo row **Not run**.

1. **Check the dataset.** Use the existing synthetic data unless a fresh
   reset has been separately approved. A reset signs out demo users and
   replaces their work. Follow the [reset runbook](./OPERATIONS.md#demo-data-reset)
   and confirm success before starting if a reset is needed.
2. **Primary society.** Use **Green Meadows Residency** in Bengaluru for every
   feature. The refreshed seed has 90 flats, English first and 27 enabled
   modules. Both TestDB and the public demo were refreshed on 2026-12-22.
3. **Limited society.** Use **Gulmohar Apartments** in Pune for Hindi and the
   switched-off-module experience. It has 30 flats, Hindi first, Core, Visitors,
   Deliveries, Billing, Service Requests and Language Support only.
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

Use this index for the [current demo data](./DATABASE.md#143-seed-data-non-production-only). Dates and available examples change with each reset. Pick records by type and status. If a scenario is unavailable, record **Not run** and the missing condition rather than resetting the demo.

| Use this for                | Seeded value                                                                |
| --------------------------- | --------------------------------------------------------------------------- |
| Main resident/admin society | Green Meadows Residency, slug `green-meadows`                               |
| Hindi/limited society       | Gulmohar Apartments, slug `gulmohar`                                        |
| Main flat                   | `A-302` (Resident owner)                                                    |
| Second flat                 | `B-702` (Tenant)                                                            |
| Main resident               | Fixed **Resident (owner)** Try-as account for Green Meadows                 |
| Main tenant                 | Fixed **Tenant** Try-as account for Green Meadows                           |
| Individual gate accounts    | Four seeded guard accounts in Green Meadows                                 |
| Shared gate account         | Choose one of Gulmohar's four seeded guard accounts                         |
| Visitor                     | Guest, service-worker and pre-approved visitor records across gate outcomes |
| Delivery                    | Parcel records across 11 delivery states, custody and collection actions    |
| Billing                     | Dues, receipts, reversals, waivers, interest and reconciled ledgers         |
| Requests                    | Service requests across all seven lifecycle states                          |
| Staff / stock               | Staff rosters, duties, attendance, time off and housekeeping stock history  |
| Notice / amenity            | Society notices, facility bookings, classes and amenity activity            |
| Finance                     | Supplier invoices, bank statement matching, budgets and savings             |
| Private file                | `Committee brief: lift modernisation tender, Towers A and B`                |
| Parking / meter / asset     | Vehicle parking, water readings, common assets and maintenance incidents    |
| Poll / meeting / event      | Polls, committee meetings and community events at varied lifecycle stages   |
| Community                   | Resident groups, posts, replies and moderation decisions                    |
| Major works                 | Lift and terrace projects, quotes, approvals, milestones and spend          |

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
| V3  | Guard    | Log a walk-in for `A-302` with a photo                                  | Resident owner sees an approval request live, without refreshing                                                                                                                      |
| V4  | Resident | Approve the walk-in; repeat with a second walk-in and deny it           | Guard sees Approved / Denied with the time                                                                                                                                            |
| V5  | Resident | Save a frequent visitor; pre-approve from the frequent card; remove it  | Gate code issued; removed visitor no longer listed                                                                                                                                    |
| V6  | Guard    | Check the visitor out                                                   | Status Checked out; history shows entry and exit times                                                                                                                                |
| V7  | Resident | Try to see visitors of `B-702`                                          | Not visible                                                                                                                                                                           |
| V8  | Admin    | Visitors dashboard and export                                           | Counts match steps above; CSV opens cleanly in a spreadsheet                                                                                                                          |
| V9  | Guard    | Turn on airplane mode and try an action                                 | Offline banner tells the guard to call the resident; no data lost                                                                                                                     |

## Deliveries

| #   | Role     | Step                                                                    | Expected                                                   |
| --- | -------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| D1  | Resident | Pre-announce a delivery for the next two hours                          | Listed as expected; guard sees it on the Deliveries screen |
| D2  | Resident | Pre-announce a window longer than 24 hours                              | Rejected with a clear message                              |
| D3  | Guard    | Log a parcel for `A-302` with a photo                                   | Resident owner is notified; parcel shows Pending response  |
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
| B6  | Admin    | Add a fine and a waiver to `B-702`                                      | Unit ledger and balance update correctly                                 |
| B7  | Admin    | After the due date (or with the daily job), check late fee and reminder | Late fee applied once; resident gets one overdue notification            |
| B8  | Admin    | Export bills and payments                                               | CSV totals match the screen; no cell starts with `=`, `+`, `-` or `@`    |

## Service requests

| #   | Role           | Step                                                | Expected                                                    |
| --- | -------------- | --------------------------------------------------- | ----------------------------------------------------------- |
| R1  | Resident owner | Raise a private Plumbing request with a photo       | Request number shown; admin sees it as Open                 |
| R2  | Resident owner | Raise a common-area request (for example lift)      | Visible to the Tenant Try-as account                        |
| R3  | Tenant         | Upvote the common-area request; sort by votes       | Count increases once; cannot vote twice; sort puts it first |
| R4  | Admin          | Assign, comment, then resolve the private request   | Resident sees each update and is notified                   |
| R5  | Resident owner | Reopen or rate the resolved request                 | State and rating saved                                      |
| R6  | Tenant         | Try to open the owner account's private request URL | Not found / no access                                       |
| R7  | Admin          | Requests dashboard                                  | Category counts and averages match                          |

## Staff

| #   | Role  | Step                                                               | Expected                                             |
| --- | ----- | ------------------------------------------------------------------ | ---------------------------------------------------- |
| ST1 | Admin | Review pending, active, rejected and inactive staff links by unit  | Every state and the right audit history are shown    |
| ST2 | Admin | Mark Present, Absent and Leave on separate seeded attendance dates | Each status saves once and the monthly count updates |
| ST3 | Guard | Open the staff gate view and select the active staff member        | Only gate-appropriate details are visible            |

## Housekeeping

| #   | Role                    | Step                                                         | Expected                                               |
| --- | ----------------------- | ------------------------------------------------------------ | ------------------------------------------------------ |
| H1  | Housekeeping supervisor | Open a stock item and compare in, out and adjustment history | Running stock is correct and history stays append-only |
| H2  | Admin                   | Review a retired stock item                                  | It is visible in history but not available for new use |
| H3  | HK supervisor           | Try Gulmohar's Housekeeping page                             | Module-disabled page; Service requests still work      |

## AMC and assets

| #   | Role      | Step                                                      | Expected                                                         |
| --- | --------- | --------------------------------------------------------- | ---------------------------------------------------------------- |
| A1  | Admin     | Compare expired, current and upcoming demo lift contracts | Dates, expiry state and reminder windows agree                   |
| A2  | Committee | Open the current contract's technician visit              | Visit is read-only with its synthetic summary                    |
| A3  | Admin     | Open active, repair and retired assets                    | Each asset shows the correct state                               |
| A4  | Admin     | Add and remove a synthetic maintenance entry              | Asset history and audit record update without changing the asset |

## Notices and communication

| #    | Role     | Step                                                   | Expected                                               |
| ---- | -------- | ------------------------------------------------------ | ------------------------------------------------------ |
| NTC1 | Resident | Open a published English notice from Notices           | English notice is published and read state is recorded |
| NTC2 | Admin    | Open the Hindi withdrawn notice and its block audience | Withdrawn state and block audience are retained        |
| NTC3 | Admin    | Create a notice for owners, then withdraw it           | Publish/withdraw and audience rules agree              |

## Amenities

| #   | Role     | Step                            | Expected                                           |
| --- | -------- | ------------------------------- | -------------------------------------------------- |
| AM1 | Resident | Open a confirmed no-fee booking | Date, guest count and no-fee state are shown       |
| AM2 | Admin    | Open a cancelled booking        | Cancellation time, actor and reason remain visible |
| AM3 | Resident | Try an overlapping booking      | Availability blocks the overlap clearly            |

## Directory and privacy

| #    | Role      | Step                                                   | Expected                                                               |
| ---- | --------- | ------------------------------------------------------ | ---------------------------------------------------------------------- |
| DIR1 | Resident  | Review the flat list and a protected identity          | Protected identities show `***`; no phone numbers appear               |
| DIR2 | Admin     | Compare an active verified vehicle and an inactive one | Both states are visible; only the active registration can be allocated |
| DIR3 | Admin     | Open the active and inactive emergency contacts        | Admin sees contacts; committee role alone grants no contact access     |
| DIR4 | Committee | View the same flat in the management list              | Read-only access; no phone numbers or emergency contacts               |

## Accounts and expenses

| #    | Role      | Step                                                   | Expected                                                       |
| ---- | --------- | ------------------------------------------------------ | -------------------------------------------------------------- |
| EXP1 | Admin     | Open a bank account and an expense category            | Opening balance and category totals agree with seeded expenses |
| EXP2 | Committee | Review pending, posted and rejected synthetic expenses | Decision fields and totals match each state                    |
| EXP3 | Admin     | Export the expense report                              | CSV totals match, with spreadsheet-formula protection          |

## Tenancy and documents

| #    | Role      | Step                                                               | Expected                                                             |
| ---- | --------- | ------------------------------------------------------------------ | -------------------------------------------------------------------- |
| TEN1 | Admin     | Open tenant moves in each non-completed state                      | Awaiting consent, review, approved, rejected and cancelled are shown |
| TEN2 | Admin     | Open a completed tenant move from the occupied Green Meadows flats | Completion history and active occupancy agree                        |
| DOC1 | Committee | Open the private committee brief in the seed index                 | Allowed and downloadable through the private-file boundary           |
| DOC2 | Resident  | Try the same document URL                                          | Access denied; no path or content is exposed                         |
| DOC3 | Admin     | Archive then view an earlier document version                      | Version history is retained; no permanent file is overwritten        |

## Parking

| #   | Role     | Step                                                     | Expected                                                     |
| --- | -------- | -------------------------------------------------------- | ------------------------------------------------------------ |
| PK1 | Admin    | Open an allocated car slot and its synthetic allocation  | Slot, unit and active allocation agree                       |
| PK2 | Resident | Review waiting, fulfilled and cancelled parking requests | Each lifecycle state is shown once with the right close data |
| PK3 | Guard    | Look up the verified registration from DIR2              | The active invented vehicle, type and unit appear            |

## Emergency SOS

| #    | Role     | Step                                            | Expected                                                   |
| ---- | -------- | ----------------------------------------------- | ---------------------------------------------------------- |
| SOS1 | Resident | Open raised and cancelled synthetic alerts      | Resident can see their own unit alerts and cancel state    |
| SOS2 | Guard    | Review acknowledged and closed synthetic alerts | Acknowledgement and closure details are visible            |
| SOS3 | Admin    | Open an emergency desk contact                  | Admin can manage the contact; other roles see it read-only |

## Vendors and purchasing

| #    | Role      | Step                                                                    | Expected                                            |
| ---- | --------- | ----------------------------------------------------------------------- | --------------------------------------------------- |
| VEN1 | Admin     | Open a rated vendor and its rating                                      | Synthetic vendor and private certificate are listed |
| VEN2 | Committee | Review the draft, submitted, approved, rejected and cancelled purchases | Every state, quote and decision actor is available  |
| VEN3 | Committee | Verify the approved request's approval row                              | The raiser cannot be the approver                   |

## Patrol and metering

| #    | Role     | Step                                                                      | Expected                                            |
| ---- | -------- | ------------------------------------------------------------------------- | --------------------------------------------------- |
| PAT1 | Guard    | Scan/enter an active checkpoint code, then compare QR and typed scan rows | Both methods appear without changing the checkpoint |
| PAT2 | Admin    | Review open and closed patrol incidents and the handover note             | Resolution and acknowledgement remain append-only   |
| MTR1 | Admin    | Open a water meter and compare approved, pending and rejected readings    | Values, status and reviewer details agree           |
| MTR2 | Resident | Try to view or add a resident reading for the wrong flat                  | Access is limited to that resident's unit           |

## Home services

| #   | Role     | Step                                     | Expected                                                     |
| --- | -------- | ---------------------------------------- | ------------------------------------------------------------ |
| HS1 | Resident | Open an approved provider and its rating | Provider and hidden synthetic comment visibility follow role |
| HS2 | Admin    | Review a pending suggestion              | Suggestion can be approved or rejected                       |
| HS3 | Admin    | Review a rejected suggestion             | Synthetic review reason is retained                          |

## Polls and elections

| #   | Role      | Step                                                              | Expected                                     |
| --- | --------- | ----------------------------------------------------------------- | -------------------------------------------- |
| P1  | Admin     | Open draft, scheduled, active, completed and cancelled demo polls | Every state has the correct lifecycle fields |
| P2  | Resident  | Open an active poll and review the two made-up choices            | Selection and identity remain tenant-safe    |
| P3  | Committee | Review the completed poll result                                  | Final counts are read-only                   |

## Meetings

| #    | Role      | Step                                                               | Expected                                                 |
| ---- | --------- | ------------------------------------------------------------------ | -------------------------------------------------------- |
| MTG1 | Admin     | Open draft, scheduled, held and cancelled meetings                 | Every meeting state and its date fields agree            |
| MTG2 | Committee | Open the synthetic maintenance agenda for draft/scheduled meetings | Agenda is editable only where the workflow permits       |
| MTG3 | Resident  | Open the public held-meeting details                               | Only intended invitee and resolution information appears |

## Events

| #    | Role     | Step                                                  | Expected                                   |
| ---- | -------- | ----------------------------------------------------- | ------------------------------------------ |
| EVT1 | Admin    | Open draft, published and cancelled events            | Publish/cancel state fields are consistent |
| EVT2 | Resident | Open the published event and its synthetic Going RSVP | RSVP, date, venue and unit scope match     |
| EVT3 | Resident | Change or withdraw the RSVP, then restore it          | One active RSVP remains for the unit       |

## Community

| #    | Role     | Step                                                                     | Expected                                                         |
| ---- | -------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| COM1 | Resident | Open a joined group and its synthetic posts                              | Visible group membership and feed load                           |
| COM2 | Admin    | Compare pending, approved, hidden, rejected, removed and withdrawn posts | Each moderation state is distinct                                |
| COM3 | Resident | Browse the approved seeded listing from the six moderation-state records | Only approved public content, expiry and privacy rules are clear |

## Language and Hindi

| #     | Role     | Step                                                     | Expected                                                     |
| ----- | -------- | -------------------------------------------------------- | ------------------------------------------------------------ |
| LANG1 | Any      | Use the Gulmohar role picker and open Home               | Hindi profile preference and Hindi labels are used           |
| LANG2 | Resident | Switch to English, then back to Hindi                    | The normal switch works without changing the society         |
| LANG3 | Admin    | Turn Language Support off, refresh, then turn it back on | Hidden labels disappear and return without losing preference |

## Major works

| #   | Role      | Step                                    | Expected                                                                                |
| --- | --------- | --------------------------------------- | --------------------------------------------------------------------------------------- |
| MW1 | Admin     | Open major works across all statuses    | Planned, quoting, approved, in progress, on hold, completed and cancelled states appear |
| MW2 | Committee | Review an in-progress and on-hold row   | Progress, reason and resume state are clear                                             |
| MW3 | Resident  | Open the approved major-work list entry | Read-only status, location, progress and dates show without internal scoring controls   |

## Notifications, jobs and errors

| #   | Role      | Step                                                                                                       | Expected                                                                                                                             |
| --- | --------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| N1  | Resident  | Notifications inbox: open one, then Mark all read                                                          | Deep link opens the item; unread count clears                                                                                        |
| N2  | Resident  | **Not run in demo:** allow push and trigger a visitor approval request                                     | Mark Not run; demo notifications stay in-app                                                                                         |
| N3  | Admin     | In Structure, check a unit CSV with one bad row. Correct it, check again, save and open the import result. | The bad row shows its reason and blocks the whole save; after correction, all rows save together and the result is linked (CORE-43). |
| N4  | Developer | Health after the 18:30 UTC daily run                                                                       | Daily job fresh; no new critical errors                                                                                              |
| N5  | Any       | Open a broken link such as `/requests/00000000-0000-0000-0000-000000000000`                                | Friendly page with a reference ID                                                                                                    |

**Historical results below:** these dated reports describe the build and data at the time of each run, including failures later retested. Use the [module tracker](#p67-module-progress) and [P67 acceptance record](./IMPLEMENTATION_PLAN.md#p67) for final results, not the old record names or rollout status.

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
Clubhouse recurrence with its bookings. Hosted retest is recorded below.

### Hosted regression retest — 2026-12-09

| Check                             | Result  | Evidence                                                                                                                                                                                                                                                                                                                      |
| --------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resident opens an Admin route     | Pass    | Clear no-access page with Back to Home; [Core denial](./uat-screenshots/p67/regression/01-core-resident-admin-denied.png)                                                                                                                                                                                                     |
| Committee opens Staff             | Pass    | Society Staff loaded in View Only mode without React `#441`                                                                                                                                                                                                                                                                   |
| Guard opens A-01B Gate staff      | Pass    | Demo Gate Helper appeared with the Check In action                                                                                                                                                                                                                                                                            |
| Future-dated Visitor code         | Fail    | A code starting 10 Dec 2026 at 10:00 still returned “This visitor code has expired.” The database now returns safe timing fields for future/elapsed codes; local integration coverage passes, hosted retest is pending.                                                                                                       |
| Direct Guard Visitors navigation  | Partial | One direct page load returned React `#441`; opening Visitors from the Gate home loaded successfully and the normal code-validation surface rendered                                                                                                                                                                           |
| Invalid Billing UPI reference     | Pass    | The field and summary said “Enter 6 to 30 letters or numbers”; no validation regex was exposed                                                                                                                                                                                                                                |
| Housekeeping request Back control | Pass    | The form offered Back to Housekeeping and returned to `/housekeeping`, not a missing page                                                                                                                                                                                                                                     |
| Public plans and Help Centre      | Pass    | Beta showed Basic–Ultra without prices, the enquiry exposed the plan selector, and the public Help Centre opened its direct article route. [Plans](./uat-screenshots/p68/01-beta-plans.png), [Enquiry](./uat-screenshots/p68/02-beta-enquiry-plan.png), [Help article](./uat-screenshots/p68/03-beta-help-centre-article.png) |
| Amenity cancellation audit        | Partial | The undated Admin Amenities page loaded, but changing to 17 Dec repeatedly raised React `#441`; cancellation actor/time could not be re-read                                                                                                                                                                                  |

### Directory UAT — 2026-12-09

These checks predate [P88](./PRD.md#d-129). Committee contact access in the original evidence is no longer expected.

| Check                          | Result | Evidence                                                                                                                                                                                                 |
| ------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DIR1: Resident visibility      | Pass   | A-01A showed name and phone hidden, unit visible, with 56 permitted entries. [Resident directory](./uat-screenshots/p67/directory/01-resident-directory.png)                                             |
| DIR2: Admin vehicle states     | Pass   | `KADEMO0001` was active/verified and `KADEMO0002` inactive; the active vehicle exposed edit/revoke/deactivate controls. [Admin directory](./uat-screenshots/p67/directory/02-admin-directory.png)        |
| DIR3: Admin emergency contacts | Fail   | The Resident A-01A view showed `Demo Emergency Contact`, but Admin selected A-01A and displayed “No Emergency Contacts”. [Admin empty state](./uat-screenshots/p67/directory/03-admin-contact-empty.png) |
| Committee directory access     | Pass   | Committee loaded the directory with vehicle/contact history and no write controls. [Committee directory](./uat-screenshots/p67/directory/04-committee-readonly.png)                                      |

### Tenancy UAT — 2026-12-09

| Check                    | Result  | Evidence                                                                                                                                                                                                                               |
| ------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TEN1: lifecycle schedule | Partial | The Admin schedule showed E-04B Rejected, E-03B Awaiting Admin Review, E-03A Awaiting Owner Consent, E-05A Cancelled and E-04A Scheduled, plus completed rows. [Admin move schedule](./uat-screenshots/p67/tenancy/01-admin-moves.png) |
| TEN2: completed move     | Partial | Completed rows were visible, including B-05B, but the role view exposed no row/detail link for verifying actual completion, consent, proofs and active occupancy together.                                                             |
| Move controls by role    | Partial | The displayed Admin surface was read-only schedule data only, so no safe move-completion action or private tenant identity was exercised.                                                                                              |

### Accounts and Expenses UAT — 2026-12-09

| Check                       | Result  | Evidence                                                                                                                                                                                                                         |
| --------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EXP1: books and account     | Partial | Demo Operations Bank showed ₹50,000.00. Posted, pending and rejected expenses were listed, but the cash/bank book showed 0 entries for 1 Apr–9 Dec. [Admin accounts](./uat-screenshots/p67/expense/01-admin-accounts.png)        |
| EXP1: report reconciliation | Fail    | The posted ₹1,250 Demo Plumbing Supplier expense was visible in Accounts, while the Accounts report showed ₹0 expenditure for the same 1 Apr–9 Dec period. [Expense report](./uat-screenshots/p67/expense/03-expense-report.png) |
| EXP2: Committee decisions   | Pass    | Committee saw pending, posted and rejected expenses with recorder/approver/reason details and no write controls. [Committee Accounts](./uat-screenshots/p67/expense/04-committee-decisions.png)                                  |
| EXP3: export                | Partial | The report exposed Download Entries CSV and Download Summary PDF, but file contents and formula protection were not inspected. [Reports screen](./uat-screenshots/p67/expense/03-expense-report.png)                             |

### AMC UAT — 2026-12-09

| Check                       | Result | Evidence                                                                                                                                                                |
| --------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1: Admin contract states   | Pass   | Admin saw Expired, Current/Active and Upcoming demo lift contracts with 60/30-day reminder windows. [Admin contracts](./uat-screenshots/p67/amc/01-admin-contracts.png) |
| A2: Committee current visit | Pass   | Committee saw the 21 Nov 2026 Demo Technician visit and synthetic summary with no write controls. [Committee AMC](./uat-screenshots/p67/amc/02-committee-current.png)   |

### Assets UAT — 2026-12-09

| Check                  | Result | Evidence                                                                                                                                                                                      |
| ---------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A3: asset states       | Pass   | Admin saw Demo Lift Active, Repair and Retired with In Use, Under Repair and Retired states. [Admin assets](./uat-screenshots/p67/asset/01-admin-assets.png)                                  |
| A4: add maintenance    | Pass   | Added a synthetic maintenance entry to Demo Lift Active; the history showed it immediately. [Maintenance added](./uat-screenshots/p67/asset/03-maintenance-added.png)                         |
| A4: remove maintenance | Pass   | Confirmed removal showed No Maintenance Recorded; the action explained that the entry remains in the audit log. [Maintenance removed](./uat-screenshots/p67/asset/04-maintenance-removed.png) |

### Documents UAT — 2026-12-09

| Check                    | Result  | Evidence                                                                                                                                                                                           |
| ------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Committee direct route   | Partial | A direct `/documents` open returned React `#441`; entering Documents from Committee navigation recovered normally. [Direct-route error](./uat-screenshots/p67/document/01-committee-documents.png) |
| Admin/Committee folder   | Pass    | The Demo Committee Files folder loaded `Demo private committee brief` version 1. [Admin folder](./uat-screenshots/p67/document/03-admin-folder.png)                                                |
| DOC1: Committee download | Pass    | Committee generated a private five-minute Supabase download link for the PDF. [Committee download](./uat-screenshots/p67/document/05-committee-download.png)                                       |
| DOC2: Resident denial    | Pass    | Resident opening the private folder saw Document unavailable with no title, path or link. [Resident denial](./uat-screenshots/p67/document/04-resident-denied.png)                                 |
| DOC3: version history    | Pass    | The December 5 post-reset UAT already verified archive/version preservation; the current folder still exposes version 1.                                                                           |

**Module result:** Documents remains a **Pass** for its documented DOC1–DOC3
first-pass slice because the private-file download, denial and version checks are
covered. Direct-route React `#441` is an open navigation reliability finding.

### Parking UAT — 2026-12-09

| Check                        | Result | Evidence                                                                                                                                                                       |
| ---------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PK1: Admin slot allocation   | Pass   | Demo Car Slot 1 was allocated to A-01A, available and editable; the admin summary showed 1 allocated slot. [Admin parking](./uat-screenshots/p67/parking/01-admin-parking.png) |
| PK2: Resident request states | Pass   | Resident saw one waiting request plus past allocated and cancelled requests with close dates. [Resident parking](./uat-screenshots/p67/parking/02-resident-parking.png)        |
| PK3: Guard vehicle lookup    | Pass   | KADEMO0001 resolved to a verified car at A-01A, matching the approved Directory lookup contract. [Guard lookup](./uat-screenshots/p67/parking/03-guard-vehicle-lookup.png)     |

### Emergency SOS UAT — 2026-12-09

| Check                       | Result  | Evidence                                                                                                                                                                                           |
| --------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SOS1: Resident alerts       | Pass    | Resident saw their raised Medical alert and cancelled Other Emergency history with unit, actor and cancel reason. [Resident SOS](./uat-screenshots/p67/sos/01-resident-alerts.png)                 |
| SOS2: Guard response states | Pass    | Guard saw raised, acknowledged and closed alerts with acknowledgement/update/close controls. [Guard SOS](./uat-screenshots/p67/sos/02-guard-alerts.png)                                            |
| SOS3: Admin contact         | Partial | `Demo gate desk` was visible, but Admin can edit/archive it in Manage Emergency Contacts; it is not read-only on the Admin SOS screen. [Admin SOS](./uat-screenshots/p67/sos/03-admin-contact.png) |

### Patrol UAT — 2026-12-09

| Check                          | Result | Evidence                                                                                                                                                                     |
| ------------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PAT1: Guard typed checkpoint   | Pass   | `DEMG42` recorded Demo East Gate and appeared in Recent Scans with actor, time and typed-code source. [Typed scan](./uat-screenshots/p67/patrol/01-guard-typed-scan.png)     |
| PAT2: Admin incidents/handover | Pass   | Admin saw open and closed incidents with the repair follow-up and the acknowledged synthetic handover note. [Admin patrol](./uat-screenshots/p67/patrol/02-admin-patrol.png) |

### Metering UAT — 2026-12-09

| Check                        | Result | Evidence                                                                                                                                                                                                                                              |
| ---------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MTR1: Admin lifecycle states | Pass   | Admin saw one pending review, an approved Guard reading, a rejected reading with reason, usage and billing controls for Demo Water Meter 1. [Admin metering](./uat-screenshots/p67/metering/01-admin-metering.png)                                    |
| MTR2: Resident own-flat view | Pass   | Resident saw only A-01A's meter, the pending review, approved usage and rejection reason; A-01B and submit controls for a second concurrent pending reading were absent. [Resident metering](./uat-screenshots/p67/metering/02-resident-metering.png) |

### Home Services UAT — 2026-12-09

| Check                            | Result | Evidence                                                                                                                                                                                                      |
| -------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HS1: Admin provider lifecycle    | Pass   | Admin saw the pending electrician, approved plumber and rejected painter with the stored rejection reason and review actions. [Admin Home Services](./uat-screenshots/p67/home-service/01-admin-services.png) |
| HS2: Resident approved-only list | Pass   | Resident saw only Demo Approved Plumber; pending and rejected providers were hidden. [Resident Home Services](./uat-screenshots/p67/home-service/02-resident-services.png)                                    |
| HS3: Comment visibility          | Pass   | Resident could see their hidden comment and its moderation reason, while the page made the limited visibility explicit. [Provider detail](./uat-screenshots/p67/home-service/03-resident-provider-detail.png) |

### Polls UAT — 2026-12-09

| Check                              | Result  | Evidence                                                                                                                                                                                                                                           |
| ---------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POL1: Admin/Committee lifecycle    | Pass    | Both roles showed scheduled, cancelled, completed and draft lifecycle rows; Committee had no creation controls. [Admin polls](./uat-screenshots/p67/poll/01-admin-polls.png), [Committee polls](./uat-screenshots/p67/poll/03-committee-polls.png) |
| POL2: Resident ballot availability | Partial | Resident saw no active polls because the seeded active poll closed at the start of 9 Dec; the voting-representative entry remained visible. [Resident polls](./uat-screenshots/p67/poll/02-resident-polls.png)                                     |
| POL3: Committee result detail      | Partial | Opening the completed poll produced the generic Could Not Load Polls state with hosted React `#441`, so result content could not be confirmed. [Result failure](./uat-screenshots/p67/poll/04-committee-result.png)                                |

### Meetings UAT — 2026-12-09

| Check                         | Result  | Evidence                                                                                                                                                                                                                       |
| ----------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MTG1: Admin lifecycle list    | Pass    | Admin showed draft, scheduled, held and cancelled meeting rows with lifecycle filters and creation entry points. [Admin meetings](./uat-screenshots/p67/meeting/01-admin-meetings.png)                                         |
| MTG2: Held meeting detail     | Partial | Held detail loaded, but it had no invitees, agenda, resolutions or minutes; only the draft-minutes and action-item controls were visible. [Held detail](./uat-screenshots/p67/meeting/02-held-detail.png)                      |
| MTG3: Resident public history | Partial | Resident saw no upcoming or past meetings even though Admin showed held and cancelled meetings, so the public held-detail journey was unavailable. [Resident meetings](./uat-screenshots/p67/meeting/03-resident-meetings.png) |

### Events UAT — 2026-12-09

| Check                     | Result | Evidence                                                                                                                                                                                                                          |
| ------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EVT1: Admin lifecycle     | Pass   | All-events view showed published, draft and cancelled records with filters and RSVP capacity/counts. [Admin events](./uat-screenshots/p67/event/02-admin-all-events.png)                                                          |
| EVT2: Resident event view | Pass   | Resident saw published and cancelled events and the seeded Going state for A-01A. [Resident events](./uat-screenshots/p67/event/03-resident-events.png), [Event detail](./uat-screenshots/p67/event/04-resident-event-detail.png) |
| EVT3: RSVP change/restore | Pass   | Resident changed to Not Going, then restored Going for 3 people; reload showed 77/80 places left and the original Going state. [Restored RSVP](./uat-screenshots/p67/event/05-rsvp-restored.png)                                  |

### Final uncovered-module batch — 2026-12-09

| Check                                  | Result  | Evidence                                                                                                                                                                                                                                                                                                                |
| -------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VEN1: Vendor detail and documents      | Partial | The Admin list showed Demo Works Contractor and its 4/5 rating, but opening the contractor detail still raised hosted React `#441` (`ERR-E1B5C14F44`), so the certificate and rating detail could not be confirmed. [Vendor detail failure](./uat-screenshots/p67/vendor/02-vendor-detail.png)                          |
| VEN2/VEN3: Purchase lifecycle/approval | Pass    | Committee saw draft, submitted, approved, rejected and cancelled purchases. The approved request named Demo Committee Member 1 as approver while Demo Administrator raised it. [Lifecycle](./uat-screenshots/p67/vendor/03-committee-vendors.png), [Approver](./uat-screenshots/p67/vendor/04-approved-request.png)     |
| COM1/COM2: Group and moderation states | Pass    | Resident opened Demo Garden Group with hidden, approved and pending posts. Admin queues exposed pending, hidden, rejected and removed posts/listings; the Reported queue was empty. [Group](./uat-screenshots/p67/community/02-garden-group.png), [Moderation](./uat-screenshots/p67/community/05-admin-moderation.png) |
| COM3: Marketplace seed coverage        | Pass    | Admin seed data covered six moderation states, while Resident correctly saw only the one approved public listing and its 30-day expiry. [Marketplace](./uat-screenshots/p67/community/03-marketplace.png), [Detail](./uat-screenshots/p67/community/04-listing-detail.png)                                              |
| LANG1/LANG2: Hindi and language switch | Pass    | Gulmohar Resident opened in Hindi, changed to English and then restored Hindi without changing society. [Hindi Home](./uat-screenshots/p67/language/01-gulmohar-hindi-home.png), [English](./uat-screenshots/p67/language/03-english-switch.png)                                                                        |
| LANG3: Admin language availability     | Pass    | Gulmohar Admin showed the Hindi availability control and explained that disabling Hindi preserves the saved preference. No separate whole-module toggle was available, so the runnable control matched the current product surface. [Admin language](./uat-screenshots/p67/language/05-admin-language-settings.png)     |
| MW1: Admin lifecycle states            | Pass    | Admin showed planned, quoting, approved, in-progress, on-hold, completed and cancelled major works with budgets, spend and progress. [Admin states](./uat-screenshots/p67/major-work/01-admin-all-states.png)                                                                                                           |
| MW2: Committee review                  | Pass    | Committee saw in-progress and on-hold work, the hold reason and View Only messaging, with no edit controls. [Committee states](./uat-screenshots/p67/major-work/02-committee-states.png)                                                                                                                                |
| MW3: Resident major-work list          | Pass    | Resident saw approved work with location, status, progress and dates, and no internal scoring controls, matching the approved resident list contract. [Resident Major Works](./uat-screenshots/p67/major-work/03-resident-major-works.png)                                                                              |

### Final data and privacy batch — 2026-12-09

| Check                            | Result  | Evidence                                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DIR1–DIR3: Directory boundaries  | Pass    | Admin search for A-01A selected Demo Resident 1, showed KADEMO0001 active/verified and KADEMO0002 inactive, and exposed the A-01A Demo Emergency Contact after that unit was selected. [A-01A search](./uat-screenshots/p67/directory/05-a01a-search.png), [Contact](./uat-screenshots/p67/directory/06-a01a-contact.png) |
| EXP1/EXP2: Accounts decisions    | Partial | Accounts retained pending, posted and rejected rows with decision actors. The posted ₹1,250 Plumbing expense remained absent from the report, which still showed ₹0 expenditure. [Books](./uat-screenshots/p67/expense/01-admin-accounts.png), [Report](./uat-screenshots/p67/expense/06-accounts-report-final.png)       |
| TEN1/TEN2: Move lifecycle/detail | Partial | Lifecycle rows and B-05B detail were available, but the completed move still showed owner consent and required proofs as Pending while separately saying the move completed and activated Core occupancy. [Completed detail](./uat-screenshots/p67/tenancy/05-completed-detail.png)                                       |
| PK3: Guard vehicle context       | Pass    | Guard lookup returned a verified car for Unit A-01A; the separate Parking allocation is checked in PK1/PK2, not exposed through Directory. [Guard lookup](./uat-screenshots/p67/parking/04-guard-final.png)                                                                                                               |
| SOS2/SOS3: History and contact   | Partial | Guard saw raised, acknowledged, closed and cancelled alerts with raiser/time, but transition actor/time was not shown in history; Admin contact management remained editable. [Guard history](./uat-screenshots/p67/sos/04-guard-final.png)                                                                               |

### Final Core operations batch — 2026-12-09

| Check                                      | Result  | Evidence                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ST1/ST2: Staff admin states and attendance | Partial | Admin showed active, pending-review and blocked staff states. Existing Present, Absent and Leave dates saved successfully, but rejected/inactive unit-link audit history was still not exposed. [Admin Staff](./uat-screenshots/p67/staff/05-maintenance-worker-detail.png), [Attendance](./uat-screenshots/p67/staff/07-attendance-saved.png) |
| ST3: Guard-only staff details              | Pass    | Guard A-01B showed Demo Gate Helper with its Check In action and no Admin employment fields. [Guard staff](./uat-screenshots/p67/staff/06-guard-final-pass.png)                                                                                                                                                                                |
| H1/H2: Housekeeping stock history          | Pass    | The full 15 Nov–9 Dec range showed 20 L stock in, 6 L stock out and the 1 L adjustment, reconciling to the 13 L balance; the retired mop stayed inactive. [Housekeeping history](./uat-screenshots/p67/housekeeping/06-full-history.png)                                                                                                       |
| NTC1/NTC2: Notice visibility/read state    | Pass    | Resident opened the published notice and Admin then showed Read by 1; the archived Hindi audience had already been verified. [Resident detail](./uat-screenshots/p67/notice/05-resident-detail.png), [Admin read count](./uat-screenshots/p67/notice/06-admin-final-read-count.png)                                                            |
| NTC3: Publish/withdraw workflow            | Not run | The shared-demo publish action sends alerts, so a new owner-targeted notice was not created or withdrawn during the remaining batch.                                                                                                                                                                                                           |
| AM1/AM3: Amenity availability              | Pass    | Resident saw the confirmed A-01A booking and an occupied unavailable slot for that date, so an overlapping booking had no available submission path. [Occupied slot](./uat-screenshots/p67/amenity/07-resident-overlap.png)                                                                                                                    |
| AM2: Cancellation audit                    | Partial | Normal calendar navigation to 17 Dec still hit React `#441` (`ERR-65161084D5`), so the cancellation actor/time could not be re-read. [Date failure](./uat-screenshots/p67/amenity/06-date-17-final.png)                                                                                                                                        |

### Final governance batch — 2026-12-09

| Check                                | Result  | Evidence                                                                                                                                                                                                                             |
| ------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P1/P2: Poll list and Resident ballot | Partial | Lifecycle list evidence remains complete, but there was no open Resident ballot because the active seed had elapsed; the scheduled seed was still not open. [Committee list](./uat-screenshots/p67/poll/05-committee-final-list.png) |
| P3: Completed poll result            | Partial | Committee opening the completed poll again produced Could Not Load Polls with hosted React `#441`. [Poll detail failure](./uat-screenshots/p67/poll/06-committee-final-detail.png)                                                   |
| MTG1/MTG2: Meeting and agenda review | Pass    | Admin/Committee lifecycle and read-only scheduled agenda loaded with the synthetic maintenance proposal. [Committee agenda](./uat-screenshots/p67/meeting/06-committee-scheduled-detail.png)                                         |
| MTG3: Resident public meeting route  | Partial | Resident Meetings now failed with React `#441` (`ERR-DD06FF9741`) instead of showing held, scheduled or cancelled history. [Resident route failure](./uat-screenshots/p67/meeting/07-resident-final-error.png)                       |

### Hosted full-pass retest — 2026-12-09

TestDB migrations were applied and the beta demo was reset with trace
`p67-full-pass-reseed-ca`. All 13 integrity checks passed after the reset.
Visitor and Notice test records were cancelled/withdrawn after verification.
The final held-meeting migration was then applied and PR #37 merged to beta.
One final reset used trace `p67-final-held-date-reseed`; all 13 integrity
checks passed again, and the Resident list and detail showed the held meeting
on 7 Dec 2026.

| Module/check                          | Result | Evidence                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vendor contractor and certificate     | Pass   | Contractor detail, 4/5 rating, private certificate and quote lifecycle all rendered. [Vendor detail](./uat-screenshots/p67/vendor/05-post-reset-detail.png)                                                                                                                                                                            |
| Accounts report reconciliation        | Pass   | The report showed ₹1,250 expenditure, matching the posted Plumbing expense. [Accounts report](./uat-screenshots/p67/expense/07-post-reset-report.png)                                                                                                                                                                                  |
| Tenancy completed proof/consent       | Pass   | B-05B showed completed consent, proof, scheduling, actual completion and Core occupancy with matching history. [Completed move](./uat-screenshots/p67/tenancy/06-post-reset-completed.png)                                                                                                                                             |
| Amenities cancellation audit          | Pass   | The 19 Dec cancelled A-01B booking loaded and showed the reason, actor and timestamp. [Cancellation audit](./uat-screenshots/p67/amenity/08-post-reset-cancelled.png)                                                                                                                                                                  |
| Poll completed result                 | Pass   | Committee saw 31/43 turnout and 18/13 result tallies without React `#441`. [Poll result](./uat-screenshots/p67/poll/07-post-reset-result.png)                                                                                                                                                                                          |
| Poll Resident active ballot           | Pass   | Resident saw the active A-01A ballot, two choices and live 0/1 result state. [Resident ballot](./uat-screenshots/p67/poll/08-post-reset-resident-active.png)                                                                                                                                                                           |
| Meeting Resident and Committee detail | Pass   | Resident saw scheduled, held and cancelled records; after the final reset the held detail showed 7 Dec 2026 and loaded with intended invitee scope and public-only detail. [Resident meetings](./uat-screenshots/p67/meeting/09-post-reset-resident.png), [Held detail](./uat-screenshots/p67/meeting/10-post-reset-resident-held.png) |
| SOS audit timelines                   | Pass   | Guard saw raised, acknowledged, closed and cancelled events with actor and time. [SOS timeline](./uat-screenshots/p67/sos/05-post-reset-guard-timeline.png)                                                                                                                                                                            |
| Visitor future-code timing            | Pass   | A code beginning 10 Dec returned “This visitor code is not valid yet”; the test pre-approval was then cancelled. [Guard result](./uat-screenshots/p67/visitor/10-post-reset-future-validation.png)                                                                                                                                     |
| Notice publish/withdraw               | Pass   | Owner-only notice published and reached 43 flats, then appeared as Withdrawn in Archive. [Published](./uat-screenshots/p67/notice/07-post-reset-published.png), [Withdrawn](./uat-screenshots/p67/notice/09-post-reset-archive.png)                                                                                                    |
| Staff approved everyday contract      | Pass   | Admin saw pending domestic registration, active/blocked staff and active society staff; society attendance already passed Present/Absent/Leave, and Guard saw only gate-safe domestic details. [Admin Staff](./uat-screenshots/p67/staff/08-post-reset-admin.png)                                                                      |
| Core approved everyday contract       | Pass   | Household isolation, Resident Admin denial, theme persistence and public interaction checks passed; developer module control remains in the separate MFA row. [Core denial](./uat-screenshots/p67/regression/01-core-resident-admin-denied.png)                                                                                        |

**Current outcome:** the complete first-pass hosted retest is finished: **all
27 registered modules pass their approved everyday workflow**. Earlier
Partial results above are retained as evidence of what the release repaired.
Developer MFA and owner UI/UX acceptance remain separate, explicitly tracked
rows.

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

The archived synthetic version 2 belonged to this run and was replaced by
later resets. The public demo opened on 2026-12-08. The subsequent [P67
review](./IMPLEMENTATION_PLAN.md#p67) covered module and developer checks;
separate demo acceptance remains open.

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

| Check                                                       | Result  | Evidence                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B3: Resident opens a bill and downloads it                  | Partial | Bill details showed the Rs. 3,500 charge and total, with a 10 Dec 2026 due date. The PDF link started a download, but the browser harness did not expose the file for inspection.                                                                                                                                                 |
| B8: Admin exports billing CSVs                              | Fail    | Clicking **Export Collections CSV** left the button disabled; no download or success message appeared, so totals and formula-safe cells could not be checked.                                                                                                                                                                     |
| C1: Developer signs in and opens Health                     | Pass    | Production and public-demo developer MFA sign-in succeeded. Fresh public-demo Health showed 0 critical, 0 error, 0 warning and 0 info rows; module controls also loaded. [Public-demo Health](./uat-screenshots/p67/developer/03-public-demo-health.png), [Module control](./uat-screenshots/p67/developer/02-module-control.png) |
| C4: Resident views household members                        | Pass    | `/household` showed only Demo Resident 1 in A-01A.                                                                                                                                                                                                                                                                                |
| C5: Resident opens an admin URL                             | Fail    | `/admin/billing` showed a generic “Something went wrong” page with React error `#441`, not the expected no-access page; no billing data was rendered.                                                                                                                                                                             |
| C7: Admin disables and re-enables Deliveries                | Not run | Admin Features was read-only and Society settings exposed no module toggle; no society feature setting was changed.                                                                                                                                                                                                               |
| DIR1: Resident checks directory visibility                  | Partial | Profile preferences showed name off, unit on and phone off. Searching for A-01A returned no resident entry, so visibility from another resident account was not verified.                                                                                                                                                         |
| HS1: Resident opens approved plumber                        | Pass    | `Demo Approved Plumber` and its rating loaded; the resident saw the synthetic comment marked hidden.                                                                                                                                                                                                                              |
| COM1: Resident opens Garden Group                           | Pass    | `/community/groups/499d58fc-e712-4eac-8bea-525b055da2b3` showed membership and the hidden, approved and pending synthetic posts.                                                                                                                                                                                                  |
| NTC1: Resident opens water-tank notice                      | Partial | The published English notice opened. The page did not expose whether its read state was recorded.                                                                                                                                                                                                                                 |
| NTC3: Admin publishes and withdraws a notice                | Not run | The publish form warned it sends in-app alerts and available push notifications; phone push is outside demo UAT, so no notice was created.                                                                                                                                                                                        |
| LANG2: Resident switches Gulmohar language                  | Pass    | The profile saved English and then Hindi; Home returned in Hindi and the society remained Gulmohar Apartments.                                                                                                                                                                                                                    |
| LANG3: Admin toggles Language Support                       | Not run | Society settings only exposed Hindi availability, not the Language Support module toggle; no setting was changed.                                                                                                                                                                                                                 |
| R2: Tenant views common-area request                        | Pass    | The existing P61 synthetic common-area Lift request appeared in the Tenant request list as Open, with one upvote.                                                                                                                                                                                                                 |
| R3: Tenant checks upvote and sort controls                  | Partial | The open Lift request showed 1 upvote and **Remove upvote** for the Tenant; no sort-by-votes control appeared, and duplicate-vote protection was not retested.                                                                                                                                                                    |
| R4: Admin assigns, comments on and resolves private request | Not run | The synthetic P61 request detail route failed with React `#441` before any action; no request changes were made.                                                                                                                                                                                                                  |
| R5: Resident reopens or rates a resolved request            | Not run | The request detail route failed with React `#441`; no rating or status change was attempted.                                                                                                                                                                                                                                      |
| R1: Resident opens private request with photo               | Partial | The existing P61 synthetic Plumbing request was Open for A-01A with one photo; Admin also saw it Open. The request-creation workflow was not repeated.                                                                                                                                                                            |
| V8: Admin reviews visitor dashboard                         | Partial | The Admin page listed the P61 visitor outcomes and seeded states, but exposed no export control or aggregate counts to verify the CSV expectation.                                                                                                                                                                                |
| D6: Admin reviews delivery dashboard                        | Partial | The Admin page listed P61 denied/collected and seeded delivery states; no summary counts appeared for comparison with the script.                                                                                                                                                                                                 |
| R7: Admin reviews request dashboard                         | Partial | The page showed 6 open, 1 resolved and 1 closed requests, plus category averages; totals were not independently reconciled against all records.                                                                                                                                                                                   |
| ST1: Admin opens maintenance worker                         | Partial | The active worker detail showed A-01B linked. Pending, rejected and inactive unit-link states and their audit history were not shown in the opened detail.                                                                                                                                                                        |
| N5: Any role opens a broken request link                    | Fail    | The synthetic missing-request URL showed the generic React `#441` error page and no friendly reference ID.                                                                                                                                                                                                                        |
| R6: Tenant opens owner's private request                    | Fail    | The Tenant view showed generic React `#441`, not the expected not-found/no-access page. No private request details rendered.                                                                                                                                                                                                      |
| ST3: Guard opens staff gate view                            | Partial | The gate page loaded, but A-01B showed no registered domestic staff. No active domestic staff member was available to verify gate-only details.                                                                                                                                                                                   |
| H1: Supervisor reviews floor-cleaner stock                  | Partial | Current stock was 13.000 litres; the 1–5 Dec report showed 0 usage and one -1.000-litre adjustment on 2 Dec. No stock-in/out entries appeared to reconcile the balance or history.                                                                                                                                                |
| H3: Gulmohar housekeeping remains disabled                  | Fail    | The supervisor page showed generic React `#441` (`ERR-24A1B65A51`), not the disabled-module page. Resident `/requests` still loaded all seven seeded requests.                                                                                                                                                                    |
| C6: Admin saves font preference                             | Partial | `Use device default` persisted after reload and was restored to Homeish typography. The profile exposed no session-ID control; sign-out persistence was not checked.                                                                                                                                                              |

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

<a id="combined-owner-review"></a>

## Combined owner review gate — 2026-12-09

Use one review for the owner-approval parts of P65, P67 and P68. Engineering
verification, hosted release checks and actions requiring an authenticator
remain conditional work after that review.

| Area                      | What to review                                                                                                          | Current evidence                                                                                                                                                                                                                                                                  | Owner decision |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| P67 modules               | The everyday functional and visual slice for all 27 registered modules                                                  | [Module tracker and journeys](#p67-module-progress)                                                                                                                                                                                                                               | Owner accepted |
| P68 plans and Help Centre | Basic–Ultra plans, add-ons, plan enquiry field and public Help Centre                                                   | [Plans](./uat-screenshots/p68/01-beta-plans.png), [Enquiry](./uat-screenshots/p68/02-beta-enquiry-plan.png), [Help article](./uat-screenshots/p68/03-beta-help-centre-article.png)                                                                                                | Owner accepted |
| P65 support               | Contact Support layout, privacy copy, disabled send state while paused, and the synthetic create/read/close walkthrough | [Paused form](./uat-screenshots/p65/01-beta-support-paused.png), [Open Homeish ticket](./uat-screenshots/p65/02-beta-ticket-open.png), [Closed in Zoho](./uat-screenshots/p65/03-zoho-ticket-closed.png), [Live enabled](./uat-screenshots/p65/04-production-support-enabled.png) | Owner accepted |

Recorded owner reply on 2026-12-09:

> I approve the combined P65, P67 and P68 beta UI/UX evidence. Proceed with the
> P68 main promotion, the P67 developer MFA session, and live support enablement
> only after their required technical checks pass.

If any screen is not acceptable, list the exception by phase, module or screen.
The accepted rows become `Owner accepted`; exceptions remain `Pending` or
`Changes requested`. The combined approval does not approve real-society data,
payments, onboarding or unrelated production changes.

After an unqualified combined approval:

1. Mark P67.29 and P67 UI/UX acceptance complete, while P67.28 remains a
   coordinated MFA session because it needs the owner's authenticator.
2. Promote verified P68 beta work to `main` through the normal PR and required
   checks.
3. Run the P65 synthetic beta Zoho create/read/close smoke and health checks.
4. Enable live support only if the smoke and health gates pass; otherwise stop
   and report the blocker.

**Combined review follow-through:** the P65 beta smoke passed on 2026-12-09.
Synthetic ticket 102 was created as Open in Homeish, appeared in Zoho, and was
closed in Zoho; beta support was paused again afterward. PR #39 passed all
required checks. After live and demo were resumed, Live Migrate applied the
pending migrations, all 13 integrity checks passed and PR #39 merged to
``main`. Main CI, CodeQL and the production/demo health endpoints passed. On
2026-12-17 the public demo migrations and guarded reset also completed, showing
Green Meadows as Ultra and Gulmohar as Basic. Production and public-demo
developer MFA then succeeded, fresh public-demo Health was clean, and live
support was enabled.

<a id="p67-module-progress"></a>

## P67 module progress tracker

This tracker has one row for each of the 27 keys in
`src/core/modules/module-types.ts`. `Pass` means the documented first-pass
functional slice succeeded; it does not mean every script row or possible
interaction has been tested. `Partial` means some checks are recorded but the
first-pass slice is unfinished; `Not run` means no assistant evidence is
recorded. Owner review is separate: all rows remain **Pending** until the
owner gives the [combined review decision](#combined-owner-review) or records
specific exceptions. Overall: **27 of 27 first-pass workflows passed, 0
partial, 27 owner-accepted**. P67.28 developer MFA now passes after the fresh
public-demo verification.

| ID     | Module                                    | Assistant functional UAT | Owner UI/UX review | Evidence                                                                                                                                                                                                                                                                                                                                             |
| ------ | ----------------------------------------- | ------------------------ | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P67.1  | Core platform (`core`)                    | Pass — 2026-12-09        | Accepted           | [Core journey and error](./uat-screenshots/p67/core/)                                                                                                                                                                                                                                                                                                |
| P67.2  | Visitors (`visitor`)                      | Pass — 2026-12-09        | Accepted           | [Visitor journey](./uat-screenshots/p67/visitor/)                                                                                                                                                                                                                                                                                                    |
| P67.3  | Deliveries (`delivery`)                   | Pass — 2026-12-09        | Accepted           | [Delivery journey](./uat-screenshots/p67/delivery/)                                                                                                                                                                                                                                                                                                  |
| P67.4  | Billing (`billing`)                       | Pass — 2026-12-09        | Accepted           | [Billing journey](./uat-screenshots/p67/billing/)                                                                                                                                                                                                                                                                                                    |
| P67.5  | Service Requests (`service_request`)      | Pass — 2026-12-09        | Accepted           | [Hosted regression pass](#hosted-regression-retest--2026-12-09)                                                                                                                                                                                                                                                                                      |
| P67.6  | Staff (`staff`)                           | Pass — 2026-12-09        | Accepted           | [Staff journey](./uat-screenshots/p67/staff/)                                                                                                                                                                                                                                                                                                        |
| P67.7  | Housekeeping (`housekeeping`)             | Pass — 2026-12-09        | Accepted           | [Housekeeping journey](./uat-screenshots/p67/housekeeping/)                                                                                                                                                                                                                                                                                          |
| P67.8  | AMC (`amc`)                               | Pass — 2026-12-09        | Accepted           | [AMC journey](./uat-screenshots/p67/amc/)                                                                                                                                                                                                                                                                                                            |
| P67.9  | Notices (`notice`)                        | Pass — 2026-12-09        | Accepted           | [Notice journey](./uat-screenshots/p67/notice/)                                                                                                                                                                                                                                                                                                      |
| P67.10 | Amenities (`amenity`)                     | Pass — 2026-12-09        | Accepted           | [Amenity journey](./uat-screenshots/p67/amenity/)                                                                                                                                                                                                                                                                                                    |
| P67.11 | Directory (`directory`)                   | Pass — 2026-12-09        | Accepted           | [Directory journey](./uat-screenshots/p67/directory/)                                                                                                                                                                                                                                                                                                |
| P67.12 | Accounts and Expenses (`expense`)         | Pass — 2026-12-09        | Accepted           | [Accounts journey](./uat-screenshots/p67/expense/)                                                                                                                                                                                                                                                                                                   |
| P67.13 | Tenancy (`tenancy`)                       | Pass — 2026-12-09        | Accepted           | [Tenancy schedule](./uat-screenshots/p67/tenancy/)                                                                                                                                                                                                                                                                                                   |
| P67.14 | Documents (`document`)                    | Pass — 2026-12-09        | Accepted           | [Documents journey](./uat-screenshots/p67/document/)                                                                                                                                                                                                                                                                                                 |
| P67.15 | Parking (`parking`)                       | Pass — 2026-12-09        | Accepted           | [Parking journey](./uat-screenshots/p67/parking/)                                                                                                                                                                                                                                                                                                    |
| P67.16 | Emergency SOS (`sos`)                     | Pass — 2026-12-09        | Accepted           | [SOS journey](./uat-screenshots/p67/sos/)                                                                                                                                                                                                                                                                                                            |
| P67.17 | Vendors (`vendor`)                        | Pass — 2026-12-09        | Accepted           | [Vendor journey](./uat-screenshots/p67/vendor/)                                                                                                                                                                                                                                                                                                      |
| P67.18 | Patrol (`patrol`)                         | Pass — 2026-12-09        | Accepted           | [Patrol journey](./uat-screenshots/p67/patrol/)                                                                                                                                                                                                                                                                                                      |
| P67.19 | Metering (`metering`)                     | Pass — 2026-12-09        | Accepted           | [Metering journey](./uat-screenshots/p67/metering/)                                                                                                                                                                                                                                                                                                  |
| P67.20 | Assets (`asset`)                          | Pass — 2026-12-09        | Accepted           | [Asset journey](./uat-screenshots/p67/asset/)                                                                                                                                                                                                                                                                                                        |
| P67.21 | Home Services (`home_services`)           | Pass — 2026-12-09        | Accepted           | [Home Services journey](./uat-screenshots/p67/home-service/)                                                                                                                                                                                                                                                                                         |
| P67.22 | Polls (`poll`)                            | Pass — 2026-12-09        | Accepted           | [Poll journey](./uat-screenshots/p67/poll/)                                                                                                                                                                                                                                                                                                          |
| P67.23 | Meetings (`meeting`)                      | Pass — 2026-12-09        | Accepted           | [Meeting journey](./uat-screenshots/p67/meeting/)                                                                                                                                                                                                                                                                                                    |
| P67.24 | Events (`event`)                          | Pass — 2026-12-09        | Accepted           | [Event journey](./uat-screenshots/p67/event/)                                                                                                                                                                                                                                                                                                        |
| P67.25 | Community (`community`)                   | Pass — 2026-12-09        | Accepted           | [Community journey](./uat-screenshots/p67/community/)                                                                                                                                                                                                                                                                                                |
| P67.26 | Language Support (`language`)             | Pass — 2026-12-09        | Accepted           | [Language journey](./uat-screenshots/p67/language/)                                                                                                                                                                                                                                                                                                  |
| P67.27 | Major Works (`major_works`)               | Pass — 2026-12-09        | Accepted           | [Major Works journey](./uat-screenshots/p67/major-work/)                                                                                                                                                                                                                                                                                             |
| P67.28 | Developer portal (MFA-only; not a module) | Pass — 2026-12-17        | Pending            | Production and public-demo MFA sign-in succeeded; module controls loaded. Fresh public-demo Health showed 0 critical/error/warning/info rows. The separate daily-job observation remains Not run. [Clean Health](./uat-screenshots/p67/developer/03-public-demo-health.png), [Module control](./uat-screenshots/p67/developer/02-module-control.png) |
| P67.29 | Owner UI/UX acceptance (all modules)      | Accepted — 2026-12-09    | Owner accepted     | [Combined owner review](#combined-owner-review)                                                                                                                                                                                                                                                                                                      |

Update a module's assistant result only after its current UAT script is run
and evidence is recorded. Record owner UI/UX review separately; do not mark a
module accepted based on assistant checks. A single combined owner statement
may cover every reviewed row, but named exceptions stay open. Once required
owner acceptance is complete, update P10.7 in IMPLEMENTATION_PLAN.md and the
UAT line in DEPLOYMENT.md's go-live checklist.
