// Validate P50 redevelopment proposals, stages and private files.
import { z } from 'zod';
import { nonnegativeRupeesSchema } from '@/modules/billing/schemas/validation';
import { timestamp, optionalText, money } from './validation-primitives';

const proposalAmount = z
  .string()
  .trim()
  .max(32)
  .transform((value) => value || null);
export const majorWorksProposalInputSchema = z
  .object({
    proposalId: z.uuid().nullable(),
    developerName: z.string().trim().min(1).max(120),
    receivedOn: z.iso.date(),
    decisionDueOn: z
      .string()
      .trim()
      .transform((value) => value || null)
      .pipe(z.iso.date().nullable()),
    extraAreaPercent: proposalAmount,
    monthlyRentRupees: proposalAmount,
    corpusRupees: proposalAmount,
    timelineMonths: z
      .string()
      .trim()
      .transform((value) => (value ? Number(value) : null)),
    bankGuaranteeRupees: proposalAmount,
    otherTerms: optionalText(1000),
    expectedUpdatedAt: timestamp.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.proposalId === null) !== (value.expectedUpdatedAt === null)) {
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the proposal before editing.',
      });
    }
    if (
      value.timelineMonths !== null &&
      (!Number.isInteger(value.timelineMonths) ||
        value.timelineMonths < 1 ||
        value.timelineMonths > 600)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['timelineMonths'],
        message: 'Enter a timeline from 1 to 600 months.',
      });
    }
  })
  .transform((value, context) => {
    function parseMoney(value: string | null, path: string) {
      if (value === null) return null;
      const result = nonnegativeRupeesSchema.safeParse(value);
      if (result.success) return result.data;
      context.addIssue({
        code: 'custom',
        path: [path],
        message: result.error.issues[0]?.message ?? 'Enter a valid amount.',
      });
      return z.NEVER;
    }
    let extraAreaBp: number | null = null;
    if (value.extraAreaPercent !== null) {
      if (!/^(?:0|[1-9]\d?)(?:\.\d{1,2})?$/.test(value.extraAreaPercent)) {
        context.addIssue({
          code: 'custom',
          path: ['extraAreaPercent'],
          message: 'Enter extra area from 0 to 100 with up to two decimals.',
        });
        return z.NEVER;
      }
      const percent = Number(value.extraAreaPercent);
      if (percent > 100) {
        context.addIssue({
          code: 'custom',
          path: ['extraAreaPercent'],
          message: 'Extra area cannot exceed 100%.',
        });
        return z.NEVER;
      }
      extraAreaBp = Math.round(percent * 100);
    }
    return {
      ...value,
      extraAreaBp,
      monthlyRentPaise: parseMoney(
        value.monthlyRentRupees,
        'monthlyRentRupees',
      ),
      corpusPaise: parseMoney(value.corpusRupees, 'corpusRupees'),
      bankGuaranteePaise: parseMoney(
        value.bankGuaranteeRupees,
        'bankGuaranteeRupees',
      ),
    };
  });
export const majorWorksProposalStageInputSchema = z
  .object({
    proposalId: z.uuid(),
    stage: z.enum([
      'under_review',
      'shortlisted',
      'selected',
      'rejected',
      'withdrawn',
    ]),
    reason: optionalText(500),
    expectedUpdatedAt: timestamp,
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      ['rejected', 'withdrawn'].includes(value.stage) &&
      (!value.reason || value.reason.length < 5)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Give a reason for rejecting or withdrawing the proposal.',
      });
    }
  });
export const majorWorksProposalFileInputSchema = z
  .object({
    proposalId: z.uuid(),
    path: z.string().trim().min(1).max(500),
    clientRequestId: z.uuid(),
  })
  .strict();
export const majorWorksProposalsSchema = z
  .object({
    can_manage: z.boolean(),
    proposals: z.array(
      z
        .object({
          id: z.uuid(),
          developer_name: z.string(),
          received_on: z.iso.date(),
          stage: z.enum([
            'received',
            'under_review',
            'shortlisted',
            'selected',
            'rejected',
            'withdrawn',
          ]),
          stage_reason: z.string().nullable(),
          decision_due_on: z.iso.date().nullable(),
          extra_area_bp: z.number().int().nullable(),
          monthly_rent_paise: money.nullable(),
          corpus_paise: money.nullable(),
          timeline_months: z.number().int().nullable(),
          bank_guarantee_paise: money.nullable(),
          other_terms: z.string().nullable(),
          archived_at: timestamp.nullable(),
          updated_at: timestamp,
          files: z.array(
            z
              .object({
                id: z.uuid(),
                path: z.string(),
                url: z.url().optional(),
                content_type: z.enum([
                  'application/pdf',
                  'image/jpeg',
                  'image/png',
                ]),
                size_bytes: z.number().int().positive(),
                created_at: timestamp,
              })
              .strict(),
          ),
        })
        .strict(),
    ),
  })
  .strict();

export type MajorWorksProposals = z.infer<typeof majorWorksProposalsSchema>;
