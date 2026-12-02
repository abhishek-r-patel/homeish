// Render P42 payee-mapping suggestions and confirmed mappings.
import { Card } from '@/components/ui/data-display';
import {
  ExpensePayeeMappingForm,
  ExpensePayeeMappingRemoveForm,
} from '@/modules/expense/components/vendor-spend-controls';
import type {
  getExpenseVendorSpend,
  getExpenseWorkspace,
} from '@/modules/expense/server/book-read-operations';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

export function VendorSpendMappingsSection({
  locale,
  report,
  workspace,
}: {
  locale: Locale;
  report: Awaited<ReturnType<typeof getExpenseVendorSpend>>;
  workspace: Awaited<ReturnType<typeof getExpenseWorkspace>>;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      {report.vendor_enabled ? (
        <>
          <Card title={t('Payee mapping suggestions')}>
            {report.mapping_suggestions.length ? (
              <ul className="grid gap-space-3">
                {report.mapping_suggestions.map((suggestion) => (
                  <li key={suggestion.payee_key}>
                    <p className="mb-space-2">
                      {t('Exact name match: {payee} → {vendor}', {
                        payee: suggestion.payee,
                        vendor: suggestion.vendor_name,
                      })}
                    </p>
                    {workspace.can_manage ? (
                      <ExpensePayeeMappingForm
                        payee={suggestion.payee}
                        vendors={report.vendors}
                        suggestedVendorId={suggestion.vendor_id}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t('No exact name matches need confirmation.')}</p>
            )}
          </Card>
          <Card title={t('Confirmed mappings')}>
            {report.mappings.length ? (
              <ul className="grid gap-space-3">
                {report.mappings.map((mapping) => (
                  <li key={mapping.id}>
                    <p className="mb-space-2">
                      {mapping.payee_key} → {mapping.vendor_name}
                    </p>
                    {workspace.can_manage ? (
                      <ExpensePayeeMappingRemoveForm mapping={mapping} />
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t('No payees are mapped yet.')}</p>
            )}
          </Card>
        </>
      ) : (
        <p className="text-caption text-ink-muted">
          {t(
            'The Vendor module is off. Payees still show, while mappings and approved quotes stay hidden.',
          )}
        </p>
      )}
    </>
  );
}
