// Export one admin-only signed P71A monthly staff statement.
import { z } from 'zod';
import { toCsv } from '@/core/csv/serialize';
import { runDownloadRoute } from '@/core/files/download';
import { exportStaffStatement } from '@/modules/staff/server/statements';

export async function GET(request: Request) {
  return runDownloadRoute(
    request,
    '/api/staff/statement',
    async (requestId) => {
      const version = z
        .uuid()
        .parse(new URL(request.url).searchParams.get('version'));
      const rows = await exportStaffStatement(version, requestId);
      return {
        body: toCsv(
          [
            'version',
            'start_date',
            'staff_code',
            'staff_name',
            'team',
            'area',
            'planned_start',
            'planned_end',
            'status',
            'actual_start',
            'actual_end',
            'actual_minutes',
            'cover_for_shift',
            'corrected',
          ],
          rows.map((row) => [
            row.version,
            row.start_date,
            row.staff_code,
            row.staff_name,
            row.team,
            row.area,
            row.planned_start,
            row.planned_end,
            row.status,
            row.actual_start,
            row.actual_end,
            row.actual_minutes,
            row.cover_for_shift,
            row.corrected ? 'yes' : 'no',
          ]),
        ),
        contentType: 'text/csv; charset=utf-8',
        fileName: `homeish-staff-statement-${version}.csv`,
      };
    },
  );
}
