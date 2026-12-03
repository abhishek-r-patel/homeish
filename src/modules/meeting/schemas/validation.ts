// Validate Meetings & AGM settings, shared values and database read models.
import { z } from 'zod';

export const DEFAULT_MEETING_SETTINGS = {
  notice_days_agm: 14,
  notice_days_sgm: 7,
  notice_days_committee: 3,
  quorum_percent_units: 33,
  quorum_percent_committee: 50,
  action_owner_scope: 'any_member',
} as const;

const noticeDays = z.number().int().min(0).max(90);
const quorumPercent = z.number().int().min(1).max(100);

export const meetingSettingsSchema = z
  .object({
    notice_days_agm: noticeDays.optional(),
    notice_days_sgm: noticeDays.optional(),
    notice_days_committee: noticeDays.optional(),
    quorum_percent_units: quorumPercent.optional(),
    quorum_percent_committee: quorumPercent.optional(),
    action_owner_scope: z.enum(['any_member', 'management']).optional(),
  })
  .strict();

export type MeetingSettings = {
  notice_days_agm: number;
  notice_days_sgm: number;
  notice_days_committee: number;
  quorum_percent_units: number;
  quorum_percent_committee: number;
  action_owner_scope: 'any_member' | 'management';
};

export const meetingSettingsInputSchema = z
  .object({
    notice_days_agm: noticeDays,
    notice_days_sgm: noticeDays,
    notice_days_committee: noticeDays,
    quorum_percent_units: quorumPercent,
    quorum_percent_committee: quorumPercent,
    action_owner_scope: z.enum(['any_member', 'management']),
  })
  .strict();

