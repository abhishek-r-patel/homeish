// Resident service request list and status filters.
import Link from 'next/link';
import { EmptyState } from '@/components/ui/feedback';
import { StatusChip } from '@/components/ui/data-display';
import { ServiceRequestUpvote } from '@/modules/service-requests/components/upvote';
import { getServiceRequestWorkspace } from '@/modules/service-requests/server/operations';
import { serviceRequestStatusSchema } from '@/modules/service-requests/schemas/validation';
import { setServiceRequestUpvoteAction } from './actions';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage, type MessageValues } from '@/core/i18n/messages';
import { formatLocalizedDate } from '@/core/i18n/format';

export const metadata = {
  title: 'Requests | Homeish',
  robots: { index: false, follow: false },
};

export default async function ResidentRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: MessageValues) =>
    translateMessage(locale, source, values);
  const params = await searchParams;
  const rawStatus = typeof params.status === 'string' ? params.status : '';
  const status = serviceRequestStatusSchema.safeParse(rawStatus).success
    ? rawStatus
    : undefined;
  const workspace = await getServiceRequestWorkspace({ status });

  return (
    <section className="grid min-w-0 gap-space-5">
      <header className="flex flex-wrap items-end justify-between gap-space-3">
        <div className="grid gap-space-2">
          <h1 className="text-title font-semibold">{t('Service requests')}</h1>
          <p className="text-body text-ink-muted">
            {t('Report an issue and follow updates from your society.')}
          </p>
        </div>
        <Link
          className="inline-flex min-h-12 items-center rounded-md bg-brand px-space-4 font-semibold text-on-brand focus-visible:outline-2 focus-visible:outline-focus"
          href="/requests/new"
        >
          {t('New request')}
        </Link>
      </header>
      <form className="flex flex-wrap items-end gap-space-3">
        <label
          className="grid gap-space-1 text-body-strong"
          htmlFor="request-filter-status"
        >
          {t('Status')}
          <select
            className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
            defaultValue={status ?? ''}
            id="request-filter-status"
            name="status"
          >
            <option value="">{t('All statuses')}</option>
            {serviceRequestStatusSchema.options.map((value) => (
              <option key={value} value={value}>
                {value.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        <button
          className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
          type="submit"
        >
          {t('Filter')}
        </button>
      </form>
      {workspace.requests.length === 0 ? (
        <EmptyState
          description={t(
            'Requests you submit will appear here with their latest status.',
          )}
          title={t('No service requests')}
        />
      ) : (
        <ul className="grid gap-space-3">
          {workspace.requests.map((request) => (
            <li
              className="min-w-0 rounded-md border border-rule bg-surface p-space-4"
              key={request.id}
            >
              <Link
                className="grid gap-space-3 focus-visible:outline-2 focus-visible:outline-focus"
                href={`/requests/${request.id}`}
              >
                <span className="flex flex-wrap items-center justify-between gap-space-2">
                  <span className="text-subheading font-semibold">
                    {request.category_name}
                    {request.unit_number
                      ? ` · ${request.unit_number}`
                      : ` · ${t('Common area')}`}
                  </span>
                  <StatusChip status={`request.${request.status}`} />
                </span>
                <span className="line-clamp-2 text-body text-ink-muted">
                  {request.description}
                </span>
                <span className="text-caption text-ink-muted">
                  {t('Submitted {date}', {
                    date: formatLocalizedDate(
                      new Date(request.created_at),
                      locale,
                    ),
                  })}
                  {request.is_overdue ? ` · ${t('Overdue')}` : ''}
                </span>
              </Link>
              {request.location_type === 'common_area' ? (
                <div className="mt-space-3">
                  <ServiceRequestUpvote
                    action={setServiceRequestUpvoteAction}
                    canVote={
                      workspace.canUpvote &&
                      !['closed', 'rejected'].includes(request.status)
                    }
                    count={request.upvote_count}
                    requestId={request.id}
                    upvoted={request.has_upvoted}
                  />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
