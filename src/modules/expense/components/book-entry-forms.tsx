// Render P16 expense, income, approval and reversal forms.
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
import { NoticeAttachmentUpload } from '@/modules/notices/components/attachment-upload';
import {
  decideExpenseAction,
  recordExpenseAction,
  recordIncomeAction,
  reverseEntryAction,
} from '@/modules/expense/actions/book-actions';
import {
  ExpenseAccount,
  ExpenseCategory,
} from '@/modules/expense/schemas/book-read-validation';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import {
  EXPENSE_INCOME_KINDS,
  EXPENSE_PAYMENT_MODES,
  expenseAccountOptions,
} from './control-options';

export function ExpenseRecordForm({
  accounts,
  categories,
  today,
  thresholdPaise,
  action = recordExpenseAction,
}: {
  accounts: readonly ExpenseAccount[];
  categories: readonly ExpenseCategory[];
  today: string;
  thresholdPaise: number;
  action?: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Record expense')}
      input={(data) => ({
        accountId: data.get('accountId'),
        categoryId: data.get('categoryId'),
        spentOn: data.get('spentOn'),
        payee: data.get('payee'),
        amountRupees: data.get('amountRupees'),
        paymentMode: data.get('paymentMode'),
        reference: data.get('reference') ?? '',
        description: data.get('description') ?? '',
        receiptPath: data.get('attachmentPath') || null,
      })}
    >
      <TextInput
        id={`${id}-date`}
        label={t('Expense date')}
        name="spentOn"
        type="date"
        required
        max={today}
        defaultValue={today}
      />
      <TextInput
        id={`${id}-payee`}
        label={t('Paid to')}
        name="payee"
        required
        maxLength={120}
      />
      <AmountInput
        id={`${id}-amount`}
        label={t('Amount')}
        name="amountRupees"
        required
        helpText={t(
          'Expenses above {amount} need committee approval before they post.',
          { amount: formatLocalizedCurrency(thresholdPaise, locale ?? 'en') },
        )}
      />
      <SelectInput
        id={`${id}-category`}
        label={t('Category')}
        name="categoryId"
        required
        options={categories
          .filter((category) => category.active)
          .map((category) => ({ value: category.id, label: category.name }))}
      />
      <SelectInput
        id={`${id}-account`}
        label={t('Paid from')}
        name="accountId"
        required
        options={expenseAccountOptions(accounts, t, false)}
        helpText={t('Cash payments must come from a cash account.')}
      />
      <SelectInput
        id={`${id}-mode`}
        label={t('Payment mode')}
        name="paymentMode"
        required
        options={EXPENSE_PAYMENT_MODES.map((option) => ({
          ...option,
          label: t(option.label),
        }))}
      />
      <TextInput
        id={`${id}-reference`}
        label={t('Bill, cheque or UTR reference')}
        name="reference"
        maxLength={120}
      />
      <TextAreaInput
        id={`${id}-description`}
        label={t('Notes')}
        name="description"
        maxLength={2000}
      />
      <NoticeAttachmentUpload
        id={`${id}-receipt`}
        bucket="expense-files"
        initialPath={null}
      />
    </ModuleActionForm>
  );
}

export function ExpenseIncomeForm({
  accounts,
  today,
  action = recordIncomeAction,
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
      submitLabel={t('Record income')}
      input={(data) => ({
        accountId: data.get('accountId'),
        receivedOn: data.get('receivedOn'),
        incomeKind: data.get('incomeKind'),
        payer: data.get('payer'),
        amountRupees: data.get('amountRupees'),
        reference: data.get('reference') ?? '',
        description: data.get('description') ?? '',
      })}
    >
      <TextInput
        id={`${id}-date`}
        label={t('Received on')}
        name="receivedOn"
        type="date"
        required
        max={today}
        defaultValue={today}
      />
      <SelectInput
        id={`${id}-kind`}
        label={t('Income type')}
        name="incomeKind"
        required
        options={EXPENSE_INCOME_KINDS.map((option) => ({
          ...option,
          label: t(option.label),
        }))}
      />
      <TextInput
        id={`${id}-payer`}
        label={t('Received from')}
        name="payer"
        required
        maxLength={120}
      />
      <AmountInput
        id={`${id}-amount`}
        label={t('Amount')}
        name="amountRupees"
        required
      />
      <SelectInput
        id={`${id}-account`}
        label={t('Deposited to')}
        name="accountId"
        required
        options={expenseAccountOptions(accounts, t)}
        helpText={t('Deposit accounts accept interest income only.')}
      />
      <TextInput
        id={`${id}-reference`}
        label={t('Reference')}
        name="reference"
        maxLength={120}
      />
      <TextAreaInput
        id={`${id}-description`}
        label={t('Notes')}
        name="description"
        maxLength={2000}
      />
    </ModuleActionForm>
  );
}

export function ExpenseDecisionForm({
  expenseId,
  approve,
  action = decideExpenseAction,
}: {
  expenseId: string;
  approve: boolean;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={approve ? t('Approve and post') : t('Reject expense')}
      confirmMessage={
        approve
          ? t('Approve this expense and post it to the books?')
          : t('Reject this expense? It will not be posted.')
      }
      confirmReason={
        approve
          ? undefined
          : {
              field: 'note',
              label: t('Reason for rejecting'),
              maxLength: 1000,
            }
      }
      confirmVariant={approve ? 'primary' : 'destructive'}
      input={(data) => ({
        expenseId,
        approve,
        note: data.get('note') ?? '',
      })}
    >
      {approve ? (
        <TextAreaInput
          id={`${id}-note`}
          label={t('Approval note')}
          name="note"
          maxLength={1000}
        />
      ) : null}
    </ModuleActionForm>
  );
}

export function ExpenseReverseForm({
  entryId,
  today,
  action = reverseEntryAction,
}: {
  entryId: string;
  today: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Record reversal')}
      confirmMessage={t(
        'Record a reversing entry? The original entry stays in the books.',
      )}
      confirmReason={{
        field: 'reason',
        label: t('Reason'),
        maxLength: 1000,
      }}
      input={(data) => ({
        entryId,
        reverseOn: data.get('reverseOn'),
        reason: data.get('reason'),
      })}
    >
      <TextInput
        id={`${id}-date`}
        label={t('Reversal date')}
        name="reverseOn"
        type="date"
        required
        max={today}
        defaultValue={today}
      />
      {null}
    </ModuleActionForm>
  );
}
