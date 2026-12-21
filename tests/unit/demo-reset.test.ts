// Verify P61 reset command planning keeps the same target boundary as seeding.
import { PDFDocument } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildResetPlan } from '../../scripts/demo-reset.mjs';
import { describeSeedTarget } from '../../scripts/demo-seed.mjs';
import {
  applyDemoWithDocument,
  createDemoDocumentClient,
} from '../../src/core/privileged/demo-document.mjs';
import { demoSettingsSchema } from '../../src/core/demo/reset';

vi.mock('server-only', () => ({}));
vi.mock('../../src/core/config/server-env', () => ({
  serverEnvironment: { routing: {}, server: {} },
}));
vi.mock('../../src/core/privileged/demo', () => ({}));
vi.mock('../../src/core/privileged/transactional-email', () => ({}));

describe('P61 demo settings', () => {
  it('accepts the last reset time with the database UTC offset', () => {
    const settings = demoSettingsSchema.parse({
      scheduleEnabled: true,
      scheduleWeekdays: [1],
      lastRunAt: '2026-12-08T15:30:12.345678+00:00',
      lastRunResult: 'succeeded',
      lastRunMessage: 'Demo records, sessions and files were reset.',
    });
    expect(settings.lastRunAt).toBe('2026-12-08T15:30:12.345678+00:00');
  });
});

describe('P61 demo reset command', () => {
  it('states the demo-only scope without exposing a project URL', () => {
    const plan = buildResetPlan(
      describeSeedTarget('https://oqyagsabodaueghtrocv.supabase.co'),
      {
        apply: false,
        confirmDemo: false,
        requestTrace: 'demo-reset-test',
        resetDay: '2026-12-03',
      },
    );
    expect(plan).toContain('dry run, nothing is written');
    expect(plan).toContain('homeish-testdb');
    expect(plan).toContain('reserved demo accounts only');
    expect(plan).not.toContain('supabase.co');
  });

  describe('P61 demo Storage preparation', () => {
    const path =
      'ca98b806-4e25-47f2-a2d3-1489321588bb/documents/47d8ceaf-d776-4a56-ae16-e65a251628ba.pdf';
    const input = {
      resetDay: '2026-12-03',
      requestTrace: 'prepared-brief-test',
    };

    function runWithStorageStatus(
      status: number,
      appliedResponse = Response.json({ result: 'pending_file_cleanup' }),
    ) {
      const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const endpoint = new URL(String(input)).pathname;
        if (endpoint === '/rest/v1/rpc/demo_document_prepare') {
          return Response.json({ batchId: 'demo-document-test', path });
        }
        if (endpoint === `/storage/v1/object/document-files/${path}`) {
          if (status !== 200) {
            return Response.json(
              { message: 'Storage unavailable' },
              { status },
            );
          }
          const body = init?.body;
          if (!Buffer.isBuffer(body)) throw new Error('Expected PDF bytes');
          const document = await PDFDocument.load(body);
          expect(document.getPageCount()).toBe(1);
          expect(new Headers(init?.headers).get('content-type')).toBe(
            'application/pdf',
          );
          expect(new Headers(init?.headers).get('x-upsert')).toBe('false');
          return Response.json({ Id: 'synthetic-object', Key: path });
        }
        if (endpoint === '/rest/v1/rpc/demo_apply_prepared') {
          return appliedResponse;
        }
        throw new Error(`Unexpected request: ${endpoint}`);
      });
      vi.stubGlobal('fetch', fetch);
      return {
        client: createDemoDocumentClient('http://127.0.0.1:54321', 'synthetic'),
        fetch,
      };
    }

    afterEach(() => vi.unstubAllGlobals());

    it('sends a readable private PDF before the apply call', async () => {
      const { client, fetch } = runWithStorageStatus(200);
      await expect(applyDemoWithDocument(client, input, true)).resolves.toEqual(
        {
          result: 'pending_file_cleanup',
        },
      );
      expect(
        fetch.mock.calls.map(([url]) => new URL(String(url)).pathname),
      ).toEqual([
        '/rest/v1/rpc/demo_document_prepare',
        `/storage/v1/object/document-files/${path}`,
        '/rest/v1/rpc/demo_apply_prepared',
      ]);
      expect(fetch.mock.calls[2]?.[1]?.body).toEqual(
        expect.stringContaining('"p_document_batch_id":"demo-document-test"'),
      );
    });

    it('allows a hosted reset to apply through its direct transaction after upload', async () => {
      const { client, fetch } = runWithStorageStatus(200);
      const applyPrepared = vi.fn(async () => ({
        result: 'pending_file_cleanup',
      }));
      await expect(
        applyDemoWithDocument(client, input, true, applyPrepared),
      ).resolves.toEqual({ result: 'pending_file_cleanup' });
      expect(
        fetch.mock.calls.map(([url]) => new URL(String(url)).pathname),
      ).toEqual([
        '/rest/v1/rpc/demo_document_prepare',
        `/storage/v1/object/document-files/${path}`,
      ]);
      expect(applyPrepared).toHaveBeenCalledWith({
        requestTrace: input.requestTrace,
        resetDay: input.resetDay,
        documentBatchId: 'demo-document-test',
        reset: true,
      });
    });

    it('never calls the database apply when Storage rejects the upload', async () => {
      const { client, fetch } = runWithStorageStatus(503);
      await expect(applyDemoWithDocument(client, input, true)).rejects.toThrow(
        'Existing demo data was not reset',
      );
      expect(
        fetch.mock.calls.map(([url]) => new URL(String(url)).pathname),
      ).toEqual([
        '/rest/v1/rpc/demo_document_prepare',
        `/storage/v1/object/document-files/${path}`,
      ]);
    });

    it('reports a canceled database apply reason without logging row details', async () => {
      const { client } = runWithStorageStatus(
        200,
        Response.json(
          {
            code: '57014',
            message: 'canceling statement due to statement timeout',
          },
          { status: 400 },
        ),
      );
      await expect(applyDemoWithDocument(client, input, true)).rejects.toThrow(
        'Could not finish the demo seed or reset (database error 57014): canceling statement due to statement timeout.',
      );
    });
  });

  it('still refuses live through the shared target guard', () => {
    expect(() =>
      describeSeedTarget('https://yhwadldjeyirkgbmoctb.supabase.co'),
    ).toThrow('Live is never');
  });
});
