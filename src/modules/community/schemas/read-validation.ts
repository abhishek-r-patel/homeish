// Validate Community & Marketplace resident, admin and read-model results.
import { z } from 'zod';
import {
  COMMUNITY_REPORT_STATUSES,
  communityGroupStatusSchema,
  communityItemStatusSchema,
  communityListingTypeSchema,
  communityReplyStatusSchema,
  communityReportReasonSchema,
  count,
  timestamp,
  uuid,
  version,
  COMMUNITY_MAX_PHOTOS,
  communityMuteDurationSchema,
  communityTargetTypeSchema,
  maybe,
} from './validation-common';
import { communityPhotoPathSchema } from './input-validation';

const authorFields = {
  authorName: z.string(),
  authorUnitLabel: maybe(z.string()),
};

export const communityMuteSchema = z.object({
  mutedUntil: maybe(timestamp),
  untilLifted: z.boolean().optional(),
  reason: maybe(z.string()),
});

// The caller's own mute on a detail read, with what the society's settings still allow.
export const communityMyMuteSchema = communityMuteSchema.extend({
  canEditPending: z.boolean(),
  canReport: z.boolean(),
  canRenew: z.boolean(),
});

export const communityHomeSchema = z.object({
  groups: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      description: maybe(z.string()),
      memberCount: count,
      joined: z.boolean(),
      latestPostAt: maybe(timestamp),
    }),
  ),
  myMute: communityMuteSchema.nullable(),
  preferences: z.object({ newListingAlerts: z.boolean() }),
});

export const communityPhotoSchema = z.object({
  id: uuid,
  path: communityPhotoPathSchema,
  position: z.number().int().min(1).max(COMMUNITY_MAX_PHOTOS),
});

export const communityReplySchema = z.object({
  id: uuid,
  body: z.string(),
  ...authorFields,
  createdAt: timestamp,
  mine: z.boolean(),
  status: communityReplyStatusSchema,
  reportedByMe: z.boolean().optional().default(false),
});

export const communityGroupFeedSchema = z.object({
  group: z.object({
    id: uuid,
    name: z.string(),
    description: maybe(z.string()),
    memberCount: count.optional(),
  }),
  items: z.array(
    z.object({
      id: uuid,
      body: z.string(),
      ...authorFields,
      createdAt: timestamp,
      photoPaths: z.array(communityPhotoPathSchema).default([]),
      replyCount: count,
      mine: z.boolean(),
      status: communityItemStatusSchema.optional().default('approved'),
    }),
  ),
  total: count,
});

export const communityPostDetailSchema = z.object({
  post: z.object({
    id: uuid,
    groupId: maybe(uuid),
    groupName: maybe(z.string()),
    body: z.string(),
    ...authorFields,
    createdAt: timestamp,
    status: communityItemStatusSchema,
    mine: z.boolean(),
    moderationReason: maybe(z.string()),
    version: maybe(version),
  }),
  photos: z.array(communityPhotoSchema),
  replies: z.array(communityReplySchema),
  canReply: z.boolean(),
  reportedByMe: z.boolean(),
  myMute: maybe(communityMyMuteSchema),
});

export const communityMarketplaceSchema = z.object({
  items: z.array(
    z.object({
      id: uuid,
      listingType: communityListingTypeSchema,
      title: z.string(),
      pricePaise: maybe(z.number().int().min(0)),
      ...authorFields,
      approvedAt: maybe(timestamp),
      expiresAt: maybe(timestamp),
      firstPhotoPath: maybe(communityPhotoPathSchema),
      replyCount: count,
    }),
  ),
  total: count,
});

export const communityListingDetailSchema = z.object({
  listing: z.object({
    id: uuid,
    listingType: communityListingTypeSchema,
    title: z.string(),
    description: maybe(z.string()),
    pricePaise: maybe(z.number().int().min(0)),
    contactPhone: maybe(z.string()),
    ...authorFields,
    createdAt: timestamp,
    approvedAt: maybe(timestamp),
    expiresAt: maybe(timestamp),
    closedAt: maybe(timestamp),
    status: communityItemStatusSchema,
    expired: z.boolean(),
    closed: z.boolean(),
    mine: z.boolean(),
    moderationReason: maybe(z.string()),
    version: maybe(version),
  }),
  photos: z.array(communityPhotoSchema),
  replies: z.array(communityReplySchema),
  canReply: z.boolean(),
  reportedByMe: z.boolean(),
  myMute: maybe(communityMyMuteSchema),
});

