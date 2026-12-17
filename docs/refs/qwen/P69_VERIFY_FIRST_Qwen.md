# P69 — Verify-First Investigation Checklist (FIX-04 … FIX-09)

**File:** docs/P69_VERIFY_FIRST.md · **Version:** 1.0 · **Date:** 2026-12-17
**Status:** Operating instructions for the P69 verification pass. Read-only. No code changes.
**Authority:** subordinate to AGENTS.md, deferred-features.md, PRD decision log, IMPLEMENTATION_PLAN, PRD_NEXT.md.
**Output:** `docs/audits/p69-verify-findings.md` (the only file this pass may write).

## 0. Rules for this pass
1. **Do not modify source, migrations, config, or tests.** Investigation only.
2. **Do not touch any database.** This is a static scan + code trace. No remote hosts, no live profile.
3. For each item, reach one verdict: `VERIFIED_OK`, `GAP_CONFIRMED`, `PARTIAL`, or `NEEDS_OWNER`.
4. Every verdict needs **file:line evidence**. No verdict from memory or assumption.
5. If a finding **contradicts PRD_NEXT** (e.g., proration already exists), report it and **stop** — do not implement.
6. If a gap is confirmed, do **not** fix it in this pass. Record the recommended action and wait for owner acknowledgement, then implement in a separate P69 PR per PRD_NEXT.
7. Do not reopen any deferred item. Do not add providers/env/roles.

## 1. How to run
Save the script in §3 as `scripts/p69-verify.mjs` (or a scratch path) and run from the repo root:

```bash
node scripts/p69-verify.mjs
```

It scans the working tree and writes a pre-filled `docs/audits/p69-verify-findings.md`. Then **read the cited files yourself**, complete each verdict section, and fill the report template (§4). If you commit the script, add the repository's standard source header so `npm run check` stays green; otherwise keep it uncommitted/scratch.

Manual fallback (ripgrep; use `Select-String` on PowerShell if `rg` is unavailable):

```bash
rg -n "middleware|proxy\.ts|x-forwarded-host|APP_BASE_DOMAIN|notFound\(" src next.config.ts
rg -n "from ['\"]next/image['\"]|<Image" src
rg -ni "zoho" src .env.example
rg -ni "retention|purge|expire|photo" supabase/migrations src/core/jobs
rg -n "cross_society_file" supabase/migrations
rg -ni "prorat|pro_rat|per_day|daily|partial|occupancy|move_in|move_out|split" src/modules/billing src/modules/tenancy
```

## 2. Per-item checklist

### FIX-04 — Host routing happens before any data read
- **Question:** On an unknown society host, does the app return 404 **before** any Supabase query, server action, or data fetch?
- **Where:** `middleware.ts` / `proxy.ts` (Next 16 may use `proxy.ts`), `src/app/**/layout.tsx`, `src/core/request/*`, `src/core/society/*`, `src/core/config/*`, host-resolution helpers.
- **Trace:** entry → host parse → society lookup → 404 path. Confirm no data read precedes the 404. Cite file:line for the host check and for the first data access.
- **VERIFIED_OK if:** unknown host 404s with zero society data fetched, and a test covers the actual runtime entry path.
- **GAP if:** routing runs after a data read, or no runtime/e2e test covers unknown-host 404.
- **Action if gap:** add the guard at the true entry path + an e2e test (per PRD_NEXT FIX-04). Do not assume `middleware.ts` is required; use whatever the real entry path is.

### FIX-05 — Society photos do not depend on `next/image` optimization quota
- **Question:** Are society-uploaded photos (visitor/delivery/community/asset/amenity/event) rendered through `next/image` optimization?
- **Where:** `next.config.ts` (`images` config), any `import ... from 'next/image'`, `<Image>` usages, photo components.
- **VERIFIED_OK if:** society photos use plain `<img>` / direct URLs / `unoptimized`, so the Hobby ~1k source-image quota is not consumed by them.
- **GAP if:** society photos go through optimized `next/image` with no quota-safe config.
- **Action if gap:** serve society uploads directly or `unoptimized` (per PRD_NEXT FIX-05). Static marketing assets may stay optimized.

### FIX-06 — Zoho Desk is optional and disabled by default
- **Question:** Does support work with no Zoho env vars, and is no Zoho call made when unconfigured?
- **Where:** `src/core/support/*`, env schema in `src/core/config/*`, `.env.example`, P65 migrations.
- **VERIFIED_OK if:** Zoho vars optional/absent from `.env.example`, operations short-circuit when unconfigured, no required top-level import throws without them, free-tier only.
- **GAP if:** any required Zoho dependency, or a call fires when unconfigured.
- **Action if gap:** make it truly optional; note in deferred register if not already (per PRD_NEXT FIX-06).

