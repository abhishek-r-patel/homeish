// Pause or resume Homeish projects through the Supabase Management API (AD-14), without accessing database data.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { parseArgs, parseEnv } from 'node:util';
import { pathToFileURL } from 'node:url';

export const MAX_ACTIVE_PROJECTS = 2;
export const PROJECTS = {
  live: {
    name: 'homeish-live',
    ref: 'yhwadldjeyirkgbmoctb',
    healthUrl: 'https://homeish.vercel.app/api/health',
  },
  testdb: {
    name: 'homeish-testdb',
    ref: 'oqyagsabodaueghtrocv',
    healthUrl: 'https://beta-homeish.vercel.app/api/health',
  },
  demo: {
    name: 'homeish-demo',
    ref: 'iauusmylbymplqtheinp',
    healthUrl: 'https://demo-homeish.vercel.app/api/health',
  },
};
const PROJECT_IDS = /** @type {const} */ (['live', 'testdb', 'demo']);
/** @typedef {(typeof PROJECT_IDS)[number]} ProjectId */
/** @typedef {{ pause: ProjectId[], resume: ProjectId[] }} Selection */
export const TOKEN_FILE = '.env.supabase.local';
const API = 'https://api.supabase.com/v1';
const ACTIVE = new Set(['ACTIVE_HEALTHY', 'ACTIVE_UNHEALTHY']);
const FAILED = new Set([
  'INIT_FAILED',
  'RESTORE_FAILED',
  'PAUSE_FAILED',
  'REMOVED',
]);

export const USAGE = `Usage: npm run supabase:switch
       npm run supabase:switch -- [--pause <list>] [--resume <list>] [--apply] [--confirm-live]

Run without arguments in a terminal to choose projects and confirm a preview.
Lists are comma-separated: live, testdb, demo (or all on its own).
Unselected projects are left alone. Active Homeish project limit: ${MAX_ACTIVE_PROJECTS}.
Flags only preview unless --apply is given; pausing live also needs --confirm-live.
Pausing live takes production offline. Pausing demo takes the public demo offline.

Set SUPABASE_ACCESS_TOKEN in the shell or in the git-ignored ${TOKEN_FILE} file.
Never paste the token in chat.`;

function projectList(value, label) {
  const list = value.trim().toLowerCase();
  if (!list) return [];
  if (list === 'all') return [...PROJECT_IDS];
  /** @type {ProjectId[]} */
  const ids = [];
  for (const name of list.split(',')) {
    const id = PROJECT_IDS.find((candidate) => candidate === name.trim());
    if (!id) throw new Error(`${label}: choose live, testdb, demo or all.`);
    if (ids.includes(id)) throw new Error(`${label}: ${id} is listed twice.`);
    ids.push(id);
  }
  return ids;
}

function parseSelection(pauseList, resumeList) {
  const pause = projectList(pauseList, 'Pause');
  const resume = projectList(resumeList, 'Resume');
  if (!pause.length && !resume.length) {
    throw new Error('Choose at least one project to pause or resume.');
  }
  if (pause.some((id) => resume.includes(id))) {
    throw new Error('A project cannot be selected for both pause and resume.');
  }
  return { pause, resume };
}

