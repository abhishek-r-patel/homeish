// Seed the approved synthetic P61 societies on local, testdb or demo only.
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import {
  applyDemoWithDocument,
  createDemoDocumentClient,
  DemoDocumentError,
} from '../src/core/privileged/demo-document.mjs';

export const TESTDB_PROJECT_REF = 'oqyagsabodaueghtrocv';
export const DEMO_PROJECT_REF = 'iauusmylbymplqtheinp';
export const LIVE_PROJECT_REF = 'yhwadldjeyirkgbmoctb';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const USAGE = `Usage: node scripts/with-env.mjs <profile> node scripts/demo-seed.mjs [options]

Mode:
  --dry-run              Print the safe target and date only (default)
  --apply                Seed the target after all guards pass
  --confirm-demo         Required before the paused hosted demo is seeded

Options:
  --reset-day YYYY-MM-DD Reference date for relative demo records
  --request-trace <text>  Short audit trace (1-120 characters)
  --help`;

export class DemoSeedError extends Error {}

export function todayInIndia(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
  }).formatToParts(now);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (!year || !month || !day) {
    throw new DemoSeedError('The India reset date could not be calculated.');
  }
  return `${year}-${month}-${day}`;
}

export function parseSeedArgs(argv, now = new Date()) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        apply: { type: 'boolean', default: false },
        'dry-run': { type: 'boolean', default: false },
        'confirm-demo': { type: 'boolean', default: false },
        'reset-day': { type: 'string' },
        'request-trace': { type: 'string' },
        help: { type: 'boolean', default: false },
      },
      strict: true,
    });
  } catch (error) {
    return { errors: [error.message], help: false, input: null };
  }
  if (parsed.values.help) return { errors: [], help: true, input: null };

  const resetDay = parsed.values['reset-day'] ?? todayInIndia(now);
  const requestTrace =
    parsed.values['request-trace']?.trim() || `demo-seed-${randomUUID()}`;
  const errors = [];
  if (parsed.values.apply && parsed.values['dry-run']) {
    errors.push('Choose either --apply or --dry-run, not both.');
  }
  if (
    !DATE_PATTERN.test(resetDay) ||
    Number.isNaN(Date.parse(`${resetDay}T00:00:00Z`))
  ) {
    errors.push('--reset-day must be a real date in YYYY-MM-DD form.');
  }
  if (requestTrace.length < 1 || requestTrace.length > 120) {
    errors.push('--request-trace must contain 1-120 characters.');
  }
  return {
    errors,
    help: false,
    input: errors.length
      ? null
      : {
          apply: parsed.values.apply,
          confirmDemo: parsed.values['confirm-demo'],
          requestTrace,
          resetDay,
        },
  };
}

export function describeSeedTarget(urlValue) {
  let url;
  try {
    url = new URL(urlValue);
  } catch {
    throw new DemoSeedError(
      'NEXT_PUBLIC_SUPABASE_URL is missing or is not a valid URL.',
    );
  }
  if (LOCAL_HOSTS.has(url.hostname)) {
    if (
      url.protocol !== 'http:' ||
      url.pathname !== '/' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new DemoSeedError(
        'The local Supabase URL must be an HTTP origin without credentials or a path.',
      );
    }
    return { kind: 'local', label: 'local disposable database', url };
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new DemoSeedError(
      'Hosted Supabase targets must use their exact HTTPS origin.',
    );
  }
  if (url.origin === `https://${LIVE_PROJECT_REF}.supabase.co`) {
    throw new DemoSeedError('Live is never a demo seed target.');
  }
  if (url.origin === `https://${TESTDB_PROJECT_REF}.supabase.co`) {
    return { kind: 'testdb', label: 'homeish-testdb', url };
  }
  if (url.origin === `https://${DEMO_PROJECT_REF}.supabase.co`) {
    return { kind: 'demo', label: 'homeish-demo', url };
  }
  throw new DemoSeedError(
    'Unknown Supabase target. Only local, homeish-testdb and homeish-demo are allowed.',
  );
}

export function assertSeedApplyAllowed(target, input) {
  if (target.kind === 'demo' && !input.confirmDemo) {
    throw new DemoSeedError(
      'homeish-demo is separate; re-run with --confirm-demo only for the approved public-demo step.',
    );
  }
}

export function buildSeedPlan(target, input) {
  return [
    `Demo seed plan (${input.apply ? 'apply' : 'dry run, nothing is written'})`,
    `Target: ${target.label}`,
    `Reference date: ${input.resetDay}`,
    `Request trace: ${input.requestTrace}`,
    'Result: Green Meadows Residency (90 flats) and Gulmohar Apartments (30 flats), with reserved accounts and synthetic module records.',
  ].join('\n');
}

export async function applyDemoSeed(target, input, environment = process.env) {
  const serviceRoleKey = environment.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new DemoSeedError('SUPABASE_SERVICE_ROLE_KEY is not set.');
  }
  const client = createDemoDocumentClient(target.url.origin, serviceRoleKey);
  const { error: lockError } = await client.rpc('demo_reset_lock_acquire', {
    p_request_trace: input.requestTrace,
  });
  if (lockError) {
    throw new DemoSeedError(`Demo seed lock failed: ${lockError.message}`);
  }
  try {
    return await applyDemoWithDocument(client, input, false);
  } finally {
    const { error } = await client.rpc('demo_reset_lock_release', {
      p_request_trace: input.requestTrace,
    });
    if (error) {
      throw new DemoSeedError(
        `The demo seed lock could not be released: ${error.message}`,
      );
    }
  }
}

async function main() {
  const parsed = parseSeedArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(USAGE);
    return;
  }
  if (parsed.errors.length || !parsed.input) {
    throw new DemoSeedError(parsed.errors.join('\n'));
  }
  const target = describeSeedTarget(process.env.NEXT_PUBLIC_SUPABASE_URL);
  assertSeedApplyAllowed(target, parsed.input);
  console.log(buildSeedPlan(target, parsed.input));
  if (!parsed.input.apply) return;
  const result = await applyDemoSeed(target, parsed.input);
  console.log(
    `Seeded ${result?.greenMeadows?.name ?? 'Green Meadows Residency'} and ${result?.gulmohar?.name ?? 'Gulmohar Apartments'}.`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    await main();
  } catch (error) {
    console.error(
      error instanceof DemoSeedError || error instanceof DemoDocumentError
        ? error.message
        : 'Demo seed failed.',
    );
    process.exitCode = 1;
  }
}
