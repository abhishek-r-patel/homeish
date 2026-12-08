// Push changed help-centre articles from docs/help-centre to Zoho Desk; dry run unless --apply.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const HEADER = /^<!-- (title|summary|tags): (.*) -->\r?\n/;
const INDIA_API_BASE = 'https://desk.zoho.in';
const INDIA_ACCOUNTS_URL = 'https://accounts.zoho.in';
// Zoho answered with HTTP 429 after about 40 quick calls while the articles were first published.
export const DEFAULT_DELAY_MS = 3_000;

export function parseArticle(source) {
  const fields = {};
  let rest = source;
  for (let match = rest.match(HEADER); match; match = rest.match(HEADER)) {
    fields[match[1]] = match[2].trim();
    rest = rest.slice(match[0].length);
  }
  if (!fields.title)
    throw new Error('The article has no <!-- title: --> line.');
  return {
    answer: rest.trim(),
    summary: fields.summary ?? '',
    tags: (fields.tags ?? '')
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
    title: fields.title,
  };
}

export function articleHash(article, categoryId) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        categoryId,
        article.title,
        article.summary,
        article.tags,
        article.answer,
      ]),
    )
    .digest('hex')
    .slice(0, 16);
}

export function planSync(map, { listFiles, readText }) {
  const steps = [];
  const missing = [];
  for (const section of map.sections) {
    const files = listFiles(section.dir)
      .filter((file) => file.endsWith('.html'))
      .sort();
    const known = new Map(section.articles.map((entry) => [entry.file, entry]));
    for (const entry of section.articles) {
      if (!files.includes(entry.file))
        missing.push(`${section.dir}/${entry.file}`);
    }
    for (const file of files) {
      const article = parseArticle(readText(section.dir, file));
      const hash = articleHash(article, section.categoryId);
      const entry = known.get(file);
      if (!entry?.articleId) {
        steps.push({ action: 'create', article, file, hash, section });
      } else if (entry.hash !== hash) {
        steps.push({ action: 'update', article, entry, file, hash, section });
      }
    }
  }
  return { missing, steps };
}

function zohoOrigin(value, expected) {
  const origin = new URL(value).origin;
  if (origin !== expected)
    throw new Error('Zoho Desk must use the India endpoint.');
  return origin;
}

export async function applySync(plan, { delay, env, fetcher, saveMap }) {
  const missing = [
    'ZOHO_DESK_CLIENT_ID',
    'ZOHO_DESK_CLIENT_SECRET',
    'ZOHO_DESK_REFRESH_TOKEN',
    'ZOHO_DESK_ORG_ID',
  ].filter((name) => !env[name]?.trim());
  if (missing.length > 0)
    throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  const apiBase = zohoOrigin(
    env.ZOHO_DESK_API_BASE || INDIA_API_BASE,
    INDIA_API_BASE,
  );
  const accountsUrl = zohoOrigin(
    env.ZOHO_ACCOUNTS_URL || INDIA_ACCOUNTS_URL,
    INDIA_ACCOUNTS_URL,
  );

  const tokenResponse = await fetcher(`${accountsUrl}/oauth/v2/token`, {
    body: new URLSearchParams({
      client_id: env.ZOHO_DESK_CLIENT_ID,
      client_secret: env.ZOHO_DESK_CLIENT_SECRET,
      grant_type: 'refresh_token',
      refresh_token: env.ZOHO_DESK_REFRESH_TOKEN,
    }),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    method: 'POST',
  });
  const token = tokenResponse.ok
    ? (await tokenResponse.json())?.access_token
    : undefined;
  if (typeof token !== 'string' || token.length === 0) {
    throw new Error(
      `Zoho token refresh failed with HTTP ${tokenResponse.status}.`,
    );
  }

  const done = [];
  for (const [index, step] of plan.steps.entries()) {
    if (index > 0) await delay();
    const body = {
      answer: step.article.answer,
      categoryId: step.section.categoryId,
      permission: 'ALL',
      status: 'Published',
      tags: step.article.tags,
      title: step.article.title,
      ...(step.action === 'create' && env.ZOHO_DESK_DEPARTMENT_ID
        ? { departmentId: env.ZOHO_DESK_DEPARTMENT_ID }
        : {}),
    };
    const response = await fetcher(
      step.action === 'create'
        ? `${apiBase}/api/v1/articles`
        : `${apiBase}/api/v1/articles/${step.entry.articleId}`,
      {
        body: JSON.stringify(body),
        headers: {
          accept: 'application/json',
          Authorization: `Zoho-oauthtoken ${token}`,
          'content-type': 'application/json',
          orgId: env.ZOHO_DESK_ORG_ID,
        },
        method: step.action === 'create' ? 'POST' : 'PATCH',
      },
    );
    const result = await response.json().catch(() => null);
    if (
      !response.ok ||
      (step.action === 'create' && typeof result?.id !== 'string')
    ) {
      // Zoho validation replies name the rejected field; they hold no article text or secrets.
      const reason = [
        result?.errorCode,
        result?.message,
        result?.errors?.[0]?.fieldName,
      ]
        .filter((part) => typeof part === 'string')
        .join(' ');
      throw new Error(
        `Zoho ${step.action} failed for ${step.section.dir}/${step.file} with HTTP ${response.status}${reason ? ` (${reason})` : ''}; ${done.length} earlier change(s) were saved.`,
      );
    }
    if (step.action === 'create') {
      step.section.articles.push({
        articleId: result.id,
        file: step.file,
        hash: step.hash,
      });
    } else {
      step.entry.hash = step.hash;
    }
    // Save after every article so a later failure never loses IDs Zoho has already issued.
    saveMap();
    done.push(step);
  }
  return done;
}

function describe(plan) {
  for (const step of plan.steps) {
    console.log(
      `${step.action === 'create' ? 'NEW    ' : 'CHANGED'} ${step.section.dir}/${step.file}  "${step.article.title}"`,
    );
  }
  for (const file of plan.missing) {
    console.log(
      `MISSING ${file} is in zoho-map.json but not on disk; Zoho is left unchanged.`,
    );
  }
  console.log(`${plan.steps.length} article(s) to push.`);
}

if (process.argv[1]?.endsWith('help-centre-sync.mjs')) {
  const root = resolve('docs/help-centre');
  const mapFile = join(root, 'zoho-map.json');
  const map = JSON.parse(readFileSync(mapFile, 'utf8'));
  const saveMap = () =>
    writeFileSync(mapFile, `${JSON.stringify(map, null, 2)}\n`, 'utf8');
  const plan = planSync(map, {
    listFiles: (dir) => readdirSync(join(root, dir)),
    readText: (dir, file) => readFileSync(join(root, dir, file), 'utf8'),
  });
  describe(plan);
  if (process.argv.includes('--mark-synced')) {
    // For when Zoho already matches the files, for example after editing an article in Zoho and copying it back.
    for (const step of plan.steps.filter((item) => item.action === 'update'))
      step.entry.hash = step.hash;
    saveMap();
    console.log(
      'Recorded the current files as already matching Zoho; nothing was sent.',
    );
  } else if (!process.argv.includes('--apply')) {
    console.log(
      'Dry run only. Run npm run help-centre:sync -- --apply to push these changes.',
    );
  } else if (plan.steps.length > 0) {
    const done = await applySync(plan, {
      delay: () => new Promise((wait) => setTimeout(wait, DEFAULT_DELAY_MS)),
      env: process.env,
      fetcher: fetch,
      saveMap,
    });
    console.log(`Pushed ${done.length} article(s) to Zoho Desk.`);
  }
}