export function parseSwitchArgs(argv) {
  if (!argv.length) return { interactive: true };
  const { values } = parseArgs({
    args: argv,
    options: {
      pause: { type: 'string', multiple: true },
      resume: { type: 'string', multiple: true },
      apply: { type: 'boolean' },
      'confirm-live': { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) return { help: true };
  if (values.pause?.length > 1 || values.resume?.length > 1) {
    throw new Error(
      'Use each of --pause and --resume only once, with a comma-separated list.',
    );
  }
  if (values.pause?.[0]?.trim() === '' || values.resume?.[0]?.trim() === '') {
    throw new Error(
      'Omit a flag if you do not want to select any projects for it.',
    );
  }
  const selection = parseSelection(
    values.pause?.[0] ?? '',
    values.resume?.[0] ?? '',
  );
  return {
    selection,
    apply: values.apply === true,
    confirmLive: values['confirm-live'] === true,
  };
}

export async function promptSelection(question) {
  const pause = await question(
    'Pause (live, testdb, demo, all; Enter for none): ',
  );
  const resume = await question(
    'Resume (live, testdb, demo, all; Enter for none): ',
  );
  return parseSelection(pause, resume);
}

export async function promptApply(question, pausesLive) {
  if (pausesLive) {
    return (
      (
        await question('Type homeish-live to take production offline: ')
      ).trim() === 'homeish-live'
    );
  }
  return (
    (await question('Apply this plan? [y/N]: ')).trim().toLowerCase() === 'y'
  );
}

/**
 * @param {Record<ProjectId, string>} statuses
 * @param {Selection} selection
 */
export function planSwitch(
  statuses,
  { pause, resume },
  maxActive = MAX_ACTIVE_PROJECTS,
) {
  for (const id of PROJECT_IDS) {
    const status = statuses[id];
    if (!ACTIVE.has(status) && status !== 'INACTIVE') {
      throw new Error(
        `${PROJECTS[id].name} is ${status}; check the Supabase dashboard and preview again once it settles.`,
      );
    }
  }
  const toPause = pause.filter((id) => ACTIVE.has(statuses[id]));
  const toResume = resume.filter((id) => statuses[id] === 'INACTIVE');
  const projectedActive =
    PROJECT_IDS.filter((id) => ACTIVE.has(statuses[id])).length -
    toPause.length +
    toResume.length;
  if (toResume.length && projectedActive > maxActive) {
    throw new Error(
      `This would leave ${projectedActive} Homeish projects active (limit: ${maxActive}). Preview again with more projects to pause or fewer to resume.`,
    );
  }
  return { toPause, toResume, projectedActive };
}

/** @param {Record<string, string | undefined>} env */
export function readAccessToken(env = process.env, cwd = process.cwd()) {
  if (env.SUPABASE_ACCESS_TOKEN) return env.SUPABASE_ACCESS_TOKEN.trim();
  const file = resolve(cwd, TOKEN_FILE);
  if (!existsSync(file)) return '';
  return (
    parseEnv(readFileSync(file, 'utf8')).SUPABASE_ACCESS_TOKEN ?? ''
  ).trim();
}

export function createClient({
  token,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  async function call(method, path) {
    for (let attempt = 1; ; attempt++) {
      const signal = AbortSignal.timeout(10_000);
      let failure;
      try {
        const response = await fetchImpl(`${API}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
          signal,
        });
        if (response.ok) {
          if (method === 'POST') return null;
          return await response.json();
        }
        failure = {
          message: `returned HTTP ${response.status}`,
          retryable: [429, 502, 503, 504].includes(response.status),
        };
      } catch (error) {
        if (error instanceof SyntaxError) {
          failure = { message: 'returned invalid JSON', retryable: false };
        } else if (signal.aborted || error instanceof TypeError) {
          failure = {
            message: signal.aborted ? 'timed out' : 'could not be reached',
            retryable: true,
          };
        } else {
          throw error;
        }
      }
      if (method !== 'GET' || !failure.retryable || attempt === 3) {
        throw new Error(`Supabase API ${method} ${path} ${failure.message}.`);
      }
      await sleep(attempt * 5_000);
    }
  }
  function projectPath(ref) {
    if (!PROJECT_IDS.some((id) => PROJECTS[id].ref === ref)) {
      throw new Error('Only the three Homeish projects can be managed.');
    }
    return `/projects/${ref}`;
  }
  return {
    status: async (ref) => {
      const project = await call('GET', projectPath(ref));
      if (typeof project?.status !== 'string')
        throw new Error('Supabase did not return a project status.');
      return project.status;
    },
    pause: async (ref) => {
      await call('POST', `${projectPath(ref)}/pause`);
    },
    restore: async (ref) => {
      await call('POST', `${projectPath(ref)}/restore`);
    },
    servicesHealthy: async (ref) => {
      const services = await call(
        'GET',
        `${projectPath(ref)}/health?services=db&services=rest&services=auth`,
      );
      if (
        !Array.isArray(services) ||
        services.length !== 3 ||
        !services.every((service) => typeof service?.healthy === 'boolean')
      ) {
        throw new Error(
          'Supabase did not return health results for all three services.',
        );
      }
      return services.every((service) => service.healthy);
    },
  };
}

async function waitFor(label, check, { sleep, log, timeoutMs, intervalMs }) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await check()) return;
    if (Date.now() > deadline)
      throw new Error(`Timed out waiting for ${label}.`);
    log(`  …still waiting for ${label}`);
    await sleep(intervalMs);
  }
}

async function appAnswers(url, fetchImpl) {
  const signal = AbortSignal.timeout(10_000);
  try {
    const response = await fetchImpl(url, { cache: 'no-store', signal });
    return response.status === 200;
  } catch (error) {
    if (signal.aborted || error instanceof TypeError) return false;
    throw error;
  }
}

async function runBatch(ids, label, work) {
  const results = await Promise.allSettled(ids.map(work));
  const failures = results.flatMap((result, index) =>
    result.status === 'rejected'
      ? [
          `${PROJECTS[ids[index]].name}: ${result.reason instanceof Error ? result.reason.message : 'Unexpected error.'}`,
        ]
      : [],
  );
  if (failures.length) {
    throw new Error(
      `${label} not confirmed:\n${failures.join('\n')}\nPreview again to check current project states before retrying.`,
    );
  }
}

/** @param {{
 * selection: Selection,
 * apply?: boolean,
 * confirmLive?: boolean,
 * confirmPlan?: (pausesLive: boolean) => Promise<boolean>,
 * maxActive?: number,
 * client: ReturnType<typeof createClient>,
 * fetchImpl?: typeof fetch,
 * log?: (message: string) => void,
 * sleep?: (ms: number) => Promise<void>,
 * intervalMs?: number,
 * }} options */
export async function runSwitch({
  selection,
  apply = false,
  confirmLive = false,
  confirmPlan,
  maxActive = MAX_ACTIVE_PROJECTS,
  client,
  fetchImpl = fetch,
  log = console.log,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  intervalMs = 15_000,
}) {
  if (!Number.isSafeInteger(maxActive) || maxActive < 1) {
    throw new Error(
      'The active project limit must be a positive whole number.',
    );
  }
  const readStatuses = async () => {
    const [live, testdb, demo] = await Promise.all(
      PROJECT_IDS.map((id) => client.status(PROJECTS[id].ref)),
    );
    return { live, testdb, demo };
  };
  const statuses = await readStatuses();
  for (const id of PROJECT_IDS) log(`${PROJECTS[id].name}: ${statuses[id]}`);
  const plan = planSwitch(statuses, selection, maxActive);
  const names = (ids) =>
    ids.map((id) => PROJECTS[id].name).join(', ') || 'none';
  log(`Pause: ${names(plan.toPause)}; resume: ${names(plan.toResume)}.`);
  log(
    `Active after plan: ${plan.projectedActive} (Homeish limit: ${maxActive}).`,
  );
  log(`Verify after resume: ${names(selection.resume)}.`);
  const pausesLive = plan.toPause.includes('live');
  if (pausesLive)
    log('Warning: pausing homeish-live takes production offline.');
  if (plan.toPause.includes('demo'))
    log('Warning: pausing homeish-demo takes the public demo offline.');
  if (plan.toPause.includes('testdb'))
    log(
      'Warning: pausing homeish-testdb takes beta, beta demo and connected development offline.',
    );
  if (confirmPlan) {
    if (!(await confirmPlan(pausesLive))) {
      log('Cancelled. No changes were made.');
      return { applied: false };
    }
    const current = await readStatuses();
    if (PROJECT_IDS.some((id) => statuses[id] !== current[id])) {
      throw new Error(
        'Project states changed after the preview. No changes were made; run it again.',
      );
    }
  } else {
    if (!apply) {
      log('Dry run only. Repeat with --apply to carry out the plan.');
      return { applied: false };
    }
    if (pausesLive && !confirmLive)
      throw new Error(
        'Pausing homeish-live requires --confirm-live in addition to --apply.',
      );
  }

  const wait = (label, check, timeoutMs) =>
    waitFor(label, check, { sleep, log, timeoutMs, intervalMs });
  const statusIs = (ref, expected) => async () => {
    const status = await client.status(ref);
    if (FAILED.has(status)) throw new Error(`Supabase reports ${status}.`);
    return status === expected;
  };
  await runBatch(plan.toPause, 'Pause', async (id) => {
    const { name, ref } = PROJECTS[id];
    log(`Pausing ${name}...`);
    await client.pause(ref);
    await wait(`${name} to pause`, statusIs(ref, 'INACTIVE'), 15 * 60_000);
    log(`${name} is paused.`);
  });
  if (!selection.resume.length) return { applied: true };

  const current = await readStatuses();
  if (selection.pause.some((id) => current[id] !== 'INACTIVE')) {
    throw new Error(
      'A selected project is no longer paused. No resume requests were sent; preview again.',
    );
  }
  const { toResume } = planSwitch(current, selection, maxActive);
  await runBatch(selection.resume, 'Resume or health', async (id) => {
    const { name, ref, healthUrl } = PROJECTS[id];
    if (toResume.includes(id)) {
      log(`Resuming ${name}...`);
      await client.restore(ref);
    }
    await wait(
      `${name} to be active`,
      statusIs(ref, 'ACTIVE_HEALTHY'),
      20 * 60_000,
    );
    // Supabase can report the project active before its services and Homeish deployment are ready.
    await wait(
      `${name} database, API and Auth`,
      () => client.servicesHealthy(ref),
      15 * 60_000,
    );
    await wait(
      `${healthUrl} to return 200`,
      () => appAnswers(healthUrl, fetchImpl),
      10 * 60_000,
    );
    log(`${name} is ready: database, API, Auth and ${healthUrl} answer.`);
  });
  return { applied: true };
}

async function main() {
  const args = parseSwitchArgs(process.argv.slice(2));
  if (args.help) {
    console.log(USAGE);
    return;
  }
  if (args.interactive && !stdin.isTTY) {
    throw new Error(
      `Interactive mode needs a terminal. Use --pause or --resume instead.\n\n${USAGE}`,
    );
  }
  const token = readAccessToken();
  if (!token) {
    console.error(
      `SUPABASE_ACCESS_TOKEN was not found in the shell or ${TOKEN_FILE}.\n\n${USAGE}`,
    );
    process.exit(1);
  }
  const client = createClient({ token });
  if (!args.interactive) {
    await runSwitch({ ...args, client });
    return;
  }
  const terminal = createInterface({ input: stdin, output: stdout });
  const closed = new AbortController();
  terminal.once('close', () => closed.abort());
  const question = (text) => terminal.question(text, { signal: closed.signal });
  try {
    await runSwitch({
      selection: await promptSelection(question),
      client,
      confirmPlan: (pausesLive) => promptApply(question, pausesLive),
    });
  } finally {
    terminal.close();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
