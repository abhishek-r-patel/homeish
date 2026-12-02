// Render P41 audit queries and permanent objections.
'use client';

import { useId } from 'react';
import {
  saveExpenseAuditObjectionAction,
  saveExpenseAuditQueryAction,
} from '@/modules/expense/actions/audit-actions';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { useUiTranslator } from '@/components/ui/language';
import { ExpenseAudit } from '@/modules/expense/schemas/report-validation';

const optional = (value: FormDataEntryValue | null) =>
  typeof value === 'string' && value.trim() ? value : null;

export function ExpenseAuditQueryForm({
  action = saveExpenseAuditQueryAction,
  auditYearId,
  staff,
  query,
  today,
}: {
  action?: ModuleFormAction;
  auditYearId: string;
  staff: ExpenseAudit['staff'];
  query: ExpenseAudit['queries'][number] | null;
  today: string;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t(query ? 'Save query' : 'Add query')}
      input={(data) => ({
        queryId: query?.id ?? null,
        auditYearId,
        queryNumber: Number(data.get('queryNumber')),
        queryDate: data.get('queryDate'),
        area: data.get('area'),
        question: data.get('question'),
        assigneeUserId: data.get('assigneeUserId'),
        dueDate: data.get('dueDate'),
        response: optional(data.get('response')),
        responseDate: optional(data.get('responseDate')),
        expectedVersion: query?.version ?? null,
      })}
    >
      <div className="grid min-w-0 gap-space-3 medium:grid-cols-2">
        <TextInput
          id={`${id}-number`}
          label={t('Query number')}
          name="queryNumber"
          type="number"
          required
          min={1}
          defaultValue={query?.query_number}
        />
        <TextInput
          id={`${id}-date`}
          label={t('Query date')}
          name="queryDate"
          type="date"
          required
          max={today}
          defaultValue={query?.query_date ?? today}
        />
        <TextInput
          id={`${id}-area`}
          label={t('Area')}
          name="area"
          required
          maxLength={120}
          defaultValue={query?.area}
        />
        <SelectInput
          id={`${id}-assignee`}
          label={t('Assignee')}
          name="assigneeUserId"
          required
          defaultValue={query?.assignee_user_id ?? ''}
          placeholder={t('Choose an admin or committee member')}
          options={staff.map((member) => ({
            value: member.user_id,
            label: member.full_name,
          }))}
        />
        <TextInput
          id={`${id}-due`}
          label={t('Due date')}
          name="dueDate"
          type="date"
          required
          defaultValue={query?.due_date ?? today}
        />
        <TextInput
          id={`${id}-response-date`}
          label={t('Response date')}
          name="responseDate"
          type="date"
          defaultValue={query?.response_date ?? ''}
        />
      </div>
      <TextAreaInput
        id={`${id}-question`}
        label={t('Question')}
        name="question"
        maxLength={4000}
        required
        defaultValue={query?.question}
      />
      <TextAreaInput
        id={`${id}-response`}
        label={t('Response')}
        name="response"
        maxLength={4000}
        defaultValue={query?.response ?? ''}
      />
    </ModuleActionForm>
  );
}

export function ExpenseAuditObjectionForm({
  action = saveExpenseAuditObjectionAction,
  documents,
  auditYearId,
  objection,
  staff,
  today,
}: {
  action?: ModuleFormAction;
  documents: ExpenseAudit['documents'];
  auditYearId: string;
  objection: ExpenseAudit['objections'][number] | null;
  staff: ExpenseAudit['staff'];
  today: string;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t(objection ? 'Save objection' : 'Add objection')}
      input={(data) => ({
        objectionId: objection?.id ?? null,
        auditYearId,
        description: data.get('description'),
        ownerUserId: data.get('ownerUserId'),
        dueDate: data.get('dueDate'),
        correctionNote: optional(data.get('correctionNote')),
        correctedOn: optional(data.get('correctedOn')),
        evidenceDocumentId: optional(data.get('evidenceDocumentId')),
        expectedVersion: objection?.version ?? null,
      })}
    >
      <TextAreaInput
        id={`${id}-description`}
        label={t('Objection')}
        name="description"
        maxLength={4000}
        required
        defaultValue={objection?.description}
      />
      <div className="grid min-w-0 gap-space-3 medium:grid-cols-2">
        <SelectInput
          id={`${id}-owner`}
          label={t('Owner')}
          name="ownerUserId"
          required
          defaultValue={objection?.owner_user_id ?? ''}
          placeholder={t('Choose an admin or committee member')}
          options={staff.map((member) => ({
            value: member.user_id,
            label: member.full_name,
          }))}
        />
        <TextInput
          id={`${id}-due`}
          label={t('Due date')}
          name="dueDate"
          type="date"
          required
          defaultValue={objection?.due_date ?? today}
        />
        <TextInput
          id={`${id}-corrected`}
          label={t('Corrected on')}
          name="correctedOn"
          type="date"
          defaultValue={objection?.corrected_on ?? ''}
        />
      </div>
      <TextAreaInput
        id={`${id}-correction`}
        label={t('Correction note and evidence reference')}
        name="correctionNote"
        maxLength={4000}
        defaultValue={objection?.correction_note ?? ''}
      />
      <SelectInput
        id={`${id}-document`}
        label={t('P19 evidence document')}
        name="evidenceDocumentId"
        defaultValue={objection?.evidence_document_id ?? ''}
        options={[
          { value: '', label: t('No linked evidence') },
          ...documents.map((document) => ({
            value: document.id,
            label: document.title,
          })),
        ]}
      />
    </ModuleActionForm>
  );
}
