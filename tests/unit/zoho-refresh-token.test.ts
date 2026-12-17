// Verify the Zoho grant exchange validates remote data before changing local secrets.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { refreshZohoToken } from '../../scripts/zoho-refresh-token.mjs';

let directory = '';
let file = '';
const env = {
  NODE_ENV: 'test' as const,
  ZOHO_DESK_CLIENT_ID: 'test-client-id',
  ZOHO_DESK_CLIENT_SECRET: 'test-client-secret',
  ZOHO_DESK_GRANT_CODE: 'test-grant-code',
};

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'homeish-zoho-token-'));
  file = join(directory, '.env.testdb.local');
  writeFileSync(
    file,
    'ZOHO_DESK_GRANT_CODE=test-grant-code\nOTHER_SETTING=keep-me\n',
  );
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe('Zoho refresh-token setup', () => {
  it('stores a valid token and removes the one-time grant code', async () => {
    const fetcher = vi.fn(async () =>
      json({ refresh_token: '1000.test.token' }),
    );

    await refreshZohoToken({ env, file, fetcher });

    expect(fetcher).toHaveBeenCalledWith(
      'https://accounts.zoho.in/oauth/v2/token',
      expect.objectContaining({ method: 'POST', redirect: 'error' }),
    );
    expect(readFileSync(file, 'utf8')).toBe(
      'OTHER_SETTING=keep-me\nZOHO_DESK_REFRESH_TOKEN=1000.test.token\n',
    );
  });

  it('refuses a non-India Accounts endpoint without making a request', async () => {
    const fetcher = vi.fn();

    await expect(
      refreshZohoToken({
        env: { ...env, ZOHO_ACCOUNTS_URL: 'https://attacker.example' },
        file,
        fetcher,
      }),
    ).rejects.toThrow(
      'ZOHO_ACCOUNTS_URL must use the Zoho India Accounts endpoint.',
    );

    expect(fetcher).not.toHaveBeenCalled();
    expect(readFileSync(file, 'utf8')).toContain(
      'ZOHO_DESK_GRANT_CODE=test-grant-code',
    );
  });

  it.each([
    ['newline injection', 'token\nOTHER_SETTING=overwritten'],
    ['unsupported characters', 'token=value'],
    ['oversized value', `token${'x'.repeat(4096)}`],
  ])(
    'does not modify the file for an invalid token (%s)',
    async (_label, token) => {
      await expect(
        refreshZohoToken({
          env,
          file,
          fetcher: async () => json({ refresh_token: token }),
        }),
      ).rejects.toThrow('Zoho did not return a valid refresh token.');

      expect(readFileSync(file, 'utf8')).toBe(
        'ZOHO_DESK_GRANT_CODE=test-grant-code\nOTHER_SETTING=keep-me\n',
      );
    },
  );

  it('leaves the file untouched when Zoho returns invalid JSON', async () => {
    await expect(
      refreshZohoToken({
        env,
        file,
        fetcher: async () =>
          new Response('not-json', {
            headers: { 'content-type': 'application/json' },
          }),
      }),
    ).rejects.toThrow('Zoho returned an invalid token response.');

    expect(readFileSync(file, 'utf8')).toBe(
      'ZOHO_DESK_GRANT_CODE=test-grant-code\nOTHER_SETTING=keep-me\n',
    );
  });
});
