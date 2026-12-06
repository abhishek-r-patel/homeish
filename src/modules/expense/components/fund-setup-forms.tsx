// Render P40 fund setup, activation, targets, statements and suggestions.
'use client';

import { useId, useState } from 'react';
import {
  activateExpenseFundsAction,
  saveExpenseFundAction,
  saveExpenseFundMappingAction,
  saveExpenseFundTargetAction,
  saveExpenseStatementBalanceAction,
} from '@/modules/expense/actions/fund-actions';
import { ExpenseFund } from '@/modules/expense/schemas/fund-activity-validation';
import { ExpenseFundReconciliation } from '@/modules/expense/schemas/fund-work-validation';
import { EXPENSE_FUND_WARNING } from '@/modules/expense/schemas/fund-input-validation';
import {
  nonnegativeRupeesSchema,
  rupeesFromPaise,
} from '@/modules/billing/schemas/validation';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { TextInput } from '@/components/ui/text-input';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { useUiTranslator } from '@/components/ui/language';
import { SelectInput } from '@/components/ui/select-input';

export function ExpenseFundForm({
  fund,
  action = saveExpenseFundAction,
}: {
  fund?: ExpenseFund;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={fund ? t('Save Fund') : t('Add Fund')}
      input={(data) => ({
        fundId: fund?.id ?? null,
        expectedUpdatedAt: fund?.updated_at ?? null,
        name: data.get('name'),
        active: data.get('active') === 'on',
      })}
    >
      <TextInput
        id={`${id}-name`}
        label={t('Fund Name')}
        name="name"
        required
        maxLength={120}
        defaultValue={fund?.name ?? ''}
      />
      <CheckboxInput
        id={`${id}-active`}
        label={t('Active')}
        name="active"
        defaultChecked={fund?.active ?? true}
      />
    </ModuleActionForm>
  );
}

export function ExpenseFundTargetForm({
  fund,
  action = saveExpenseFundTargetAction,
}: {
  fund: ExpenseFundReconciliation['funds'][number];
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Save Target')}
      input={(data) => ({
        fundId: fund.fund_id,
        targetRupees: data.get('targetRupees') || null,
        targetDate: data.get('targetDate') || null,
        expectedUpdatedAt: fund.target_updated_at,
      })}
    >
      <AmountInput
        id={`${id}-target`}
        label={t('Target Amount (Optional)')}
        name="targetRupees"
        defaultValue={
          fund.target_paise === null ? '' : rupeesFromPaise(fund.target_paise)
        }
      />
      <TextInput
        id={`${id}-date`}
        label={t('Target Date (Optional)')}
        name="targetDate"
        type="date"
        defaultValue={fund.target_date ?? ''}
      />
    </ModuleActionForm>
  );
}

export function ExpenseStatementBalanceForm({
  account,
  month,
  action = saveExpenseStatementBalanceAction,
}: {
  account: ExpenseFundReconciliation['accounts'][number];
  month: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const editing = account.updated_at !== null;
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t(
        editing ? 'Update Statement Balance' : 'Save Statement Balance',
      )}
      input={(data) => ({
        accountId: account.account_id,
        month,
        closingRupees: data.get('closingRupees'),
        note: data.get('note'),
        reason: data.get('reason'),
        expectedUpdatedAt: account.updated_at,
      })}
    >
      <AmountInput
        id={`${id}-closing`}
        label={t('Statement Closing Balance')}
        name="closingRupees"
        required
        defaultValue={
          account.statement_closing_paise === null
            ? ''
            : rupeesFromPaise(account.statement_closing_paise)
        }
      />
      <TextAreaInput
        id={`${id}-note`}
        label={t('Note (Optional)')}
        name="note"
        maxLength={500}
        defaultValue={account.note ?? ''}
      />
      {editing ? (
        <TextAreaInput
          id={`${id}-reason`}
          label={t('Reason for Change')}
          name="reason"
          required
          minLength={5}
          maxLength={500}
        />
      ) : (
        <input type="hidden" name="reason" value="" />
      )}
    </ModuleActionForm>
  );
}

