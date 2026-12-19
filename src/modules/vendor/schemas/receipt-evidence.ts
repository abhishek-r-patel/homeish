// Validate P74 goods receipt, return and reversal input.
import { z } from 'zod';

const quantity = z.number().int().nonnegative().max(9_999_999_999);

export const vendorReceiptInputSchema = z
  .object({
    lineId: z.uuid(),
    eventKind: z.enum(['goods_delivery', 'goods_return', 'reversal']),
    parentEventId: z.uuid().nullable().default(null),
    reversalOfEventId: z.uuid().nullable().default(null),
    deliveredThousandths: quantity.default(0),
    acceptedThousandths: quantity.default(0),
    rejectedThousandths: quantity.default(0),
    returnedThousandths: quantity.default(0),
    reason: z.string().trim().max(500).nullable().default(null),
    evidenceReference: z.string().trim().max(200).nullable().default(null),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.eventKind === 'goods_delivery') {
      if (
        value.deliveredThousandths <= 0 ||
        value.acceptedThousandths + value.rejectedThousandths !==
          value.deliveredThousandths ||
        value.parentEventId !== null ||
        value.reversalOfEventId !== null ||
        value.returnedThousandths !== 0
      ) {
        context.addIssue({
          code: 'custom',
          path: ['deliveredThousandths'],
          message: 'Received quantity must equal accepted plus rejected.',
        });
      }
    }
    if (value.eventKind === 'goods_return') {
      if (
        value.parentEventId === null ||
        value.returnedThousandths <= 0 ||
        value.reason === null ||
        value.reason.length < 5 ||
        value.evidenceReference === null ||
        value.deliveredThousandths !== 0 ||
        value.acceptedThousandths !== 0 ||
        value.rejectedThousandths !== 0
      ) {
        context.addIssue({
          code: 'custom',
          path: ['returnedThousandths'],
          message: 'A return needs a source, quantity, reason and evidence.',
        });
      }
    }
    if (
      value.eventKind === 'reversal' &&
      (value.reversalOfEventId === null ||
        value.reason === null ||
        value.reason.length < 5 ||
        value.deliveredThousandths !== 0 ||
        value.acceptedThousandths !== 0 ||
        value.rejectedThousandths !== 0 ||
        value.returnedThousandths !== 0)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['reversalOfEventId'],
        message: 'A reversal needs an existing receipt event and a reason.',
      });
    }
  });

export const vendorReceiptEventSchema = z.object({
  id: z.uuid(),
  society_id: z.uuid(),
  line_id: z.uuid(),
  event_kind: z.enum(['goods_delivery', 'goods_return', 'reversal']),
  parent_event_id: z.uuid().nullable(),
  reversal_of_event_id: z.uuid().nullable(),
  delivered_thousandths: quantity,
  accepted_thousandths: quantity,
  rejected_thousandths: quantity,
  returned_thousandths: quantity,
  reason: z.string().nullable(),
  evidence_reference: z.string().nullable(),
  recorded_at: z.iso.datetime({ offset: true }),
  recorded_by: z.uuid(),
});
