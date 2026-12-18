// Validate internal project commitments backed by accepted supplier evidence.
import { z } from 'zod';

const paise = z
  .number()
  .int()
  .min(-900_719_925_474_099)
  .max(900_719_925_474_099);
const amountOrZero = z.number().int().nonnegative();
const dateOnly = z.iso.date();
const requiredText = (maximum: number) => z.string().trim().min(1).max(maximum);

export const majorWorksOrderLinkInputSchema = z
  .object({
    projectId: z.uuid(),
    workOrderId: z.uuid(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const majorWorksVariationInputSchema = z
  .object({
    orderLinkId: z.uuid(),
    amountPaise: paise.refine((value) => value !== 0),
    eventOn: dateOnly,
    evidenceReference: requiredText(200),
    reason: requiredText(1000).refine((value) => value.length >= 5),
    clientRequestId: z.uuid(),
  })
  .strict();

export const majorWorksCommitmentEventInputSchema = z
  .object({
    orderLinkId: z.uuid(),
    eventKind: z.enum([
      'certificate',
      'certificate_correction',
      'hold',
      'hold_release',
      'warranty',
    ]),
    parentEventId: z.uuid().nullable(),
    amountPaise: paise.nullable(),
    eventOn: dateOnly.nullable(),
    evidenceReference: requiredText(200),
    reason: z.string().trim().max(1000).nullable(),
    warrantyEndOn: dateOnly.nullable(),
    obligation: z.string().trim().min(1).max(2000).nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    const moneyEvent = value.eventKind !== 'warranty';
    if (
      moneyEvent &&
      (value.amountPaise === null ||
        (value.eventKind !== 'certificate_correction' &&
          value.amountPaise <= 0) ||
        value.amountPaise === 0 ||
        value.eventOn === null ||
        value.reason === null ||
        value.reason.length < 5)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['amountPaise'],
        message: 'Add a dated amount, reason and evidence.',
      });
    }
    if (
      value.eventKind === 'certificate_correction' ||
      value.eventKind === 'hold_release'
    ) {
      if (value.parentEventId === null) {
        context.addIssue({
          code: 'custom',
          path: ['parentEventId'],
          message: 'Choose the source certificate or hold.',
        });
      }
    }
    if (
      value.eventKind === 'warranty' &&
      (value.warrantyEndOn === null || value.obligation === null)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['warrantyEndOn'],
        message: 'Add the warranty end date and obligation.',
      });
    }
  });

const eventSchema = z.object({
  id: z.uuid(),
  event_kind: z.string(),
  parent_event_id: z.uuid().nullable(),
  amount_paise: paise,
  event_on: z.iso.date().nullable(),
  evidence_reference: z.string(),
  reason: z.string().nullable(),
  warranty_end_on: z.iso.date().nullable(),
  obligation: z.string().nullable(),
  recorded_at: z.iso.datetime({ offset: true }),
});

export const majorWorksCommitmentsSchema = z.object({
  can_manage: z.boolean(),
  available_orders: z.array(
    z.object({
      id: z.uuid(),
      number: z.string(),
      description: z.string(),
      vendor_id: z.uuid(),
      vendor_name: z.string(),
      value_paise: amountOrZero,
      status: z.string(),
    }),
  ),
  projects: z.array(
    z.object({
      project_id: z.uuid(),
      project_title: z.string(),
      budget_source: z.enum(['typed', 'sanctioned_work']),
      ceiling_paise: amountOrZero,
      committed_paise: amountOrZero,
      available_paise: z.number().int().nullable(),
      gap_paise: amountOrZero.nullable(),
      needs_review: z.boolean(),
      posted_spend_paise: amountOrZero,
      orders: z.array(
        z.object({
          link_id: z.uuid(),
          work_order_id: z.uuid(),
          order_number: z.string(),
          order_status: z.string(),
          fixed_value_paise: z.number().int().positive(),
          variation_paise: z.number().int(),
          revised_commitment_paise: amountOrZero,
          accepted_value_paise: amountOrZero.nullable(),
          certified_paise: amountOrZero,
          uncertified_paise: amountOrZero,
          open_hold_paise: amountOrZero,
          released_hold_paise: amountOrZero,
          project_contribution_paise: amountOrZero,
          needs_review: z.boolean(),
          events: z.array(eventSchema),
        }),
      ),
    }),
  ),
});

export type MajorWorksCommitments = z.infer<typeof majorWorksCommitmentsSchema>;
