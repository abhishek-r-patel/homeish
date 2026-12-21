// Export one purpose-bound, audited gate report through the existing CSV boundary.
import { getGateReport } from '@/core/gate-activity/reports';
import { toCsv } from '@/core/csv/serialize';
import { runDownloadRoute } from '@/core/files/download';
import { gateReportInputSchema } from '@/core/gate-activity/schemas';
import { parseModuleInput } from '@/core/db/validated-rpc';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  return runDownloadRoute(
    request,
    '/api/gate-activity/export',
    async (requestId) => {
      const url = new URL(request.url);
      const input = parseModuleInput(gateReportInputSchema, {
        purpose: url.searchParams.get('purpose'),
        from: url.searchParams.get('from'),
        to: url.searchParams.get('to'),
        sourceKind: url.searchParams.get('source') || null,
      });
      const report = await getGateReport(input, requestId);
      return {
        contentType: 'text/csv; charset=utf-8',
        fileName: `gate-activity-${input.from}-${input.to}.csv`,
        body: toCsv(
          [
            'Occurred at',
            'Unit',
            'Category',
            'Fact',
            'Outcome',
            'Decision maker',
            'Guard',
          ],
          report.rows.map((row) => [
            row.occurredAt,
            row.unitNumber,
            row.sourceKind,
            row.factKind,
            row.outcome,
            row.decisionMaker,
            row.guard,
          ]),
        ),
      };
    },
  );
}
