// Render fixed-deposit and fund-interest forms.
'use client';

import { useId } from 'react';
import {
  saveExpenseFixedDepositAction,
  saveExpenseFundInterestAction,
} from '@/modules/expense/actions/fund-actions';
import { ExpenseAccount } from '@/modules/expense/schemas/book-read-validation';
import { ExpenseFund } from '@/modules/expense/schemas/fund-activity-validation';
import {
  ExpenseFixedDeposit,
  ExpenseFundInterestRecord,
} from '@/modules/expense/schemas/fund-deposit-validation';
import { rupeesFromPaise } from '@/modules/billing/schemas/validation';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { TextInput } from '@/components/ui/text-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { useUiTranslator } from '@/components/ui/language';
import { SelectInput } from '@/components/ui/select-input';

export function ExpenseFixedDepositForm({
  funds,
  accounts,
  today,
  deposit,
  predecessor,
  action = saveExpenseFixedDepositAction,
}: {
  funds: readonly ExpenseFund[];
  accounts: readonly ExpenseAccount[];
  today: string;
  deposit?: ExpenseFixedDeposit;
  predecessor?: ExpenseFixedDeposit;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const initial = deposit ?? predecessor;
  return (
    <ModuleActionForm
      action={action}
      submitLabel={
        deposit
          ? t('Save Fixed Deposit')
          : predecessor
            ? t('Record Renewal')
            : t('Add Fixed Deposit')
      }
      input={(data) => ({
        depositId: deposit?.id ?? null,
        predecessorId: deposit?.predecessor_id ?? predecessor?.id ?? null,
        fundId: data.get('fundId'),
        accountId: data.get('accountId') || null,
        bankName: data.get('bankName'),
        reference: data.get('reference') || null,
        principalRupees: data.get('principalRupees') || null,
        quotedRate: data.get('quotedRate') || null,
        depositOn: data.get('depositOn'),
        maturityOn: data.get('maturityOn'),
        maturityValueRupees: data.get('maturityValueRupees') || null,
        expectedUpdatedAt: deposit?.updated_at ?? null,
      })}
    >
      <SelectInput
        id={`${id}-fund`}
        label={t('Fund')}
        name="fundId"
        required
        defaultValue={initial?.fund_id ?? ''}
        options={funds
          .filter((fund) => fund.active)
          .map((fund) => ({ value: fund.id, label: fund.name }))}
      />
      <SelectInput
        id={`${id}-account`}
        label={t('Deposit Account')}
        name="accountId"
        defaultValue={initial?.account_id ?? ''}
        options={[
          { value: '', label: t('Not Reconciled Yet') },
          ...accounts
            .filter((account) => account.account_type === 'deposit')
            .map((account) => ({ value: account.id, label: account.name })),
        ]}
        helpText={t(
          'The Accounts deposit account holds the real money; register figures are never added to Accounts totals.',
        )}
      />
      <TextInput
        id={`${id}-bank`}
        label={t('Bank Name')}
        name="bankName"
        required
        maxLength={120}
        defaultValue={initial?.bank_name ?? ''}
      />
      <TextInput
        id={`${id}-reference`}
        label={t('Bank Reference (Admin Only)')}
        name="reference"
        maxLength={120}
        defaultValue={deposit?.reference ?? ''}
      />
      <AmountInput
        id={`${id}-principal`}
        label={t('Confirmed Principal, If Known')}
        name="principalRupees"
        defaultValue={
          initial?.principal_paise == null
            ? ''
            : rupeesFromPaise(initial.principal_paise)
        }
      />
      <TextInput
        id={`${id}-rate`}
        label={t('Quoted Annual Rate %, If Known')}
        name="quotedRate"
        inputMode="decimal"
        defaultValue={
          initial?.quoted_rate == null ? '' : String(initial.quoted_rate)
        }
        helpText={t('Use the bank-provided quoted rate, not an estimate.')}
      />
      <TextInput
        id={`${id}-deposit-on`}
        label={t('Deposit Date')}
        name="depositOn"
        type="date"
        required
        max={today}
        defaultValue={predecessor?.maturity_on ?? deposit?.deposit_on ?? today}
      />
      <TextInput
        id={`${id}-maturity-on`}
        label={t('Maturity Date')}
        name="maturityOn"
        type="date"
        required
        defaultValue={deposit?.maturity_on ?? ''}
      />
      <AmountInput
        id={`${id}-maturity-value`}
        label={t('Quoted Maturity Value, If Known')}
        name="maturityValueRupees"
        defaultValue={
          initial?.maturity_value_paise == null
            ? ''
            : rupeesFromPaise(initial.maturity_value_paise)
        }
      />
    </ModuleActionForm>
  );
}

export function ExpenseFundInterestForm({
  funds,
  deposits,
  interestEntries,
  record,
  action = saveExpenseFundInterestAction,
}: {
  funds: readonly ExpenseFund[];
  deposits: readonly ExpenseFixedDeposit[];
  interestEntries: readonly {
    entry_id: string;
    voucher_no: string;
    entry_date: string;
    counterparty: string;
    amount_paise: number;
  }[];
  record?: ExpenseFundInterestRecord;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={
        record ? t('Save Interest Record') : t('Add Interest Record')
      }
      input={(data) => ({
        recordId: record?.id ?? null,
        fundId: data.get('fundId'),
        fixedDepositId: data.get('fixedDepositId') || null,
        incomeEntryId: data.get('incomeEntryId') || null,
        sourceLabel: data.get('sourceLabel'),
        periodFrom: data.get('periodFrom'),
        periodTo: data.get('periodTo'),
        grossInterestRupees: data.get('grossInterestRupees') || null,
        taxWithheldRupees: data.get('taxWithheldRupees') || null,
        actualCreditRupees: data.get('actualCreditRupees') || null,
        averageBalanceRupees: data.get('averageBalanceRupees') || null,
        note: data.get('note') || null,
        expectedUpdatedAt: record?.updated_at ?? null,
      })}
    >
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
      <SelectInput
        id={`${id}-deposit`}
        label={t('Source Fixed Deposit, If Any')}
        name="fixedDepositId"
        defaultValue={record?.fixed_deposit_id ?? ''}
        options={[
          { value: '', label: t('Other Interest Source') },
          ...deposits.map((deposit) => ({
            value: deposit.id,
            label: `${deposit.bank_name} · ${deposit.fund_name}`,
          })),
        ]}
      />
      <TextInput
        id={`${id}-source`}
        label={t('Interest Source')}
        name="sourceLabel"
        required
        maxLength={120}
        defaultValue={record?.source_label ?? ''}
      />
      <TextInput
        id={`${id}-from`}
        label={t('Period Start')}
        name="periodFrom"
        type="date"
        required
        defaultValue={record?.period_from ?? ''}
      />
      <TextInput
        id={`${id}-to`}
        label={t('Period End')}
        name="periodTo"
        type="date"
        required
        defaultValue={record?.period_to ?? ''}
      />
      <AmountInput
        id={`${id}-gross`}
        label={t('Bank-reported Gross Interest')}
        name="grossInterestRupees"
        defaultValue={
          record?.gross_interest_paise === null ||
          record?.gross_interest_paise === undefined
            ? ''
            : rupeesFromPaise(record.gross_interest_paise)
        }
      />
      <AmountInput
        id={`${id}-tds`}
        label={t('Tax Withheld, TDS')}
        name="taxWithheldRupees"
        defaultValue={
          record?.tax_withheld_paise === null ||
          record?.tax_withheld_paise === undefined
            ? ''
            : rupeesFromPaise(record.tax_withheld_paise)
        }
      />
      <AmountInput
        id={`${id}-credit`}
        label={t('Bank-reported Actual Credit')}
        name="actualCreditRupees"
        defaultValue={
          record?.actual_credit_paise === null ||
          record?.actual_credit_paise === undefined
            ? ''
            : rupeesFromPaise(record.actual_credit_paise)
        }
      />
      <AmountInput
        id={`${id}-average`}
        label={t('Bank-provided Average Balance')}
        name="averageBalanceRupees"
        defaultValue={
          record?.average_balance_paise === null ||
          record?.average_balance_paise === undefined
            ? ''
            : rupeesFromPaise(record.average_balance_paise)
        }
        helpText={t('Leave blank when the bank did not provide it.')}
      />
      <SelectInput
        id={`${id}-income`}
        label={t('Linked Accounts Interest Income')}
        name="incomeEntryId"
        defaultValue={record?.income_entry_id ?? ''}
        options={[
          { value: '', label: t('Not Linked Yet') },
          ...interestEntries.map((entry) => ({
            value: entry.entry_id,
            label: `${entry.voucher_no} · ${entry.counterparty}`,
          })),
        ]}
      />
      <TextAreaInput
        id={`${id}-note`}
        label={t('Notes')}
        name="note"
        maxLength={2000}
        defaultValue={record?.note ?? ''}
      />
    </ModuleActionForm>
  );
}
