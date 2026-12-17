# 36. Society-owned Google Drive and backup policy

**Decision 3.1 · Applies to every plan · Supersedes conflicting storage assumptions.** Keep application records in Supabase PostgreSQL. Use a separate, society-controlled Google Drive for each society’s approved documents. The developer’s dedicated Google account holds common source material and permitted encrypted backup archives only. No user should ever send the developer a Google password, recovery code or one-time passcode. Connecting Drive is separate from signing into SocietyOS. This is a design specification, not an active connection.

## 36.1 Ownership and cost boundaries

| Location | Allowed | Not allowed |
|---|---|---|
| Developer Drive: common library | Blank NOC forms, sample bylaws, empty import templates, training guides, generic checklists and reviewed product assets. Publish sanitised releases as versioned static files. | Filled forms, private minutes, individual invoices, account secrets, backup decryption keys or general resident uploads. |
| Developer Drive: restricted backup area | Encrypted platform configuration archives and separately encrypted per-society data exports only under written processing terms, retention and recovery authority. Prefer a separate restricted backup account or offline medium over mixing this with common content. | Plaintext database dumps, shared backup links, credentials, production connection material, mixed-society exports visible to customers, or a sole copy of critical records. |
| Society Drive | Approved society documents, signed minutes, vendor agreements, AMCs, published notices, certificates, handover packs and authorised supporting files. Completed copies of common templates belong here. | Files from other societies, public sharing by default, application database, secrets or records whose audience excludes the Drive owner. |
| Supabase PostgreSQL | Relationships, balances, workflow status, permissions, document metadata, revisions, source references, checksums, retention actions, backup manifests and audit events. | Uploaded binaries, base64 documents, unrestricted URLs, OAuth secrets in application tables or file copies in logs. |
| Approved independent recovery medium | Encrypted archive on an existing society-controlled offline disk or approved separate storage, with keys kept separately. | Treating the live Drive folder, its trash or a same-account copy as disaster recovery. |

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

| Actor | Allowed action in SocietyOS |
|---|---|
| Society custodian | Configure approved storage, review external access, confirm migration and offboarding. Configuration authority does not confer unrestricted app records. |
| Secretary | Publish approved circulars, rulebook and NOCs; target recipients. Cannot change backup destination alone. |
| Accountant and auditor | Finance evidence for authorised periods; auditor read-only. Export requires separate explicit grant. |
| Owner or tenant | Published documents and their authorised records only. No root folder link. Avoid manual links for access requiring immediate revocation. |
| Vendor and staff | Only specifically assigned evidence. No general file browsing. Keep uploads disabled until controls pass. |
| Platform support | Redacted connection health only. No automatic Drive content access. |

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

| Option | When suitable | Limitation |
|---|---|---|
| Society Drive with manual references | Default zero-integration pilot | Society manually maintains access and recovery. Not for strict in-app-only access. |
| Connected society Drive | Automated placement and inventory after validation | Consent, ownership, API usage, revocation and transfer overhead. |
| Existing society Workspace Shared Drive or existing approved OneDrive | Society already owns a suitable environment | Check actual entitlements and sharing; separate connector approval. Not universally free. |
| Supabase Free private Storage | Explicitly approved small segregated files with tested RLS and processing | Shared quota, egress and recovery costs. Disabled by default; never silently used as overflow. |
| Existing encrypted offline media | Independent backup without another cloud plan | Requires existing equipment, rotation, physical protection and restore checks. |
| Metadata only with printed/offline originals | No eligible cloud storage, consent or scanning | No hosted binaries. Show who holds originals and how to request them. |

## 36.7 Implementation contract and tests

Extend M06, M08, M56, S01, S04 and S05 without adding a paid module. Add `storage_connections` (society, mode, provider, opaque account identity, connection reference, root ID, state, health, quota observation), `storage_custodians` (role, grant and review dates), `document_versions` (document, provider file ID, version, bytes, hash, validation, visibility, retention), `storage_reviews`, `backup_runs`, `backup_items` and `restore_drills`. Store a managed connection reference, never OAuth credentials in application tables. Composite society keys, default-deny RLS and explicit resource-level grants apply. Enforce one active primary location per category and a unique provider file binding across societies. Separate platform backup metadata from society-facing records.

Scoped action proposals under section 13: `GET S/storage/status`, `POST S/storage/manual`, `POST S/storage/connect`, `POST S/storage/verify`, `POST S/storage/disconnect`, `POST S/documents/{id}/versions`, `GET S/documents/{id}/content`, `POST S/storage/migration-preview`, `POST S/backups/attest`, `POST S/restores/record`. Never accept arbitrary provider file IDs as proof of access. Scope all jobs by society, connection version, current permission and purpose. A disconnected grant stops pending jobs. Backups and exports require separate approval and audit.

| Test | Pass condition |
|---|---|
| ST01 | Entering an email alone leaves storage unconnected. Declining Drive leaves text workflows available. |
| ST02 | Two societies with identical folder names cannot read or bind each other's documents. Wrong account blocks activation. |
| ST03 | A test upload belongs to the approved society identity, not the developer, resident or staff uploader. |
| ST04 | Full account, expired consent or unavailable scanning does not create a false success, public share, automatic charge or copy elsewhere. |
| ST05 | A moved, missing or modified signed document enters review. Repeating an upload does not duplicate bytes or metadata. |
| ST06 | An outgoing officer loses app access; independent Google access is separately removed and attested. Pending items remain visible until verified. |
| ST07 | A backup can be recovered without the original Google account. Restored document bytes match the manifest. Cross-society access stays denied. |
| ST08 | Disconnect leaves original society-owned files intact. Export and retention exceptions are recorded. |
| ST09 | A restricted category unavailable under the owner trust model is blocked, even if the user has an eligible subscription. |
| ST10 | A common blank template remains unchanged after a society creates and fills its own copy. No filled content reaches the common library. |

**Build order:** B00–B02 remain synthetic and offline from Drive. B04 defines metadata, recovery ownership and policies. B05 captures the society email, named custodian and storage choice. B06 adds manual restricted references, health attestation and succession checklist. Connected automation is a separate approval gate after testing ownership, consent, scope, security, cost and recovery. No Google or storage connection is required to build the demo.

**Official references:** [Google account storage](https://support.google.com/googleone/answer/9004014), [Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [file ownership](https://developers.google.com/workspace/drive/api/guides/transfer-file), [Drive API usage limits](https://developers.google.com/workspace/drive/api/guides/limits), [OAuth token expiration](https://developers.google.com/identity/protocols/oauth2#expiration), [Supabase backups](https://supabase.com/docs/guides/platform/backups). Revalidate at implementation and before live rollout.
