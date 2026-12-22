// Supabase switch safety, confirmation and parallel ordering with a fake Management API.
import { describe, expect, it, vi } from 'vitest';
import {
  PROJECTS,
  createClient,
  parseSwitchArgs,
  planSwitch,
  promptApply,
  promptSelection,
  readAccessToken,
  runSwitch,
} from '../../scripts/supabase-switch.mjs';

const active = 'ACTIVE_HEALTHY';
const paused = 'INACTIVE';
const { live, testdb, demo } = PROJECTS;

describe('switch input', () => {
  it('uses the same selection for prompts and flags, with a dry run for flags', async () => {
    const question = vi
      .fn()
      .mockResolvedValueOnce('live, DEMO')
      .mockResolvedValueOnce('testdb');
    const selection = { pause: ['live', 'demo'], resume: ['testdb'] };
    expect(await promptSelection(question)).toEqual(selection);
    expect(
      parseSwitchArgs(['--pause', 'live,demo', '--resume', 'testdb']),
    ).toEqual({
      selection,
      apply: false,
      confirmLive: false,
    });
    expect(parseSwitchArgs(['--pause', 'all'])).toMatchObject({
      selection: { pause: ['live', 'testdb', 'demo'], resume: [] },
    });
  });

  it.each([
    ['live'],
    ['--apply'],
    ['--pause', 'live', '--resume', 'all'],
    ['--pause', 'demo,demo'],
    ['--pause', 'live', '--pause', 'demo'],
    ['--resume', 'unknown'],
    ['--resume', 'demo,'],
    ['--resume', ''],
    ['--force'],
  ])('rejects invalid input %s %s %s %s', (...args) => {
    expect(() => parseSwitchArgs(args)).toThrow();
  });

  it('defaults to cancel, and requires the project name to take live offline', async () => {
    const answer = (value: string) => async () => value;
    await expect(promptApply(answer(''), false)).resolves.toBe(false);
    await expect(promptApply(answer('y'), false)).resolves.toBe(true);
    await expect(promptApply(answer('y'), true)).resolves.toBe(false);
    await expect(promptApply(answer('homeish-live'), true)).resolves.toBe(true);
  });
});

describe('planSwitch', () => {
  it('counts unattended active projects, honours a higher cap, and allows pause-only', () => {
    const statuses = { live: active, testdb: paused, demo: active };
    expect(() =>
      planSwitch(statuses, { pause: [], resume: ['testdb'] }),
    ).toThrow(/3 Homeish projects active/);
    expect(
      planSwitch(statuses, { pause: [], resume: ['testdb'] }, 3).toResume,
    ).toEqual(['testdb']);
    expect(
      planSwitch(
        { ...statuses, testdb: active },
        { pause: ['testdb'], resume: [] },
        1,
      ),
    ).toMatchObject({
      toPause: ['testdb'],
      projectedActive: 2,
    });
  });

  it.each(['RESTORING', 'PAUSING', 'RESTORE_FAILED'])(
    'blocks when an unselected project is %s',
    (status) => {
      expect(() =>
        planSwitch(
          { live: active, testdb: paused, demo: status },
          {
            pause: ['live'],
            resume: ['testdb'],
          },
        ),
      ).toThrow(status);
    },
  );
});

describe('readAccessToken', () => {
  it('prefers the shell variable and returns empty when no file exists', () => {
    expect(
      readAccessToken(
        { SUPABASE_ACCESS_TOKEN: ' sbp_example ' },
        'Z:\\missing',
      ),
    ).toBe('sbp_example');
    expect(readAccessToken({}, 'Z:\\missing')).toBe('');
  });
});

describe('createClient', () => {
  it('allows demo and retries a transient GET, but never repeats a POST', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: paused })))
      .mockResolvedValueOnce(new Response('', { status: 502 }));
    const client = createClient({
      token: 'sbp_example',
      fetchImpl,
      sleep: vi.fn(),
    });
    await expect(client.status(demo.ref)).resolves.toBe(paused);
    await expect(client.restore(demo.ref)).rejects.toThrow('HTTP 502');
    expect(
      fetchImpl.mock.calls.map(([url, options]) => [
        String(url).split('/').at(-1),
        options.method,
      ]),
    ).toEqual([
      [demo.ref, 'GET'],
      [demo.ref, 'GET'],
      ['restore', 'POST'],
    ]);
  });

  it('does not send requests to other projects or retry a permission failure', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response('', { status: 403 }));
    const client = createClient({ token: 'sbp_example', fetchImpl });
    await expect(client.pause('unrelated-project')).rejects.toThrow(
      /only the three/i,
    );
    await expect(client.status(live.ref)).rejects.toThrow('HTTP 403');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