export function ExpenseFundActivationForm({
  funds,
  cutoverOn,
  accountsTotalPaise,
  action = activateExpenseFundsAction,
}: {
  funds: readonly ExpenseFund[];
  cutoverOn: string;
  accountsTotalPaise: number;
  action?: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(funds.map((fund) => [fund.id, '0'])),
  );
  const [acknowledged, setAcknowledged] = useState(false);
  const parsedAmounts = funds.map((fund) =>
    nonnegativeRupeesSchema.safeParse(amounts[fund.id] ?? ''),
  );
  const validAmounts = parsedAmounts.every((result) => result.success);
  const allocatedTotalPaise = parsedAmounts.reduce(
    (total, result) =>
      total + (result.success ? BigInt(result.data) : BigInt(0)),
    BigInt(0),
  );
  const overTotal =
    validAmounts && allocatedTotalPaise > BigInt(accountsTotalPaise);
  const unallocatedPaise = overTotal
    ? BigInt(0)
    : BigInt(accountsTotalPaise) - allocatedTotalPaise;
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Activate Fund Tracking')}
      submitDisabled={!acknowledged || !validAmounts || overTotal}
      input={(data) => ({
        cutoverOn,
        allocations: funds.map((fund) => ({
          fundId: fund.id,
          amountRupees: data.get(`amount-${fund.id}`),
        })),
        acknowledged: data.get('acknowledged') === 'on',
      })}
    >
      <input type="hidden" name="cutoverOn" value={cutoverOn} />
      {funds.map((fund) => (
        <AmountInput
          key={fund.id}
          id={`${id}-${fund.id}`}
          label={fund.name}
          name={`amount-${fund.id}`}
          required
          value={amounts[fund.id] ?? '0'}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setAmounts((current) => ({
              ...current,
              [fund.id]: value,
            }));
          }}
        />
      ))}
      <p className="text-caption text-ink-muted" aria-live="polite">
        {validAmounts
          ? t('Allocated: {allocated}. Unallocated: {unallocated}.', {
              allocated: formatLocalizedCurrency(
                allocatedTotalPaise,
                locale ?? 'en',
              ),
              unallocated: formatLocalizedCurrency(
                unallocatedPaise,
                locale ?? 'en',
              ),
            })
          : t('Enter a valid amount for every fund.')}
      </p>
      {overTotal ? (
        <p className="text-caption text-danger" role="alert">
          {t('Fund openings cannot exceed the Accounts total.')}
        </p>
      ) : null}
      <CheckboxInput
        id={`${id}-acknowledged`}
        label={t(EXPENSE_FUND_WARNING)}
        name="acknowledged"
        required
        checked={acknowledged}
        onChange={(event) => setAcknowledged(event.currentTarget.checked)}
      />
    </ModuleActionForm>
  );
}

export function ExpenseFundMappingForm({
  label,
  sourceKind,
  sourceId,
  incomeKind,
  fundId,
  updatedAt,
  funds,
  action = saveExpenseFundMappingAction,
}: {
  label: string;
  sourceKind: 'expense_category' | 'income_kind' | 'billing_charge';
  sourceId: string | null;
  incomeKind: 'donation' | 'interest' | 'other' | null;
  fundId: string | null;
  updatedAt: string | null;
  funds: readonly ExpenseFund[];
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Save Suggestion')}
      input={(data) => ({
        sourceKind,
        sourceId,
        incomeKind,
        fundId: data.get('fundId') || null,
        expectedUpdatedAt: updatedAt,
      })}
    >
      <SelectInput
        id={`${id}-fund`}
        label={label}
        name="fundId"
        defaultValue={fundId ?? ''}
        options={[
          { value: '', label: t('No Suggested Fund') },
          ...funds
            .filter((fund) => fund.active)
            .map((fund) => ({ value: fund.id, label: fund.name })),
        ]}
        helpText={t(
          'Suggestions are not saved to an entry until an admin confirms them.',
        )}
      />
    </ModuleActionForm>
  );
}
