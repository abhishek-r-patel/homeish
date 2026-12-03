// Validate Community & Marketplace uploads and resident/admin mutations.
import { z } from 'zod';
import {
  COMMUNITY_CONTACT_PHONE_PATTERN,
  COMMUNITY_GROUP_DESCRIPTION_MAX,
  COMMUNITY_GROUP_NAME_MAX,
  COMMUNITY_LISTING_DESCRIPTION_MAX,
  COMMUNITY_LISTING_TITLE_MAX,
  COMMUNITY_MAX_PHOTOS,
  COMMUNITY_PHOTO_CONTENT_TYPES,
  COMMUNITY_PHOTO_MAX_BYTES,
  COMMUNITY_POST_BODY_MAX,
  COMMUNITY_PRICE_MAX_PAISE,
  COMMUNITY_REASON_MAX,
  COMMUNITY_REPLY_BODY_MAX,
  COMMUNITY_REPORT_NOTE_MAX,
  communityMuteDurationSchema,
  communityGroupStatusSchema,
  communityItemStatusSchema,
  communityListingTypeSchema,
  communityModerationActionSchema,
  communityReplyStatusSchema,
  communityReplyTargetTypeSchema,
  communityReportReasonSchema,
  communityTargetTypeSchema,
  optionalText,
  requiredText,
  timestamp,
  uuid,
  UUID_TEXT,
  version,
} from './validation-common';

export const communityPhotoPathSchema = z
  .string()
  .max(300)
  .regex(new RegExp(`^${UUID_TEXT}/${UUID_TEXT}/${UUID_TEXT}\\.(jpg|png)$`));

export const communityPhotoPathsSchema = z
  .array(communityPhotoPathSchema)
  .max(COMMUNITY_MAX_PHOTOS, 'Add up to 3 photos.')
  .refine((paths) => new Set(paths).size === paths.length, {
    message: 'Each photo can be added once.',
  });

export const communityPhotoUploadInputSchema = z
  .object({
    contentType: z.enum(COMMUNITY_PHOTO_CONTENT_TYPES, {
      message: 'Choose a JPG or PNG photo.',
    }),
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .max(COMMUNITY_PHOTO_MAX_BYTES, 'Choose a photo up to 5 MiB.'),
  })
  .strict();

export const communityPhotoUploadResultSchema = z.object({
  path: communityPhotoPathSchema,
  signedUrl: z.url(),
});

export type CommunityPhotoUploadResult = z.infer<
  typeof communityPhotoUploadResultSchema
>;

// Writes

export const communityGroupIdInputSchema = z.object({ groupId: uuid }).strict();

export const communityPostIdInputSchema = z.object({ postId: uuid }).strict();

export const communityListingIdInputSchema = z
  .object({ listingId: uuid })
  .strict();

export const communityReplyIdInputSchema = z.object({ replyId: uuid }).strict();

const postBodySchema = requiredText(
  COMMUNITY_POST_BODY_MAX,
  'Write something to share.',
);

export const communityPostCreateInputSchema = z
  .object({
    clientRequestId: uuid,
    groupId: uuid,
    body: postBodySchema,
    photoPaths: communityPhotoPathsSchema,
  })
  .strict();

export const communityPostUpdateInputSchema = z
  .object({
    postId: uuid,
    expectedVersion: version,
    body: postBodySchema,
    photoPaths: communityPhotoPathsSchema,
  })
  .strict();

export const communityListingInputSchema = z
  .object({
    listingType: communityListingTypeSchema,
    title: requiredText(
      COMMUNITY_LISTING_TITLE_MAX,
      'Give the listing a title.',
    ),
    description: optionalText(COMMUNITY_LISTING_DESCRIPTION_MAX),
    pricePaise: z
      .number()
      .int('Enter the price in rupees and paise.')
      .min(0, 'The price cannot be negative.')
      .max(COMMUNITY_PRICE_MAX_PAISE, 'Keep the price at ₹1,00,00,000 or less.')
      .nullable(),
    contactPhone: z
      .string()
      .trim()
      .nullable()
      .transform((value) => (value ? value : null))
      .refine(
        (value) =>
          value === null || COMMUNITY_CONTACT_PHONE_PATTERN.test(value),
        'Enter 8 to 16 digits; spaces and + are allowed.',
      ),
  })
  .strict()
  .superRefine((listing, context) => {
    if (listing.listingType !== 'sale' && listing.pricePaise !== null) {
      context.addIssue({
        code: 'custom',
        path: ['pricePaise'],
        message: 'Only items for sale can have a price.',
      });
    }
  });

