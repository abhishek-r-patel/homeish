// Load the P41 statement data and compose module-owned report sections.
import { ExpenseNav } from '@/modules/expense/components/nav';
import { StatementComparisonSection } from '@/modules/expense/components/statement-comparison-section';
import { StatementHeadsSection } from '@/modules/expense/components/statement-heads-section';
import { StatementPeriodSection } from '@/modules/expense/components/statement-period-section';
import { StatementPositionSection } from '@/modules/expense/components/statement-position-section';
import {
  getExpenseFinancialPosition,
  getExpenseMultiYear,
  getExpenseStatements,
  getExpenseWorkspace,
} from '@/modules/expense/server/book-read-operations';
import { expenseRangeOrDefault } from '@/modules/expense/schemas/book-read-validation';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';
import { z } from 'zod';
export async function ExpenseStatementsWorkspace({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; asOf?: string }>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const search = await searchParams;
  const workspace = await getExpenseWorkspace();
  const range = expenseRangeOrDefault(search, workspace.today);
  const asOf = z.iso.date().safeParse(search.asOf);
  const positionDate = asOf.success
    ? asOf.data > workspace.today
      ? workspace.today
      : asOf.data
    : workspace.today;
  const [statements, position, comparison] = await Promise.all([
    getExpenseStatements(range),
    getExpenseFinancialPosition(positionDate),
    getExpenseMultiYear(),
  ]);
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <h1 className="text-title font-semibold">{t('Accounts statements')}</h1>
      <ExpenseNav
        current="statements"
        canManage={workspace.can_manage}
        locale={locale}
      />
      <StatementPeriodSection
        locale={locale}
        range={range}
        statements={statements}
      />
      <StatementHeadsSection locale={locale} statements={statements} />
      <StatementPositionSection
        locale={locale}
        position={position}
        positionDate={positionDate}
        range={range}
        today={workspace.today}
      />
      <StatementComparisonSection
        comparison={comparison}
        locale={locale}
      />{' '}
    </section>
  );
}
