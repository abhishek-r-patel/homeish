// Validate meeting planning, participation, resolution, minutes and action input.
import { z } from 'zod';
import {
  MEETING_ACTION_NOTE_MAX,
  MEETING_ACTION_TITLE_MAX,
  MEETING_ADMIN_MODES,
  MEETING_AGENDA_DESCRIPTION_MAX,
  MEETING_AGENDA_DURATION_MAX,
  MEETING_AGENDA_DURATION_MIN,
  MEETING_AGENDA_LIMIT,
  MEETING_AGENDA_TITLE_MAX,
  MEETING_DESCRIPTION_MAX,
  MEETING_INVITEE_LIMIT,
  MEETING_MINUTES_MAX,
  MEETING_ONLINE_URL_MAX,
  MEETING_OUTCOMES,
  MEETING_PROXY_NAME_MAX,
  MEETING_REASON_MAX,
  MEETING_RESOLUTION_BODY_MAX,
  MEETING_RESOLUTION_TITLE_MAX,
  MEETING_TITLE_MAX,
  MEETING_VENUE_MAX,
  isUnitMeeting,
  meetingTypeSchema,
} from './validation';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const nullableTimestamp = timestamp.nullable();
const isoDate = z.iso.date();
const version = z.number().int().min(1).max(2_147_483_647);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => (value ? value : null));
const outcomeSchema = z.enum(MEETING_OUTCOMES);
const actionStatusSchema = z.enum(['open', 'done']);
const onlineUrlSchema = z
  .string()
  .trim()
  .max(MEETING_ONLINE_URL_MAX)
  .nullable()
  .transform((value) => (value ? value : null))
  .refine((value) => value === null || /^https:\/\/[^\s]+$/i.test(value), {
    message: 'Use a secure link that starts with https://.',
  });

const agendaInputSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Give every agenda item a title.')
      .max(MEETING_AGENDA_TITLE_MAX),
    description: optionalText(MEETING_AGENDA_DESCRIPTION_MAX),
    durationMinutes: z
      .number()
      .int()
      .min(MEETING_AGENDA_DURATION_MIN)
      .max(MEETING_AGENDA_DURATION_MAX)
      .nullable()
      .optional()
      .transform((value) => value ?? null),
  })
  .strict();

const inviteesInputSchema = z.union([
  z.object({ scope: z.literal('default') }).strict(),
  z
    .object({
      scope: z.literal('custom'),
      unitIds: z.array(uuid).max(MEETING_INVITEE_LIMIT),
    })
    .strict(),
  z
    .object({
      scope: z.literal('custom'),
      membershipIds: z.array(uuid).max(MEETING_INVITEE_LIMIT),
    })
    .strict(),
]);

export const meetingInputSchema = z
  .object({
    meetingType: meetingTypeSchema,
    title: z.string().trim().max(MEETING_TITLE_MAX),
    description: optionalText(MEETING_DESCRIPTION_MAX),
    startsAt: nullableTimestamp,
    endsAt: nullableTimestamp,
    venue: optionalText(MEETING_VENUE_MAX),
    onlineUrl: onlineUrlSchema,
    agenda: z
      .array(agendaInputSchema)
      .max(MEETING_AGENDA_LIMIT, 'Keep the agenda to 50 items or fewer.'),
    invitees: inviteesInputSchema,
  })
  .strict()
  .superRefine((meeting, context) => {
    if (
      meeting.invitees.scope === 'custom' &&
      'unitIds' in meeting.invitees !== isUnitMeeting(meeting.meetingType)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['invitees'],
        message:
          'Choose units for AGM and SGM meetings, or committee members for committee meetings.',
      });
    }
    if (meeting.startsAt && meeting.endsAt) {
      const span =
        new Date(meeting.endsAt).getTime() -
        new Date(meeting.startsAt).getTime();
      if (span <= 0) {
        context.addIssue({
          code: 'custom',
          path: ['endsAt'],
          message: 'The meeting must end after it starts.',
        });
      } else if (span > 24 * 60 * 60 * 1000) {
        context.addIssue({
          code: 'custom',
          path: ['endsAt'],
          message: 'A meeting can last at most 24 hours.',
        });
      }
    }
  });

export type MeetingInput = z.infer<typeof meetingInputSchema>;

export const meetingCreateInputSchema = z
  .object({ clientRequestId: uuid, meeting: meetingInputSchema })
  .strict();

export const meetingUpdateInputSchema = z
  .object({
    meetingId: uuid,
    expectedVersion: version,
    meeting: meetingInputSchema,
  })
  .strict();

