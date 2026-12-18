// Download the authorized cash and bank book as CSV or a summary PDF.
import { z } from 'zod';
import { runDownloadRoute } from '@/core/files/download';
import { parseModuleInput } from '@/core/db/validated-rpc';
import {
  exportExpenseAgmDraft,
  exportExpenseEntries,
  exportExpenseFinancialPosition,
  exportExpenseStatements,
  exportExpenseVendorSpend,
} from '@/modules/expense/server/export-operations';
import { exportExpenseFundReconciliation } from '@/modules/expense/server/fund-report-operations';
import { exportExpenseBudget } from '@/modules/expense/server/budget-operations';
import {
  expenseBudgetCsv,
  expenseCloseReviewCsv,
  expenseEntriesCsv,
  expenseStatementsCsv,
  expenseVendorSpendCsv,
} from '@/modules/expense/server/book-csv-exports';
import {
  expenseBudgetPdf,
  expenseVendorSpendPdf,
} from '@/modules/expense/server/business-pdf-exports';
import { expenseExportFileName } from '@/modules/expense/server/export-format';
import { expenseFundReconciliationCsv } from '@/modules/expense/server/fund-csv-exports';
import { expenseReportPdf } from '@/modules/expense/server/report-pdf-exports';
import {
  expenseAgmDraftPdf,
  expenseCloseReviewPdf,
  expenseFinancialPositionPdf,
  expenseStatementsPdf,
} from '@/modules/expense/server/statement-pdf-exports';
import { exportExpenseCloseReview } from '@/modules/expense/server/close-review-operations';

export async function GET(request: Request) {
  return runDownloadRoute(request, '/api/expense/export', async () => {
    const query = new URL(request.url).searchParams;
    const format = parseModuleInput(
      z.enum(['csv', 'pdf']),
      query.get('format'),
    );
    const reportKind = parseModuleInput(
      z.enum([
        'entries',
        'statements',
        'position',
        'agm',
        'vendor_spend',
        'budget',
        'fund_reconciliation',
        'review',
      ]),
      query.get('report') ?? 'entries',
    );
    if (reportKind === 'review') {
      const { review, societyName } = await exportExpenseCloseReview(
        query.get('reviewId'),
        format,
      );
      return {
        contentType:
          format === 'csv' ? 'text/csv; charset=utf-8' : 'application/pdf',
        fileName: `homeish-bank-review-${review.period_start}-r${review.revision}.${format}`,
        body:
          format === 'csv'
            ? expenseCloseReviewCsv(review)
            : await expenseCloseReviewPdf(societyName, review),
      };
    }
    if (reportKind === 'statements') {
      const { statements, societyName } = await exportExpenseStatements({
        from: query.get('from'),
        to: query.get('to'),
      });
      return {
        contentType:
          format === 'csv' ? 'text/csv; charset=utf-8' : 'application/pdf',
        fileName: `homeish-statements-${statements.from}-to-${statements.to}.${format}`,
        body:
          format === 'csv'
            ? expenseStatementsCsv(statements)
            : await expenseStatementsPdf(societyName, statements),
      };
    }
    if (reportKind === 'position') {
      parseModuleInput(z.literal('pdf'), format);
      const { position, societyName } = await exportExpenseFinancialPosition(
        query.get('asOf'),
      );
      return {
        contentType: 'application/pdf',
        fileName: `homeish-financial-position-${position.as_of}.pdf`,
        body: await expenseFinancialPositionPdf(societyName, position),
      };
    }
    if (reportKind === 'agm') {
      parseModuleInput(z.literal('pdf'), format);
      const exported = await exportExpenseAgmDraft(
        query.get('financialYearStart'),
      );
      return {
        contentType: 'application/pdf',
        fileName: `homeish-agm-draft-${exported.draft.financial_year_start}.pdf`,
        body: await expenseAgmDraftPdf(
          exported.societyName,
          exported.statements,
          exported.position,
          exported.comparison,
          exported.audit,
          exported.draft,
        ),
      };
    }
    if (reportKind === 'vendor_spend') {
      const { report, societyName } = await exportExpenseVendorSpend({
        from: query.get('from'),
        to: query.get('to'),
        categoryId: query.get('categoryId'),
        group: query.get('group'),
        costNature: query.get('costNature'),
      });
      return {
        contentType:
          format === 'csv' ? 'text/csv; charset=utf-8' : 'application/pdf',
        fileName: `homeish-vendor-spend-${report.from}-to-${report.to}.${format}`,
        body:
          format === 'csv'
            ? expenseVendorSpendCsv(report)
            : await expenseVendorSpendPdf(societyName, report),
      };
    }
    if (reportKind === 'budget') {
      const { report, societyName } = await exportExpenseBudget({
        financialYear: query.get('financialYear'),
        asOf: query.get('asOf'),
      });
      return {
        contentType:
          format === 'csv' ? 'text/csv; charset=utf-8' : 'application/pdf',
        fileName: `homeish-budget-${report.financial_year}-${report.as_of}.${format}`,
        body:
          format === 'csv'
            ? expenseBudgetCsv(report)
            : await expenseBudgetPdf(societyName, report),
      };
    }
    if (reportKind === 'fund_reconciliation') {
      parseModuleInput(z.literal('csv'), format);
      const report = await exportExpenseFundReconciliation(query.get('month'));
      return {
        contentType: 'text/csv; charset=utf-8',
        fileName: `homeish-fund-reconciliation-${report.month}.csv`,
        body: expenseFundReconciliationCsv(report),
      };
    }
    const { rows, report, societyName } = await exportExpenseEntries({
      from: query.get('from'),
      to: query.get('to'),
    });
    const fileName = expenseExportFileName(report.from, report.to, format);
    return format === 'csv'
      ? {
          contentType: 'text/csv; charset=utf-8',
          fileName,
          body: expenseEntriesCsv(rows),
        }
      : {
          contentType: 'application/pdf',
          fileName,
          body: await expenseReportPdf(societyName, report, rows),
        };
  });
}
