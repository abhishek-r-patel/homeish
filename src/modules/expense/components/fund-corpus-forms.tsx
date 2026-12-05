// Render fund-corpus and billing-receipt link forms.
'use client';

import { useId } from 'react';
import {
  linkExpenseFundReceiptAction,
  saveExpenseFundCorpusAction,
} from '@/modules/expense/actions/fund-actions';
import { ExpenseFund } from '@/modules/expense/schemas/fund-activity-validation';
import { ExpenseFundCorpusRecord } from '@/modules/expense/schemas/fund-transfer-validation';
import { rupeesFromPaise } from '@/modules/billing/schemas/validation';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { TextInput } from '@/components/ui/text-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { useUiTranslator } from '@/components/ui/language';
import { SelectInput } from '@/components/ui/select-input';

export function ExpenseFundCorpusForm({
  funds,
  units,
  today,
  record,
  action = saveExpenseFundCorpusAction,
}: {
  funds: readonly ExpenseFund[];
  units: readonly { id: string; label: string }[];
  today: string;
  record?: ExpenseFundCorpusRecord;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={record ? t('Save Corpus Record') : t('Add Corpus Record')}
      input={(data) => ({
        recordId: record?.id ?? null,
        unitId: data.get('unitId'),
        fundId: data.get('fundId'),
        eventDescription: data.get('eventDescription'),
        eventOn: data.get('eventOn'),
        reportedAmountRupees: data.get('reportedAmountRupees'),
        concessionRupees: data.get('concessionRupees') || '0',
        concessionReason: data.get('concessionReason') || null,
        decisionReference: data.get('decisionReference'),
        expectedUpdatedAt: record?.updated_at ?? null,
      })}
    >
      <SelectInput
        id={`${id}-unit`}
        label={t('Unit')}
        name="unitId"
        required
        defaultValue={record?.unit_id ?? ''}
        options={units.map((unit) => ({ value: unit.id, label: unit.label }))}
      />
      <SelectInput
        id={`${id}-fund`}
        label={t('Fund')}
        name="fundId"
        required
        defaultValue={record?.fund_id ?? ''}
        options={funds
          .filter((fund) => fund.active)
          .map((fund) => ({ value: fund.id, label: fund.name }))}
      />
      <TextAreaInput
        id={`${id}-description`}
        label={t('Corpus Event Description')}
        name="eventDescription"
        required
        maxLength={1000}
        defaultValue={record?.event_description ?? ''}
      />
      <TextInput
        id={`${id}-date`}
        label={t('Event Date')}
        name="eventOn"
        type="date"
        required
        max={today}
        defaultValue={record?.event_on ?? today}
      />
      <AmountInput
        id={`${id}-reported`}
        label={t('Reported Amount')}
        name="reportedAmountRupees"
        required
        defaultValue={
          record ? rupeesFromPaise(record.reported_amount_paise) : ''
        }
      />
      <AmountInput
        id={`${id}-concession`}
        label={t('Concession')}
        name="concessionRupees"
        required
        defaultValue={record ? rupeesFromPaise(record.concession_paise) : '0'}
      />
      <TextAreaInput
        id={`${id}-concession-reason`}
        label={t('Concession Reason')}
        name="concessionReason"
        maxLength={1000}
        defaultValue={record?.concession_reason ?? ''}
      />
      <TextInput
        id={`${id}-reference`}
        label={t('Decision Reference')}
        name="decisionReference"
        required
        maxLength={120}
        defaultValue={record?.decision_reference ?? ''}
      />
    </ModuleActionForm>
  );
}

export function ExpenseFundReceiptLinkForm({
  record,
  receipts,
  action = linkExpenseFundReceiptAction,
}: {
  record: ExpenseFundCorpusRecord;
  receipts: readonly {
    entry_id: string;
    fund_id: string;
    voucher_no: string;
    entry_date: string;
    counterparty: string;
    amount_paise: number;
  }[];
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const matching = receipts.filter(
    (receipt) => receipt.fund_id === record.fund_id,
  );
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Link Receipt')}
      submitDisabled={!matching.length || record.remaining_paise <= 0}
      input={(data) => ({
        corpusRecordId: record.id,
        entryId: data.get('entryId'),
        amountRupees: data.get('amountRupees'),
      })}
    >
      <SelectInput
        id={`${id}-receipt`}
        label={t('Accounts Receipt')}
        name="entryId"
        required
        options={matching.map((receipt) => ({
          value: receipt.entry_id,
          label: `${receipt.voucher_no} · ${receipt.counterparty}`,
        }))}
      />
      <AmountInput
        id={`${id}-amount`}
        label={t('Amount to Link')}
        name="amountRupees"
        required
        helpText={t('A missing link is not proof that no payment was made.')}
      />
    </ModuleActionForm>
  );
}
