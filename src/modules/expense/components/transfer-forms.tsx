// Render own-account transfer and paired-reversal forms.
'use client';

import { useUiTranslator } from '@/components/ui/language';
import { useId } from 'react';
import { TextInput } from '@/components/ui/text-input';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import {
  recordTransferAction,
  reverseTransferAction,
} from '@/modules/expense/actions/book-actions';
import { ExpenseAccount } from '@/modules/expense/schemas/book-read-validation';
import { expenseAccountOptions } from './control-options';

export function ExpenseTransferForm({
  accounts,
  today,
  action = recordTransferAction,
}: {
  accounts: readonly ExpenseAccount[];
  today: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Record Transfer')}
      input={(data) => ({
        fromAccountId: data.get('fromAccountId'),
        toAccountId: data.get('toAccountId'),
        transferOn: data.get('transferOn'),
        amountRupees: data.get('amountRupees'),
        reference: data.get('reference') ?? '',
        note: data.get('note') ?? '',
      })}
    >
      <TextInput
        id={`${id}-date`}
        label={t('Transfer Date')}
        name="transferOn"
        type="date"
        required
        max={today}
        defaultValue={today}
      />
      <SelectInput
        id={`${id}-from`}
        label={t('From Account')}
        name="fromAccountId"
        required
        options={expenseAccountOptions(accounts, t)}
      />
      <SelectInput
        id={`${id}-to`}
        label={t('To Account')}
        name="toAccountId"
        required
        options={expenseAccountOptions(accounts, t)}
      />
      <AmountInput
        id={`${id}-amount`}
        label={t('Amount')}
        name="amountRupees"
        required
      />
      <TextInput
        id={`${id}-reference`}
        label={t('Reference')}
        name="reference"
        maxLength={120}
      />
      <TextAreaInput
        id={`${id}-note`}
        label={t('Note')}
        name="note"
        maxLength={2000}
      />
    </ModuleActionForm>
  );
}

export function ExpenseTransferReverseForm({
  transferPairId,
  today,
  action = reverseTransferAction,
}: {
  transferPairId: string;
  today: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Reverse Both Transfer Entries')}
      input={(data) => ({
        transferPairId,
        reverseOn: data.get('reverseOn'),
        reason: data.get('reason'),
      })}
    >
      <TextInput
        id={`${id}-date`}
        label={t('Reversal Date')}
        name="reverseOn"
        type="date"
        required
        max={today}
        defaultValue={today}
      />
      <TextAreaInput
        id={`${id}-reason`}
        label={t('Reason')}
        name="reason"
        required
        maxLength={1000}
      />
    </ModuleActionForm>
  );
}
