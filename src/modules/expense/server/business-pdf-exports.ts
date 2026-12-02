// Render P42 vendor spend and budget PDF reports.
import {
  formatBillingDate,
  formatBillingPeriod,
} from '@/modules/billing/server/format';
import type { ExpenseVendorSpend } from '@/modules/expense/schemas/vendor-savings-validation';
import type { ExpenseBudgetReport as BudgetReport } from '@/modules/expense/schemas/budget-read-validation';
import { formatSignedRupees } from './export-format';
import { expensePdfWriter, line, paragraph, section } from './pdf-writer';
export async function expenseVendorSpendPdf(
  societyName: string,
  report: ExpenseVendorSpend,
): Promise<Uint8Array> {
  const { document, writer } = await expensePdfWriter(
    `${societyName} vendor spend`,
    societyName,
  );
  line(
    writer,
    `Vendor spend, ${formatBillingDate(report.from)} to ${formatBillingDate(report.to)}`,
  );
  line(
    writer,
    'Accounts expenditure',
    formatSignedRupees(report.accounts_expense_paise),
  );
  line(
    writer,
    'Filtered expenditure',
    formatSignedRupees(report.total_expense_paise),
  );
  paragraph(
    writer,
    'High share means 40% or more in this report. It is a reporting signal, not a finding. Approved quotes are not payments.',
  );
  for (const row of report.rows) {
    section(writer, row.vendor_name ?? row.payee ?? 'Unknown payee');
    line(
      writer,
      row.vendor_id ? 'Linked vendor' : 'Not linked to a vendor',
      formatSignedRupees(row.total_paise),
    );
    line(
      writer,
      `Share ${(row.share_bp / 100).toFixed(1)}%; ${row.active_months} active month(s)`,
      `Average ${formatSignedRupees(row.average_per_active_month_paise)}`,
    );
    if (row.high_share)
      line(writer, 'High share: reporting signal, not a finding.');
    if (row.approved_quote_paise !== null)
      line(
        writer,
        'Approved quotes, not payments',
        formatSignedRupees(row.approved_quote_paise),
      );
    for (const category of row.categories)
      line(
        writer,
        category.category_name,
        formatSignedRupees(category.amount_paise),
      );
  }
  if (report.rows.length === 0)
    line(writer, 'No posted expenditure matches this report.');
  return document.save();
}

export async function expenseBudgetPdf(
  societyName: string,
  report: BudgetReport,
): Promise<Uint8Array> {
  const { document, writer } = await expensePdfWriter(
    `${societyName} budget`,
    societyName,
  );
  line(
    writer,
    `Budget ${report.financial_year}-${report.financial_year + 1}, as of ${formatBillingDate(report.as_of)}`,
  );
  paragraph(
    writer,
    `Forecast method: ${report.forecast_method === 'average_3_months' ? `average of ${report.months_averaged} complete month(s)` : report.forecast_method === 'budget' ? 'budget' : 'none'}.`,
  );
  section(writer, 'Budget against actual');
  for (const row of report.summary) {
    line(
      writer,
      row.name,
      `${row.budgeted ? '' : 'Not budgeted · '}${row.difference_label} ${formatSignedRupees(row.difference_paise)}`,
    );
    paragraph(
      writer,
      `Current ${formatSignedRupees(row.current_paise)}. Plan to date ${formatSignedRupees(row.plan_to_date_paise)}. Actual to date ${formatSignedRupees(row.actual_to_date_paise)}. Burn rate ${row.burn_rate_bp === null ? 'Not available' : `${(row.burn_rate_bp / 100).toFixed(2)}%`}. Warning ${row.warning === 'on_track' ? 'On track' : row.warning === 'watch' ? 'Watch' : row.warning === 'over_plan' ? 'Over plan' : 'Not available'}.`,
    );
    if (row.projected_year_end_paise !== null)
      paragraph(
        writer,
        `Projected year-end ${formatSignedRupees(row.projected_year_end_paise)}. ${report.as_of === report.to ? 'Actual year total.' : 'Estimate.'}${row.projected_overrun_paise === null ? '' : ` Projected overrun ${formatSignedRupees(row.projected_overrun_paise)}.`}`,
      );
  }
  section(writer, 'Monthly cash flow');
  line(
    writer,
    'Opening money held',
    formatSignedRupees(report.opening_money_paise),
  );
  line(
    writer,
    'Opening balances of accounts added',
    formatSignedRupees(report.accounts_added_opening_paise),
  );
  for (const row of report.cash_flow)
    line(
      writer,
      `${formatBillingPeriod(row.month)}${row.is_estimate ? ' · Estimate' : ''}${row.forecast_available ? '' : ' · Not available'}`,
      `In ${formatSignedRupees(row.money_in_paise)} · Out ${formatSignedRupees(row.money_out_paise)} · Running ${formatSignedRupees(row.running_paise)}`,
    );
  return document.save();
}
