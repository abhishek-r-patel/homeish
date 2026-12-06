// Share account display choices and signed-money formatting across expense forms.
import { ExpenseAccount } from '@/modules/expense/schemas/book-read-validation';
import { rupeesFromPaise } from '@/modules/billing/schemas/validation';
import type { MessageValues } from '@/core/i18n/messages';

export const EXPENSE_PAYMENT_MODES = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank Transfer' },
  { value: 'upi', label: 'UPI' },
  { value: 'cheque', label: 'Cheque' },
];
export const EXPENSE_INCOME_KINDS = [
  { value: 'donation', label: 'Donation' },
  { value: 'interest', label: 'Interest' },
  { value: 'other', label: 'Other Income' },
];
export function expenseAccountOptions(
  accounts: readonly ExpenseAccount[],
  t: (source: string, values?: MessageValues) => string,
  includeDeposit = true,
) {
  return accounts
    .filter(
      (account) =>
        account.active &&
        (includeDeposit || account.account_type !== 'deposit'),
    )
    .map((account) => ({
      value: account.id,
      label: `${account.name} (${t(
        account.account_type === 'cash'
          ? 'Cash'
          : account.account_type === 'deposit'
            ? 'Deposit'
            : 'Bank',
      )})`,
    }));
}
export function expenseSignedRupees(paise: number) {
  return paise < 0 ? `-${rupeesFromPaise(-paise)}` : rupeesFromPaise(paise);
}
