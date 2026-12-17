# Proposal — Society Drive Vault (P70 / DC-01)

**File:** docs/proposals/drive-vault.md · **Version:** 1.0 · **Date:** 2026-12-17
**Status:** PROPOSED. Not approved scope. Requires an owner decision (next free PRD `D-xx`) plus the kickoff gates in §1 before any implementation.
**Authority:** subordinate to `docs/AGENTS.md`, `docs/roadmap/deferred-features.md`, the `docs/PRD.md` decision log, and `docs/IMPLEMENTATION_PLAN.md`. If this proposal conflicts with any of those, stop and ask.
**Scope source:** `docs/PRD_NEXT.md` §4 (DRV-01…DRV-12), `docs/roadmap/decision-candidates.md` DC-01.

---

## 1. Decision and kickoff gates

No code, migration, env var, or scaffold before all of these pass:

| Gate | Requirement |
| --- | --- |
| G1 Owner scope decision | Adopt DC-01 as a product principle: society documents live in the society's own Google account. Record `D-xx`. |
| G2 Provider check | Google Drive is already approved for **developer backups**. Extending it to **society documents** is a scope expansion, not a new provider. Confirm explicitly. |
| G3 Privacy review | Folder ACL model, DPDP roles (society = fiduciary, platform = processor), retention/erasure across Drive, developer never holds society documents. Signed off. |
| G4 OAuth plan | `drive.file` only. App published to **Production**. Free verification prepared (homepage, privacy policy, domain verification, scope justification). No full-Drive scope, no paid CASA. |
| G5 Env approval | Approve the new env vars in §21. No secrets in chat or commits. |
| G6 Role-model check | No new login roles. Admin operates; committee reads per visibility. |
| G7 Cost check | ₹0. Google Drive free 15 GiB per society account; no paid tier. |
| G8 Hosting check | If charging is imminent, FIX-01 (Vercel Hobby commercial use) must already be decided. |
| G9 Staging decision | Owner chooses the pending-upload staging default (§12.3). |
| G10 Migration plan | Approve the migration file plan (§20) and the backfill approach (§13). |

---

## 2. Goals and non-goals

### Goals
1. Society documents (proofs, NOCs, minutes, reports, vendor KYC, agreements, audit packs) live in the society's own Google Drive. Postgres holds a **manifest only**.
2. Uploads go browser → Google directly via a server-minted resumable session, so hosting body/bandwidth limits are not consumed.
3. Downloads are RBAC-proxied and audited. No public Drive links.
4. A society can **switch Google accounts** (new Gmail, quota, custody change) with a resumable, checksum-verified migration and an atomic cutover.
5. Existing Supabase Storage documents are backfilled without breaking current callers.
6. Quota visibility and alerts before a society runs out of space.

### Non-goals (do not build)
- No payment movement, no SMS/WhatsApp, no push extension (push is pending a separate decision — untouched).
- No new login roles (no Treasurer/Auditor/Vendor/Trainer/family).
- No full-Drive OAuth scope. No Google Workspace domain-wide delegation. No service accounts (they have no Drive storage quota).
- No public Drive sharing of society documents.
- No hard deletion of society files by the app.
- No new monitoring/queue/auth provider.
- No change to the existing per-context file constraints unless the owner approves widening them.

---

## 3. Integration contract (resolve before writing migrations)

The implementing agent **must** read these artifacts and map this proposal onto them. Do not invent parallel systems.

| # | Artifact to read | What to resolve |
| --- | --- | --- |
| C1 | `src/core/permissions/authorize.ts`, `src/core/permissions/index.ts`, `supabase/migrations/*authorization*` | Exact role lookup helper, membership table/columns, unit-membership lookup, fail-closed pattern. Replace the template bodies in §6.3. |
| C2 | `src/core/files/attachments.ts`, `constraints.ts`, `download.ts`, `http.ts` | Current file reference shape, per-context size/MIME limits, download route, storage bucket names. Drive must integrate here, not beside it. |
| C3 | `supabase/migrations/*private_file_storage*`, `*cross_society_file*` | Existing file tables and privileged file RPCs. Backfill enumerates from these. |
| C4 | `src/core/jobs/daily.ts`, `operations.ts` | Job registration pattern, idempotency keys, run keys. Register Drive tasks here. |
| C5 | `src/core/notifications/*`, `src/core/communication/*` | Event names, in-app/Realtime emission, Brevo quota governor usage. Reuse; do not add a channel. |
| C6 | `src/core/privileged/*` | The sanctioned privileged-client path. OAuth callback and job workers use it; nothing else may. |
| C7 | `scripts/backup-google-drive.mjs`, `docs/GOOGLE_DRIVE_BACKUP_SETUP.md` | Existing Google OAuth client, `drive.file` usage, token storage convention. Reuse the client; do not create a second provider. |
| C8 | `*user_erasure*`, `*retention*` migrations | Erasure and purge hooks. Drive must participate. |
| C9 | `scripts/integrity-check.mjs` | Invariant style. Add Drive invariants (§19.4). |
| C10 | `src/core/modules/registry-platform.ts`, `plans.ts` | Where core infrastructure is registered; Drive is core (all plans), staged by a per-society flag. |
| C11 | `src/core/config/*`, `.env.example`, `scripts/with-env.mjs` | Env schema/validation. New vars must be declared and profile-checked. |
| C12 | `docs/DATABASE.md`, `docs/API.md`, `docs/ARCHITECTURE.md` | Naming, RPC, and documentation conventions. |

