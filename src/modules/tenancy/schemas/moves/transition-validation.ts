// Validate household transition reviews, follow-ups and same-occupancy renewals.
import { z } from 'zod';
import { tenancyAgreementTypeSchema } from './validation';

const timestamp = z.iso.datetime({ offset: true });
const id = z.uuid();
const version = z.number().int().min(1).max(2_147_483_647);
const nullableId = id.nullable();

export const transitionSourceTypeSchema = z.enum([
  'future_invitations',
  'parcels',
  'helper_links',
  'vehicles',
  'parking',
  'bookings',
  'requests',
  'unit_handover_item',
]);
export const transitionTargetInputSchema = z
  .object({ moveId: nullableId, caseId: nullableId })
  .strict()
  .refine((value) => (value.moveId === null) !== (value.caseId === null), {
    message: 'Choose one move or transfer case.',
  });

export const transitionReviewSchema = z
  .object({
    review_id: id.nullable(),
    review_version: z.number().int().nonnegative(),
    can_manage: z.boolean(),
    party_projection: z.boolean(),
    admins: z.array(
      z.object({ id, name: z.string().min(1).max(200) }).strict(),
    ),
    unit_id: id,
    move_id: id.nullable(),
    case_id: id.nullable(),
    kind: z.enum(['move_in', 'move_out', 'owner_transfer']),
    state: z.string().min(1),
    parties: z.array(
      z
        .object({
          membership_id: id.nullable(),
          role: z.string().min(1),
          name: z.string().min(1),
        })
        .strict(),
    ),
    checks: z.array(
      z
        .object({
          key: z.string().min(1),
          state: z.enum([
            'cleared',
            'pending',
            'failed',
            'not_required',
            'not_checked',
            'open',
            'closed',
            'owed',
          ]),
        })
        .strict(),
    ),
    dues: z
      .union([
        z
          .object({
            status: z.enum(['cleared', 'owed', 'not_checked']),
            checked_at: timestamp.nullable(),
          })
          .strip(),
        z
          .object({
            status: z.enum(['cleared', 'owed', 'not_checked']),
            bills: z.array(z.unknown()).default([]),
            total_paise: z.string().nullable(),
            checked_at: timestamp.nullable(),
          })
          .strict(),
      ])
      .nullable(),
    sources: z.array(
      z
        .object({
          key: transitionSourceTypeSchema,
          state: z.enum(['action_needed', 'cleared', 'not_checked']),
          count: z.number().int().nonnegative(),
          items: z
            .array(
              z
                .object({
                  id,
                  label: z.string().min(1).max(160),
                })
                .strict(),
            )
            .optional(),
        })
        .strict(),
    ),
  })
  .strict();

export const transitionFollowupAssignInputSchema = transitionTargetInputSchema
  .extend({
    sourceType: transitionSourceTypeSchema,
    sourceId: nullableId,
    assignedMembershipId: id,
    reason: z.string().trim().min(1).max(500),
    dueOn: z.iso.date(),
    actionId: nullableId.default(null),
    expectedVersion: version.nullable().default(null),
    clientRequestId: id,
  })
  .strict()
  .refine(
    (value) => (value.actionId === null) === (value.expectedVersion === null),
    {
      path: ['expectedVersion'],
      message: 'Enter the current follow-up version.',
    },
  );

export const transitionFollowupResolveInputSchema = z
  .object({
    actionId: id,
    expectedVersion: version,
    outcome: z.string().trim().min(1).max(500),
  })
  .strict();

export const transitionAcknowledgeInputSchema = z
  .object({
    actionId: id,
    expectedVersion: version,
    membershipId: nullableId,
    outsideReference: z.string().trim().min(1).max(160).nullable(),
  })
  .strict()
  .refine(
    (value) => value.membershipId === null || value.outsideReference === null,
    { message: 'Choose either the signed-in party or an outside reference.' },
  );

export const transitionFollowupSchema = z
  .object({
    id,
    source_type: transitionSourceTypeSchema,
    source_id: id.nullable(),
    safe_label: z.string().min(1).max(160),
    assigned_membership_id: id.nullable(),
    assigned_name: z.string().nullable(),
    reason: z.string().min(1).max(500),
    due_on: z.iso.date(),
    status: z.enum(['open', 'done', 'needs_reassignment']),
    outcome: z.string().max(500).nullable(),
    version,
    created_at: timestamp,
    resolved_at: timestamp.nullable(),
    acknowledgements: z.array(
      z
        .object({
          membership_id: id.nullable(),
          outside_reference: z.string().max(160).nullable(),
          created_at: timestamp,
        })
        .strict(),
    ),
  })
  .strict();

export const transitionRenewalInputSchema = z
  .object({
    renewalId: nullableId.default(null),
    occupancyId: id,
    startsOn: z.iso.date(),
    expiresOn: z.iso.date(),
    agreementType: tenancyAgreementTypeSchema,
    agreementPath: z.string().min(1).max(500),
    contentType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .max(5 * 1024 * 1024),
    expectedVersion: version.nullable().default(null),
    clientRequestId: id,
  })
  .strict()
  .refine((value) => value.expiresOn >= value.startsOn, {
    path: ['expiresOn'],
    message: 'Agreement expiry must be on or after its start date.',
  })
  .refine(
    (value) => (value.renewalId === null) === (value.expectedVersion === null),
    {
      path: ['expectedVersion'],
      message: 'Enter the current renewal version.',
    },
  );

export const transitionRenewalConfirmInputSchema = z
  .object({ renewalId: id, expectedVersion: version })
  .strict();

export const transitionRenewalDecisionInputSchema = z
  .object({
    renewalId: id,
    expectedVersion: version,
    decision: z.enum(['approved', 'rejected']),
    reason: z.string().trim().min(1).max(500).nullable(),
  })
  .strict()
  .refine(
    (value) => value.decision === 'approved' || (value.reason?.length ?? 0) > 0,
    { path: ['reason'], message: 'Enter a rejection reason.' },
  );

export const transitionRenewalSchema = z
  .object({
    id,
    unit_id: id,
    occupancy_id: id,
    source_move_id: id,
    tenant_membership_id: id,
    proposed_starts_on: z.iso.date(),
    proposed_expires_on: z.iso.date(),
    agreement_type: tenancyAgreementTypeSchema,
    agreement_path: z.string().min(1).max(500),
    status: z.enum(['pending', 'approved', 'rejected', 'cancelled']),
    reason: z.string().max(500).nullable(),
    version,
    created_at: timestamp,
    approved_at: timestamp.nullable(),
    tenant_confirmed: z.boolean(),
    owner_confirmed: z.boolean(),
  })
  .strict();

export const transitionMoveRenewalsSchema = z
  .object({
    occupancy_id: id,
    renewals: z.array(transitionRenewalSchema),
  })
  .strict();

export const tenancyRenewalPathSchema = z
  .string()
  .max(500)
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/renewals\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f-]+\.(pdf|jpg|png)$/,
  );

export type TransitionReview = z.infer<typeof transitionReviewSchema>;
export type TransitionFollowup = z.infer<typeof transitionFollowupSchema>;
export type TransitionRenewal = z.infer<typeof transitionRenewalSchema>;