### FIX-07 — Visitor retention is explicit, minimized, configurable
- **Question:** What is the default visitor photo/log retention, is it per-society configurable, and is it documented?
- **Where:** `*retention*` and visitor-expiry migrations, `src/core/jobs/*`, society settings, privacy docs.
- **VERIFIED_OK if:** a clear default exists, it is minimized for DPDP, per-society configurable, purge tested, documented.
- **GAP if:** implicit/hardcoded, not configurable, or undocumented.
- **Action if gap:** make explicit + configurable + documented (per PRD_NEXT FIX-07). Align with the Drive-vault erasure rules if DC-01 is adopted.

### FIX-08 — Cross-society file RPC is gated, audited, least-privilege
- **Question:** Does `core_cross_society_file_rpc` enforce developer/MFA authorization, scope correctly, and audit access?
- **Where:** the `*cross_society_file*` migration (print the function body), its callers, tests.
- **VERIFIED_OK if:** developer-only + MFA-gated + audited + least privilege + a denial test exists.
- **GAP if:** any missing gate, no audit, or no denial test.
- **Action if gap:** tighten authorization + audit + add denial test (per PRD_NEXT FIX-08). Do not broaden access.

### FIX-09 — Proration existence (feeds PRC)
- **Question:** Does a mid-month occupancy change (move-in/out/tenant switch) already split occupancy-liability heads by days?
- **Where:** `src/modules/billing/server/generation-operations.ts`, `src/modules/tenancy/server/*`, `tenant-move-in.tsx`, charge/occupancy logic, related tests.
- **VERIFIED_OK if:** day-based split exists, owner heads stay with owner, outgoing ledger frozen, adjustments via notes. → **Close PRC; do not reimplement.**
- **GAP if:** no day-based split (full-period billing on mid-month change). → **Implement PRC per PRD_NEXT §3.**
- **PARTIAL if:** some split exists but boundary/rounding/owner-head rules are unclear. → Report exactly what exists; owner decides scope.

## 3. Embedded scan script (read-only)

```js
// scripts/p69-verify.mjs — P69 verify-first static scan. Writes only the findings report.
// If committed, add the repository's standard source header. No DB access. No source edits.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'docs', 'audits', 'p69-verify-findings.md');
const TEXT_EXT = new Set(['.ts','.tsx','.js','.mjs','.cjs','.sql','.md','.json','.toml','.yml','.yaml','.example']);
const SKIP_DIR = new Set(['node_modules','.next','.git','dist','build','coverage','uat-screenshots']);
const MAX_BYTES = 2_000_000;
const CAP = 25;

const files = [];
(function walk(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name)) walk(full); continue; }
    if (!TEXT_EXT.has(path.extname(e.name))) continue;
    try { if (fs.statSync(full).size > MAX_BYTES) continue; } catch { continue; }
    files.push(rel);
  }
})(ROOT);

const cache = new Map();
function text(rel) {
  if (!cache.has(rel)) {
    try { cache.set(rel, fs.readFileSync(path.join(ROOT, rel), 'utf8')); }
    catch { cache.set(rel, ''); }
  }
  return cache.get(rel);
}
function scan(regex, filter, cap = CAP) {
  const rx = new RegExp(regex, 'i');
  const hits = [];
  for (const rel of files) {
    if (filter && !filter(rel)) continue;
    const lines = text(rel).split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (rx.test(lines[i])) {
        hits.push(`- \`${rel}:${i + 1}\` — ${lines[i].trim().slice(0, 180)}`);
        if (hits.length >= cap) return hits;
      }
    }
  }
  return hits;
}
function section(id, title, question, hits, verdictHint) {
  const body = hits.length ? hits.join('\n') : '_No automated hits — trace manually and cite file:line._';
  return [
    `## ${id} — ${title}`,
    `**Question:** ${question}`,
    '',
    '**Automated evidence (capped; read the cited files before concluding):**',
    body,
    '',
    '**Verdict:** `VERIFIED_OK | GAP_CONFIRMED | PARTIAL | NEEDS_OWNER`  _(agent completes)_',
    '**Conclusion + file:line evidence:** _(agent completes)_',
    `**Recommended action:** ${verdictHint}`,
    '**Owner acknowledgement required before implementation:** yes',
    '',
  ].join('\n');
}

const isSrc = (r) => r.startsWith('src/');
const isMig = (r) => r.startsWith('supabase/migrations/');

