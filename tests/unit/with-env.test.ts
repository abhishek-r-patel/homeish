// Verify named environment profiles load completely and fail closed when incomplete.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';

const script = fileURLToPath(
  new URL('../../scripts/with-env.mjs', import.meta.url),
);
let directory = '';

const certificate = `-----BEGIN CERTIFICATE-----
MIIC4DCCAcigAwIBAgIJAOBedEWqAnb8MA0GCSqGSIb3DQEBCwUAMCQxIjAgBgNVBAMTGUhvbWVp
c2ggc3ludGhldGljIHRlc3QgQ0EwIBcNMTkxMjMxMTgzMDAwWhgPMjExOTEyMzExODMwMDBaMCQx
IjAgBgNVBAMTGUhvbWVpc2ggc3ludGhldGljIHRlc3QgQ0EwggEiMA0GCSqGSIb3DQEBAQUAA4IB
DwAwggEKAoIBAQDagctP2ibvVZISZkzuN976/xQgD5Y5P3o5HQ5XOvSncQiH6q76swKrtbReJrhq
ErR0RNLSX/iLY433EFFIu7tbWGxYRBz45spH/8vqhJx4ug7T/3m4FTqrQ27m0vH93m46jeyV3/Zg
TzMqNnpCVf9l46pSGhTDVG/8/2IfmzEacX+zOk0cEtXUDYHSrH6maaoh46BDuUKbBTV7L9iVVbL+
XpZbjP2dcPmn33KOSOYQ8gAkynctz9da6Cs8Pxay20uVZ5kDjrpKfKGhchiL2Me4SyJN8N7nz6tg
xzeo7TjgoJXhZX8NhW5hXs8+VQCVw7o+qQ1sbf5HWin0KHydZ4OBAgMBAAGjEzARMA8GA1UdEwEB
/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAM2ZDWxxSbi7jufI9ikJmVqixOgt8Nu8zzQXZ26a
VhQJONdxZGWDqTOcY3alnf0o0VuBzerdcfuNuUN3T/KmprQeCVqRPPtKJXr2pg66tZ/pNKrWtFl8
D0rDSpOZp72EyNWr3F9OYr57GwMeUVSSylWg/vz+l9h2Rso3bhysfsMNKtDzTMpjPF3zZXTEOhLF
DQO1Jx3DE/msM8V6TeCa5FBkRf/TFw0hWwEHVeyX2+1hqybxyvieoLfugpM2xH9qGKsTCZ7MIa0u
hEiQrKaYfx9gaMhh7bsgPQDQ4498NNVSFeKZj8rlBWG1OczWqQS438tcQL/Cz8ilDkbKMloQLmo=
-----END CERTIFICATE-----`;

const expiredCertificate = `-----BEGIN CERTIFICATE-----
MIIC3jCCAcagAwIBAgIJAK9WGcNo364VMA0GCSqGSIb3DQEBCwUAMCQxIjAgBgNVBAMTGUhvbWVp
c2ggc3ludGhldGljIHRlc3QgQ0EwHhcNMTkxMjMxMTgzMDAwWhcNMjAxMjMxMTgzMDAwWjAkMSIw
IAYDVQQDExlIb21laXNoIHN5bnRoZXRpYyB0ZXN0IENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A
MIIBCgKCAQEA2oHLT9om71WSEmZM7jfe+v8UIA+WOT96OR0OVzr0p3EIh+qu+rMCq7W0Xia4ahK0
dETS0l/4i2ON9xBRSLu7W1hsWEQc+ObKR//L6oSceLoO0/95uBU6q0Nu5tLx/d5uOo3sld/2YE8z
KjZ6QlX/ZeOqUhoUw1Rv/P9iH5sxGnF/szpNHBLV1A2B0qx+pmmqIeOgQ7lCmwU1ey/YlVWy/l6W
W4z9nXD5p99yjkjmEPIAJMp3Lc/XWugrPD8WsttLlWeZA466SnyhoXIYi9jHuEsiTfDe58+rYMc3
qO044KCV4WV/DYVuYV7PPlUAlcO6PqkNbG3+R1op9Ch8nWeDgQIDAQABoxMwETAPBgNVHRMBAf8E
BTADAQH/MA0GCSqGSIb3DQEBCwUAA4IBAQDJm8TjX3r+6um2bku/6QNpi4BPlU7bXi9LdKqlJjdp
bdyxhkQKkdxFiZJgc0WU2o8APf3jOhYfNjsilHRgIc5btgRhobKdMSa+mNv28oRuOxjbxfjm2v1L
gYMbvvWQrUH8LbUyx/BG4ItR9Nx19mjAANt4Ld5GMp8uF/x/xcT1DMQmXKoyYZ1ZtdedYOajDApu
FCMCXsii6waklu6ykH/uvu+7EGBOi2ZTYMdz/wmrwBAg5wFZrL5hDd6Sn0eE7AfQy80vL3oelj3z
y4Th5MmfuvtmjlU93ljgVUTbEOs5gyq+4SoOHPYuBolzudoN/3njyr1XrtfhLMzsVbUjlJjW
-----END CERTIFICATE-----`;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'homeish-env-'));
  writeFileSync(join(directory, '.env.example'), 'ALPHA=x\nBETA=\n');
  writeFileSync(
    join(directory, 'print.mjs'),
    'console.log(JSON.stringify({ alpha: process.env.ALPHA, beta: process.env.BETA }));',
  );
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function run(...args: string[]) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: directory,
    encoding: 'utf8',
    env: {
      ...process.env,
      ALPHA: 'from-parent',
      BETA: 'from-parent',
      SUPABASE_DB_CA_CERT: '',
    },
  });
}

