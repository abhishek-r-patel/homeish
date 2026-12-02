// Validate reusable agenda templates and their operation contracts.
import { z } from 'zod';
import {
  MEETING_AGENDA_DESCRIPTION_MAX,
  MEETING_AGENDA_DURATION_MAX,
  MEETING_AGENDA_DURATION_MIN,
  MEETING_AGENDA_LIMIT,
  MEETING_AGENDA_TITLE_MAX,
  MEETING_TEMPLATE_NAME_MAX,
  MEETING_TYPES,
  meetingTypeSchema,
} from './validation';

const uuid = z.uuid();
const nullableTimestamp = z.iso.datetime({ offset: true }).nullable();
const version = z.number().int().min(1).max(2_147_483_647);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => (value ? value : null));
const templateItemsSchema = z
  .array(
    z
      .object({
        title: z
          .string()
          .trim()
          .min(1, 'Give every template agenda item a title.')
          .max(MEETING_AGENDA_TITLE_MAX),
        description: optionalText(MEETING_AGENDA_DESCRIPTION_MAX),
        suggestedDurationMinutes: z
          .number()
          .int()
          .min(MEETING_AGENDA_DURATION_MIN)
          .max(MEETING_AGENDA_DURATION_MAX)
          .nullable(),
      })
      .strict(),
  )
  .min(1, 'Add at least one agenda item.')
  .max(MEETING_AGENDA_LIMIT, 'Keep the agenda to 50 items or fewer.');

export const meetingAgendaTemplateInputSchema = z
  .object({
    templateId: uuid.nullable(),
    expectedVersion: version.nullable(),
    clientRequestId: uuid,
    template: z
      .object({
        name: z
          .string()
          .trim()
          .min(1, 'Give the template a name.')
          .max(MEETING_TEMPLATE_NAME_MAX),
        meetingTypes: z
          .array(meetingTypeSchema)
          .min(1, 'Choose at least one meeting type.')
          .max(MEETING_TYPES.length)
          .refine((types) => new Set(types).size === types.length, {
            message: 'Choose each meeting type only once.',
          }),
        items: templateItemsSchema,
      })
      .strict(),
  })
  .strict()
  .refine(
    (input) => (input.templateId === null) === (input.expectedVersion === null),
    {
      path: ['expectedVersion'],
      message: 'Refresh the template and retry.',
    },
  );

export const meetingAgendaTemplateArchiveInputSchema = z
  .object({
    templateId: uuid,
    expectedVersion: version,
    archived: z.boolean(),
  })
  .strict();
const agendaTemplateItemSchema = z.object({
  title: z.string(),
  description: z.string().nullable(),
  suggestedDurationMinutes: z
    .number()
    .int()
    .min(MEETING_AGENDA_DURATION_MIN)
    .max(MEETING_AGENDA_DURATION_MAX)
    .nullable(),
});

export const meetingAgendaTemplatesSchema = z.object({
  items: z.array(
    z.object({
      id: uuid,
      name: z.string().min(1).max(MEETING_TEMPLATE_NAME_MAX),
      meetingTypes: z.array(meetingTypeSchema).min(1).max(MEETING_TYPES.length),
      archivedAt: nullableTimestamp,
      version,
      items: z.array(agendaTemplateItemSchema).min(1).max(MEETING_AGENDA_LIMIT),
    }),
  ),
});

export const meetingAgendaTemplateSaveResultSchema = z.object({
  templateId: uuid,
  version,
});

export const meetingAgendaTemplateArchiveResultSchema =
  meetingAgendaTemplateSaveResultSchema.extend({ archived: z.boolean() });

export type MeetingAgendaTemplate = z.infer<
  typeof meetingAgendaTemplatesSchema
>['items'][number];
