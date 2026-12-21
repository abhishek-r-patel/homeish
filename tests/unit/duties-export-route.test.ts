// Verify P69 CSV exports contain only aggregate outcomes, never Duty details.
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getDutyExport: vi.fn(),
  runDownloadRoute: vi.fn(),
}));

vi.mock('@/core/duties/operations', () => ({
  getDutyExport: mocks.getDutyExport,
}));
vi.mock('@/core/files/download', () => ({
  runDownloadRoute: mocks.runDownloadRoute,
}));

import { GET } from '@/app/api/duties/export/route';

describe('Duties CSV export', () => {
  afterEach(() => vi.resetAllMocks());

  it('exports aggregate outcomes with formula-safe cells and no private fields', async () => {
    mocks.getDutyExport.mockResolvedValue([
      {
        due_date_ist: '2026-12-18',
        outcome: '=OVERDUE',
        count: 2,
        note: 'Motor is on.',
        worker_name: 'Ravi',
        proof_id: 'private-proof-id',
        source_id: 'private-source-id',
      },
    ]);
    mocks.runDownloadRoute.mockImplementation(
      async (
        _request: Request,
        _path: string,
        build: () => Promise<{
          body: string;
          contentType: string;
          fileName: string;
        }>,
      ) => {
        const result = await build();
        return new Response(result.body, {
          headers: {
            'content-type': result.contentType,
            'content-disposition': `attachment; filename="${result.fileName}"`,
          },
        });
      },
    );

    const response = await GET(
      new Request(
        'http://localhost/api/duties/export?from=2026-12-01&through=2026-12-18',
      ),
    );

    expect(mocks.getDutyExport).toHaveBeenCalledWith(
      '2026-12-01',
      '2026-12-18',
    );
    expect(response.headers.get('content-type')).toBe(
      'text/csv; charset=utf-8',
    );
    expect(response.headers.get('content-disposition')).toContain(
      'homeish-duties-2026-12-01-to-2026-12-18.csv',
    );
    const csv = await response.text();
    expect(csv).toBe(
      "due_date_ist,outcome,count\r\n2026-12-18,'=OVERDUE,2\r\n",
    );
    expect(csv).not.toContain('Ravi');
    expect(csv).not.toContain('Motor is on.');
    expect(csv).not.toContain('private-proof-id');
    expect(csv).not.toContain('private-source-id');
  });
});
