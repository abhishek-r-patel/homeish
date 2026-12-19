// Render P16/P41/P42 Accounts, statement, vendor and budget CSV exports.
import { toCsv } from '@/core/csv/serialize';
import { rupeesFromPaise } from '@/modules/billing/schemas/validation';
import type { ExpenseEntry } from '@/modules/expense/schemas/book-read-validation';
import type { ExpenseStatements } from '@/modules/expense/schemas/report-validation';
import type { ExpenseVendorSpend } from '@/modules/expense/schemas/vendor-savings-validation';
import type { ExpenseBudgetReport as BudgetReport } from '@/modules/expense/schemas/budget-read-validation';
import { entrySourceLabel, incomeSourceLabel } from './export-format';
import type { ExpenseCloseReview } from '@/modules/expense/schemas/close-review';
export function expenseEntriesCsv(rows: ExpenseEntry[]): string {
  return toCsv(
    [
      'Date',
      'Voucher',
      'Account',
      'Type',
      'Category or income',
      'Counterparty',
      'Reference',
      'Description',
      'In (Rs.)',
      'Out (Rs.)',
      'Reverses entry',
      'Entry',
    ],
    rows.map((row) => [
      row.entry_date,
      row.voucher_no,
      row.account_name,
      entrySourceLabel(row.source),
      row.category_name ??
        (row.source === 'billing_payment'
          ? incomeSourceLabel('billing')
          : row.income_kind
            ? incomeSourceLabel(row.income_kind)
            : ''),
      row.counterparty,
      row.reference,
      row.description,
      row.direction === 'in' ? rupeesFromPaise(row.amount_paise) : '',
      row.direction === 'out' ? rupeesFromPaise(row.amount_paise) : '',
      row.reverses_entry_id,
      row.id,
    ]),
  );
}

export function expenseStatementsCsv(statements: ExpenseStatements): string {
  const rows: string[][] = [
    ['View', 'Period', 'Head', 'Amount (Rs.)'],
    [
      'Receipts and payments',
      statements.from,
      'Opening money held',
      rupeesFromPaise(statements.opening_money_paise),
    ],
    [
      'Receipts and payments',
      statements.from,
      'Opening balances of accounts added',
      rupeesFromPaise(statements.accounts_added_opening_paise),
    ],
    [
      'Receipts and payments',
      `${statements.from} to ${statements.to}`,
      'Receipts',
      rupeesFromPaise(statements.receipts_paise),
    ],
    [
      'Receipts and payments',
      `${statements.from} to ${statements.to}`,
      'Payments',
      rupeesFromPaise(statements.payments_paise),
    ],
    [
      'Held deposit detail (included in cash movements)',
      `${statements.from} to ${statements.to}`,
      'Amenity deposit receipts',
      rupeesFromPaise(statements.held_deposit_receipts_paise),
    ],
    [
      'Held deposit detail (included in cash movements)',
      `${statements.from} to ${statements.to}`,
      'Amenity deposit refunds',
      rupeesFromPaise(statements.held_deposit_refunds_paise),
    ],
    [
      'Non-cash reclassification',
      `${statements.from} to ${statements.to}`,
      'Retained amenity deposit income',
      rupeesFromPaise(statements.retained_deposit_income_paise),
    ],
    [
      'Receipts and payments',
      statements.to,
      'Closing money held',
      rupeesFromPaise(statements.closing_money_paise),
    ],
  ];
  for (const row of statements.receipt_heads)
    rows.push([
      'Receipt head',
      `${statements.from} to ${statements.to}`,
      incomeSourceLabel(row.label),
      rupeesFromPaise(row.amount_paise),
    ]);
  for (const row of statements.payment_heads)
    rows.push([
      'Payment head',
      `${statements.from} to ${statements.to}`,
      row.label,
      rupeesFromPaise(row.amount_paise),
    ]);
  for (const month of statements.months)
    for (const head of month.heads)
      rows.push([
        'Month by head',
        month.month,
        `${head.kind === 'receipt' ? 'Receipt' : 'Payment'}: ${
          head.kind === 'receipt' ? incomeSourceLabel(head.label) : head.label
        }`,
        rupeesFromPaise(head.amount_paise),
      ]);
  return toCsv(rows[0], rows.slice(1));
}

