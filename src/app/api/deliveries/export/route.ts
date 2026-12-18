// Export admin-only custody aggregates without private item or household fields.
import { toCsv } from '@/core/csv/serialize';
import { runDownloadRoute } from '@/core/files/download';
import { exportDeliveryCustodyRows } from '@/modules/delivery/server/reports';

export async function GET(request: Request) {
  return runDownloadRoute(request, '/api/deliveries/export', async () => {
    const query = new URL(request.url).searchParams;
    const from = query.get('from') ?? '';
    const through = query.get('through') ?? '';
    const rows = await exportDeliveryCustodyRows({ from, to: through });
    return {
      body: toCsv(['section', 'date_ist', 'desk', 'metric', 'value'], rows),
      contentType: 'text/csv; charset=utf-8',
      fileName: `homeish-delivery-custody-${from}-to-${through}.csv`,
    };
  });
}
