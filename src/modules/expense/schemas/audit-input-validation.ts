// Validate P41 audit, query, objection and AGM draft inputs.
import { z } from 'zod';
import { timestamp, text, optionalText } from './validation-primitives';

const financialYearStartSchema = z.iso
  .date()
  .refine(
    (value) => value.endsWith('-04-01'),
    'Choose an April-to-March financial year.',
  );
const expectedVersionSchema = z.number().int().min(1).nullable();
export const EXPENSE_AGM_WARNING =
  'The audit tracker and AGM draft do not replace an auditor, accountant or legal advice. They record society-entered facts and are not a statutory report, certification or submission.';
export const EXPENSE_AGM_SECTION_KEYS = [
  'finances',
  'comparison',
  'funds',
  'audit',
  'position',
  'written',
] as const;
export const expenseAgmSectionsSchema = z
  .object({
    finances: z.boolean(),
    comparison: z.boolean(),
    funds: z.boolean(),
    audit: z.boolean(),
    position: z.boolean(),
    written: z.boolean(),
  })
  .strict();

export const expenseAuditAcknowledgeInputSchema = z
  .object({
    acknowledged: z.boolean().refine(Boolean, {
      message: 'Acknowledge the audit and AGM warning.',
    }),
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseAuditYearInputSchema = z
  .object({
    yearId: z.uuid().nullable(),
    financialYearStart: financialYearStartSchema,
    auditorName: text(120),
    auditorFirm: text(160),
    appointedOn: z.iso.date(),
    appointmentReference: optionalText(160).nullable(),
    appointmentDocumentId: z.uuid().nullable(),
    reportReceivedOn: z.iso.date().nullable(),
    placedBeforeAgmOn: z.iso.date().nullable(),
    filedOn: z.iso.date().nullable(),
    opinion: z
      .enum(['unmodified', 'qualified', 'adverse', 'disclaimer', 'other'])
      .nullable(),
    opinionText: optionalText(4000).nullable(),
    expectedVersion: expectedVersionSchema,
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (value) =>
      value.appointmentReference !== null ||
      value.appointmentDocumentId !== null,
    {
      path: ['appointmentReference'],
      message: 'Add a decision reference or document.',
    },
  )
  .refine(
    (value) => (value.opinion === null) === (value.opinionText === null),
    {
      path: ['opinionText'],
      message: 'Add the copied opinion and its text together.',
    },
  );
export const expenseAuditQueryInputSchema = z
  .object({
    queryId: z.uuid().nullable(),
    auditYearId: z.uuid(),
    queryNumber: z.number().int().min(1).max(999999),
    queryDate: z.iso.date(),
    area: text(120),
    question: text(4000),
    assigneeUserId: z.uuid(),
    dueDate: z.iso.date(),
    response: optionalText(4000).nullable(),
    responseDate: z.iso.date().nullable(),
    expectedVersion: expectedVersionSchema,
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine((value) => value.dueDate >= value.queryDate, {
    path: ['dueDate'],
    message: 'Choose a due date on or after the query date.',
  })
  .refine(
    (value) => (value.response === null) === (value.responseDate === null),
    {
      path: ['response'],
      message: 'Add the response and its date together.',
    },
  );
export const expenseAuditObjectionInputSchema = z
  .object({
    objectionId: z.uuid().nullable(),
    auditYearId: z.uuid(),
    description: text(4000),
    ownerUserId: z.uuid(),
    dueDate: z.iso.date(),
    correctionNote: optionalText(4000).nullable(),
    correctedOn: z.iso.date().nullable(),
    evidenceDocumentId: z.uuid().nullable(),
    expectedVersion: expectedVersionSchema,
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (value) => (value.correctionNote === null) === (value.correctedOn === null),
    {
      path: ['correctionNote'],
      message: 'Add the correction note and its date together.',
    },
  );
export const expenseAgmDraftInputSchema = z
  .object({
    draftId: z.uuid().nullable(),
    financialYearStart: financialYearStartSchema,
    writtenSections: z
      .array(z.object({ title: text(120), body: text(10_000) }).strict())
      .max(10),
    expectedVersion: expectedVersionSchema,
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseAgmSettingsInputSchema = z
  .object({
    sections: expenseAgmSectionsSchema,
    expectedUpdatedAt: timestamp,
  })
  .strict();
