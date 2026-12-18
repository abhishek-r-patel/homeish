// Validate fixed work-order line sets and exact itemisation totals.
import { z } from 'zod';

export const vendorOrderLineKindSchema = z.enum(['goods', 'service']);

const lineSchema = z
  .object({
    kind: vendorOrderLineKindSchema,
    description: z.string().trim().min(1).max(500),
    unit: z.string().trim().min(1).max(40),
    quantityThousandths: z.number().int().positive().max(9_999_999_999),
    amountPaise: z.number().int().positive().max(999_999_999_999_999),
  })
  .strict();

export const vendorOrderLinesSaveInputSchema = z
  .object({
    workOrderId: z.uuid(),
    lineSetId: z.uuid(),
    lines: z.array(lineSchema).min(1).max(200),
    expectedOrderVersion: z.number().int().positive(),
    expectedLineRevision: z.number().int().positive(),
    reason: z.string().trim().max(500).nullable().default(null),
    clientRequestId: z.uuid(),
    orderValuePaise: z.number().int().positive(),
  })
  .strict()
  .superRefine((value, context) => {
    const total = value.lines.reduce((sum, line) => sum + line.amountPaise, 0);
    if (total !== value.orderValuePaise) {
      context.addIssue({
        code: 'custom',
        path: ['lines'],
        message: 'The line total must equal the fixed order value.',
      });
    }
    if (value.expectedOrderVersion < 1 || value.expectedLineRevision < 1) {
      context.addIssue({
        code: 'custom',
        path: ['expectedOrderVersion'],
        message: 'Refresh the order before saving.',
      });
    }
  });

export const vendorOrderLinesConfirmInputSchema = z
  .object({
    lineSetId: z.uuid(),
    expectedOrderVersion: z.number().int().positive(),
    expectedLineRevision: z.number().int().positive(),
  })
  .strict();

export const vendorOrderLineSetResultSchema = z.object({
  line_set_id: z.uuid(),
  revision: z.number().int().positive(),
  state: z.enum(['legacy_unitemised', 'draft', 'confirmed']),
  line_count: z.number().int().nonnegative().optional(),
  total_paise: z.number().int().positive(),
});