**Adaptation points** in this proposal are marked `ADAPTATION:`. They are templates, not committable bodies.

---

## 4. Architecture

```
Admin browser
   │  (1) POST /api/drive/upload-session   [admin JWT]
   ▼
Next.js route ──► private.drive_upload_session_register  (RLS + fail-closed)
   │              returns intent id
   │  (2) server mints Google resumable session with society access token
   ▼
Admin browser ──(3) PUT chunks DIRECTLY to Google──► Society Drive
   │  (4) POST /api/drive/finalize { intentId, driveFileId }
   ▼
Next.js route ──► private.drive_file_finalize ──► drive_files manifest row
                                                 (dual-write map row if migrating)

Read: GET /api/files/[id] ──► private.drive_file_get (RBAC) ──► server streams from Drive
                                                              ──► private.drive_read_log

Switch: connect target → share → chunked files.copy → verify md5 → dual-write → atomic cutover → grace
```

Postgres never stores file bytes. Supabase Storage remains for avatars/thumbnails and (optionally) short-lived pending-upload staging.

---

## 5. Google OAuth design

### 5.1 Scopes
`https://www.googleapis.com/auth/drive.file` + `openid email profile`.

`drive.file` is per-file: the app can only see files it created. This keeps verification in the **non-sensitive** category (free form review, no paid CASA audit). **Never** request `drive` or `drive.readonly`.

### 5.2 Consent screen status
The OAuth app **must be published to Production**. In *Testing* status, refresh tokens expire after **7 days**, which would silently break every society connection weekly. Verification assets: homepage, privacy policy URL, Search Console URL-prefix domain verification (works on `*.vercel.app`), scope justification, short demo video. Until verified, users see an "unverified app" warning — acceptable for a closed pilot, not for public launch.

### 5.3 Token lifecycle
- Refresh token encrypted **AES-256-GCM** in the server route; key `DRIVE_TOKEN_KEY` (env), never in the DB. Packed as `iv(12) || ciphertext || tag(16)`, stored `bytea`, with `token_key_version` for rotation.
- Access tokens cached **in memory only**, never persisted, never logged, never sent to the client.
- Refresh on demand; on `invalid_grant` → mark connection `REVOKED`, alert admins, pause writes, queue intents (§12).
- Relink requires the **same Google subject** (stable id), not just the same email string (emails can change).

### 5.4 Why not a service account
Service accounts have no Drive storage quota of their own; files they create consume the *owner's* quota unpredictably and break the ownership story. Per-society OAuth is the correct model.

---

## 6. Data model — full DDL

> Migration `20261217100000_core_drive_vault_schema.sql`. `ADAPTATION:` bodies must be wired to existing helpers before commit.

### 6.1 Enums

```sql
create type public.drive_connection_status as enum
  ('TARGET','MIGRATING','ACTIVE','QUOTA_FULL','REVOKED','GRACE','ARCHIVED');

create type public.drive_visibility as enum
  ('admin_only','committee_read','unit_residents','all_residents','gate_staff','public_verify');

create type public.drive_entity_type as enum
  ('invoice','receipt','vendor_bill','report','audit_pack','noc','minutes','rulebook',
   'statutory','vendor_kyc','amc_contract','project_doc','move_doc','event_doc',
   'donation_receipt','export','misc');

create type public.drive_migration_kind as enum ('account_switch','storage_backfill');

create type public.drive_migration_status as enum
  ('pending','sharing','copying','verifying','ready','cutover','completed','failed','rolled_back','cancelled');

create type public.drive_map_status as enum
  ('pending','copying','copied','verified','failed','skipped');

create type public.drive_share_method as enum ('api','manual');

create type public.drive_pending_status as enum
  ('queued','staged','replaying','completed','expired','failed','cancelled');
```

### 6.2 Tables

