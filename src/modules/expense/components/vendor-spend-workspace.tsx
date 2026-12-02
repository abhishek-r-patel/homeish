// Load the P42 vendor-spend data and compose filters, rows and mappings.
import { Card, StatTile } from '@/components/ui/data-display';
import { ExpenseNav } from '@/modules/expense/components/nav';
import { VendorSpendMappingsSection } from '@/modules/expense/components/vendor-spend-mappings-section';
import { VendorSpendRowsSection } from '@/modules/expense/components/vendor-spend-rows-section';
import {
  getExpenseVendorSpend,
  getExpenseWorkspace,
} from '@/modules/expense/server/book-read-operations';
import { expenseRangeOrDefault } from '@/modules/expense/schemas/book-read-validation';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
} from '@/core/i18n/format';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
const fieldClass =
  'min-h-12 min-w-0 rounded-md border border-rule-strong bg-surface px-space-3';

export async function ExpenseVendorSpendWorkspace({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    categoryId?: string;
    group?: string;
    costNature?: string;
  }>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const search = await searchParams;
  const workspace = await getExpenseWorkspace();
  const range = expenseRangeOrDefault(search, workspace.today);
  const input = {
    ...range,
    categoryId: search.categoryId || null,
    group: search.group || null,
    costNature: search.costNature || null,
  };
  const report = await getExpenseVendorSpend(input);
  const query = new URLSearchParams({
    from: report.from,
    to: report.to,
    report: 'vendor_spend',
    format: 'csv',
  });
  if (search.categoryId) query.set('categoryId', search.categoryId);
  if (search.group) query.set('group', search.group);
  if (search.costNature) query.set('costNature', search.costNature);
  const pdfQuery = new URLSearchParams(query);
  pdfQuery.set('format', 'pdf');
  const groups = Array.from(
    new Set(
      report.categories.flatMap((category) =>
        category.detail_group ? [category.detail_group] : [],
      ),
    ),
  ).sort((left, right) => left.localeCompare(right));
  const formatDate = (value: string) =>
    formatLocalizedDate(new Date(`${value}T00:00:00.000Z`), locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });

  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <h1 className="text-title font-semibold">{t('Vendor spend')}</h1>
      <ExpenseNav
        current="vendor-spend"
        canManage={workspace.can_manage}
        locale={locale}
      />
      <Card title={t('Report filters')}>
        <form
          method="get"
          className="grid min-w-0 gap-space-3 medium:grid-cols-3"
        >
          <label className="grid min-w-0 gap-space-1">
            {t('From')}
            <input
              className={fieldClass}
              type="date"
              name="from"
              required
              defaultValue={report.from}
            />
          </label>
          <label className="grid min-w-0 gap-space-1">
            {t('To')}
            <input
              className={fieldClass}
              type="date"
              name="to"
              required
              defaultValue={report.to}
            />
          </label>
          <label className="grid min-w-0 gap-space-1">
            {t('Category')}
            <select
              className={fieldClass}
              name="categoryId"
              defaultValue={search.categoryId ?? ''}
            >
              <option value="">{t('All categories')}</option>
              {report.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-space-1">
            {t('Group')}
            <select
              className={fieldClass}
              name="group"
              defaultValue={search.group ?? ''}
            >
              <option value="">{t('All groups')}</option>
              {groups.map((group) => (
                <option key={group}>{group}</option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-space-1">
            {t('Cost nature')}
            <select
              className={fieldClass}
              name="costNature"
              defaultValue={search.costNature ?? ''}
            >
              <option value="">{t('All cost types')}</option>
              <option value="fixed">{t('Fixed')}</option>
              <option value="variable">{t('Variable')}</option>
              <option value="periodic">{t('Periodic')}</option>
            </select>
          </label>
          <button
            type="submit"
            className="min-h-12 self-end rounded-md border border-rule px-space-3"
          >
            {t('Show report')}
          </button>
        </form>
        <p className="mt-space-3 text-caption text-ink-muted">
          {t(
            '{from} to {to}. Ranges can cover up to 24 months. Transfers and income are excluded.',
            { from: formatDate(report.from), to: formatDate(report.to) },
          )}
        </p>
        <div className="mt-space-3 flex flex-wrap gap-space-4">
          <a
            className="text-brand underline"
            href={`/api/expense/export?${query}`}
          >
            {t('Download CSV')}
          </a>
          <a
            className="text-brand underline"
            href={`/api/expense/export?${pdfQuery}`}
          >
            {t('Download PDF')}
          </a>
        </div>
      </Card>

      <div className="grid gap-space-3 medium:grid-cols-3">
        <StatTile
          label={t('Filtered expenditure')}
          value={formatLocalizedCurrency(report.total_expense_paise, locale)}
        />
        <StatTile
          label={t('Accounts expenditure')}
          value={formatLocalizedCurrency(report.accounts_expense_paise, locale)}
        />
        <StatTile
          label={t('Reconciliation')}
          value={
            report.reconciles_to_accounts ? t('Matches') : t('Needs review')
          }
        />
      </div>

      <VendorSpendRowsSection locale={locale} report={report} />
      <VendorSpendMappingsSection
        locale={locale}
        report={report}
        workspace={workspace}
      />
    </section>
  );
}
