// Run a command with one named environment profile (.env.<profile>.local) loaded first.
import { spawn } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

const [profile, ...command] = process.argv.slice(2);

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!profile || !/^[a-z0-9-]+$/.test(profile) || command.length === 0) {
  fail(
    'Usage: node scripts/with-env.mjs <profile> <command...>\n' +
      'The profile name uses lowercase letters, digits and hyphens, e.g. testdb.',
  );
}

// Live holds real society data: it is only a source for host secrets, never run locally (AD-14).
if (profile === 'live') {
  fail(
    'The live profile cannot be used from a laptop. Live runs only from CI and the production host (AD-14).',
  );
}

const profileFile = `.env.${profile}.local`;
if (!existsSync(profileFile)) {
  fail(
    `${profileFile} was not found. Copy .env.example to ${profileFile} and fill it in.`,
  );
}

const profileValues = parseEnv(readFileSync(profileFile, 'utf8'));
const expectedNames = Object.keys(
  parseEnv(readFileSync('.env.example', 'utf8')),
);
// A complete profile prevents Next.js silently filling gaps from .env.local.
const missingNames = expectedNames.filter((name) => !(name in profileValues));
if (missingNames.length > 0) {
  fail(`${profileFile} is missing: ${missingNames.join(', ')}`);
}

const environment = { ...process.env, ...profileValues };
const databaseScripts = [
  'integrity-check.mjs',
  'developer-account.mjs',
  'fresh-install.mjs',
  'testdb-backup.mjs',
  'demo-reset.mjs',
];
const scriptIndex = command[1] === '--use-system-ca' ? 2 : 1;
const scriptPath = resolve(command[scriptIndex] ?? '');
const needsCertificate =
  command[0] === 'node' &&
  !(
    scriptPath === resolve('scripts', 'developer-account.mjs') &&
    command.includes('--ca-cert')
  ) &&
  (databaseScripts.some((name) => scriptPath === resolve('scripts', name)) ||
    (scriptPath === resolve('scripts', 'db.mjs') &&
      command[scriptIndex + 1] === 'fresh-install'));

// Each hosted profile has its own pinned project and CA file.
const certificateProjects = {
  testdb: { label: 'TestDB', projectRef: 'oqyagsabodaueghtrocv' },
  demo: { label: 'demo', projectRef: 'iauusmylbymplqtheinp' },
};
const certificateProject = certificateProjects[profile];

if (certificateProject && needsCertificate) {
  const { label, projectRef } = certificateProject;
  const certificateName = `supabase-homeish-${profile}.crt`;
  const certificateFile = resolve('certificates', certificateName);
  let certificate;
  try {
    certificate = readFileSync(certificateFile, 'utf8').trim();
  } catch (error) {
    if (error.code !== 'ENOENT') {
      fail(`Could not read certificates/${certificateName}.`);
    }
    certificate = environment.SUPABASE_DB_CA_CERT?.trim();
  }
  if (!certificate) {
    fail(
      `Missing ${label} CA certificate. Download it from Supabase Database Settings ` +
        `to certificates/${certificateName}.`,
    );
  }
  if (
    !/^-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----$/.test(
      certificate,
    )
  ) {
    fail(`The ${label} CA must contain one complete PEM certificate only.`);
  }
  let parsed;
  try {
    parsed = new X509Certificate(certificate);
  } catch {
    fail(`The ${label} CA certificate is invalid. Download a fresh copy.`);
  }
  if (
    !parsed.ca ||
    Date.parse(parsed.validFrom) > Date.now() ||
    Date.parse(parsed.validTo) <= Date.now()
  ) {
    fail(`The ${label} CA must be a currently valid certificate authority.`);
  }
  let target;
  try {
    target = new URL(environment.SUPABASE_DB_URL ?? '');
  } catch {
    fail(`The certificate requires a valid homeish-${profile} database URL.`);
  }
  const isProject =
    (target.hostname === `db.${projectRef}.supabase.co` &&
      target.username === 'postgres') ||
    (target.hostname.endsWith('.pooler.supabase.com') &&
      target.username === `postgres.${projectRef}`);
  if (!['postgres:', 'postgresql:'].includes(target.protocol) || !isProject) {
    fail(`Refusing to use the ${label} certificate for another database.`);
  }
  environment.SUPABASE_DB_CA_CERT = certificate;
  console.log(`Loaded the validated homeish-${profile} CA certificate.`);
}

// The command runs through a shell (cmd.exe on Windows, sh elsewhere), so quote shell syntax.
function quote(argument) {
  if (process.platform === 'win32') {
    return /[\s"&|<>^()]/.test(argument)
      ? `"${argument.replaceAll('"', '\\"')}"`
      : argument;
  }
  return /^[\w@%+=:,./-]+$/.test(argument)
    ? argument
    : `'${argument.replaceAll("'", "'\\''")}'`;
}

console.log(`Using environment profile: ${profileFile}`);
const child = spawn(command.map(quote).join(' '), {
  stdio: 'inherit',
  shell: true,
  env: environment,
});
child.on('exit', (code, signal) => {
  process.exit(signal ? 1 : (code ?? 1));
});