function fakeSwitch(initial: Record<string, string>) {
  const states = { ...initial };
  const log = vi.fn();
  const setStatus = (ref: string, value: string) => {
    states[ref] = value;
  };
  const client = {
    status: vi.fn(async (ref: string) => states[ref]),
    pause: vi.fn(async (ref: string) => setStatus(ref, paused)),
    restore: vi.fn(async (ref: string) => setStatus(ref, active)),
    servicesHealthy: vi.fn(async () => true),
  };
  const fetchImpl = vi.fn(async () => new Response('', { status: 200 }));
  return { client, log, setStatus, fetchImpl, sleep: async () => {} };
}

describe('runSwitch', () => {
  it('does not write on preview, cancellation, missing production confirmation, or an over-limit switch', async () => {
    const fake = fakeSwitch({
      [live.ref]: active,
      [testdb.ref]: paused,
      [demo.ref]: active,
    });
    const selection: Parameters<typeof runSwitch>[0]['selection'] = {
      pause: ['live'],
      resume: ['testdb'],
    };
    await expect(runSwitch({ ...fake, selection })).resolves.toEqual({
      applied: false,
    });
    await expect(
      runSwitch({ ...fake, selection, confirmPlan: async () => false }),
    ).resolves.toEqual({ applied: false });
    await expect(
      runSwitch({ ...fake, selection, apply: true }),
    ).rejects.toThrow('--confirm-live');
    fake.setStatus(testdb.ref, active);
    fake.setStatus(demo.ref, paused);
    await expect(
      runSwitch({
        ...fake,
        selection: { pause: ['testdb'], resume: ['demo'] },
        maxActive: 1,
        apply: true,
      }),
    ).rejects.toThrow(/limit: 1/);
    expect(fake.client.pause).not.toHaveBeenCalled();
    expect(fake.client.restore).not.toHaveBeenCalled();
  });

  it('can pause all three without issuing any resume requests', async () => {
    const fake = fakeSwitch({
      [live.ref]: active,
      [testdb.ref]: active,
      [demo.ref]: active,
    });
    await runSwitch({
      ...fake,
      selection: { pause: ['live', 'testdb', 'demo'], resume: [] },
      apply: true,
      confirmLive: true,
    });
    expect(fake.client.pause.mock.calls.flat()).toEqual([
      live.ref,
      testdb.ref,
      demo.ref,
    ]);
    expect(fake.client.restore).not.toHaveBeenCalled();
  });

  it('starts two pauses together and waits for both before resuming the selected project', async () => {
    const fake = fakeSwitch({
      [live.ref]: active,
      [testdb.ref]: paused,
      [demo.ref]: active,
    });
    const bothStarted = Promise.withResolvers<void>();
    const releaseLive = Promise.withResolvers<void>();
    const releaseDemo = Promise.withResolvers<void>();
    fake.client.pause.mockImplementation(async (ref) => {
      if (ref === demo.ref) {
        bothStarted.resolve();
        await releaseDemo.promise;
      } else {
        await releaseLive.promise;
      }
      fake.setStatus(ref, paused);
    });
    const done = runSwitch({
      ...fake,
      selection: { pause: ['live', 'demo'], resume: ['testdb'] },
      apply: true,
      confirmLive: true,
    });
    await bothStarted.promise;
    try {
      expect(fake.client.pause.mock.calls.flat()).toEqual([live.ref, demo.ref]);
      expect(fake.client.restore).not.toHaveBeenCalled();
    } finally {
      releaseLive.resolve();
      releaseDemo.resolve();
      await done;
    }
    expect(fake.client.restore.mock.calls.flat()).toEqual([testdb.ref]);
  });

  it('pauses one and starts two resumes together, checking both deployments', async () => {
    const fake = fakeSwitch({
      [live.ref]: paused,
      [testdb.ref]: active,
      [demo.ref]: paused,
    });
    const bothStarted = Promise.withResolvers<void>();
    const releaseResumes = Promise.withResolvers<void>();
    fake.client.restore.mockImplementation(async (ref) => {
      if (ref === demo.ref) bothStarted.resolve();
      await releaseResumes.promise;
      fake.setStatus(ref, active);
    });
    fake.fetchImpl.mockResolvedValueOnce(new Response('', { status: 503 }));
    const done = runSwitch({
      ...fake,
      selection: { pause: ['testdb'], resume: ['live', 'demo'] },
      apply: true,
    });
    await bothStarted.promise;
    try {
      expect(fake.client.pause.mock.calls.flat()).toEqual([testdb.ref]);
      expect(fake.client.restore.mock.calls.flat()).toEqual([
        live.ref,
        demo.ref,
      ]);
      expect(fake.fetchImpl).not.toHaveBeenCalled();
    } finally {
      releaseResumes.resolve();
      await done;
    }
    expect(fake.client.servicesHealthy.mock.calls.flat()).toEqual([
      live.ref,
      demo.ref,
    ]);
    expect(fake.fetchImpl).toHaveBeenCalledWith(
      live.healthUrl,
      expect.anything(),
    );
    expect(fake.fetchImpl).toHaveBeenCalledWith(
      demo.healthUrl,
      expect.anything(),
    );
    expect(fake.fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('blocks resumes on a partial pause failure and reports confirmed and unconfirmed projects', async () => {
    const fake = fakeSwitch({
      [live.ref]: active,
      [testdb.ref]: paused,
      [demo.ref]: active,
    });
    fake.client.pause.mockRejectedValueOnce(new Error('HTTP 502'));
    await expect(
      runSwitch({
        ...fake,
        selection: { pause: ['live', 'demo'], resume: ['testdb'] },
        apply: true,
        confirmLive: true,
      }),
    ).rejects.toThrow(/Pause not confirmed:\nhomeish-live: HTTP 502/);
    expect(fake.log).toHaveBeenCalledWith('homeish-demo is paused.');
    expect(fake.client.restore).not.toHaveBeenCalled();
  });

  it('reports a rejected resume without interrupting the other project health check', async () => {
    const fake = fakeSwitch({
      [live.ref]: paused,
      [testdb.ref]: paused,
      [demo.ref]: paused,
    });
    fake.client.restore.mockRejectedValueOnce(new Error('HTTP 409'));
    await expect(
      runSwitch({
        ...fake,
        selection: { pause: [], resume: ['live', 'demo'] },
        apply: true,
      }),
    ).rejects.toThrow(
      /Resume or health not confirmed:\nhomeish-live: HTTP 409/,
    );
    expect(fake.client.servicesHealthy.mock.calls.flat()).toEqual([demo.ref]);
  });

  it('rechecks capacity after pausing and fails before restoring if another project used a slot', async () => {
    const fake = fakeSwitch({
      [live.ref]: active,
      [testdb.ref]: paused,
      [demo.ref]: paused,
    });
    fake.client.pause.mockImplementationOnce(async (ref) => {
      fake.setStatus(ref, paused);
      fake.setStatus(demo.ref, active);
    });
    await expect(
      runSwitch({
        ...fake,
        selection: { pause: ['live'], resume: ['testdb'] },
        maxActive: 1,
        apply: true,
        confirmLive: true,
      }),
    ).rejects.toThrow(/limit: 1/);
    expect(fake.client.restore).not.toHaveBeenCalled();
  });

  it('resumes all with a raised limit and does not resend a resume for an already active project', async () => {
    const fake = fakeSwitch({
      [live.ref]: active,
      [testdb.ref]: paused,
      [demo.ref]: paused,
    });
    await runSwitch({
      ...fake,
      selection: { pause: [], resume: ['live', 'testdb', 'demo'] },
      maxActive: 3,
      apply: true,
    });
    expect(fake.client.restore.mock.calls.flat()).toEqual([
      testdb.ref,
      demo.ref,
    ]);
    expect(fake.client.servicesHealthy).toHaveBeenCalledWith(live.ref);
  });
});
