// Share Accounts export labels, signed-money text and file names.
import { rupeesFromPaise } from '@/modules/billing/schemas/validation';
import type { ExpenseEntry } from '@/modules/expense/schemas/book-read-validation';
export function formatSignedRupees(paise: number): string {
  return `${paise < 0 ? '-' : ''}Rs. ${rupeesFromPaise(Math.abs(paise))}`;
}

const INCOME_LABELS: Record<string, string> = {
  billing: 'Maintenance Collections',
  donation: 'Donations',
  interest: 'Interest',
  other: 'Other Income',
};
export function incomeSourceLabel(source: string): string {
  return INCOME_LABELS[source] ?? source;
}
const SOURCE_LABELS: Record<ExpenseEntry['source'], string> = {
  expense: 'Expense',
  income: 'Income',
  billing_payment: 'Maintenance Collection',
  reversal: 'Reversal',
  transfer: 'Transfer',
  amenity_deposit: 'Held Amenity Deposit',
};
export function entrySourceLabel(source: ExpenseEntry['source']): string {
  return SOURCE_LABELS[source];
}

export function expenseExportFileName(
  from: string,
  to: string,
  format: 'csv' | 'pdf',
): string {
  return `homeish-accounts-${from}-to-${to}.${format}`;
}