export function expenseVendorSpendCsv(report: ExpenseVendorSpend): string {
  return toCsv(
    [
      'Vendor or payee',
      'Linked vendor',
      'Actual spend (Rs.)',
      'Share (%)',
      'High share',
      'Active months',
      'Average per active month (Rs.)',
      'Approved quotes, not payments (Rs.)',
      'Accounts total (Rs.)',
    ],
    report.rows.map((row) => [
      row.vendor_name ?? row.payee ?? '',
      row.vendor_id ? 'Yes' : 'No',
      rupeesFromPaise(row.total_paise),
      (row.share_bp / 100).toFixed(1),
      row.high_share ? 'Reporting signal' : '',
      row.active_months,
      rupeesFromPaise(row.average_per_active_month_paise),
      row.approved_quote_paise === null
        ? ''
        : rupeesFromPaise(row.approved_quote_paise),
      rupeesFromPaise(report.accounts_expense_paise),
    ]),
  );
}

export function expenseBudgetCsv(report: BudgetReport): string {
  const rows: string[][] = [
    [
      'Section',
      'Month',
      'Head',
      'Original budget (Rs.)',
      'Changes (Rs.)',
      'Current budget (Rs.)',
      'Plan to date (Rs.)',
      'Actual to date (Rs.)',
      'Difference (Rs.)',
      'Burn rate / used (%)',
      'Warning',
      'Projected year-end (Rs.)',
      'Projected overrun (Rs.)',
      'Projection',
      'Money in (Rs.)',
      'Money out (Rs.)',
      'Net (Rs.)',
      'Running net (Rs.)',
      'Estimate',
    ],
  ];
  for (const row of report.summary)
    rows.push([
      'Summary',
      report.as_of,
      row.name,
      rupeesFromPaise(row.original_paise),
      rupeesFromPaise(row.changes_paise),
      rupeesFromPaise(row.current_paise),
      rupeesFromPaise(row.plan_to_date_paise),
      rupeesFromPaise(row.actual_to_date_paise),
      `${row.difference_label}: ${rupeesFromPaise(row.difference_paise)}`,
      row.burn_rate_bp === null
        ? 'Not available'
        : (row.burn_rate_bp / 100).toFixed(2),
      row.warning === 'on_track'
        ? 'On track'
        : row.warning === 'watch'
          ? 'Watch'
          : row.warning === 'over_plan'
            ? 'Over plan'
            : 'Not available',
      row.projected_year_end_paise === null
        ? 'Not available'
        : rupeesFromPaise(row.projected_year_end_paise),
      row.projected_overrun_paise === null
        ? ''
        : rupeesFromPaise(row.projected_overrun_paise),
      row.projection_available
        ? report.as_of === report.to
          ? 'Actual'
          : 'Estimate'
        : 'Not available',
      '',
      '',
      '',
      '',
      '',
    ]);
  for (const month of report.months)
    for (const head of month.heads)
      rows.push([
        'Month by head',
        month.month,
        head.name,
        '',
        '',
        rupeesFromPaise(head.budget_paise),
        '',
        rupeesFromPaise(head.actual_paise),
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
      ]);
  for (const month of report.cash_flow)
    rows.push([
      'Cash flow',
      month.month,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      rupeesFromPaise(month.money_in_paise),
      rupeesFromPaise(month.money_out_paise),
      rupeesFromPaise(month.net_paise),
      rupeesFromPaise(month.running_paise),
      month.is_estimate ? 'Estimate' : '',
    ]);
  return toCsv(rows[0], rows.slice(1));
}

export function expenseCloseReviewCsv(review: ExpenseCloseReview): string {
  const rows: string[][] = [
    [
      'Section',
      'Review ID',
      'Kind',
      'Period start',
      'Period end',
      'Revision',
      'Status',
      'Code or voucher',
      'Amount (Rs.)',
      'Explanation or result',
    ],
    [
      'Review',
      review.id,
      review.review_kind,
      review.period_start,
      review.period_end,
      String(review.revision),
      review.status,
      '',
      '',
      review.invalidated_at
        ? `Invalidated: ${review.invalidation_reason ?? ''}`
        : `Reviewed at ${review.reviewed_at} by ${review.reviewed_by}`,
    ],
  ];
  for (const exception of review.exceptions)
    rows.push([
      'Exception',
      review.id,
      review.review_kind,
      review.period_start,
      review.period_end,
      String(review.revision),
      review.status,
      exception.code,
      exception.amount_paise === undefined
        ? ''
        : rupeesFromPaise(exception.amount_paise),
      review.explanations[exception.code] ??
        review.explanations.general ??
        exception.label,
    ]);
  const vouchers = review.frozen_inputs.voucher_cutoff;
  if (Array.isArray(vouchers))
    for (const voucher of vouchers)
      rows.push([
        'Voucher index',
        review.id,
        review.review_kind,
        review.period_start,
        review.period_end,
        String(review.revision),
        review.status,
        String(voucher),
        '',
        '',
      ]);
  return toCsv(rows[0], rows.slice(1));
}