```sql
-- One connected Google account per society (plus in-flight/grace/history rows).
create table public.drive_connections (
  id                    uuid primary key default gen_random_uuid(),
  society_id            uuid not null references public.societies(id) on delete restrict,
  google_email          text not null,
  google_subject        text not null,
  refresh_token_enc     bytea not null,
  token_key_version     integer not null default 1,
  scopes                text[] not null,
  status                public.drive_connection_status not null default 'TARGET',
  root_folder_id        text,
  folder_map            jsonb not null default '{}'::jsonb,
  quota_used_bytes      bigint,
  quota_total_bytes     bigint,
  quota_checked_at      timestamptz,
  connected_by          uuid not null,
  last_error_code       text,
  last_error_at         timestamptz,
  grace_until           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint drive_conn_scopes_ok check (
    'https://www.googleapis.com/auth/drive.file' = any(scopes))
);

-- At most one primary, one in-flight target, one grace row per society.
create unique index drive_conn_one_primary on public.drive_connections(society_id)
  where status in ('ACTIVE','QUOTA_FULL','REVOKED');
create unique index drive_conn_one_inflight on public.drive_connections(society_id)
  where status in ('TARGET','MIGRATING');
create unique index drive_conn_one_grace on public.drive_connections(society_id)
  where status = 'GRACE';
create index drive_conn_society on public.drive_connections(society_id, status);

-- Manifest: metadata only, never bytes.
create table public.drive_files (
  id                uuid primary key default gen_random_uuid(),
  society_id        uuid not null references public.societies(id) on delete restrict,
  connection_id     uuid not null references public.drive_connections(id) on delete restrict,
  drive_file_id     text not null,
  drive_parent_id   text,
  name              text not null,
  mime_type         text not null,
  size_bytes        bigint not null check (size_bytes >= 0),
  md5_checksum      text,
  folder_key        text not null,
  entity_type       public.drive_entity_type not null,
  entity_id         uuid,
  unit_id           uuid,
  visibility        public.drive_visibility not null default 'admin_only',
  uploaded_by       uuid not null,
  verified_at       timestamptz,
  last_verified_at  timestamptz,
  drive_state       text not null default 'present'
                    check (drive_state in ('present','trashed','missing')),
  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint drive_files_unit_scope check (
    (visibility = 'unit_residents' and unit_id is not null)
    or (visibility <> 'unit_residents' and unit_id is null))
);
create unique index drive_files_conn_file on public.drive_files(connection_id, drive_file_id);
create index drive_files_entity on public.drive_files(society_id, entity_type, entity_id);
create index drive_files_folder on public.drive_files(society_id, folder_key);
create index drive_files_live on public.drive_files(society_id) where deleted_at is null;

create table public.drive_migrations (
  id                    uuid primary key default gen_random_uuid(),
  society_id            uuid not null references public.societies(id) on delete restrict,
  kind                  public.drive_migration_kind not null,
  source_connection_id  uuid references public.drive_connections(id),
  target_connection_id  uuid not null references public.drive_connections(id),
  status                public.drive_migration_status not null default 'pending',
  share_method          public.drive_share_method,
  share_confirmed_at    timestamptz,
  cursor                text,
  total_files           integer not null default 0,
  copied_files          integer not null default 0,
  verified_files        integer not null default 0,
  failed_files          integer not null default 0,
  dual_write_started_at timestamptz,
  cutover_at            timestamptz,
  completed_at          timestamptz,
  rolled_back_at        timestamptz,
  last_error            text,
  attempts              integer not null default 0,
  created_by            uuid not null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint drive_mig_distinct_conn check (
    source_connection_id is null or source_connection_id <> target_connection_id)
);
create unique index drive_mig_one_active on public.drive_migrations(society_id)
  where status in ('pending','sharing','copying','verifying','ready','cutover');

create table public.drive_migration_map (
  id                    uuid primary key default gen_random_uuid(),
  migration_id          uuid not null references public.drive_migrations(id) on delete cascade,
  society_id            uuid not null references public.societies(id) on delete restrict,
  source_file_id        uuid not null references public.drive_files(id) on delete cascade,
  source_drive_file_id  text not null,
  target_connection_id  uuid not null references public.drive_connections(id),
  target_drive_file_id  text,
  md5_checksum          text,
  size_bytes            bigint,
  status                public.drive_map_status not null default 'pending',
  error                 text,
  attempts              integer not null default 0,
  claimed_at            timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create unique index drive_map_unique on public.drive_migration_map(migration_id, source_file_id);
create index drive_map_claim on public.drive_migration_map(migration_id, status);

-- Write intents when Drive is unavailable (revoked / quota full).
create table public.drive_pending_uploads (
  id             uuid primary key default gen_random_uuid(),
  society_id     uuid not null references public.societies(id) on delete restrict,
  connection_id  uuid not null references public.drive_connections(id),
  entity_type    public.drive_entity_type not null,
  entity_id      uuid,
  unit_id        uuid,
  visibility     public.drive_visibility not null default 'admin_only',
  folder_key     text not null,
  original_name  text not null,
  mime_type      text not null,
  size_bytes     bigint not null check (size_bytes >= 0),
  status         public.drive_pending_status not null default 'queued',
  staged_path    text,
  staged_bytes   bigint,
  expires_at     timestamptz,
  last_error     text,
  created_by     uuid not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index drive_pending_society on public.drive_pending_uploads(society_id, status);

-- Read audit (if the existing audit log is mutation-only; otherwise reuse it — see C1/C8).
create table public.drive_read_log (
  id           uuid primary key default gen_random_uuid(),
  society_id   uuid not null references public.societies(id) on delete restrict,
  file_id      uuid not null references public.drive_files(id) on delete cascade,
  actor_id     uuid not null,
  byte_count   bigint not null default 0,
  was_range    boolean not null default false,
  accessed_at  timestamptz not null default now()
);
create index drive_read_log_society on public.drive_read_log(society_id, accessed_at desc);

-- Optional admin-created, time-boxed share links (v1 optional; owner decides).
create table public.drive_share_links (
  id          uuid primary key default gen_random_uuid(),
  society_id  uuid not null references public.societies(id) on delete restrict,
  file_id     uuid not null references public.drive_files(id) on delete cascade,
  token_hash  text not null,
  expires_at  timestamptz not null,
  max_uses    integer,
  use_count   integer not null default 0,
  revoked_at  timestamptz,
  created_by  uuid not null,
  created_at  timestamptz not null default now()
);
create unique index drive_share_token on public.drive_share_links(token_hash);
```

### 6.3 Authorization helpers (templates — wire to existing helpers)

