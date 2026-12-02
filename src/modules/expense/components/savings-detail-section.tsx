// Render the selected P42 savings initiative, evidence and status history.
import { Card } from '@/components/ui/data-display';
import {
  ExpenseSavingsEvidenceForm,
  ExpenseSavingsEvidenceVoidForm,
} from '@/modules/expense/components/savings-evidence-forms';
import {
  ExpenseSavingsForm,
  ExpenseSavingsStatusForm,
} from '@/modules/expense/components/savings-plan-forms';
import {
  KIND_LABELS,
  STATUS_LABELS,
} from '@/modules/expense/components/savings-labels';
import type {
  getExpenseSavings,
  listExpenseSavings,
} from '@/modules/expense/server/book-read-operations';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';

export function SavingsDetailSection({
  list,
  locale,
  selected,
  today,
}: {
  list: Awaited<ReturnType<typeof listExpenseSavings>>;
  locale: Locale;
  selected: Awaited<ReturnType<typeof getExpenseSavings>> | null;
  today: string;
}) {
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const formatDate = (value: string) =>
    formatLocalizedDate(
      new Date(`${value.slice(0, 10)}T00:00:00.000Z`),
      locale,
      {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      },
    );
  return (
    <>
      {selected ? (
        <div className="grid min-w-0 gap-space-5">
          <Card title={selected.title}>
            <dl className="grid gap-space-2 medium:grid-cols-2">
              <div>
                <dt className="text-caption text-ink-muted">{t('Status')}</dt>
                <dd>{t(STATUS_LABELS[selected.status])}</dd>
              </div>
              <div>
                <dt className="text-caption text-ink-muted">
                  {t('Saving type')}
                </dt>
                <dd>{t(KIND_LABELS[selected.kind])}</dd>
              </div>
              <div>
                <dt className="text-caption text-ink-muted">{t('Owner')}</dt>
                <dd>
                  {selected.owner_name ?? t('Not set')}
                  {selected.owner_user_id && !selected.owner_is_current
                    ? ` (${t('no longer an admin or committee member')})`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-caption text-ink-muted">
                  {t('Category / vendor')}
                </dt>
                <dd>
                  {selected.category_name ?? t('No category')}
                  {' / '}
                  {selected.vendor_name ?? t('No vendor')}
                </dd>
              </div>
              <div>
                <dt className="text-caption text-ink-muted">
                  {t('Baseline annual cost')}
                </dt>
                <dd>
                  {formatLocalizedCurrency(
                    selected.baseline_annual_paise,
                    locale,
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-caption text-ink-muted">
                  {t('Expected / realised')}
                </dt>
                <dd>
                  {formatLocalizedCurrency(
                    selected.expected_annual_paise,
                    locale,
                  )}
                  {' / '}
                  {formatLocalizedCurrency(
                    selected.realised_to_date_paise,
                    locale,
                  )}
                </dd>
              </div>
            </dl>
            <p className="mt-space-3 whitespace-pre-wrap">
              {selected.description}
            </p>
            {list.can_manage ? (
              <details className="mt-space-4 rounded-md border border-rule p-space-3">
                <summary className="cursor-pointer">
                  {t('Edit initiative')}
                </summary>
                <ExpenseSavingsForm workspace={list} initiative={selected} />
              </details>
            ) : null}
          </Card>

          {list.can_manage ? (
            <Card title={t('Status')}>
              <ExpenseSavingsStatusForm initiative={selected} />
            </Card>
          ) : null}

          <Card title={t('Evidence')}>
            <p className="mb-space-3 text-caption text-ink-muted">
              {t(
                'Wrong evidence is voided with a reason, never deleted. The total above includes only records that are not voided.',
              )}
            </p>
            {selected.evidence.length ? (
              <ul className="grid gap-space-3">
                {selected.evidence.map((evidence) => (
                  <li
                    key={evidence.id}
                    className="rounded-md border border-rule p-space-3"
                  >
                    <p className="font-semibold">
                      {formatLocalizedCurrency(evidence.amount_paise, locale)} ·{' '}
                      {formatDate(evidence.evidenced_on)}
                      {evidence.voided_at ? ` · ${t('Voided')}` : ''}
                    </p>
                    <p className="whitespace-pre-wrap">{evidence.note}</p>
                    {evidence.source_label ? (
                      <p className="text-caption text-ink-muted">
                        {t('Source')}: {evidence.source_label}
                      </p>
                    ) : null}
                    <p className="mt-space-2 text-caption text-ink-muted">
                      {t('Recorded by {name} on {date}', {
                        name: evidence.created_by_name,
                        date: formatDate(evidence.created_at),
                      })}
                    </p>
                    {evidence.fileUrl ? (
                      <a
                        className="text-brand underline"
                        href={evidence.fileUrl}
                      >
                        {t('Open private evidence')}
                      </a>
                    ) : null}
                    {evidence.voided_at ? (
                      <p className="text-caption text-ink-muted">
                        {t('Void reason')}: {evidence.void_reason}
                      </p>
                    ) : list.can_manage ? (
                      <details className="mt-space-2">
                        <summary className="cursor-pointer">
                          {t('Void evidence')}
                        </summary>
                        <ExpenseSavingsEvidenceVoidForm
                          evidenceId={evidence.id}
                        />
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t('No evidence has been added.')}</p>
            )}
            {list.can_manage ? (
              <details className="mt-space-4 rounded-md border border-rule p-space-3">
                <summary className="cursor-pointer">
                  {t('Add evidence')}
                </summary>
                <ExpenseSavingsEvidenceForm
                  initiative={selected}
                  workspace={list}
                  today={today}
                />
              </details>
            ) : null}
          </Card>

          <Card title={t('Status history')}>
            {selected.status_events.length ? (
              <ul className="grid gap-space-2">
                {selected.status_events.map((event) => (
                  <li key={event.id}>
                    {t('{from} to {to} by {name} on {date}', {
                      from: t(STATUS_LABELS[event.from_status]),
                      to: t(STATUS_LABELS[event.to_status]),
                      name: event.created_by_name,
                      date: formatDate(event.created_at),
                    })}
                    {event.reason ? ` — ${event.reason}` : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t('No status changes yet.')}</p>
            )}
          </Card>
        </div>
      ) : (
        <Card title={t('Select an initiative')}>
          <p>
            {t(
              'Choose an initiative to see its evidence and status history, or add one if you are an admin.',
            )}
          </p>
        </Card>
      )}
    </>
  );
}
