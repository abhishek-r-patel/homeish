// Export one eligible household's P71A flat-service and gate-day rows.
import { z } from 'zod';
import { toCsv } from '@/core/csv/serialize';
import { runDownloadRoute } from '@/core/files/download';
import { exportStaffVisits } from '@/modules/staff/server/household';

const querySchema = z
  .object({ periodId: z.uuid(), month: z.iso.date() })
  .strict()
  .refine(({ month }) => month.endsWith('-01'), {
    path: ['month'],
    message: 'Choose the first day of a month.',
  });

export async function GET(request: Request) {
  return runDownloadRoute(request, '/api/staff/visits', async (requestId) => {
    const params = new URL(request.url).searchParams;
    const values = querySchema.parse({
      periodId: params.get('periodId'),
      month: params.get('month'),
    });
    const rows = await exportStaffVisits(
      values.periodId,
      values.month,
      requestId,
    );
    return {
      body: toCsv(
        [
          'date',
          'entry_count',
          'first_entry',
          'last_exit',
          'open_visit',
          'service_status',
        ],
        rows.map((row) => [
          row.date,
          row.entry_count,
          row.first_entry,
          row.last_exit,
          row.open_visit ? 'yes' : 'no',
          row.service_status,
        ]),
      ),
      contentType: 'text/csv; charset=utf-8',
      fileName: `homeish-helper-visits-${values.month}.csv`,
    };
  });
}
