// Render the P16 income, expenditure and book-entry PDF report.
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  formatBillingDate,
  formatBillingPeriod,
} from '@/modules/billing/server/format';
import { pdfSafeText } from '@/modules/billing/server/documents';
import type {
  ExpenseEntry,
  ExpenseReport,
} from '@/modules/expense/schemas/book-read-validation';
import {
  entrySourceLabel,
  formatSignedRupees,
  incomeSourceLabel,
} from './export-format';
import {
  line,
  MARGIN,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  section,
  type Writer,
} from './pdf-writer';
export async function expenseReportPdf(
  societyName: string,
  report: ExpenseReport,
  entries: ExpenseEntry[],
): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.setTitle(pdfSafeText(`${societyName} accounts`));
  document.setProducer('Homeish');
  document.setCreator('Homeish');
  const writer: Writer = {
    document,
    page: document.addPage([PAGE_WIDTH, PAGE_HEIGHT]),
    font: await document.embedFont(StandardFonts.Helvetica),
    bold: await document.embedFont(StandardFonts.HelveticaBold),
    y: PAGE_HEIGHT - MARGIN,
  };
  line(writer, societyName, '', { bold: true, size: 16 });
  line(
    writer,
    `Income and expenditure, ${formatBillingDate(report.from)} to ${formatBillingDate(report.to)}`,
  );
  section(writer, 'Summary');
  line(writer, 'Income', formatSignedRupees(report.income_paise));
  line(writer, 'Expenses', formatSignedRupees(report.expense_paise));
  line(
    writer,
    'Surplus or deficit',
    formatSignedRupees(report.income_paise - report.expense_paise),
    { bold: true },
  );
  if (report.outstanding_dues_paise !== null)
    line(
      writer,
      'Maintenance dues outstanding',
      formatSignedRupees(report.outstanding_dues_paise),
    );
  section(writer, 'By month');
  for (const month of report.months)
    line(
      writer,
      formatBillingPeriod(month.month),
      `In ${formatSignedRupees(month.income_paise)}   Out ${formatSignedRupees(month.expense_paise)}   Net ${formatSignedRupees(month.net_paise)}   FY to date ${formatSignedRupees(month.cumulative_net_paise)}`,
    );
  section(writer, 'Expenses by category');
  for (const row of report.categories)
    line(writer, row.category, formatSignedRupees(row.expense_paise));
  section(writer, 'Income by source');
  for (const row of report.income_sources)
    line(
      writer,
      incomeSourceLabel(row.source),
      formatSignedRupees(row.income_paise),
    );
  section(writer, `Balances on ${formatBillingDate(report.to)}`);
  for (const row of report.balances)
    line(
      writer,
      `${row.account} (${row.account_type}${row.active ? '' : ', inactive'})`,
      formatSignedRupees(row.balance_paise),
    );
  section(writer, 'Book entries');
  for (const entry of [...entries].reverse())
    line(
      writer,
      `${entry.entry_date}  ${entry.voucher_no}  ${entry.account_name}  ${entrySourceLabel(entry.source)}  ${entry.counterparty}`,
      `${entry.direction === 'in' ? '+' : '-'}${formatSignedRupees(entry.amount_paise)}`,
    );
  if (entries.length === 0) line(writer, 'No entries in this period.');
  return document.save();
}
