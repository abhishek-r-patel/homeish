// Render fund-opening and entry-allocation correction forms.
'use client';

import { useId, useState } from 'react';
import {
  correctExpenseFundAllocationAction,
  correctExpenseFundOpeningAction,
} from '@/modules/expense/actions/fund-actions';
import {
  ExpenseFund,
  ExpenseFundActivityEntry,
} from '@/modules/expense/schemas/fund-activity-validation';
import {
  nonnegativeRupeesSchema,
  rupeesFromPaise,
} from '@/modules/billing/schemas/validation';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { useUiTranslator } from '@/components/ui/language';

export function ExpenseFundOpeningCorrectionForm({
  funds,
  accountsTotalPaise,
  currentAllocations,
  action = correctExpenseFundOpeningAction,
}: {
  funds: readonly ExpenseFund[];
  accountsTotalPaise: number;
  currentAllocations: readonly {
    fund_id: string;
    amount_paise: number;
  }[];
  action?: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      funds.map((fund) => [
        fund.id,
        rupeesFromPaise(
          currentAllocations.find(
            (allocation) => allocation.fund_id === fund.id,
          )?.amount_paise ?? 0,
        ),
      ]),
    ),
  );
  const parsedAmounts = funds.map((fund) =>
    nonnegativeRupeesSchema.safeParse(amounts[fund.id] ?? ''),
  );
  const validAmounts = parsedAmounts.every((result) => result.success);
  const allocatedPaise = parsedAmounts.reduce(
    (total, result) =>
      total + (result.success ? BigInt(result.data) : BigInt(0)),
    BigInt(0),
  );
  const totalPaise = BigInt(accountsTotalPaise);
  const overTotal = validAmounts && allocatedPaise > totalPaise;
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Re-confirm Opening')}
      submitDisabled={!validAmounts || overTotal}
      input={(data) => ({
        allocations: funds.map((fund) => ({
          fundId: fund.id,
          amountRupees: data.get(`opening-${fund.id}`),
        })),
        reason: data.get('reason'),
      })}
    >
      {funds.map((fund) => (
        <AmountInput
          key={fund.id}
          id={`${id}-${fund.id}`}
          label={fund.name}
          name={`opening-${fund.id}`}
          required
          value={amounts[fund.id] ?? '0'}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setAmounts((current) => ({ ...current, [fund.id]: value }));
          }}
        />
      ))}
      <p className="text-caption text-ink-muted" aria-live="polite">
        {t('Opening allocations: {allocated}. Unallocated: {unallocated}.', {
          allocated: formatLocalizedCurrency(
            allocatedPaise.toString(),
            locale ?? 'en',
          ),
          unallocated: formatLocalizedCurrency(
            (totalPaise - allocatedPaise).toString(),
            locale ?? 'en',
          ),
        })}
      </p>
      {overTotal ? (
        <p className="text-caption text-danger" role="alert">
          {t('Opening allocations cannot exceed the Accounts total.')}
        </p>
      ) : null}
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

export function ExpenseFundAllocationCorrectionForm({
  entry,
  funds,
  action = correctExpenseFundAllocationAction,
}: {
  entry: ExpenseFundActivityEntry;
  funds: readonly ExpenseFund[];
  action?: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      funds.map((fund) => [
        fund.id,
        rupeesFromPaise(
          entry.allocations.find((allocation) => allocation.fund_id === fund.id)
            ?.amount_paise ?? 0,
        ),
      ]),
    ),
  );
  const parsedAmounts = funds.map((fund) =>
    nonnegativeRupeesSchema.safeParse(amounts[fund.id] ?? ''),
  );
  const validAmounts = parsedAmounts.every((result) => result.success);
  const allocatedPaise = parsedAmounts.reduce(
    (total, result) =>
      total + (result.success ? BigInt(result.data) : BigInt(0)),
    BigInt(0),
  );
  const totalPaise = BigInt(entry.amount_paise);
  const overTotal = validAmounts && allocatedPaise > totalPaise;
  const unallocatedPaise =
    validAmounts && !overTotal ? totalPaise - allocatedPaise : BigInt(0);
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Save Correction')}
      submitDisabled={!validAmounts || overTotal}
      input={(data) => {
        const allocations: {
          fundId: string | null;
          amountRupees: string;
        }[] = funds.flatMap((fund) => {
          const parsed = nonnegativeRupeesSchema.parse(amounts[fund.id] ?? '0');
          return parsed > 0
            ? [{ fundId: fund.id, amountRupees: amounts[fund.id] ?? '0' }]
            : [];
        });
        if (unallocatedPaise > BigInt(0))
          allocations.push({
            fundId: null,
            amountRupees: rupeesFromPaise(unallocatedPaise.toString()),
          });
        return {
          entryId: entry.entry_id,
          allocations,
          reason: data.get('reason'),
        };
      }}
    >
      {funds.map((fund) => (
        <AmountInput
          key={fund.id}
          id={`${id}-${fund.id}`}
          label={fund.name}
          name={`correction-${fund.id}`}
          required
          value={amounts[fund.id] ?? '0'}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setAmounts((current) => ({ ...current, [fund.id]: value }));
          }}
        />
      ))}
      <p className="text-caption text-ink-muted" aria-live="polite">
        {t('Fund allocations: {allocated}. Unallocated: {unallocated}.', {
          allocated: formatLocalizedCurrency(
            allocatedPaise.toString(),
            locale ?? 'en',
          ),
          unallocated: formatLocalizedCurrency(
            unallocatedPaise.toString(),
            locale ?? 'en',
          ),
        })}
      </p>
      {overTotal ? (
        <p className="text-caption text-danger" role="alert">
          {t('Allocations cannot exceed the entry amount.')}
        </p>
      ) : null}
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
