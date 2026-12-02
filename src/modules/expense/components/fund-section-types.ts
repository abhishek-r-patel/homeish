// Share typed P40 fund workspace snapshots between extracted screen sections.
import {
  getExpenseBillingCollectionSuggestions,
  getExpenseFundActivity,
  getExpenseFundBillingMappings,
  getExpenseFunds,
  getExpenseWorkspace,
} from '@/modules/expense/server/book-read-operations';
import {
  getExpenseFixedDeposits,
  getExpenseFundCorpus,
  getExpenseFundInterestRecords,
  getExpenseFundTransfers,
  getExpenseFundWorks,
} from '@/modules/expense/server/fund-ledger-operations';
import {
  getExpenseFundReconciliation,
  getExpenseFundReport,
} from '@/modules/expense/server/fund-report-operations';

export type ExpenseFunds = Awaited<ReturnType<typeof getExpenseFunds>>;
export type ExpenseFundActivity = Awaited<
  ReturnType<typeof getExpenseFundActivity>
>;
export type ExpenseFundBillingMappings = Awaited<
  ReturnType<typeof getExpenseFundBillingMappings>
>;
export type ExpenseFundBillingSuggestions = Awaited<
  ReturnType<typeof getExpenseBillingCollectionSuggestions>
>;
export type ExpenseFixedDeposits = Awaited<
  ReturnType<typeof getExpenseFixedDeposits>
>;
export type ExpenseFundInterest = Awaited<
  ReturnType<typeof getExpenseFundInterestRecords>
>;
export type ExpenseFundReport = Awaited<
  ReturnType<typeof getExpenseFundReport>
>;
export type ExpenseFundReconciliationData = Awaited<
  ReturnType<typeof getExpenseFundReconciliation>
>;
export type ExpenseFundTransfers = Awaited<
  ReturnType<typeof getExpenseFundTransfers>
>;
export type ExpenseFundCorpus = Awaited<
  ReturnType<typeof getExpenseFundCorpus>
>;
export type ExpenseFundWorks = Awaited<ReturnType<typeof getExpenseFundWorks>>;
export type ExpenseAccountsWorkspace = Awaited<
  ReturnType<typeof getExpenseWorkspace>
>;
