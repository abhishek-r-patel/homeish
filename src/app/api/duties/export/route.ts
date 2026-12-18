// Export P69 current outcomes without notes, proof, people or source identifiers.
import { getDutyExport } from '@/core/duties/operations';
import { runDownloadRoute } from '@/core/files/download';
import { toCsv } from '@/core/csv/serialize';

export async function GET(request: Request) {
  return runDownloadRoute(request, '/api/duties/export', async () => {
    const query = new URL(request.url).searchParams;
    const from = query.get('from') ?? '';
    const through = query.get('through') ?? '';
    const rows = await getDutyExport(from, through);
    return {
      body: toCsv(
        ['due_date_ist', 'outcome', 'count'],
        rows.map((row) => [row.due_date_ist, row.outcome, String(row.count)]),
      ),
      contentType: 'text/csv; charset=utf-8',
      fileName: `homeish-duties-${from}-to-${through}.csv`,
    };
  });
}