```sql
-- ADAPTATION: replace with the repository's existing role lookup (C1).
create or replace function private.drive_actor_role(p_society_id uuid)
returns text language sql stable security definer
set search_path = public, private as $$
  select m.role::text
  from public.memberships m
  where m.society_id = p_society_id
    and m.user_id = auth.uid()
    and m.status = 'ACTIVE'
  limit 1;
$$;

-- ADAPTATION: replace with the repository's existing unit-membership lookup (C1).
create or replace function private.drive_actor_in_unit(p_society_id uuid, p_unit_id uuid)
returns boolean language sql stable security definer
set search_path = public, private as $$
  select exists (
    select 1 from public.memberships m
    where m.society_id = p_society_id
      and m.user_id = auth.uid()
      and m.status = 'ACTIVE'
      and m.unit_id = p_unit_id);
$$;

create or replace function private.drive_is_admin(p_society_id uuid)
returns boolean language sql stable security definer
set search_path = public, private as $$
  select coalesce(private.drive_actor_role(p_society_id) = 'admin', false);
$$;

create or replace function private.drive_can_read(p_file public.drive_files)
returns boolean language sql stable security definer
set search_path = public, private as $$
  select case
    when p_file.deleted_at is not null then private.drive_is_admin(p_file.society_id)
    when private.drive_is_admin(p_file.society_id) then true
    when p_file.visibility = 'admin_only'     then false
    when p_file.visibility = 'committee_read' then private.drive_actor_role(p_file.society_id) = 'committee'
    when p_file.visibility = 'all_residents'  then private.drive_actor_role(p_file.society_id) is not null
    when p_file.visibility = 'gate_staff'     then private.drive_actor_role(p_file.society_id) in ('guard','hk_supervisor')
    when p_file.visibility = 'unit_residents' then private.drive_actor_in_unit(p_file.society_id, p_file.unit_id)
    else false
  end;
$$;
```

### 6.4 RLS and grants

```sql
alter table public.drive_connections      enable row level security;
alter table public.drive_files            enable row level security;
alter table public.drive_migrations       enable row level security;
alter table public.drive_migration_map    enable row level security;
alter table public.drive_pending_uploads  enable row level security;
alter table public.drive_read_log         enable row level security;
alter table public.drive_share_links      enable row level security;

create policy drive_conn_admin_read on public.drive_connections
  for select using (private.drive_is_admin(society_id));
create policy drive_files_read on public.drive_files
  for select using (private.drive_can_read(drive_files.*));
create policy drive_mig_admin_read on public.drive_migrations
  for select using (private.drive_is_admin(society_id));
create policy drive_map_admin_read on public.drive_migration_map
  for select using (private.drive_is_admin(society_id));
create policy drive_pending_admin_read on public.drive_pending_uploads
  for select using (private.drive_is_admin(society_id));
create policy drive_readlog_admin_read on public.drive_read_log
  for select using (private.drive_is_admin(society_id));
create policy drive_share_admin_read on public.drive_share_links
  for select using (private.drive_is_admin(society_id));

-- No direct DML for app roles; all writes go through private RPCs.
revoke insert, update, delete on public.drive_connections, public.drive_files,
  public.drive_migrations, public.drive_migration_map, public.drive_pending_uploads,
  public.drive_read_log, public.drive_share_links
  from authenticated, anon;
grant select on public.drive_connections, public.drive_files, public.drive_migrations,
  public.drive_migration_map, public.drive_pending_uploads, public.drive_read_log,
  public.drive_share_links to authenticated;
grant usage on schema private to authenticated;
```

`ADAPTATION:` attach the repository's existing `updated_at` trigger function to every new table.

---

## 7. RPC signatures (private schema)

All RPCs: `security definer`, `set search_path = public, private`, fail-closed admin/role checks inside, audited on mutation, `grant execute ... to authenticated`. Never return tokens or session URIs from an RPC.

### 7.1 Connection lifecycle
```sql
private.drive_connection_attach(
  p_society_id uuid, p_google_email text, p_google_subject text,
  p_refresh_token_enc bytea, p_token_key_version int, p_scopes text[],
  p_mode text  -- 'initial' | 'relink' | 'target'
) returns uuid
```
Guards: admin; society not archived/suspended. `initial` → `ACTIVE` (fails if a primary exists). `relink` → subject must match the existing primary; replaces ciphertext; clears `REVOKED`; replays nothing itself. `target` → `TARGET` (fails if an in-flight row exists).

```sql
private.drive_folder_register(p_society_id uuid, p_folder_key text, p_drive_folder_id text) returns void
private.drive_connection_mark_revoked(p_society_id uuid, p_error_code text) returns void
private.drive_quota_update(p_society_id uuid, p_used bigint, p_total bigint) returns jsonb
```
`drive_quota_update` transitions `ACTIVE ↔ QUOTA_FULL` at 100% and returns threshold flags `{warn80, warn95, full}` so the server emits notifications through the existing governor.

