// Read P70 aggregate custody reports and prepare admin-only CSV rows.
import 'server-only';
import { z } from 'zod';
import { custodySummarySchema } from '../schemas/custody';
import { getContext, rpc } from './service-helpers';

const reportRangeSchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
  })
  .strict()
  .refine(({ from, to }) => {
    const start = Date.parse(from);
    const end = Date.parse(to);
    return end >= start && end - start <= 366 * 24 * 60 * 60 * 1000;
  });

export const caseSummarySchema = z.array(
  z
    .object({
      id: z.uuid(),
      kind: z.string(),
      state: z.string(),
      desk: z.string().nullable(),
      ageBand: z.enum(['under24h', 'under72h', 'over72h']),
      openedAt: z.string(),
      closedAt: z.string().nullable(),
    })
    .strict(),
);

export async function getDeliveryCustodyReport(input: {
  from: string;
  to: string;
}) {
  const parsed = reportRangeSchema.parse(input);
  const { context, societyId } = await getContext('delivery:summary');
  return custodySummarySchema.parse(
    await rpc(
      context,
      'delivery_custody_summary',
      {
        p_society_id: societyId,
        p_from: parsed.from,
        p_to: parsed.to,
      },
      'Could not load the custody report.',
    ),
  );
}

export async function getDeliveryCaseSummaries() {
  const { context, societyId } = await getContext('delivery:summary');
  return caseSummarySchema.parse(
    await rpc<unknown>(
      context,
      'delivery_case_summaries',
      { p_society_id: societyId },
      'Could not load case summaries.',
    ),
  );
}

export async function exportDeliveryCustodyRows(input: {
  from: string;
  to: string;
}) {
  await getContext('delivery:export');
  const report = await getDeliveryCustodyReport(input);
  const stock = report.stock.flatMap((row) => [
    ['stock', '', row.desk, 'total', row.total],
    ['stock', '', row.desk, 'overdue', row.overdue],
    ['stock', '', row.desk, 'under_24h', row.under24h],
    ['stock', '', row.desk, 'under_72h', row.under72h],
    ['stock', '', row.desk, 'over_72h', row.over72h],
  ]);
  const flow = report.flow.map((row) => [
    'flow',
    row.date,
    row.desk,
    row.metric,
    row.value,
  ]);
  return [...stock, ...flow];
}