export const meetingIdInputSchema = z.object({ meetingId: uuid }).strict();

export const meetingVersionInputSchema = z
  .object({ meetingId: uuid, expectedVersion: version })
  .strict();

export const meetingCancelInputSchema = z
  .object({
    meetingId: uuid,
    expectedVersion: version,
    reason: z
      .string()
      .trim()
      .min(1, 'Give a reason for cancelling.')
      .max(MEETING_REASON_MAX),
  })
  .strict();

export const meetingCheckinSetInputSchema = z
  .object({ meetingId: uuid, open: z.boolean() })
  .strict();

export const meetingAttendanceSetInputSchema = z
  .object({
    meetingId: uuid,
    attendeeId: uuid,
    mode: z.enum(MEETING_ADMIN_MODES),
    proxyName: optionalText(MEETING_PROXY_NAME_MAX),
  })
  .strict()
  .refine((input) => (input.mode === 'proxy') === (input.proxyName !== null), {
    path: ['proxyName'],
    message: 'Enter the proxy’s name only when attendance is by proxy.',
  });

export const meetingAttendanceRemoveInputSchema = z
  .object({ meetingId: uuid, attendeeId: uuid })
  .strict();

export const meetingSelfCheckinInputSchema = z
  .object({ meetingId: uuid, unitId: uuid })
  .strict();

export const meetingResolutionSaveInputSchema = z
  .object({
    meetingId: uuid,
    resolutionId: uuid.nullable(),
    expectedVersion: version.nullable(),
    resolution: z
      .object({
        title: z
          .string()
          .trim()
          .min(1, 'Give the resolution a title.')
          .max(MEETING_RESOLUTION_TITLE_MAX),
        body: optionalText(MEETING_RESOLUTION_BODY_MAX),
        agendaItemId: uuid.nullable(),
      })
      .strict(),
  })
  .strict()
  .refine(
    (input) =>
      (input.resolutionId === null) === (input.expectedVersion === null),
    { path: ['expectedVersion'], message: 'Refresh the resolution and retry.' },
  );

export const meetingResolutionDeleteInputSchema = z
  .object({ resolutionId: uuid, expectedVersion: version })
  .strict();

const voteCount = z.number().int().min(0).max(1_000_000).nullable();

export const meetingResolutionOutcomeInputSchema = z
  .object({
    resolutionId: uuid,
    expectedVersion: version,
    outcome: outcomeSchema,
    votesFor: voteCount,
    votesAgainst: voteCount,
    votesAbstain: voteCount,
  })
  .strict();

export const meetingResolutionPollLinkInputSchema = z
  .object({
    resolutionId: uuid,
    expectedVersion: version,
    pollVoteId: uuid.nullable(),
  })
  .strict();

export const meetingResolutionPollCreateInputSchema = z
  .object({
    meetingId: uuid,
    resolutionId: uuid,
    expectedVersion: version,
    clientRequestId: uuid,
  })
  .strict();

export const meetingMinutesSaveInputSchema = z
  .object({
    meetingId: uuid,
    expectedVersion: version.nullable(),
    body: z
      .string()
      .trim()
      .min(1, 'Write the minutes before saving.')
      .max(MEETING_MINUTES_MAX),
  })
  .strict();

export const meetingMinutesPublishInputSchema = z
  .object({
    meetingId: uuid,
    expectedVersion: version,
    folderId: uuid.nullable(),
  })
  .strict();

export const meetingDocumentCopyInputSchema = z
  .object({ meetingId: uuid, folderId: uuid.nullable() })
  .strict();

export const meetingActionSaveInputSchema = z
  .object({
    meetingId: uuid,
    actionId: uuid.nullable(),
    expectedVersion: version.nullable(),
    action: z
      .object({
        title: z
          .string()
          .trim()
          .min(1, 'Describe the action item.')
          .max(MEETING_ACTION_TITLE_MAX),
        ownerMembershipId: uuid,
        dueOn: isoDate,
        resolutionId: uuid.nullable(),
      })
      .strict(),
  })
  .strict()
  .refine(
    (input) => (input.actionId === null) === (input.expectedVersion === null),
    {
      path: ['expectedVersion'],
      message: 'Refresh the action item and retry.',
    },
  );

export const meetingActionStatusInputSchema = z
  .object({
    actionId: uuid,
    expectedVersion: version,
    status: actionStatusSchema,
    note: optionalText(MEETING_ACTION_NOTE_MAX),
  })
  .strict();

export const meetingOwnerSearchInputSchema = z
  .object({ search: z.string().trim().max(100) })
  .strict();