const out = [];
out.push('# P69 Verify-First Findings (FIX-04 … FIX-09)');
out.push('');
out.push(`Generated: ${new Date().toISOString()} · Scan: read-only static · Files scanned: ${files.length}`);
out.push('');
out.push('> Automated hits are leads, not verdicts. Read the cited files, trace the runtime path, and complete each section. Do not change code in this pass.');
out.push('');

out.push(section('FIX-04', 'Host routing before data read',
  'Does an unknown society host 404 before any Supabase query / server action / data fetch?',
  scan('middleware|proxy\\.ts|x-forwarded-host|APP_BASE_DOMAIN|notFound\\(|resolveHost|host', (r) => isSrc(r) || r === 'next.config.ts'),
  'If gap: add the guard at the true entry path + an e2e test (PRD_NEXT FIX-04).'));

out.push(section('FIX-05', 'next/image quota for society photos',
  'Are society-uploaded photos routed through optimized next/image?',
  scan("from ['\"]next/image['\"]|<Image|images\\s*:", (r) => isSrc(r) || r === 'next.config.ts'),
  'If gap: serve society uploads directly or unoptimized (PRD_NEXT FIX-05).'));

out.push(section('FIX-06', 'Zoho Desk optionality',
  'Does support work with no Zoho env, and is no call made when unconfigured?',
  scan('zoho', (r) => isSrc(r) || r === '.env.example'),
  'If gap: make optional/disabled-by-default; note in deferred register (PRD_NEXT FIX-06).'));

out.push(section('FIX-07', 'Visitor retention / DPDP minimization',
  'Is visitor photo/log retention explicit, minimized, per-society configurable, documented?',
  scan('retention|purge|expire|photo|visitor', (r) => isMig(r) || r.startsWith('src/core/jobs/')),
  'If gap: explicit + configurable + documented default (PRD_NEXT FIX-07).'));

out.push(section('FIX-08', 'Cross-society file RPC authorization',
  'Is the cross-society file RPC developer/MFA-gated, scoped, audited, with a denial test?',
  scan('cross_society_file|developer|mfa|audit', (r) => isMig(r) && /cross_society_file/i.test(r)),
  'If gap: tighten authorization + audit + denial test (PRD_NEXT FIX-08).'));

out.push(section('FIX-09', 'Proration existence (feeds PRC)',
  'Does a mid-month occupancy change already split occupancy heads by days?',
  scan('prorat|pro_rat|per_day|daily|partial|occupancy|move_in|move_out|split|days',
    (r) => r.startsWith('src/modules/billing/') || r.startsWith('src/modules/tenancy/')),
  'If VERIFIED_OK: close PRC, do not reimplement. If gap: implement PRC (PRD_NEXT §3).'));

out.push('## Summary');
out.push('| Item | Verdict | Action | PR needed |');
out.push('| --- | --- | --- | --- |');
for (const id of ['FIX-04','FIX-05','FIX-06','FIX-07','FIX-08','FIX-09']) {
  out.push(`| ${id} | _(complete)_ | _(complete)_ | _(yes/no)_ |`);
}
out.push('');
out.push('## Stop-and-ask triggers');
out.push('- Any finding contradicts PRD_NEXT → report, do not implement.');
out.push('- Any deferred item implicated → stop, owner decision required.');
out.push('- Any new provider/env/role implied → stop, owner decision required.');
out.push('- Any privacy/DPDP uncertainty (FIX-07, FIX-08) → owner + privacy review.');
out.push('');

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, out.join('\n'), 'utf8');
console.log(`Wrote ${path.relative(ROOT, OUT)} (scanned ${files.length} files). No source changed.`);
```

## 4. Report template (agent completes per item)

```
### FIX-xx
Verdict: VERIFIED_OK | GAP_CONFIRMED | PARTIAL | NEEDS_OWNER
What I traced: <entry path / function / component>
Evidence: <file:line>, <file:line>
Conclusion: <1–3 sentences, factual>
Contradicts PRD_NEXT?: yes/no (if yes, STOP)
Recommended action: <close | implement per PRD_NEXT §x | owner decision>
Test to add (if gap): <name + what it proves>
Owner acknowledgement: pending
```

## 5. After this pass
1. Commit the findings report (docs-only PR into `beta`).
2. Owner reviews verdicts. For each `GAP_CONFIRMED`, acknowledge and open a separate P69 implementation PR per PRD_NEXT (one module per PR, full DoD).
3. For each `VERIFIED_OK`, mark the FIX item closed in IMPLEMENTATION_PLAN — **do not reimplement**.
4. FIX-09 verdict determines whether PRC is built or closed.
5. FIX-01 (hosting), FIX-02 (storage alert), FIX-03 (runbook), FIX-10 (optional pg_cron), FIX-12 (integrity) proceed per PRD_NEXT after the verify pass; they are not part of this read-only scan.