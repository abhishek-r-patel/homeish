// Validate event campaigns, voluntary support, venue links, receipts and settlement.
import { z } from 'zod';
import { EVENT_REASON_MAX } from './validation';

const paise = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const positivePaise = paise.refine((value) => value > 0);
const version = z.number().int().min(1).max(2_147_483_647);
const timestamp = z.iso.datetime({ offset: true });
const isoDate = z.iso.date();
const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

export const EVENT_CAMPAIGN_STATUSES = [
  'draft',
  'published',
  'closed',
  'cancelled',
] as const;
export const EVENT_SUPPORT_KINDS = [
  'donation',
  'sponsorship',
  'payment_reference',
  'in_kind',
] as const;

export const campaignInputSchema = z
  .object({
    campaignId: z.uuid().nullable(),
    eventId: z.uuid().nullable(),
    title: z.string().trim().min(1).max(150),
    purpose: z.string().trim().min(3).max(2000),
    audienceScope: z.enum(['event', 'all', 'blocks']),
    blockIds: z.array(z.uuid()).max(500),
    targetPaise: positivePaise.nullable(),
    budgetPaise: paise,
    restrictedTerms: z.string().trim().min(3).max(2000),
    venueLabel: nullableText(200),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((input, context) => {
    if ((input.audienceScope === 'event') !== (input.eventId !== null)) {
      context.addIssue({
        code: 'custom',
        path: ['eventId'],
        message:
          'The event audience needs an event; other campaign audiences do not.',
      });
    }
    if ((input.audienceScope === 'blocks') !== input.blockIds.length > 0) {
      context.addIssue({
        code: 'custom',
        path: ['blockIds'],
        message: 'Choose blocks only for a block-scoped campaign.',
      });
    }
    if ((input.campaignId === null) !== (input.expectedVersion === null)) {
      context.addIssue({
        code: 'custom',
        path: ['expectedVersion'],
        message: 'Refresh the campaign before editing it.',
      });
    }
  });

export const campaignPublishInputSchema = z
  .object({ campaignId: z.uuid(), expectedVersion: version })
  .strict();

export const campaignCancelInputSchema = z
  .object({
    campaignId: z.uuid(),
    expectedVersion: version,
    reason: z.string().trim().min(3).max(EVENT_REASON_MAX),
  })
  .strict();

export const campaignVolunteerInputSchema = z
  .object({
    campaignId: z.uuid(),
    optIn: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const campaignVolunteerAssignInputSchema = z
  .object({
    volunteerId: z.uuid(),
    assignedWork: z.string().trim().min(3).max(500),
    expectedVersion: version,
  })
  .strict();

export const campaignPledgeInputSchema = z
  .object({
    campaignId: z.uuid(),
    amountPaise: positivePaise,
    recognitionEnabled: z.boolean(),
    active: z.boolean(),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const campaignContributionInputSchema = z
  .object({
    campaignId: z.uuid(),
    supportKind: z.enum(EVENT_SUPPORT_KINDS),
    counterparty: z.string().trim().min(1).max(120),
    amountPaise: paise,
    externalReference: nullableText(200),
    evidenceReference: nullableText(500),
    description: z.string().trim().min(3).max(1000),
    recognitionEnabled: z.boolean(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.supportKind === 'in_kind') {
      if (input.amountPaise !== 0 || input.externalReference !== null) {
        context.addIssue({
          code: 'custom',
          path: ['amountPaise'],
          message:
            'Describe in-kind support without a cash amount or payment reference.',
        });
      }
    } else if (input.amountPaise < 1 || input.externalReference === null) {
      context.addIssue({
        code: 'custom',
        path: ['externalReference'],
        message: 'Cash support needs a positive amount and external reference.',
      });
    }
  });

export const campaignContributionReviewInputSchema = z.discriminatedUnion(
  'decision',
  [
    z
      .object({
        contributionId: z.uuid(),
        decision: z.literal('return'),
        reason: z.string().trim().min(3).max(EVENT_REASON_MAX),
        allocationPaise: positivePaise.nullable(),
        expenseEntryId: z.uuid().nullable(),
        accountId: z.uuid().nullable(),
        receivedOn: isoDate.nullable(),
        expectedVersion: version,
        clientRequestId: z.uuid(),
      })
      .strict(),
    z
      .object({
        contributionId: z.uuid(),
        decision: z.literal('confirm'),
        reason: nullableText(EVENT_REASON_MAX),
        allocationPaise: positivePaise.nullable(),
        expenseEntryId: z.uuid().nullable(),
        accountId: z.uuid().nullable(),
        receivedOn: isoDate.nullable(),
        expectedVersion: version,
        clientRequestId: z.uuid(),
      })
      .strict(),
  ],
);

export const campaignRecognitionWithdrawInputSchema = z
  .object({
    contributionId: z.uuid(),
    expectedVersion: version,
  })
  .strict();

export const campaignSupplierInputSchema = z
  .object({
    campaignId: z.uuid(),
    supplierId: z.uuid().nullable(),
    supplierName: z.string().trim().min(1).max(120),
    description: z.string().trim().min(3).max(1000),
    amountPaise: positivePaise,
    dueDate: isoDate.nullable(),
    status: z.enum(['planned', 'committed', 'cancelled', 'spent']),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const campaignVenueInputSchema = z
  .object({
    campaignId: z.uuid(),
    amenityId: z.uuid(),
    startsAt: timestamp,
    endsAt: timestamp,
    attendance: z.number().int().min(1).max(100_000),
    clientRequestId: z.uuid(),
  })
  .strict();

export const campaignVenueReleaseInputSchema = z
  .object({
    campaignId: z.uuid(),
    expectedVersion: version,
  })
  .strict();

export const campaignSpendInputSchema = z
  .object({
    campaignId: z.uuid(),
    commitmentId: z.uuid().nullable(),
    expenseEntryId: z.uuid(),
    amountPaise: positivePaise,
    clientRequestId: z.uuid(),
  })
  .strict();

export const campaignRefundInputSchema = z
  .object({
    campaignId: z.uuid(),
    contributionId: z.uuid().nullable(),
    amountPaise: positivePaise,
    refundedOn: isoDate,
    externalReference: z.string().trim().min(1).max(200),
    evidenceReference: z.string().trim().min(1).max(500),
    reason: z.string().trim().min(3).max(500),
    clientRequestId: z.uuid(),
  })
  .strict();

export const campaignDispositionInputSchema = z
  .object({
    campaignId: z.uuid(),
    dispositionKind: z.enum(['carry_same_purpose', 'refund', 'reassign']),
    amountPaise: positivePaise,
    authorityReference: z.string().trim().min(3).max(500),
    consentReference: nullableText(500),
    reason: z.string().trim().min(3).max(1000),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (input) =>
      input.dispositionKind !== 'reassign' || input.consentReference !== null,
    {
      path: ['consentReference'],
      message: 'Reassignment needs a documented consent reference.',
    },
  );

export const campaignPublicationInputSchema = z
  .object({
    campaignId: z.uuid(),
    publicationKind: z.enum(['interim', 'final']),
  })
  .strict();

const campaignSchema = z
  .object({
    id: z.uuid(),
    event_id: z.uuid().nullable(),
    title: z.string(),
    purpose: z.string(),
    audience_scope: z.enum(['event', 'all', 'blocks']),
    target_paise: z.string().regex(/^\d+$/).nullable(),
    budget_paise: z.string().regex(/^\d+$/),
    restricted_terms: z.string(),
    venue_label: z.string().nullable(),
    status: z.enum(EVENT_CAMPAIGN_STATUSES),
    version: version,
    published_at: timestamp.nullable(),
  })
  .strict();

const volunteerSchema = z
  .object({
    id: z.uuid(),
    status: z.enum(['opted_in', 'assigned', 'withdrawn', 'completed']),
    assigned_work: z.string().nullable(),
    version,
    is_mine: z.boolean(),
  })
  .strict();

const pledgeSchema = z
  .object({
    id: z.uuid(),
    amount_paise: z.string().regex(/^\d+$/).nullable(),
    status: z.enum(['active', 'withdrawn', 'fulfilled']),
    recognition_enabled: z.boolean(),
    version,
    is_mine: z.boolean(),
  })
  .strict();

const contributionSchema = z
  .object({
    id: z.uuid(),
    support_kind: z.enum(EVENT_SUPPORT_KINDS),
    amount_paise: z.string().regex(/^\d+$/),
    status: z.enum([
      'submitted',
      'returned',
      'confirmed',
      'reversed',
      'cancelled',
    ]),
    version,
    reference: z.string().nullable(),
    counterparty: z.string().nullable(),
    is_mine: z.boolean(),
  })
  .strict();

const supplierSchema = z
  .object({
    id: z.uuid(),
    supplier_name: z.string(),
    description: z.string(),
    amount_paise: z.string().regex(/^\d+$/),
    due_date: isoDate.nullable(),
    status: z.enum(['planned', 'committed', 'cancelled', 'spent']),
    version,
  })
  .strict();

const snapshotSchema = z
  .object({
    campaign_id: z.uuid(),
    target_paise: z.number().int().nullable(),
    budget_paise: z.number().int(),
    collected_paise: z.number().int().nonnegative(),
    donation_paise: z.number().int().nonnegative(),
    sponsorship_paise: z.number().int().nonnegative(),
    ticket_paise: z.number().int().nonnegative(),
    pledged_paise: z.number().int().nonnegative(),
    in_kind_count: z.number().int().nonnegative(),
    committed_paise: z.number().int().nonnegative(),
    spent_paise: z.number().int().nonnegative(),
    refund_paise: z.number().int().nonnegative(),
    restricted_paise: z.number().int(),
    venue_reserved: z.boolean(),
    publication_kind: z.enum(['interim', 'final']).optional(),
  })
  .strict();

export const campaignListSchema = z
  .object({
    can_manage: z.boolean(),
    campaigns: z.array(campaignSchema),
    audienceBlocks: z.array(
      z.object({ campaign_id: z.uuid(), block_id: z.uuid() }).strict(),
    ),
  })
  .strict();

export const campaignSummarySchema = z
  .object({
    campaign: z
      .object({
        id: z.uuid(),
        event_id: z.uuid().nullable(),
        title: z.string(),
        purpose: z.string(),
        status: z.enum(EVENT_CAMPAIGN_STATUSES),
        restricted_terms: z.string(),
        venue_reserved: z.boolean(),
        version,
      })
      .strict(),
    snapshot: snapshotSchema,
    volunteers: z.array(volunteerSchema),
    pledges: z.array(pledgeSchema),
    contributions: z.array(contributionSchema),
    recognitions: z.array(z.string()),
    suppliers: z.array(supplierSchema),
    accounts: z.array(
      z
        .object({
          id: z.uuid(),
          name: z.string(),
          account_type: z.enum(['cash', 'bank']),
        })
        .strict(),
    ),
    receipts: z.array(
      z
        .object({
          id: z.uuid(),
          counterparty: z.string(),
          reference: z.string().nullable(),
          entry_date: isoDate,
          amount_paise: z.string().regex(/^\d+$/),
          available_paise: z.string().regex(/^\d+$/),
        })
        .strict(),
    ),
    versions: z.array(
      z
        .object({
          id: z.uuid(),
          version,
          publication_kind: z.enum(['interim', 'final']),
          snapshot: snapshotSchema.extend({
            publication_kind: z.enum(['interim', 'final']),
          }),
          published_at: timestamp,
          superseded_at: timestamp.nullable(),
        })
        .strict(),
    ),
  })
  .strict();

export type EventCampaignInput = z.infer<typeof campaignInputSchema>;
export type EventCampaign = z.infer<typeof campaignSchema>;
export type EventCampaignList = z.infer<typeof campaignListSchema>;
export type EventCampaignSummary = z.infer<typeof campaignSummarySchema>;