export const communityMyItemsSchema = z.object({
  posts: z.array(
    z.object({
      id: uuid,
      body: z.string(),
      groupName: maybe(z.string()),
      status: communityItemStatusSchema,
      createdAt: timestamp,
      moderationReason: maybe(z.string()),
    }),
  ),
  listings: z.array(
    z.object({
      id: uuid,
      title: z.string(),
      listingType: communityListingTypeSchema,
      status: communityItemStatusSchema,
      createdAt: timestamp,
      expiresAt: maybe(timestamp),
      expired: z.boolean(),
      closed: z.boolean(),
      moderationReason: maybe(z.string()),
    }),
  ),
});

export const communityAdminQueueResultSchema = z.object({
  items: z.array(
    z.object({
      targetType: communityTargetTypeSchema,
      targetId: uuid,
      title: maybe(z.string()),
      excerpt: maybe(z.string()),
      ...authorFields,
      authorMembershipId: maybe(uuid),
      status: z.union([communityItemStatusSchema, communityReplyStatusSchema]),
      openReports: count,
      createdAt: timestamp,
    }),
  ),
  total: count,
});

export const communityAdminItemSchema = z.object({
  item: z.object({
    targetType: communityTargetTypeSchema.optional(),
    id: uuid,
    status: z.union([communityItemStatusSchema, communityReplyStatusSchema]),
    body: maybe(z.string()),
    title: maybe(z.string()),
    description: maybe(z.string()),
    listingType: maybe(communityListingTypeSchema),
    pricePaise: maybe(z.number().int().min(0)),
    contactPhone: maybe(z.string()),
    groupName: maybe(z.string()),
    ...authorFields,
    authorMembershipId: maybe(uuid),
    createdAt: timestamp,
    moderationReason: maybe(z.string()),
    expiresAt: maybe(timestamp),
    closedAt: maybe(timestamp),
    photos: z.array(communityPhotoSchema).optional().default([]),
  }),
  reports: z.array(
    z.object({
      reason: communityReportReasonSchema,
      note: maybe(z.string()),
      reporterUnitLabel: maybe(z.string()),
      createdAt: timestamp,
      status: z.enum(COMMUNITY_REPORT_STATUSES),
    }),
  ),
  authorMute: communityMuteSchema
    .extend({ duration: maybe(communityMuteDurationSchema) })
    .nullable(),
});

export const communityAdminGroupsSchema = z.object({
  items: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      description: maybe(z.string()),
      status: communityGroupStatusSchema,
      memberCount: count,
      postCount: count,
      version,
    }),
  ),
});

export const communityAdminMutesSchema = z.object({
  items: z.array(
    z.object({
      membershipId: uuid,
      name: z.string(),
      unitLabel: maybe(z.string()),
      duration: communityMuteDurationSchema,
      mutedUntil: maybe(timestamp),
      reason: z.string(),
      createdAt: timestamp,
    }),
  ),
});

export const communityMemberOptionsSchema = z.object({
  items: z.array(
    z.object({
      membershipId: uuid,
      name: z.string(),
      unitLabel: maybe(z.string()),
    }),
  ),
});

export type CommunityHome = z.infer<typeof communityHomeSchema>;
export type CommunityHomeGroup = CommunityHome['groups'][number];
export type CommunityMute = z.infer<typeof communityMuteSchema>;
export type CommunityMyMute = z.infer<typeof communityMyMuteSchema>;
export type CommunityPhoto = z.infer<typeof communityPhotoSchema>;
export type CommunityReply = z.infer<typeof communityReplySchema>;
export type CommunityGroupFeed = z.infer<typeof communityGroupFeedSchema>;
export type CommunityFeedItem = CommunityGroupFeed['items'][number];
export type CommunityPostDetail = z.infer<typeof communityPostDetailSchema>;
export type CommunityMarketplace = z.infer<typeof communityMarketplaceSchema>;
export type CommunityMarketplaceItem = CommunityMarketplace['items'][number];
export type CommunityListingDetail = z.infer<
  typeof communityListingDetailSchema
>;
export type CommunityMyItems = z.infer<typeof communityMyItemsSchema>;
export type CommunityAdminQueueResult = z.infer<
  typeof communityAdminQueueResultSchema
>;
export type CommunityAdminQueueItem =
  CommunityAdminQueueResult['items'][number];
export type CommunityAdminItem = z.infer<typeof communityAdminItemSchema>;
export type CommunityAdminGroups = z.infer<typeof communityAdminGroupsSchema>;
export type CommunityAdminGroup = CommunityAdminGroups['items'][number];
export type CommunityAdminMutes = z.infer<typeof communityAdminMutesSchema>;
export type CommunityAdminMute = CommunityAdminMutes['items'][number];
export type CommunityMemberOption = z.infer<
  typeof communityMemberOptionsSchema
>['items'][number];
