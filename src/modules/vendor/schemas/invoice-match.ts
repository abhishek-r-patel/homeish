// Validate complete, version-bound invoice allocations across one vendor's orders.
import { z } from 'zod';
import { paise, requiredText, version } from './common';

const thousandths = z.number().int().positive().max(2_147_483_647);

export const vendorInvoiceLineAllocationInputSchema = z
  .object({
    kind: z.literal('order_line'),
    lineId: z.uuid(),
    quantityThousandths: thousandths,
    amountPaise: paise,
    expectedOrderVersion: version,
    expectedLineRevision: version,
  })
  .strict();

export const vendorInvoiceNonOrderAllocationInputSchema = z
  .object({
    kind: z.literal('non_order'),
    description: requiredText(500, 'Describe the non-order invoice amount.'),
    amountPaise: paise,
  })
  .strict();

export const vendorInvoiceAllocationInputSchema = z.discriminatedUnion('kind', [
  vendorInvoiceLineAllocationInputSchema,
  vendorInvoiceNonOrderAllocationInputSchema,
]);

const invoiceSplitBase = z.object({
  billId: z.uuid(),
  expectedBillVersion: version,
  allocations: z.array(vendorInvoiceAllocationInputSchema).min(1).max(100),
});

function checkUniqueLines(
  value: z.infer<typeof invoiceSplitBase>,
  context: z.RefinementCtx,
) {
  const lineIds = value.allocations.flatMap((allocation) =>
    allocation.kind === 'order_line' ? [allocation.lineId] : [],
  );
  if (new Set(lineIds).size !== lineIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['allocations'],
      message: 'Allocate each order line once in one invoice split.',
    });
  }
}

export const vendorInvoiceSplitPreviewInputSchema = invoiceSplitBase
  .strict()
  .superRefine(checkUniqueLines);

export const vendorInvoiceSplitSaveInputSchema = invoiceSplitBase
  .extend({
    replacesSetId: z.uuid().nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine(checkUniqueLines);

export const vendorInvoiceSplitResultSchema = z.object({
  split_set_id: z.uuid().nullable(),
  bill_id: z.uuid(),
  bill_version: version,
  bill_amount_paise: paise,
  allocated_paise: paise,
  state: z.enum(['preview', 'confirmed']),
  revision: version,
  has_differences: z.boolean(),
  bill_flags: z.array(z.enum(['near_duplicate_invoice'])),
  allocations: z.array(
    z.object({
      line_id: z.uuid().nullable(),
      work_order_id: z.uuid().nullable(),
      order_line_version: version.nullable(),
      line_set_revision: version.nullable(),
      kind: z.enum(['order_line', 'non_order']),
      description: z.string(),
      quantity_thousandths: thousandths.nullable(),
      amount_paise: paise,
      ordered_thousandths: thousandths.nullable(),
      prior_billed_thousandths: z.number().int().nonnegative().nullable(),
      cumulative_billed_thousandths: z.number().int().nonnegative().nullable(),
      net_accepted_thousandths: z.number().int().nonnegative().nullable(),
      expected_amount_paise: z.number().int().nonnegative().nullable(),
      flags: z.array(
        z.enum([
          'cancelled_source',
          'quantity_over_ordered',
          'quantity_over_accepted',
          'price_difference',
        ]),
      ),
    }),
  ),
});

export const vendorInvoiceDifferenceResolveInputSchema = z
  .object({
    billId: z.uuid(),
    splitSetId: z.uuid(),
    reason: requiredText(1000, 'Explain the invoice difference.'),
    evidenceReference: requiredText(
      200,
      'Add a reference for the supporting evidence.',
    ),
    clientRequestId: z.uuid(),
  })
  .strict();

export const vendorInvoiceMatchReviewSchema = z.object({
  id: z.uuid(),
  society_id: z.uuid(),
  bill_id: z.uuid(),
  split_set_id: z.uuid(),
  basis: z.record(z.string(), z.unknown()),
  reason: z.string(),
  evidence_reference: z.string(),
  client_request_id: z.uuid(),
  created_at: z.iso.datetime({ offset: true }),
  created_by: z.uuid(),
  is_current: z.boolean(),
});

export const vendorInvoiceSplitsSchema = z.object({
  can_manage: z.boolean(),
  splits: z.array(
    z.object({
      id: z.uuid(),
      bill_id: z.uuid(),
      bill_version: version,
      revision: version,
      state: z.enum(['confirmed', 'replaced']),
      is_current: z.boolean(),
      total_paise: paise,
      has_differences: z.boolean(),
      comparison: vendorInvoiceSplitResultSchema.omit({
        split_set_id: true,
        state: true,
        revision: true,
      }),
      allocations: z.array(
        z.object({
          id: z.uuid(),
          ordinal: z.number().int().positive(),
          kind: z.enum(['order_line', 'non_order']),
          line_id: z.uuid().nullable(),
          work_order_id: z.uuid().nullable(),
          description: z.string(),
          quantity_thousandths: thousandths.nullable(),
          amount_paise: paise,
          expected_order_version: version.nullable(),
          expected_line_revision: version.nullable(),
        }),
      ),
      created_at: z.iso.datetime({ offset: true }),
      created_by_name: z.string().nullable(),
      replaced_at: z.iso.datetime({ offset: true }).nullable(),
      replaced_by_name: z.string().nullable(),
      replacement_id: z.uuid().nullable(),
    }),
  ),
});

export const vendorInvoiceMatchReviewsSchema = z.object({
  can_manage: z.boolean(),
  reviews: z.array(vendorInvoiceMatchReviewSchema),
});

export const vendorInvoiceReviewSchema = z.object({
  can_manage: z.boolean(),
  splits: vendorInvoiceSplitsSchema.shape.splits,
  reviews: vendorInvoiceMatchReviewsSchema.shape.reviews,
});
export type VendorInvoiceReview = z.infer<typeof vendorInvoiceReviewSchema>;