it('loads the named profile over existing values and runs the command', () => {
  writeFileSync(
    join(directory, '.env.testdb.local'),
    'ALPHA=from-profile\nBETA=\n',
  );
  const result = run('testdb', 'node', 'print.mjs');
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(
    'Using environment profile: .env.testdb.local',
  );
  expect(result.stdout).toContain('{"alpha":"from-profile","beta":""}');
});

it('passes the command exit code through', () => {
  writeFileSync(join(directory, '.env.testdb.local'), 'ALPHA=a\nBETA=b\n');
  expect(run('testdb', 'node', '-e', 'process.exit(3)').status).toBe(3);
});

it('passes arguments with spaces and shell characters unchanged', () => {
  writeFileSync(join(directory, '.env.testdb.local'), 'ALPHA=a\nBETA=b\n');
  const argument = "it's (a) test & more";
  const result = run(
    'testdb',
    'node',
    '-e',
    'console.log(JSON.stringify(process.argv[1]))',
    argument,
  );
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(JSON.stringify(argument));
});

it('fails when the profile file is missing', () => {
  const result = run('demo', 'node', 'print.mjs');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('.env.demo.local was not found');
});

it('fails and names variables missing from the profile without printing values', () => {
  writeFileSync(join(directory, '.env.testdb.local'), 'ALPHA=secret-value\n');
  const result = run('testdb', 'node', 'print.mjs');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('missing: BETA');
  expect(result.stderr + result.stdout).not.toContain('secret-value');
});

it.each(['', '../outside', 'Test', 'a.b'])(
  'rejects unsafe or empty profile name %j',
  (name) => {
    expect(run(name, 'node', 'print.mjs').status).toBe(1);
  },
);

it('refuses the live profile even when its file exists', () => {
  writeFileSync(join(directory, '.env.live.local'), 'ALPHA=a\nBETA=b\n');
  const result = run('live', 'node', 'print.mjs');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('live profile cannot be used');
  expect(result.stdout).not.toContain('"alpha"');
});

it('rejects a missing command', () => {
  writeFileSync(join(directory, '.env.testdb.local'), 'ALPHA=a\nBETA=b\n');
  expect(run('testdb').status).toBe(1);
});

function prepareDatabaseTool(
  certificateText?: string,
  settings = '',
  databaseUrl = 'postgresql://postgres.oqyagsabodaueghtrocv@aws-0-ap-south-1.pooler.supabase.com/postgres',
  profile = 'testdb',
) {
  mkdirSync(join(directory, 'scripts'));
  writeFileSync(
    join(directory, 'scripts', 'integrity-check.mjs'),
    'console.log(JSON.stringify({ ca: process.env.SUPABASE_DB_CA_CERT }));',
  );
  writeFileSync(
    join(directory, `.env.${profile}.local`),
    `ALPHA=a\nBETA=b\nSUPABASE_DB_URL=${databaseUrl}\n${settings}`,
  );
  if (certificateText !== undefined) {
    mkdirSync(join(directory, 'certificates'));
    writeFileSync(
      join(directory, 'certificates', `supabase-homeish-${profile}.crt`),
      certificateText,
    );
  }
}