export type CommunityListingInput = z.infer<typeof communityListingInputSchema>;

export const communityListingCreateInputSchema = z
  .object({
    clientRequestId: uuid,
    listing: communityListingInputSchema,
    photoPaths: communityPhotoPathsSchema,
  })
  .strict();

export const communityListingUpdateInputSchema = z
  .object({
    listingId: uuid,
    expectedVersion: version,
    listing: communityListingInputSchema,
    photoPaths: communityPhotoPathsSchema,
  })
  .strict();

export const communityReplyCreateInputSchema = z
  .object({
    clientRequestId: uuid,
    targetType: communityReplyTargetTypeSchema,
    targetId: uuid,
    body: requiredText(COMMUNITY_REPLY_BODY_MAX, 'Write a reply.'),
  })
  .strict();

export const communityReportInputSchema = z
  .object({
    targetType: communityTargetTypeSchema,
    targetId: uuid,
    reason: communityReportReasonSchema,
    note: optionalText(COMMUNITY_REPORT_NOTE_MAX),
  })
  .strict();

export const communityPreferencesInputSchema = z
  .object({ newListingAlerts: z.boolean() })
  .strict();

export const communityGroupSaveInputSchema = z
  .object({
    groupId: uuid.nullable(),
    expectedVersion: version.nullable(),
    name: requiredText(COMMUNITY_GROUP_NAME_MAX, 'Give the group a name.'),
    description: optionalText(COMMUNITY_GROUP_DESCRIPTION_MAX),
  })
  .strict()
  .refine(
    (input) => (input.groupId === null) === (input.expectedVersion === null),
    {
      path: ['expectedVersion'],
      message: 'Refresh the group before saving it.',
    },
  );

export const communityGroupArchiveInputSchema = z
  .object({ groupId: uuid, expectedVersion: version, archived: z.boolean() })
  .strict();

export const communityModerateInputSchema = z
  .object({
    targetType: communityTargetTypeSchema,
    targetId: uuid,
    action: communityModerationActionSchema,
    reason: optionalText(COMMUNITY_REASON_MAX),
  })
  .strict()
  .superRefine((input, context) => {
    if (
      (input.action === 'reject' || input.action === 'remove') &&
      input.reason === null
    ) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Give a reason. The author sees it.',
      });
    }
  });

export const communityMuteInputSchema = z
  .object({
    membershipId: uuid,
    duration: communityMuteDurationSchema,
    reason: requiredText(
      COMMUNITY_REASON_MAX,
      'Give a reason. The resident sees it.',
    ),
  })
  .strict();

export const communityUnmuteInputSchema = z
  .object({ membershipId: uuid })
  .strict();

// Write results

export const communityGroupJoinResultSchema = z.object({
  groupId: uuid,
  joined: z.boolean(),
});

export const communityPostCreateResultSchema = z.object({
  postId: uuid,
  status: communityItemStatusSchema,
});

export const communityPostUpdateResultSchema = z.object({
  postId: uuid,
  version,
});

export const communityPostStatusResultSchema = z.object({
  postId: uuid,
  status: communityItemStatusSchema,
});

export const communityListingCreateResultSchema = z.object({
  listingId: uuid,
  status: communityItemStatusSchema,
});

export const communityListingUpdateResultSchema = z.object({
  listingId: uuid,
  version,
});

export const communityListingStatusResultSchema = z
  .object({ listingId: uuid })
  .loose();

export const communityListingRenewResultSchema = z.object({
  listingId: uuid,
  expiresAt: timestamp,
});

export const communityReplyCreateResultSchema = z.object({ replyId: uuid });

export const communityDeletedResultSchema = z.object({
  deleted: z.literal(true),
});

export const communityReportResultSchema = z.object({
  reportId: uuid,
  hidden: z.boolean(),
});

export const communityPreferencesResultSchema = z.object({
  newListingAlerts: z.boolean(),
});

export const communityGroupSaveResultSchema = z.object({
  groupId: uuid,
  version,
});

export const communityGroupArchiveResultSchema = z.object({
  groupId: uuid,
  version,
  status: communityGroupStatusSchema,
});

export const communityModerateResultSchema = z.object({
  targetId: uuid,
  status: z.union([communityItemStatusSchema, communityReplyStatusSchema]),
});

export const communityMuteResultSchema = z.object({
  muteId: uuid,
  mutedUntil: timestamp.nullable(),
});

export const communityUnmuteResultSchema = z.object({ lifted: z.boolean() });

// Read models
