// Share Community settings, enums, limits and schema primitives.
import { z } from 'zod';

export const DEFAULT_COMMUNITY_SETTINGS = {
  muted_can_edit_pending: false,
  muted_can_report: false,
  muted_can_renew: false,
} as const;

export const communitySettingsSchema = z
  .object({
    muted_can_edit_pending: z.boolean().optional(),
    muted_can_report: z.boolean().optional(),
    muted_can_renew: z.boolean().optional(),
  })
  .strict();

const communitySettingsValuesSchema = z
  .object({
    muted_can_edit_pending: z.boolean(),
    muted_can_report: z.boolean(),
    muted_can_renew: z.boolean(),
  })
  .strict();

export const communitySettingsInputSchema = z
  .object({
    settings: communitySettingsValuesSchema,
    expectedUpdatedAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export const communitySettingsResultSchema = z.object({
  settings: communitySettingsValuesSchema,
  updatedAt: z.iso.datetime({ offset: true }),
});

export type CommunitySettings = z.infer<typeof communitySettingsValuesSchema>;
export type CommunitySettingsResult = z.infer<
  typeof communitySettingsResultSchema
>;

export const COMMUNITY_POST_BODY_MAX = 4000;
export const COMMUNITY_REPLY_BODY_MAX = 2000;
export const COMMUNITY_GROUP_NAME_MAX = 80;
export const COMMUNITY_GROUP_DESCRIPTION_MAX = 500;
export const COMMUNITY_LISTING_TITLE_MAX = 120;
export const COMMUNITY_LISTING_DESCRIPTION_MAX = 4000;
export const COMMUNITY_PRICE_MAX_PAISE = 1_000_000_000;
export const COMMUNITY_REASON_MAX = 500;
export const COMMUNITY_REPORT_NOTE_MAX = 500;
export const COMMUNITY_MAX_PHOTOS = 3;
export const COMMUNITY_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const COMMUNITY_PHOTO_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
] as const;
export const COMMUNITY_PAGE_SIZE = 20;
export const COMMUNITY_SEARCH_MAX = 100;
export const COMMUNITY_CONTACT_PHONE_PATTERN = /^[0-9+ ]{8,16}$/;

export const COMMUNITY_ITEM_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'hidden',
  'removed',
  'withdrawn',
] as const;
export const COMMUNITY_REPLY_STATUSES = [
  'visible',
  'hidden',
  'removed',
] as const;
export const COMMUNITY_GROUP_STATUSES = ['active', 'archived'] as const;
export const COMMUNITY_LISTING_TYPES = [
  'sale',
  'give_away',
  'wanted',
  'lost',
  'found',
] as const;
export const COMMUNITY_REPORT_REASONS = [
  'spam',
  'offensive',
  'scam',
  'other',
] as const;
export const COMMUNITY_REPORT_STATUSES = [
  'open',
  'dismissed',
  'actioned',
] as const;
export const COMMUNITY_MUTE_DURATIONS = ['7d', '30d', 'until_lifted'] as const;
export const COMMUNITY_TARGET_TYPES = ['post', 'listing', 'reply'] as const;
export const COMMUNITY_REPLY_TARGET_TYPES = ['post', 'listing'] as const;
export const COMMUNITY_MODERATION_ACTIONS = [
  'approve',
  'reject',
  'remove',
  'restore',
] as const;
export const COMMUNITY_ADMIN_QUEUES = [
  'pending',
  'hidden',
  'reported',
  'removed',
] as const;

export const communityItemStatusSchema = z.enum(COMMUNITY_ITEM_STATUSES);
export const communityReplyStatusSchema = z.enum(COMMUNITY_REPLY_STATUSES);
export const communityGroupStatusSchema = z.enum(COMMUNITY_GROUP_STATUSES);
export const communityListingTypeSchema = z.enum(COMMUNITY_LISTING_TYPES);
export const communityReportReasonSchema = z.enum(COMMUNITY_REPORT_REASONS);
export const communityMuteDurationSchema = z.enum(COMMUNITY_MUTE_DURATIONS);
export const communityTargetTypeSchema = z.enum(COMMUNITY_TARGET_TYPES);
export const communityReplyTargetTypeSchema = z.enum(
  COMMUNITY_REPLY_TARGET_TYPES,
);
export const communityModerationActionSchema = z.enum(
  COMMUNITY_MODERATION_ACTIONS,
);
export const communityAdminQueueSchema = z
  .enum(COMMUNITY_ADMIN_QUEUES)
  .catch('pending');
export const communityListingTypeFilterSchema = communityListingTypeSchema
  .nullable()
  .catch(null);

export type CommunityItemStatus = z.infer<typeof communityItemStatusSchema>;
export type CommunityReplyStatus = z.infer<typeof communityReplyStatusSchema>;
export type CommunityGroupStatus = z.infer<typeof communityGroupStatusSchema>;
export type CommunityListingType = z.infer<typeof communityListingTypeSchema>;
export type CommunityReportReason = z.infer<typeof communityReportReasonSchema>;
export type CommunityMuteDuration = z.infer<typeof communityMuteDurationSchema>;
export type CommunityTargetType = z.infer<typeof communityTargetTypeSchema>;
export type CommunityReplyTargetType = z.infer<
  typeof communityReplyTargetTypeSchema
>;
export type CommunityModerationAction = z.infer<
  typeof communityModerationActionSchema
>;
export type CommunityAdminQueue = (typeof COMMUNITY_ADMIN_QUEUES)[number];

export const uuid = z.uuid();
export const timestamp = z.iso.datetime({ offset: true });
export const version = z.number().int().min(1).max(2_147_483_647);
export const count = z.number().int().min(0);
export const requiredText = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max);
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => (value ? value : null));
// Read models tolerate a missing optional key so additive database changes do not break screens.
export const maybe = <T extends z.ZodType>(schema: T) =>
  schema.nullish().transform((value) => value ?? null);

export const UUID_TEXT =
  '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