it('loads the named CA file over a stale profile value for TestDB tooling', () => {
  prepareDatabaseTool(certificate, 'SUPABASE_DB_CA_CERT=stale\n');
  const result = run('testdb', 'node', join('scripts', 'integrity-check.mjs'));
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(JSON.stringify({ ca: certificate }));
});

it.each([
  ['developer-account.mjs', ['--use-system-ca'], ['create']],
  ['fresh-install.mjs', [], []],
  ['testdb-backup.mjs', [], []],
  ['demo-reset.mjs', [], []],
  ['db.mjs', [], ['fresh-install']],
])('loads the CA for the supported %s command', (name, nodeOptions, args) => {
  prepareDatabaseTool(certificate);
  writeFileSync(
    join(directory, 'scripts', name),
    'console.log(JSON.stringify({ ca: process.env.SUPABASE_DB_CA_CERT }));',
  );
  const result = run(
    'testdb',
    'node',
    ...nodeOptions,
    join('scripts', name),
    ...args,
  );
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(JSON.stringify({ ca: certificate }));
});

it('preserves the explicit developer-account certificate file option', () => {
  prepareDatabaseTool('invalid');
  writeFileSync(
    join(directory, 'scripts', 'developer-account.mjs'),
    'console.log("explicit certificate option preserved");',
  );
  const result = run(
    'testdb',
    'node',
    '--use-system-ca',
    join('scripts', 'developer-account.mjs'),
    'create',
    '--ca-cert',
    'explicit.crt',
  );
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('explicit certificate option preserved');
});

it('supports an existing valid CA setting when no local file exists', () => {
  prepareDatabaseTool(undefined, `SUPABASE_DB_CA_CERT="${certificate}"\n`);
  const result = run('testdb', 'node', join('scripts', 'integrity-check.mjs'));
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(JSON.stringify({ ca: certificate }));
});

it.each([
  [undefined, 'Missing TestDB CA certificate'],
  ['not a certificate', 'one complete PEM certificate only'],
  [
    '-----BEGIN CERTIFICATE-----\nbm90LWEtY2VydA==\n-----END CERTIFICATE-----',
    'certificate is invalid',
  ],
  [expiredCertificate, 'currently valid certificate authority'],
  [`${certificate}\n${certificate}`, 'one complete PEM certificate only'],
])('stops the child for a missing or invalid CA (%s)', (value, error) => {
  prepareDatabaseTool(value);
  const result = run('testdb', 'node', join('scripts', 'integrity-check.mjs'));
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(error);
  expect(result.stdout).not.toContain('{"ca"');
});

it('does not read or trust the folder for unrelated commands or other profiles', () => {
  prepareDatabaseTool('invalid');
  writeFileSync(join(directory, '.env.local-pg.local'), 'ALPHA=a\nBETA=b\n');
  expect(run('testdb', 'node', 'print.mjs').status).toBe(0);
  const other = run('local-pg', 'node', join('scripts', 'integrity-check.mjs'));
  expect(other.status).toBe(0);
  expect(other.stdout).toContain('{"ca":""}');
});

it('refuses to load the TestDB CA for a different database target', () => {
  prepareDatabaseTool(certificate, '', 'postgresql://localhost/postgres');
  const result = run('testdb', 'node', join('scripts', 'integrity-check.mjs'));
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('another database');
  expect(result.stdout).not.toContain('{"ca"');
});

it('loads the demo CA only for the pinned homeish-demo database', () => {
  const demoUrl =
    'postgresql://postgres.iauusmylbymplqtheinp@aws-0-ap-south-1.pooler.supabase.com/postgres';
  prepareDatabaseTool(certificate, '', demoUrl, 'demo');
  const loaded = run('demo', 'node', join('scripts', 'integrity-check.mjs'));
  expect(loaded.status).toBe(0);
  expect(loaded.stdout).toContain(JSON.stringify({ ca: certificate }));
  writeFileSync(
    join(directory, '.env.demo.local'),
    'ALPHA=a\nBETA=b\nSUPABASE_DB_URL=postgresql://postgres.oqyagsabodaueghtrocv@aws-0-ap-south-1.pooler.supabase.com/postgres\n',
  );
  const refused = run('demo', 'node', join('scripts', 'integrity-check.mjs'));
  expect(refused.status).toBe(1);
  expect(refused.stderr).toContain('another database');
});
