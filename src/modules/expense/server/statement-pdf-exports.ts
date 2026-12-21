// Render P41 statements, position and non-statutory AGM draft PDFs.
import {
  formatBillingDate,
  formatBillingPeriod,
} from '@/modules/billing/server/format';
import type {
  ExpenseAgmDraft,
  ExpenseAudit,
  ExpenseFinancialPosition,
  ExpenseMultiYear,
  ExpenseStatements,
} from '@/modules/expense/schemas/report-validation';
import { formatSignedRupees, incomeSourceLabel } from './export-format';
import { expensePdfWriter, line, paragraph, section } from './pdf-writer';
import type { ExpenseCloseReview } from '@/modules/expense/schemas/close-review';
export async function expenseStatementsPdf(
  societyName: string,
  statements: ExpenseStatements,
): Promise<Uint8Array> {
  const { document, writer } = await expensePdfWriter(
    `${societyName} statements`,
    societyName,
  );
  line(
    writer,
    `Financial statements, ${formatBillingDate(statements.from)} to ${formatBillingDate(statements.to)}`,
  );
  section(writer, 'Receipts and payments');
  line(
    writer,
    'Opening money held',
    formatSignedRupees(statements.opening_money_paise),
  );
  line(
    writer,
    'Opening balances of accounts added',
    formatSignedRupees(statements.accounts_added_opening_paise),
  );
  line(writer, 'Receipts', formatSignedRupees(statements.receipts_paise));
  line(writer, 'Payments', formatSignedRupees(statements.payments_paise));
  line(
    writer,
    'Held amenity deposit receipts (included in receipts)',
    formatSignedRupees(statements.held_deposit_receipts_paise),
  );
  line(
    writer,
    'Held amenity deposit refunds (included in payments)',
    formatSignedRupees(statements.held_deposit_refunds_paise),
  );
  line(
    writer,
    'Retained deposit income (non-cash)',
    formatSignedRupees(statements.retained_deposit_income_paise),
  );
  line(
    writer,
    'Closing money held',
    formatSignedRupees(statements.closing_money_paise),
    { bold: true },
  );
  if (!statements.identity_matches)
    line(writer, 'Attention: the statement totals do not reconcile.', '', {
      bold: true,
    });
  for (let start = 0; start < statements.months.length; start += 6) {
    section(writer, `Month by head — ${start / 6 + 1}`);
    for (const month of statements.months.slice(start, start + 6)) {
      line(writer, formatBillingPeriod(month.month), '', { bold: true });
      for (const head of month.heads)
        line(
          writer,
          `${head.kind === 'receipt' ? 'Receipt' : 'Payment'}: ${
            head.kind === 'receipt' ? incomeSourceLabel(head.label) : head.label
          }`,
          formatSignedRupees(head.amount_paise),
        );
      if (month.heads.length === 0) line(writer, 'No movements in this month.');
    }
  }
  return document.save();
}

export async function expenseFinancialPositionPdf(
  societyName: string,
  position: ExpenseFinancialPosition,
): Promise<Uint8Array> {
  const { document, writer } = await expensePdfWriter(
    `${societyName} financial position`,
    societyName,
  );
  line(writer, 'Financial position summary — not a balance sheet');
  line(writer, `As at ${formatBillingDate(position.as_of)}`);
  section(writer, 'Accounts');
  for (const row of position.accounts)
    line(
      writer,
      `${row.account} (${row.account_type}${row.active ? '' : ', inactive'})`,
      row.balance_paise === null
        ? 'Not available'
        : formatSignedRupees(row.balance_paise),
    );
  line(
    writer,
    'Accounts total',
    formatSignedRupees(position.accounts_total_paise),
    { bold: true },
  );
  if (position.funds_enabled) {
    section(writer, 'Funds');
    for (const fund of position.funds)
      line(writer, fund.fund, formatSignedRupees(fund.balance_paise));
    line(
      writer,
      'Unallocated',
      position.unallocated_paise === null
        ? 'Not available'
        : formatSignedRupees(position.unallocated_paise),
    );
  }
  section(writer, 'Amounts owed');
  line(
    writer,
    'Member dues still owed',
    position.member_dues_paise === null
      ? 'Not available'
      : formatSignedRupees(position.member_dues_paise),
  );
  line(
    writer,
    'Unpaid vendor bills',
    position.vendor_bills_paise === null
      ? 'Not available'
      : formatSignedRupees(position.vendor_bills_paise),
  );
  section(writer, 'Fixed deposits — not added to totals');
  for (const deposit of position.fixed_deposits)
    line(
      writer,
      `${deposit.bank_name}${deposit.reference ? ` (${deposit.reference})` : ''}, matures ${formatBillingDate(deposit.maturity_on)}`,
      deposit.principal_paise === null
        ? 'Not available'
        : formatSignedRupees(deposit.principal_paise),
    );
  if (position.fixed_deposits.length === 0)
    line(writer, 'No fixed deposits recorded.');
  return document.save();
}

