// Exchange a short-lived Zoho grant for an offline refresh token without printing secrets.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const file = resolve('.env.testdb.local');
const required = [
  'ZOHO_DESK_CLIENT_ID',
  'ZOHO_DESK_CLIENT_SECRET',
  'ZOHO_DESK_GRANT_CODE',
];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length > 0) {
  throw new Error(`Missing environment variables: ${missing.join(', ')}`);
}

const accountsUrl = process.env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.in';
const body = new URLSearchParams({
  client_id: process.env.ZOHO_DESK_CLIENT_ID,
  client_secret: process.env.ZOHO_DESK_CLIENT_SECRET,
  code: process.env.ZOHO_DESK_GRANT_CODE,
  grant_type: 'authorization_code',
});
const response = await fetch(`${accountsUrl}/oauth/v2/token`, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body,
  signal: AbortSignal.timeout(8_000),
});
if (!response.ok) {
  throw new Error(`Zoho grant exchange failed with HTTP ${response.status}.`);
}
const result = await response.json();
if (
  typeof result !== 'object' ||
  result === null ||
  typeof result.refresh_token !== 'string' ||
  result.refresh_token.length === 0
) {
  throw new Error('Zoho did not return a refresh token.');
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
  if (lines[index].startsWith('ZOHO_DESK_GRANT_CODE=')) lines.splice(index, 1);
}
writeFileSync(file, lines.filter(Boolean).join('\n') + '\n', 'utf8');
console.log(
  'Saved the Zoho refresh token to .env.testdb.local and removed the short-lived grant code.',
);
