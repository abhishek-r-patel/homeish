# 37. Change society Google Drive

**SocietyOS 3.2 · Essential · M06, M08, M56 · Proposed**

Settings → Documents & storage → **Change Google Drive**. Available after onboarding, without recreating the society or changing its login, billing contact, members, invoices or developer backup destination. Show the current masked account, role, capacity or last manual check, oldest dependent record, file count and outstanding migration issues. Editing a contact email never switches storage. If Google confirms the same stable account and root after a rename, revalidate access and refresh the label without copying files.

## Choose what happens to existing files

| Choice | Best for | What happens |
|---|---|---|
| **New files only** | Old account is nearly full but will stay under society control | Send new uploads and new versions to the new Drive. Keep prior versions mapped to the old Drive. SocietyOS treats it as read-only; this does not restrict the Google owner. It frees no old space. |
| **Move all managed files** | Replacing or retiring an account | Copy the registered files and retained versions to the new account, verify them and switch their references together. Do not delete originals. Unregistered personal Drive content is excluded. |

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

| ID | Expected result |
|---|---|
| SW01 | Changing the contact email alone changes no storage location. Renaming the same confirmed account creates no duplicate documents. |
| SW02 | A society with 800 prior versions switches new files only. All 800 remain mapped to A; version 801 goes to B. A cannot be marked retired. |
| SW03 | After A → B → C, an authorised resident can still open permitted versions on each available Drive using the same SocietyOS links. |
| SW04 | A failed copy, insufficient destination space or unresolved ownership blocks full cutover. Resume does not create duplicate versions. |
| SW05 | An invoice added during staging is included before full cutover. An old worker cannot write to a retired destination. |
| SW06 | A cross-society destination, self-approval or expired officer authority blocks activation. A copied confidential file is not made public. |
| SW07 | Loss of A allows an approved future-only switch to B with a visible recovery case. Missing originals are not reported as recovered. |
| SW08 | Full migration preserves all approved versions and permissions. Source retirement deletes no originals. A reverse change retains later uploads. |
| SW09 | Manual mapping with a missing version fails validation. Successful manual review is clearly distinguished from automated verification. |

**Operating register extension · OP091 · Ad hoc · Secretary and storage custodian:** On capacity warning, account replacement or ownership change, review options, approve the destination, reconcile files, test access and record remaining dependencies. Evidence: signed switch report. Escalate missing documents or unresolved permissions to the committee recovery owner.
