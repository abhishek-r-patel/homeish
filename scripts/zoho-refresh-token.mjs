// Exchange a short-lived Zoho grant for an offline refresh token without printing secrets.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const INDIA_ACCOUNTS_ORIGIN = 'https://accounts.zoho.in';
const MAX_REFRESH_TOKEN_LENGTH = 4096;
const required = [
  'ZOHO_DESK_CLIENT_ID',
  'ZOHO_DESK_CLIENT_SECRET',
  'ZOHO_DESK_GRANT_CODE',
];

function tokenEndpoint(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      'ZOHO_ACCOUNTS_URL must use the Zoho India Accounts endpoint.',
    );
  }
  if (
    url.origin !== INDIA_ACCOUNTS_ORIGIN ||
    (url.pathname !== '' && url.pathname !== '/') ||
    url.search !== '' ||
    url.hash !== '' ||
    url.username !== '' ||
    url.password !== ''
  ) {
    throw new Error(
      'ZOHO_ACCOUNTS_URL must use the Zoho India Accounts endpoint.',
    );
  }
  return `${INDIA_ACCOUNTS_ORIGIN}/oauth/v2/token`;
}

export async function refreshZohoToken({
  env = process.env,
  file = resolve('.env.testdb.local'),
  fetcher = fetch,
} = {}) {
  const missing = required.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  }

  const endpoint = tokenEndpoint(
    env.ZOHO_ACCOUNTS_URL?.trim() || INDIA_ACCOUNTS_ORIGIN,
  );
  const response = await fetcher(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.ZOHO_DESK_CLIENT_ID,
      client_secret: env.ZOHO_DESK_CLIENT_SECRET,
      code: env.ZOHO_DESK_GRANT_CODE,
      grant_type: 'authorization_code',
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`Zoho grant exchange failed with HTTP ${response.status}.`);
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('Zoho returned an invalid token response.');
  }
  if (
    typeof result !== 'object' ||
    result === null ||
    typeof result.refresh_token !== 'string' ||
    result.refresh_token.length > MAX_REFRESH_TOKEN_LENGTH ||
    !/^[A-Za-z0-9._-]+$/.test(result.refresh_token)
  ) {
    throw new Error('Zoho did not return a valid refresh token.');
  }

  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  const setOrReplace = (name, value) => {
    const prefix = `${name}=`;
    const existing = lines.findIndex((line) => line.startsWith(prefix));
    if (existing >= 0) lines[existing] = prefix + value;
    else lines.push(prefix + value);
  };
  setOrReplace('ZOHO_DESK_REFRESH_TOKEN', result.refresh_token);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (lines[index].startsWith('ZOHO_DESK_GRANT_CODE=')) {
      lines.splice(index, 1);
    }
  }
  writeFileSync(file, lines.filter(Boolean).join('\n') + '\n', 'utf8');
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  await refreshZohoToken();
  console.log(
    'Saved the Zoho refresh token to .env.testdb.local and removed the short-lived grant code.',
  );
}