### 7.2 Upload / finalize / read
```sql
private.drive_upload_intent_register(
  p_society_id uuid, p_entity_type public.drive_entity_type, p_entity_id uuid,
  p_unit_id uuid, p_visibility public.drive_visibility, p_folder_key text,
  p_name text, p_mime text, p_size bigint
) returns uuid
```
Guards: admin (or a role permitted by the host module's permission map — `ADAPTATION:` align with C2); constraints per existing file rules; connection must be `ACTIVE` (if `QUOTA_FULL`/`REVOKED`, return a typed error so the route enqueues a pending intent instead).

```sql
private.drive_file_finalize(
  p_intent_id uuid, p_drive_file_id text, p_drive_parent_id text,
  p_md5 text, p_size bigint, p_name text
) returns uuid
```
Writes the manifest; if a migration is in `copying/verifying/ready` (dual-write), also inserts a `verified` map row for the new file in the target. Idempotent on `(connection_id, drive_file_id)`.

```sql
private.drive_file_get(p_file_id uuid)
  returns table(id uuid, society_id uuid, connection_id uuid, drive_file_id text,
                name text, mime_type text, size_bytes bigint, md5_checksum text)
```
RBAC via `drive_can_read`. Returns **no tokens**. Server decrypts the token separately in the privileged path.

```sql
private.drive_read_log(p_file_id uuid, p_bytes bigint, p_was_range boolean) returns void
private.drive_file_soft_delete(p_file_id uuid, p_reason text) returns void
private.drive_file_mark_missing(p_file_id uuid, p_reason text) returns void
```

### 7.3 Switch / migration
```sql
private.drive_switch_start(p_society_id uuid, p_target_connection_id uuid) returns uuid
```
Guards: admin; primary exists; target is `TARGET`; no active migration. Snapshots all live `drive_files` into `drive_migration_map` (`pending`), sets `total_files`, migration → `sharing`, target → `MIGRATING`.

```sql
private.drive_switch_share_confirmed(p_migration_id uuid, p_method public.drive_share_method) returns void
private.drive_migration_claim_batch(p_migration_id uuid, p_limit int)
  returns setof public.drive_migration_map
private.drive_migration_record_copy(p_map_id uuid, p_target_drive_file_id text, p_md5 text, p_size bigint) returns void
private.drive_migration_record_failure(p_map_id uuid, p_error text) returns void
private.drive_migration_progress(p_migration_id uuid) returns jsonb
private.drive_switch_begin_cutover(p_migration_id uuid) returns void
private.drive_switch_cutover(p_migration_id uuid) returns void
private.drive_switch_rollback(p_migration_id uuid) returns void
```
- `claim_batch`: `for update skip locked`, marks `copying` + `claimed_at`; bounded by `p_limit` (default 40) so a worker tick fits function limits.
- `record_copy`: sets `copied`, then compares md5+size against the source manifest → `verified` or `failed`; updates counters.
- `begin_cutover`: guard `verified_files = total_files and failed_files = 0 and no pending/copying`; sets `cutover`.
- `cutover`: single transaction (§11.4).
- `rollback`: only before cutover; target → `ARCHIVED`, migration → `rolled_back`, dual-write off. Source files untouched.

### 7.4 Pending uploads
```sql
private.drive_pending_enqueue(
  p_society_id uuid, p_entity_type public.drive_entity_type, p_entity_id uuid,
  p_unit_id uuid, p_visibility public.drive_visibility, p_folder_key text,
  p_name text, p_mime text, p_size bigint, p_staged_path text, p_staged_bytes bigint,
  p_ttl_days int
) returns uuid
private.drive_pending_claim(p_society_id uuid, p_limit int) returns setof public.drive_pending_uploads
private.drive_pending_complete(p_pending_id uuid, p_file_id uuid) returns void
private.drive_pending_fail(p_pending_id uuid, p_error text) returns void
private.drive_pending_expire() returns integer
```

### 7.5 Backfill / share links / erasure
```sql
private.drive_backfill_start(p_society_id uuid, p_target_connection_id uuid) returns uuid
private.drive_backfill_register(p_migration_id uuid, p_legacy_ref text, p_name text,
                                p_mime text, p_size bigint, p_entity_type public.drive_entity_type,
                                p_entity_id uuid, p_visibility public.drive_visibility) returns uuid
private.drive_share_link_create(p_file_id uuid, p_ttl interval, p_max_uses int) returns text
private.drive_share_link_resolve(p_token text) returns table(file_id uuid, society_id uuid)
private.drive_erasure_affected(p_society_id uuid, p_user_id uuid) returns setof public.drive_files
```
`ADAPTATION:` `drive_backfill_register` must map `p_legacy_ref` onto the existing file tables (C3). Backfill uses `kind = 'storage_backfill'` and a synthetic manifest row per legacy file so the same copy/verify machinery applies.

---

## 8. Server service layer

New directory `src/core/drive/` (mirrors `src/core/files/` conventions):

| File | Responsibility | Key exports |
| --- | --- | --- |
| `crypto.ts` | AES-256-GCM token encrypt/decrypt, key version | `encryptToken`, `decryptToken` |
| `oauth.ts` | Auth URL + signed state, code exchange, refresh, revoke | `buildAuthUrl`, `exchangeCode`, `getAccessToken` |
| `client.ts` | Drive REST wrapper, retry/backoff, error classification | `driveFetch`, `classifyDriveError` |
| `folders.ts` | Folder tree ensure, `folder_key` ↔ Drive id | `ensureFolderTree`, `resolveFolder` |
| `upload.ts` | Mint resumable session, finalize | `createUploadSession`, `finalizeUpload` |
| `download.ts` | RBAC stream, Range passthrough, read log | `streamDriveFile` |
| `switch.ts` | Start/share/claim/copy/verify/cutover/rollback | `runMigrationBatch`, `cutover`, `rollback` |
| `backfill.ts` | Storage → Drive copy batches | `runBackfillBatch` |
| `quota.ts` | `about.get`, thresholds, storage doctor | `checkQuota`, `storageDoctor` |
| `pending.ts` | Enqueue/stage/replay/expire | `enqueuePending`, `replayPending` |
| `erasure.ts` | DPDP erasure participation | `handleDriveErasure` |
| `schemas.ts` | Zod strict input schemas | shared client/server |
| `types.ts` | Shared types | — |

**File-service integration (C2):** existing file reference columns stay untouched. `resolveFileSource(ref)` checks the Drive manifest for `(society_id, entity_type, entity_id)` first; if a live manifest row exists it is authoritative, otherwise fall back to Supabase Storage. This avoids touching every module table.

---

## 9. HTTP routes (App Router)

| Route | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/drive/oauth/start` | GET | admin | Build auth URL with signed state; redirect |
| `/api/drive/oauth/callback` | GET | admin session + state | Exchange code, encrypt token, `drive_connection_attach`, ensure folders |
| `/api/drive/upload-session` | POST | per host-module permission | Register intent; mint resumable session; return `{intentId, sessionUri, chunkSize}` |
| `/api/drive/finalize` | POST | same | `drive_file_finalize`; return `{fileId}` |
| `/api/files/[fileId]` | GET | RBAC | Stream from Drive (Range), log read. Existing download route delegates here when a manifest exists |
| `/api/drive/switch/start` | POST | admin | Start migration |
| `/api/drive/switch/[id]/share-confirmed` | POST | admin | Confirm API/manual share |
| `/api/drive/switch/[id]/progress` | GET | admin | Progress JSON |
| `/api/drive/switch/[id]/cutover` | POST | admin | Begin + perform cutover |
| `/api/drive/switch/[id]/rollback` | POST | admin | Rollback (pre-cutover only) |
| `/api/drive/quota` | GET | admin | Quota snapshot |
| `/api/drive/storage-doctor` | GET | admin | Largest files, suggestions |
| `/api/drive/share-link` | POST | admin | Optional time-boxed link |
| `/api/share/[token]` | GET | token | Resolve + stream (optional feature) |
| existing `/api/jobs/*` | POST | `CRON_SECRET` | Drive quota / migration / pending / backfill tasks |

**Session URI handling:** treat as a secret capability. Never log it, never persist it, never return it to anyone but the initiating admin. Short-lived; the client uploads immediately.

---

## 10. Upload flow

1. Client `POST /api/drive/upload-session` with entity context + name/mime/size.
2. Server: authorize → validate against **existing** per-context constraints (C2) → `drive_upload_intent_register`.
3. Server: get society access token → `POST https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable` with metadata `{name, parents:[folderId]}` → receive `Location` (session URI).
4. Client PUTs chunks **directly to Google** (no auth header needed on the session URI). Chunk size a multiple of 256 KiB; resume on 308.
5. Client `POST /api/drive/finalize` with the returned Drive file id.
6. Server: `drive_file_finalize` → verify md5/size via `files.get?fields=id,md5Checksum,size,parents` → manifest row → dual-write map row if migrating → audit → notify per host module.

If Drive is `QUOTA_FULL` or `REVOKED` at step 2/3 → enqueue a pending intent (§12) and return a typed `202` with clear UX.

---

## 11. Switch state machine

### 11.1 States
`drive_migrations.status`: `pending → sharing → copying → verifying → ready → cutover → completed`, with `failed`, `rolled_back`, `cancelled` as exits.
`drive_connections.status`: `TARGET → MIGRATING → ACTIVE`; source `ACTIVE → GRACE → ARCHIVED`; `REVOKED`/`QUOTA_FULL` are orthogonal primary states.

```
(primary ACTIVE) ──connect target──► TARGET
      │ switch_start
      ▼
   sharing ──share confirmed (api|manual)──► copying ⇄ verifying
      │                                        │ all verified, 0 failed
      │                                        ▼
      │                                      ready ──begin_cutover──► cutover ──► completed
      │                                        │
      └──rollback (any pre-cutover state)──────┴──► rolled_back   (target ARCHIVED)
```

### 11.2 Transition guards
| Transition | Guard |
| --- | --- |
| `switch_start` | admin; primary exists; target `TARGET`; no active migration; snapshot map created |
| `sharing → copying` | share confirmed. API path: old token shares root to new email (editor). Manual path: guided checklist; worker detects visibility by listing with the target token |
| `copying → verifying` | all map rows attempted |
| `verifying → ready` | `verified_files = total_files` and `failed_files = 0` |
| `ready → cutover` | admin; re-assert counts inside the transaction |
| `cutover → completed` | transaction committed |
| any pre-cutover → `rolled_back` | admin; no cutover started |
| `failed` | retryable: reset failed rows to `pending`, increment attempts, backoff |

### 11.3 Copy mechanics
- Target token calls `files.copy` on each shared source file into the mirrored folder. The copy is **owned by the target account** (this is what makes cross-account migration work without download/upload).
- Verify `md5Checksum` + `size` against the source manifest. Mismatch → re-copy once, then `failed` with error.
- Chunked (`p_limit` default 40) with a resumable cursor; idempotent — never re-copy a `verified` row.
- Name collisions → suffix `(1)`; the manifest is authoritative, not the Drive filename.
- Dual-write: from `copying` until cutover, every new upload finalizes into **both** accounts and records a `verified` map row.

### 11.4 Cutover transaction (single transaction)

```sql
-- inside private.drive_switch_cutover(p_migration_id uuid)
-- guards: admin, status='cutover', verified_files = total_files, failed_files = 0,
--         no map rows in ('pending','copying','copied','failed')

update public.drive_files f
   set connection_id  = m.target_connection_id,
       drive_file_id  = mm.target_drive_file_id,
       md5_checksum   = mm.md5_checksum,
       verified_at    = now(),
       updated_at     = now()
  from public.drive_migrations m
  join public.drive_migration_map mm on mm.migration_id = m.id
 where m.id = p_migration_id
   and mm.source_file_id = f.id
   and mm.status = 'verified';

update public.drive_connections
   set status = 'GRACE', grace_until = now() + interval '30 days', updated_at = now()
 where id = v_source_connection_id;

update public.drive_connections
   set status = 'ACTIVE', updated_at = now()
 where id = v_target_connection_id;

update public.drive_migrations
   set status = 'completed', cutover_at = now(), completed_at = now(), updated_at = now()
 where id = p_migration_id;
```

Post-cutover: old sharing removed best-effort (or manual checklist); after `grace_until`, source → `ARCHIVED`. **Old files remain in the old account; the app never deletes them.**

### 11.5 Rollback
Before cutover: target → `ARCHIVED`, migration → `rolled_back`, dual-write off, map rows retained for audit. Source remains primary and untouched. After cutover there is no automatic rollback — recovery is a new switch in the opposite direction.

---

## 12. Failure handling

### 12.1 Error classification
| Google error | Action |
| --- | --- |
| `invalid_grant` (refresh) | connection → `REVOKED`; P1 admin alert; writes queue; reads unaffected |
| `storageQuotaExceeded` | connection → `QUOTA_FULL`; alert; writes queue; storage doctor |
| `rateLimitExceeded` / `userRateLimitExceeded` | exponential backoff + jitter; retry within the tick budget |
| `notFound` on read | manifest `drive_state='missing'`; alert admins; do not silently 404 as if never existed |
| share not visible (manual path) | stay in `sharing`; show checklist; worker re-probes |
| md5 mismatch | re-copy once → `failed` with error; surfaced in progress UI |

### 12.2 Read path never depends on write health
A `REVOKED` or `QUOTA_FULL` connection still serves reads using the last valid token if it can be refreshed; if not, reads degrade with a clear admin-facing error and residents see "temporarily unavailable", never another society's file.

### 12.3 Pending-upload staging (owner decision G9)
Two options:
- **A (default proposal): stage bytes in Supabase Storage** with a hard per-society cap (proposed 25 MiB) and TTL (proposed 7 days), alert when used, replay on relink. Cost: temporarily consumes the Storage quota we are escaping.
- **B: intent-only.** No bytes retained; the user re-uploads after reconnect. Zero Storage cost, worse UX.

Whichever is chosen must be explicit, capped, alerted, and covered by `drive_pending_expire()`.

---

## 13. Backfill from Supabase Storage

1. Enumerate existing society files from the current file tables (C3) per society.
2. `drive_backfill_start` creates a `storage_backfill` migration targeting the connected account.
3. Worker batches: download from Storage (server) → upload to Drive (resumable) → verify md5/size → register manifest + `verified` map row.
4. When complete, the manifest becomes authoritative for those entities; Storage copies retained for a grace period, then purged per the existing retention policy (never before verification).
5. Avatars/thumbnails may remain in Storage permanently.
6. Backfill is resumable, idempotent, and reports progress in the admin UI.

---

## 14. Quota and storage doctor

- Daily `about.get` → `drive_quota_update`; thresholds **80% warn**, **95% critical**, **100% full**.
- Alerts: in-app + Realtime + email via the existing Brevo governor. No push/SMS.
- Storage doctor: largest files, oldest files, purgeable candidates (thumbnails already auto-purged), and guidance: switch account (Flow B) or clean the Gmail's mail/photos.
- Note in UI: 15 GiB is shared with that Gmail's mail/photos; recommend a dedicated account.

---

## 15. Retention, erasure, DPDP

- Manifest soft delete → Drive file moved to a `Trash-me/` subfolder. **Never hard-deleted by the app.**
- Erasure (C8): anonymize DB PII; Drive files handled per policy — personal documents trashed, statutory/financial records retained under their legal basis. `drive_erasure_affected` returns the affected set for the existing erasure workflow.
- Retention periods stay per-society configurable and minimized (align with FIX-07).
- Public verify surfaces (e.g. NOC) expose **minimal** fields only; they never stream a Drive document publicly.
- Privacy policy + DPA updated: society owns the Google account and the files; platform is processor; developer Drive holds only platform backups.

---

## 16. Jobs

Register in the existing daily job (C4) unless FIX-10 is separately adopted:

| Task | Cadence | Notes |
| --- | --- | --- |
| `drive.quota_check` | daily | per connected society; threshold alerts |
| `drive.migration_batch` | daily (or more often if FIX-10 adopted) | chunked, resumable, bounded runtime |
| `drive.pending_replay` | daily | only when connection healthy |
| `drive.pending_expire` | daily | TTL enforcement |
| `drive.backfill_batch` | daily | until complete |
| `drive.grace_archive` | daily | archive GRACE rows past `grace_until` |
| `drive.verify_sample` | weekly | re-verify a sample of manifests; detect external deletion |

All tasks idempotent, run-key guarded, audited, and safe to re-run.

---

## 17. Notifications

Reuse existing events/governor (C5). New events:
`drive.connected`, `drive.revoked`, `drive.quota_warn_80`, `drive.quota_warn_95`, `drive.quota_full`, `drive.switch_started`, `drive.switch_progress`, `drive.switch_ready`, `drive.switch_completed`, `drive.switch_failed`, `drive.file_missing`, `drive.pending_expiring`.

Channels: in-app + Realtime; email via Brevo governor. **No push, no SMS, no WhatsApp.**

---

## 18. Security checklist

- `drive.file` only; scope asserted in DB constraint and at token exchange.
- Refresh tokens AES-256-GCM; key in env; version column for rotation; never logged.
- Session URIs treated as secrets; never logged/persisted.
- Every read RBAC-checked and logged; no public Drive links.
- Cross-society isolation tests on **every** new table.
- Admin-only for connect/switch/cutover/rollback/share-link.
- Developer privileged path used only by OAuth callback and job workers.
- OAuth state signed and single-use; callback verifies the initiating admin session.
- No society documents in the developer Drive.
- Share-link tokens hashed, TTL-bounded, use-capped, revocable.

---

## 19. Test plan

### 19.1 Unit
Crypto roundtrip + key version; error classification; folder-key mapping; md5/size verification; state-machine guards; chunk-size math; share-token hashing.

### 19.2 Integration (disposable local PG, remote hosts refused)
RLS per role × every new table; cross-society denial; `drive_can_read` visibility matrix; one-primary/one-in-flight/one-grace unique indexes; cutover atomicity (fail mid-transaction → no partial swap); rollback pre-cutover; claim-batch concurrency (`skip locked`); pending replay/expire; quota transitions; share-link expiry/revocation; erasure-affected set.

### 19.3 E2E (mock Google in CI; real OAuth in staging)
Connect → upload → download → quota alert → relink → switch → progress → cutover → grace; manual-share path; backfill; revoked-token write queueing. Axe on all new admin screens.

### 19.4 Integrity extensions (C9)
- No manifest row points to an `ARCHIVED` connection.
- Every `ACTIVE` connection has `root_folder_id`.
- Every `completed` migration has `verified_files = total_files` and zero non-verified map rows.
- No `drive_files` row with `visibility='unit_residents'` and null `unit_id` (DB check + integrity).
- Pending rows never exceed the configured per-society staging cap.

---

## 20. Migration file plan

| File | Contents |
| --- | --- |
| `20261217100000_core_drive_vault_schema.sql` | enums, tables, indexes, constraints |
| `20261217100100_core_drive_vault_rls.sql` | helpers (wired to C1), RLS, grants, revokes, triggers |
| `20261217100200_core_drive_vault_rpcs.sql` | connection/upload/finalize/read RPCs |
| `20261217100300_core_drive_vault_switch_rpcs.sql` | switch/migration/cutover/rollback RPCs |
| `20261217100400_core_drive_vault_pending_backfill.sql` | pending, backfill, share-link, erasure RPCs |
| `20261217100500_core_drive_vault_integrity.sql` | invariants + integrity-check wiring |

Then `npm run db:types` and `db:types:check`.

---

## 21. Env vars (owner approval required)

| Var | Purpose |
| --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID` | reuse the existing backup OAuth client if suitable |
| `GOOGLE_OAUTH_CLIENT_SECRET` | same |
| `DRIVE_TOKEN_KEY` | 32-byte base64 AES-256-GCM key |
| `DRIVE_TOKEN_KEY_VERSION` | rotation support (default 1) |
| `DRIVE_PENDING_MODE` | `stage` \| `intent` (G9 decision) |
| `DRIVE_PENDING_CAP_BYTES` | per-society staging cap (if `stage`) |
| `DRIVE_PENDING_TTL_DAYS` | staging TTL |
| `DRIVE_MIGRATION_BATCH_SIZE` | default 40 |

Declare in the env schema (C11); `.env.example` gets placeholders only. No secrets in chat or commits.

---

## 22. Rollout

1. Ship behind a per-society flag `drive_vault` (core infrastructure, all plans; staged by override).
2. Demo society connects a **developer-owned demo Gmail** with synthetic files only.
3. Pilot: one real society connects, backfills, runs a full billing month, then performs a **deliberate account switch** as an acceptance test.
4. Only after the pilot switch passes: enable by default for new societies.
5. Runbook `docs/RUNBOOK-drive-vault.md`: connect, relink, manual-share checklist, switch, rollback, quota-full, erasure, restore-drill interaction.

---

## 23. Open questions for the owner

1. Staging default: **A (stage bytes, capped)** or **B (intent-only)**? (§12.3)
2. Are share links in v1, or deferred?
3. Is the weekly society export (DRV-12) in v1?
4. Should committee (read-only) see connection *status* without the Google email?
5. Do we widen any file MIME/size constraints, or keep the existing per-context rules exactly?
6. Backfill purge policy: how long do verified Storage copies stay before purge?
7. Who owns Google-account custody at committee handover (HOV dependency)?

---

## 24. Definition of Done

All gates passed · migrations + RLS + cross-society tests · RPCs fail-closed and audited · tokens encrypted, never logged · upload bypasses hosting limits · reads RBAC-proxied and logged · switch resumable + checksum-verified + atomic cutover + rollback · backfill verified before purge · quota alerts · erasure integrated · pending capped/TTL'd · en/hi strings · axe clean · integrity extended · `npm run check`, `tsc` + `tsc6`, `db:types:check`, integration, e2e, build, Gitleaks, CodeQL all green · docs updated (PRD `D-xx`, IMPLEMENTATION_PLAN, DATABASE, API, ARCHITECTURE, OPERATIONS runbook, UAT_SCRIPT, help-centre) · no new provider/env/role beyond what was approved · no deferred item reopened.