function snakeCaseKey(key: string) {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

// Settings reads may arrive flat or wrapped, in snake_case or camelCase; defaults fill gaps.
export function normalizeMeetingSettings(value: unknown): MeetingSettings {
  const source =
    typeof value === 'object' &&
    value !== null &&
    'settings' in value &&
    typeof (value as { settings: unknown }).settings === 'object'
      ? (value as { settings: unknown }).settings
      : value;
  const entries =
    typeof source === 'object' && source !== null
      ? Object.entries(source).map(([key, entry]) => [snakeCaseKey(key), entry])
      : [];
  const known = new Set(Object.keys(DEFAULT_MEETING_SETTINGS));
  const parsed = meetingSettingsSchema.parse(
    Object.fromEntries(entries.filter(([key]) => known.has(String(key)))),
  );
  return { ...DEFAULT_MEETING_SETTINGS, ...parsed };
}

export const MEETING_TITLE_MAX = 150;
export const MEETING_DESCRIPTION_MAX = 4000;
export const MEETING_VENUE_MAX = 200;
export const MEETING_ONLINE_URL_MAX = 500;
export const MEETING_AGENDA_LIMIT = 50;
export const MEETING_AGENDA_TITLE_MAX = 200;
export const MEETING_AGENDA_DESCRIPTION_MAX = 2000;
export const MEETING_AGENDA_DURATION_MIN = 1;
export const MEETING_AGENDA_DURATION_MAX = 1440;
export const MEETING_TEMPLATE_NAME_MAX = 150;
export const MEETING_REASON_MAX = 500;
export const MEETING_PROXY_NAME_MAX = 120;
export const MEETING_RESOLUTION_TITLE_MAX = 200;
export const MEETING_RESOLUTION_BODY_MAX = 5000;
export const MEETING_MINUTES_MAX = 50000;
export const MEETING_ACTION_TITLE_MAX = 300;
export const MEETING_ACTION_NOTE_MAX = 500;
export const MEETING_INVITEE_LIMIT = 5000;

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const nullableTimestamp = timestamp.nullable();
const isoDate = z.iso.date();
const version = z.number().int().min(1).max(2_147_483_647);
const count = z.number().int().min(0);

export const MEETING_TYPES = ['agm', 'sgm', 'committee'] as const;
export const MEETING_STATUSES = [
  'draft',
  'scheduled',
  'held',
  'cancelled',
] as const;
export const MEETING_ADMIN_MODES = ['in_person', 'online', 'proxy'] as const;
export const MEETING_OUTCOMES = [
  'pending',
  'passed',
  'failed',
  'deferred',
] as const;

export const meetingTypeSchema = z.enum(MEETING_TYPES);
export const meetingStatusSchema = z.enum(MEETING_STATUSES);
const attendanceModeSchema = z.enum([...MEETING_ADMIN_MODES, 'self']);
const outcomeSchema = z.enum(MEETING_OUTCOMES);
const actionStatusSchema = z.enum(['open', 'done']);
const minutesStatusSchema = z.enum(['draft', 'published']);

export type MeetingType = z.infer<typeof meetingTypeSchema>;
export type MeetingStatus = z.infer<typeof meetingStatusSchema>;
export type MeetingAttendanceMode = z.infer<typeof attendanceModeSchema>;
export type MeetingOutcome = z.infer<typeof outcomeSchema>;

export function isUnitMeeting(type: MeetingType) {
  return type !== 'committee';
}

export const meetingListFilterSchema = meetingStatusSchema
  .nullable()
  .catch(null);

// Read models stay tolerant of extra keys so additive database fields do not break screens.
const quorumSchema = z.object({
  invited: count,
  present: count,
  percent: z.number().int().min(1).max(100).nullable(),
  met: z.boolean(),
});

const agendaItemSchema = z.object({
  id: uuid,
  title: z.string(),
  description: z.string().nullable(),
  durationMinutes: z
    .number()
    .int()
    .min(MEETING_AGENDA_DURATION_MIN)
    .max(MEETING_AGENDA_DURATION_MAX)
    .nullable()
    .optional(),
});

const pollSummarySchema = z
  .object({ id: uuid, title: z.string(), status: z.string() })
  .nullable();

const actionItemSchema = z.object({
  id: uuid,
  title: z.string(),
  ownerMembershipId: uuid,
  ownerName: z.string(),
  dueOn: isoDate,
  status: actionStatusSchema,
  note: z.string().nullable(),
  resolutionId: uuid.nullable(),
  version,
  overdue: z.boolean(),
});

const myActionSchema = z.object({
  id: uuid,
  meetingId: uuid,
  meetingTitle: z.string().nullable(),
  title: z.string(),
  dueOn: isoDate,
  status: actionStatusSchema,
  overdue: z.boolean(),
  version,
});

export const meetingAdminListSchema = z.object({
  items: z.array(
    z.object({
      id: uuid,
      meetingType: meetingTypeSchema,
      title: z.string(),
      status: meetingStatusSchema,
      startsAt: nullableTimestamp,
      endsAt: nullableTimestamp,
      invitedCount: count,
      presentCount: count,
      quorumPercent: z.number().int().nullable(),
      quorumMet: z.boolean().nullable(),
      minutesStatus: z.enum(['none', 'draft', 'published']),
    }),
  ),
  total: count,
});

export const meetingAdminGetSchema = z.object({
  meeting: z.object({
    id: uuid,
    meetingType: meetingTypeSchema,
    status: meetingStatusSchema,
    title: z.string(),
    description: z.string().nullable(),
    startsAt: nullableTimestamp,
    endsAt: nullableTimestamp,
    venue: z.string().nullable(),
    onlineUrl: z.string().nullable(),
    inviteeScope: z.enum(['default', 'custom']),
    noticeRequiredDays: z.number().int().nullable(),
    noticeGivenDays: z.number().int().nullable(),
    quorumPercent: z.number().int().nullable(),
    checkinOpen: z.boolean(),
    version,
    scheduledAt: nullableTimestamp.optional(),
    rescheduledAt: nullableTimestamp.optional(),
    heldAt: nullableTimestamp.optional(),
    cancelledAt: nullableTimestamp.optional(),
    cancellationReason: z.string().nullable().optional(),
  }),
  agenda: z.array(agendaItemSchema),
  invitees: z.object({
    scope: z.enum(['default', 'custom']),
    unitIds: z.array(uuid).optional(),
    membershipIds: z.array(uuid).optional(),
  }),
  invited: z.array(z.object({ attendeeId: uuid, label: z.string() })),
  attendance: z.array(
    z.object({
      attendeeId: uuid,
      label: z.string(),
      mode: attendanceModeSchema,
      proxyName: z.string().nullable(),
      recordedAt: timestamp,
      recordedByName: z.string().nullable(),
    }),
  ),
  quorum: quorumSchema,
  resolutions: z.array(
    z.object({
      id: uuid,
      agendaItemId: uuid.nullable(),
      title: z.string(),
      body: z.string().nullable(),
      outcome: outcomeSchema,
      votesFor: z.number().int().nullable(),
      votesAgainst: z.number().int().nullable(),
      votesAbstain: z.number().int().nullable(),
      version,
      poll: pollSummarySchema,
    }),
  ),
  minutes: z
    .object({
      status: minutesStatusSchema,
      body: z.string(),
      version,
      updatedAt: timestamp,
      updatedByName: z.string().nullable(),
      publishedAt: nullableTimestamp,
      documentId: uuid.nullable(),
    })
    .nullable(),
  actions: z.array(actionItemSchema),
  settings: z.unknown().optional(),
});

export const meetingInviteeOptionsSchema = z.object({
  units: z.array(
    z.object({
      unitId: uuid,
      label: z.string(),
      blockId: uuid.nullable(),
      blockName: z.string().nullable(),
      floor: z.number().int().nullable(),
    }),
  ),
  members: z.array(z.object({ membershipId: uuid, name: z.string() })),
});

export const meetingOwnerOptionsSchema = z.object({
  items: z.array(
    z.object({ membershipId: uuid, name: z.string(), roleLabel: z.string() }),
  ),
});

export const meetingMemberListSchema = z.object({
  meetings: z.array(
    z.object({
      id: uuid,
      meetingType: meetingTypeSchema,
      title: z.string(),
      status: meetingStatusSchema,
      startsAt: timestamp,
      endsAt: timestamp,
      venue: z.string().nullable(),
      onlineUrl: z.string().nullable(),
      minutesPublished: z.boolean(),
    }),
  ),
  actions: z.array(myActionSchema),
});

export const meetingMemberGetSchema = z.object({
  meeting: z.object({
    id: uuid,
    meetingType: meetingTypeSchema,
    title: z.string(),
    description: z.string().nullable(),
    status: meetingStatusSchema,
    startsAt: timestamp,
    endsAt: timestamp,
    venue: z.string().nullable(),
    onlineUrl: z.string().nullable(),
    checkinOpen: z.boolean(),
    cancellationReason: z.string().nullable(),
  }),
  agenda: z.array(agendaItemSchema),
  myUnits: z.array(
    z.object({
      unitId: uuid,
      label: z.string(),
      present: z.boolean(),
      mode: attendanceModeSchema.nullable(),
      canCheckIn: z.boolean(),
    }),
  ),
  quorum: quorumSchema,
  resolutions: z.array(
    z.object({
      id: uuid,
      title: z.string(),
      body: z.string().nullable().optional(),
      outcome: outcomeSchema,
      votesFor: z.number().int().nullable(),
      votesAgainst: z.number().int().nullable(),
      votesAbstain: z.number().int().nullable(),
      poll: pollSummarySchema,
    }),
  ),
  minutes: z.object({ body: z.string(), publishedAt: timestamp }).nullable(),
});

export const meetingMyActionsSchema = z.object({
  items: z.array(myActionSchema),
});

export const meetingAgendaDurationsSchema = z.array(
  z.object({ id: uuid, durationMinutes: z.number().int().nullable() }),
);

export type MeetingAdminList = z.infer<typeof meetingAdminListSchema>;
export type MeetingAdminDetail = z.infer<typeof meetingAdminGetSchema>;
export type MeetingInviteeOptions = z.infer<typeof meetingInviteeOptionsSchema>;
export type MeetingOwnerOption = z.infer<
  typeof meetingOwnerOptionsSchema
>['items'][number];
export type MeetingMemberList = z.infer<typeof meetingMemberListSchema>;
export type MeetingMemberDetail = z.infer<typeof meetingMemberGetSchema>;
export type MeetingMyAction = z.infer<typeof myActionSchema>;
export type MeetingActionItem = z.infer<typeof actionItemSchema>;
export type MeetingQuorum = z.infer<typeof quorumSchema>;
