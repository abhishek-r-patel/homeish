// Validate P35 toolkit input and read models, and derive the advisory checklist, adoption and action-plan summaries.
import { z } from 'zod';
import {
  optionalDate,
  optionalText,
  optionalUuid,
  version,
} from './validation-shared';

export const ADOPTION_STATUSES = [
  'not_started',
  'exploring',
  'in_use',
  'mastered',
] as const;
export type AdoptionStatus = (typeof ADOPTION_STATUSES)[number];
export const ADOPTION_STATUS_LABELS: Readonly<Record<AdoptionStatus, string>> =
  {
    not_started: 'Not started',
    exploring: 'Exploring',
    in_use: 'In use',
    mastered: 'Mastered',
  };

export const TOOLKIT_PRIORITIES = ['high', 'medium', 'low'] as const;
export type ToolkitPriority = (typeof TOOLKIT_PRIORITIES)[number];
export const PRIORITY_LABELS: Readonly<Record<ToolkitPriority, string>> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export const ADOPTION_NOTES_MAX = 1000;

export const capabilityAdoptionSaveInputSchema = z
  .object({
    moduleKey: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
    status: z.enum(ADOPTION_STATUSES, 'Choose an adoption status.'),
    priority: z.enum(TOOLKIT_PRIORITIES, 'Choose a priority.'),
    ownerMembershipId: optionalUuid,
    reviewOn: optionalDate,
    notes: optionalText(ADOPTION_NOTES_MAX),
    expectedVersion: version.nullable(),
  })
  .strict();
export type CapabilityAdoptionSaveInput = z.infer<
  typeof capabilityAdoptionSaveInputSchema
>;

const capabilitySchema = z.object({
  module_key: z.string(),
  module_name: z.string(),
  enabled: z.boolean(),
  status: z.enum(ADOPTION_STATUSES),
  priority: z.enum(TOOLKIT_PRIORITIES),
  owner_membership_id: z.uuid().nullable(),
  owner_name: z.string().nullable(),
  review_on: z.iso.date().nullable(),
  notes: z.string().nullable(),
  version: version.nullable(),
  updated_at: z.string().nullable(),
  updated_by_name: z.string().nullable(),
});
export type CapabilityAdoption = z.infer<typeof capabilitySchema>;
export const capabilityAdoptionsSchema = z.object({
  today: z.iso.date(),
  can_manage: z.boolean(),
  capabilities: z.array(capabilitySchema),
});
export type CapabilityAdoptionsView = z.infer<typeof capabilityAdoptionsSchema>;
export const capabilityAdoptionResultSchema = z.object({
  module_key: z.string(),
});

export function adoptionSummary(
  capabilities: readonly CapabilityAdoption[],
  today: string,
) {
  return {
    inUse: capabilities.filter(
      (item) => item.status === 'in_use' || item.status === 'mastered',
    ).length,
    exploring: capabilities.filter((item) => item.status === 'exploring')
      .length,
    reviewPending: capabilities.filter(
      (item) => item.review_on !== null && item.review_on <= today,
    ).length,
    highPriorityNotStarted: capabilities.filter(
      (item) => item.priority === 'high' && item.status === 'not_started',
    ).length,
  };
}

// Committee action plans -------------------------------------------------------
