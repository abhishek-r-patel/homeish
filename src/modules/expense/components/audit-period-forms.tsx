// Render P41 audit warnings and financial-year records.
'use client';

import { useId } from 'react';
import {
  acknowledgeExpenseAuditWarningAction,
  saveExpenseAuditYearAction,
} from '@/modules/expense/actions/audit-actions';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { useUiTranslator } from '@/components/ui/language';
import { EXPENSE_AGM_WARNING } from '@/modules/expense/schemas/audit-input-validation';
import { ExpenseAudit } from '@/modules/expense/schemas/report-validation';

const optional = (value: FormDataEntryValue | null) =>
  typeof value === 'string' && value.trim() ? value : null;

export function ExpenseAuditWarningForm({
  action = acknowledgeExpenseAuditWarningAction,
}: {
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Acknowledge and continue')}
      input={(data) => ({ acknowledged: data.get('acknowledged') === 'on' })}
    >
      <p>{t(EXPENSE_AGM_WARNING)}</p>
      <CheckboxInput
        id={`${id}-ack`}
        name="acknowledged"
        label={t(
          'I understand the warning and will use this only as a tracker and draft.',
        )}
        required
      />
    </ModuleActionForm>
  );
}

export function ExpenseAuditYearForm({
  action = saveExpenseAuditYearAction,
  documents,
  financialYearStart,
  year,
}: {
  action?: ModuleFormAction;
  documents: ExpenseAudit['documents'];
  financialYearStart: string;
  year: ExpenseAudit['year'];
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t(year ? 'Save audit year' : 'Start audit year')}
      input={(data) => ({
        yearId: year?.id ?? null,
        financialYearStart,
        auditorName: data.get('auditorName'),
        auditorFirm: data.get('auditorFirm'),
        appointedOn: data.get('appointedOn'),
        appointmentReference: optional(data.get('appointmentReference')),
        appointmentDocumentId: optional(data.get('appointmentDocumentId')),
        reportReceivedOn: optional(data.get('reportReceivedOn')),
        placedBeforeAgmOn: optional(data.get('placedBeforeAgmOn')),
        filedOn: optional(data.get('filedOn')),
        opinion: optional(data.get('opinion')),
        opinionText: optional(data.get('opinionText')),
        expectedVersion: year?.version ?? null,
      })}
    >
      <div className="grid min-w-0 gap-space-3 medium:grid-cols-2">
        <TextInput
          id={`${id}-auditor`}
          label={t('Auditor name')}
          name="auditorName"
          required
          maxLength={120}
          defaultValue={year?.auditor_name}
        />
        <TextInput
          id={`${id}-firm`}
          label={t('Firm')}
          name="auditorFirm"
          required
          maxLength={160}
          defaultValue={year?.auditor_firm}
        />
        <TextInput
          id={`${id}-appointed`}
          label={t('Appointment date')}
          name="appointedOn"
          type="date"
          required
          defaultValue={year?.appointed_on}
        />
        <TextInput
          id={`${id}-reference`}
          label={t('Appointment decision reference')}
          name="appointmentReference"
          maxLength={160}
          defaultValue={year?.appointment_reference ?? ''}
        />
        <SelectInput
          id={`${id}-document`}
          label={t('Appointment P19 document')}
          name="appointmentDocumentId"
          defaultValue={year?.appointment_document_id ?? ''}
          options={[
            { value: '', label: t('No linked document') },
            ...documents.map((document) => ({
              value: document.id,
              label: document.title,
            })),
          ]}
        />
        <TextInput
          id={`${id}-received`}
          label={t('Report received on')}
          name="reportReceivedOn"
          type="date"
          defaultValue={year?.report_received_on ?? ''}
        />
        <TextInput
          id={`${id}-agm`}
          label={t('Placed before AGM on')}
          name="placedBeforeAgmOn"
          type="date"
          defaultValue={year?.placed_before_agm_on ?? ''}
        />
        <TextInput
          id={`${id}-filed`}
          label={t('Filed on')}
          name="filedOn"
          type="date"
          defaultValue={year?.filed_on ?? ''}
        />
        <SelectInput
          id={`${id}-opinion`}
          label={t('Opinion copied from the report')}
          name="opinion"
          defaultValue={year?.opinion ?? ''}
          options={[
            { value: '', label: t('Not recorded') },
            { value: 'unmodified', label: t('Unmodified') },
            { value: 'qualified', label: t('Qualified') },
            { value: 'adverse', label: t('Adverse') },
            { value: 'disclaimer', label: t('Disclaimer') },
            { value: 'other', label: t('Other') },
          ]}
        />
      </div>
      <TextAreaInput
        id={`${id}-opinion-text`}
        label={t('Opinion text from the source report')}
        name="opinionText"
        maxLength={4000}
        defaultValue={year?.opinion_text ?? ''}
      />
    </ModuleActionForm>
  );
}
