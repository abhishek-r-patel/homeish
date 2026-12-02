// Render P40 sanctioned-work and linked-expense registers.
import { Card } from '@/components/ui/data-display';
import {
  ExpenseFundWorkForm,
  ExpenseFundWorkLinkForm,
} from '@/modules/expense/components/fund-work-forms';
import type {
  ExpenseFundWorks,
  ExpenseFunds,
} from '@/modules/expense/components/fund-section-types';
import { localizedFundDate } from '@/modules/expense/components/fund-display';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

export function FundWorkSection({
  locale,
  works,
  workspace,
}: {
  locale: Locale;
  works: ExpenseFundWorks;
  workspace: ExpenseFunds;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  return (
    <>
      <Card
        title={t('Sanctioned work')}
        description={t(
          'Actual utilization comes only from linked posted Accounts expenses. This register does not approve or post work.',
        )}
      >
        {works.works.length ? (
          <ul className="grid gap-space-3">
            {works.works.map((work) => (
              <li
                key={work.id}
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
              >
                <p className="text-body-strong">
                  {work.title} · {work.fund_name}
                </p>
                <p>
                  {formatLocalizedCurrency(
                    work.sanctioned_amount_paise,
                    locale,
                  )}{' '}
                  · {localizedFundDate(work.sanctioned_on, locale)}
                  {work.valid_until
                    ? ` · ${t('Valid until {date}', {
                        date: localizedFundDate(work.valid_until, locale),
                      })}`
                    : ''}
                </p>
                <p className="text-caption text-ink-muted">
                  {work.resolution_title_snapshot ??
                    work.external_reference ??
                    t('Authority reference unavailable')}
                </p>
                <p>
                  {t('Utilized {amount}', {
                    amount: formatLocalizedCurrency(
                      work.utilized_paise,
                      locale,
                    ),
                  })}
                </p>
                {work.authority_status !== 'current' &&
                work.authority_status !== 'external' ? (
                  <p className="text-caption text-warning">
                    {t(
                      work.authority_status === 'changed'
                        ? 'The meeting resolution changed after this work was linked.'
                        : work.authority_status === 'meeting_unavailable'
                          ? 'The meeting module is unavailable; the linked source cannot be checked.'
                          : 'The linked meeting resolution is no longer available.',
                    )}
                  </p>
                ) : null}
                {work.expired ? (
                  <p className="text-caption text-warning">
                    {t('Validity ended. This warning does not block Accounts.')}
                  </p>
                ) : null}
                {work.overrun ? (
                  <p className="text-caption text-danger">
                    {t('Linked utilization exceeds the sanctioned amount.')}
                  </p>
                ) : null}
                {works.can_manage ? (
                  <>
                    <details>
                      <summary className="cursor-pointer">
                        {t('Edit sanctioned work')}
                      </summary>
                      <div className="mt-space-3">
                        <ExpenseFundWorkForm
                          key={work.updated_at}
                          funds={workspace.funds}
                          resolutions={works.resolutions}
                          today={workspace.today}
                          work={work}
                        />
                      </div>
                    </details>
                    <details>
                      <summary className="cursor-pointer">
                        {t('Link Accounts expense')}
                      </summary>
                      <div className="mt-space-3">
                        <ExpenseFundWorkLinkForm
                          work={work}
                          expenses={works.eligible_expenses}
                        />
                      </div>
                    </details>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('No sanctioned work recorded yet.')}</p>
        )}
        {works.can_manage ? (
          <details className="mt-space-3 rounded-md border border-rule p-space-3">
            <summary className="cursor-pointer">
              {t('Add sanctioned work')}
            </summary>
            <div className="mt-space-3">
              <ExpenseFundWorkForm
                funds={workspace.funds}
                resolutions={works.resolutions}
                today={workspace.today}
              />
            </div>
          </details>
        ) : null}
      </Card>
    </>
  );
}
