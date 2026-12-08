// Keep hosted database workflows pinned to their intended projects and branches.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('database integrity workflow', () => {
  it('runs monthly checks only against the verified homeish-testdb project', () => {
    const workflow = readFileSync(
      new URL('../../.github/workflows/integrity-check.yml', import.meta.url),
      'utf8',
    );
    const job = workflow.slice(workflow.indexOf('testdb-integrity:'));

    expect(workflow).toContain("cron: '15 3 1 * *'");
    expect(job).toContain("github.ref == 'refs/heads/main'");
    expect(job).toContain(
      "github.event_name == 'workflow_dispatch' &&\n      github.ref == 'refs/heads/feature-build-2'",
    );
    expect(job).toContain('secrets.SUPABASE_TESTDB_URL');
    expect(job).toContain('vars.SUPABASE_TESTDB_CA_CERT');
    expect(job).toContain('oqyagsabodaueghtrocv');
    expect(job).toContain('npm run integrity:check');
    expect(job).not.toContain('secrets.SUPABASE_DB_URL');
    expect(job).not.toContain('upload-artifact');
  });
});

describe('live fresh install workflow', () => {
  it('runs only manually from main with a typed confirmation against homeish-live', () => {
    const workflow = readFileSync(
      new URL('../../.github/workflows/live-install.yml', import.meta.url),
      'utf8',
    );

    expect(workflow).not.toMatch(/^\s+(push|pull_request|schedule):/m);
    expect(workflow).toContain(
      "github.ref == 'refs/heads/main' &&\n      inputs.confirm == 'install homeish-live'",
    );
    expect(workflow).toContain("expectedProjectRef = 'yhwadldjeyirkgbmoctb'");
    expect(workflow).toContain('node scripts/db.mjs fresh-install\n');
    expect(workflow).not.toContain('--wipe-testdb');
    expect(workflow).not.toContain('upload-artifact');
  });
});

describe('live migrate workflow', () => {
  it('applies pending migrations only manually from beta or main against homeish-live', () => {
    const workflow = readFileSync(
      new URL('../../.github/workflows/live-migrate.yml', import.meta.url),
      'utf8',
    );

    expect(workflow).not.toMatch(/^\s+(push|pull_request|schedule):/m);
    expect(workflow).toContain(
      "(github.ref == 'refs/heads/beta' || github.ref == 'refs/heads/main') &&\n      inputs.confirm == 'migrate homeish-live'",
    );
    expect(workflow).toContain("expectedProjectRef = 'yhwadldjeyirkgbmoctb'");
    expect(workflow).toContain('node scripts/db.mjs push --yes\n');
    expect(workflow).toContain('HOMEISH_LIVE_INSTALL: migrate');
    expect(workflow).not.toContain('fresh-install');
    expect(workflow).not.toContain('upload-artifact');
  });
});
