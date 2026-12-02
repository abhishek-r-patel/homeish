// Render P42 savings evidence and permanent voids.
'use client';

import { useId } from 'react';
import {
  addExpenseSavingsEvidenceAction,
  voidExpenseSavingsEvidenceAction,
} from '@/modules/expense/actions/reporting-actions';
import { NoticeAttachmentUpload } from '@/modules/notices/components/attachment-upload';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  ExpenseSavings,
  ExpenseSavingsDetail,
} from '@/modules/expense/schemas/vendor-savings-validation';

export function ExpenseSavingsEvidenceForm({
  initiative,
  workspace,
  today,
  action = addExpenseSavingsEvidenceAction,
}: {
  initiative: ExpenseSavingsDetail;
  workspace: ExpenseSavings;
  today: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Add evidence')}
      input={(data) => {
        const source = String(data.get('source') ?? '');
        const [kind, sourceId] = source ? source.split(':') : ['', ''];
        return {
          initiativeId: initiative.id,
          amountRupees: data.get('amountRupees'),
          evidencedOn: data.get('evidencedOn'),
          note: data.get('note'),
          entryId: kind === 'entry' ? sourceId : null,
          vendorBillId: kind === 'bill' ? sourceId : null,
          vendorContractId: kind === 'contract' ? sourceId : null,
          filePath: data.get('attachmentPath') || null,
        };
      }}
    >
      <AmountInput
        id={`${id}-amount`}
        name="amountRupees"
        label={t('Realised saving')}
        required
      />
      <TextInput
        id={`${id}-date`}
        name="evidencedOn"
        label={t('Evidence date')}
        type="date"
        required
        max={today}
        defaultValue={today}
      />
      <TextAreaInput
        id={`${id}-note`}
        name="note"
        label={t('Evidence note')}
        required
        maxLength={2000}
      />
      <SelectInput
        id={`${id}-source`}
        name="source"
        label={t('Source record (optional)')}
        options={[
          { value: '', label: t('No source link') },
          ...workspace.source_choices.entries.map((entry) => ({
            value: `entry:${entry.id}`,
            label: `${t('Accounts entry')} · ${entry.label}`,
          })),
          ...workspace.source_choices.vendor_bills.map((bill) => ({
            value: `bill:${bill.id}`,
            label: `${t('Vendor bill')} · ${bill.label}`,
          })),
          ...workspace.source_choices.vendor_contracts.map((contract) => ({
            value: `contract:${contract.id}`,
            label: `${t('Vendor contract')} · ${contract.label}`,
          })),
        ]}
      />
      <NoticeAttachmentUpload
        id={`${id}-file`}
        bucket="expense-files"
        expenseSavingsInitiativeId={initiative.id}
      />
    </ModuleActionForm>
  );
}

export function ExpenseSavingsEvidenceVoidForm({
  evidenceId,
  action = voidExpenseSavingsEvidenceAction,
}: {
  evidenceId: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Void evidence')}
      confirmMessage={t(
        'Void this evidence? It stays in history and stops counting toward realised savings.',
      )}
      input={(data) => ({
        evidenceId,
        reason: data.get('reason'),
      })}
    >
      <TextAreaInput
        id={`${id}-reason`}
        name="reason"
        label={t('Reason')}
        required
        maxLength={500}
      />
    </ModuleActionForm>
  );
}
