// Validate result envelopes returned by meeting write operations.
import { z } from 'zod';
import { MEETING_ADMIN_MODES } from './validation';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const version = z.number().int().min(1).max(2_147_483_647);
const attendanceModeSchema = z.enum([...MEETING_ADMIN_MODES, 'self']);
const actionStatusSchema = z.enum(['open', 'done']);
const minutesStatusSchema = z.enum(['draft', 'published']);
const noticeSchema = z.object({
  requiredDays: z.number().int().min(0),
  givenDays: z.number().int(),
  short: z.boolean(),
});
export const meetingWriteResultSchema = z.object({
  meetingId: uuid,
  version,
});

export const meetingUpdateResultSchema = meetingWriteResultSchema.extend({
  rescheduled: z.boolean(),
  notice: noticeSchema.nullable(),
});

export const meetingScheduleResultSchema = meetingWriteResultSchema.extend({
  notice: noticeSchema,
});

export const meetingDeletedResultSchema = z.object({
  deleted: z.literal(true),
});

export const meetingCheckinResultSchema = z.object({
  meetingId: uuid,
  checkinOpen: z.boolean(),
});

export const meetingAttendanceResultSchema = z.object({
  meetingId: uuid,
  attendeeId: uuid,
  mode: attendanceModeSchema,
});

export const meetingAttendanceRemoveResultSchema = z.object({
  removed: z.boolean(),
});

export const meetingSelfCheckinResultSchema = z.object({
  meetingId: uuid,
  unitId: uuid,
  present: z.literal(true),
  alreadyPresent: z.boolean(),
});

export const meetingResolutionResultSchema = z.object({
  resolutionId: uuid,
  version,
});

export const meetingPollLinkResultSchema = meetingResolutionResultSchema.extend(
  { pollVoteId: uuid.nullable() },
);

export const meetingMinutesSaveResultSchema = z.object({
  meetingId: uuid,
  version,
  status: minutesStatusSchema,
});

export const meetingMinutesPublishResultSchema = z.object({
  meetingId: uuid,
  version,
  publishedAt: timestamp,
});

export const meetingDocumentLinkResultSchema = z.object({
  meetingId: uuid,
  documentId: uuid,
});

export const meetingActionResultSchema = z.object({
  actionId: uuid,
  version,
});

export const meetingActionStatusResultSchema = meetingActionResultSchema.extend(
  { status: actionStatusSchema },
);