export async function expenseAgmDraftPdf(
  societyName: string,
  statements: ExpenseStatements,
  position: ExpenseFinancialPosition,
  comparison: ExpenseMultiYear,
  audit: ExpenseAudit,
  draft: ExpenseAgmDraft,
): Promise<Uint8Array> {
  const { document, writer } = await expensePdfWriter(
    `${societyName} AGM draft`,
    societyName,
  );
  line(writer, 'Draft — not a statutory report', '', { bold: true });
  line(writer, `Financial year starting ${draft.financial_year_start}`);
  if (draft.sections.finances) {
    section(writer, "Year's finances");
    line(writer, 'Receipts', formatSignedRupees(statements.receipts_paise));
    line(writer, 'Payments', formatSignedRupees(statements.payments_paise));
    line(
      writer,
      'Opening / closing money held',
      `${formatSignedRupees(statements.opening_money_paise)} / ${formatSignedRupees(statements.closing_money_paise)}`,
    );
  }
  if (draft.sections.comparison) {
    section(writer, 'Multi-year comparison');
    for (const year of comparison.years)
      line(
        writer,
        `${year.financial_year_start}${year.is_current ? ' (year to date)' : year.part_year ? ' (part year)' : ''}`,
        year.not_available
          ? 'Not available'
          : `${formatSignedRupees(year.income_paise)} income / ${formatSignedRupees(year.expense_paise)} expenditure`,
      );
  }
  if (draft.sections.funds) {
    section(writer, 'Funds');
    for (const fund of position.funds)
      line(writer, fund.fund, formatSignedRupees(fund.balance_paise));
    if (!position.funds_enabled) line(writer, 'Fund tracking is not active.');
  }
  if (draft.sections.audit) {
    section(writer, 'Audit status');
    paragraph(
      writer,
      `Recorded opinion: ${audit.year?.opinion_text ?? 'Not recorded'}`,
    );
    for (const check of audit.checks)
      line(
        writer,
        check.detail,
        check.status === 'pass' ? 'Pass' : 'Attention',
      );
  }
  if (draft.sections.position) {
    section(writer, 'Financial position at year end');
    line(
      writer,
      'Accounts total',
      formatSignedRupees(position.accounts_total_paise),
    );
    line(
      writer,
      'Member dues and vendor bills',
      `${
        position.member_dues_paise === null
          ? 'Not available'
          : formatSignedRupees(position.member_dues_paise)
      } / ${
        position.vendor_bills_paise === null
          ? 'Not available'
          : formatSignedRupees(position.vendor_bills_paise)
      }`,
    );
  }
  if (draft.sections.written)
    for (const written of draft.draft?.written_sections ?? []) {
      section(writer, written.title);
      for (const bodyParagraph of written.body.split(/\n+/))
        paragraph(writer, bodyParagraph);
    }
  return document.save();
}

export async function expenseCloseReviewPdf(
  societyName: string,
  review: ExpenseCloseReview,
): Promise<Uint8Array> {
  const { document, writer } = await expensePdfWriter(
    `${societyName} private bank review`,
    societyName,
  );
  line(writer, 'Private bank and month review — not a certification', '', {
    bold: true,
  });
  line(writer, `Period ${review.period_start} to ${review.period_end}`);
  line(writer, `Review revision ${review.revision}`);
  line(writer, `Status: ${review.status.replaceAll('_', ' ')}`);
  line(writer, `Reviewed at ${review.reviewed_at} by ${review.reviewed_by}`);
  if (review.invalidated_at)
    line(
      writer,
      `Invalidated at ${review.invalidated_at}: ${review.invalidation_reason ?? ''}`,
    );
  section(writer, 'Exceptions and explanations');
  if (review.exceptions.length === 0) line(writer, 'No unresolved exceptions.');
  for (const exception of review.exceptions) {
    line(writer, exception.label);
    if (exception.amount_paise !== undefined)
      line(
        writer,
        'Signed difference',
        formatSignedRupees(exception.amount_paise),
      );
  }
  for (const [key, explanation] of Object.entries(review.explanations))
    paragraph(writer, `${key}: ${explanation}`);
  section(writer, 'Frozen source and voucher index');
  const cutoff = review.frozen_inputs.voucher_cutoff;
  if (Array.isArray(cutoff)) {
    for (const voucher of cutoff) line(writer, 'Voucher', String(voucher));
  } else {
    line(writer, 'Voucher index is included in the reviewed schedule.');
  }
  paragraph(
    writer,
    'This pack contains reviewed controls and voucher references only. It contains no raw statement, password, attachment or unreviewed source line.',
  );
  return document.save();
}
