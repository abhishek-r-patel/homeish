// Render fund-allocation and bulk-suggestion confirmations.
'use client';

import { useId, useState } from 'react';
import { confirmExpenseFundAllocationsAction } from '@/modules/expense/actions/fund-actions';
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
import { AmountInput } from '@/components/ui/specialized-inputs';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { useUiTranslator } from '@/components/ui/language';

function fundAmounts(
  funds: readonly ExpenseFund[],
  entry: ExpenseFundActivityEntry,
  suggestions?: readonly {
    fund_id: string | null;
    amount_paise: number;
  }[],
) {
  return Object.fromEntries(
    funds.map((fund) => [
      fund.id,
      suggestions
        ? rupeesFromPaise(
            suggestions.find((allocation) => allocation.fund_id === fund.id)
              ?.amount_paise ?? 0,
          )
        : fund.id === entry.suggested_fund_id
          ? rupeesFromPaise(entry.amount_paise)
          : '0',
    ]),
  );
}

export function ExpenseFundAllocationForm({
  entry,
  funds,
  suggestedAllocations,
  action = confirmExpenseFundAllocationsAction,
}: {
  entry: ExpenseFundActivityEntry;
  funds: readonly ExpenseFund[];
  suggestedAllocations?: readonly {
    fund_id: string | null;
    amount_paise: number;
  }[];
  action?: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    fundAmounts(funds, entry, suggestedAllocations),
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
      submitLabel={t('Confirm Allocation')}
      submitDisabled={!validAmounts || overTotal}
      input={() => {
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
        return { items: [{ entryId: entry.entry_id, allocations }] };
      }}
    >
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
    </ModuleActionForm>
  );
}

export function ExpenseFundBulkSuggestionsForm({
  entries,
  suggestions,
  action = confirmExpenseFundAllocationsAction,
}: {
  entries: readonly ExpenseFundActivityEntry[];
  suggestions?: readonly {
    entry_id: string;
    allocations: readonly {
      fund_id: string | null;
      amount_paise: number;
    }[];
  }[];
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Confirm Selected Suggestions')}
      submitDisabled={selected.size === 0}
      input={() => ({
        items: entries
          .filter((entry) => selected.has(entry.entry_id))
          .map((entry) => {
            const suggested = suggestions?.find(
              (item) => item.entry_id === entry.entry_id,
            );
            return {
              entryId: entry.entry_id,
              allocations: suggested
                ? suggested.allocations.map((allocation) => ({
                    fundId: allocation.fund_id,
                    amountRupees: rupeesFromPaise(allocation.amount_paise),
                  }))
                : [
                    {
                      fundId: entry.suggested_fund_id,
                      amountRupees: rupeesFromPaise(entry.amount_paise),
                    },
                  ],
            };
          }),
      })}
    >
      {entries.map((entry) => (
        <CheckboxInput
          key={entry.entry_id}
          id={`fund-suggestion-${entry.entry_id}`}
          label={`${entry.voucher_no}: ${entry.counterparty}`}
          checked={selected.has(entry.entry_id)}
          onChange={(event) => {
            const checked = event.currentTarget.checked;
            setSelected((current) => {
              const next = new Set(current);
              if (checked) next.add(entry.entry_id);
              else next.delete(entry.entry_id);
              return next;
            });
          }}
        />
      ))}
    </ModuleActionForm>
  );
}
