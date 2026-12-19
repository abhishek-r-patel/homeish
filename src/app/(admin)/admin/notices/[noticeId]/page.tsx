// Manager view of one notice with its reach, read count and controls.
import { Card } from '@/components/ui/record-display';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { NoticeManageControls } from '@/modules/notices/components/manage-controls';
import {
  NoticeStatusChips,
  noticeAudienceLabel,
  noticeDateTime,
  noticeDay,
} from '@/modules/notices/components/notice-list-item';
import {
  NoticePlanForm,
  NoticePlanProposals,
} from '@/modules/notices/components/plan-form';
import type {
  NoticePlanningStatus,
  NoticePriority,
} from '@/modules/notices/schemas/validation';
import { getNoticeDetail } from '@/modules/notices/server/reads';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';

const PLANNING_STATUS_LABELS: Record<NoticePlanningStatus, string> = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  posted: 'Posted',
  removed: 'Removed',
};

const PRIORITY_LABELS: Record<NoticePriority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export const metadata = {
  title: 'Notice | Homeish',
  robots: { index: false, follow: false },
};

export default async function AdminNoticeDetailPage({
  params,
}: {
  params: Promise<{ noticeId: string }>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string, values?: Record<string, string | number>) =>
    translateMessage(locale, source, values);
  const { noticeId } = await params;
  if (!z.uuid().safeParse(noticeId).success) notFound();
  const { notice, attachmentUrl, canManagePlan, canProposePlan, proposals } =
    await getNoticeDetail(noticeId);

  return (
    <section className="grid min-w-0 gap-space-5">
      <header className="grid gap-space-2">
        <Link className="text-body text-brand underline" href="/admin/notices">
          {t('Back to Notices')}
        </Link>
        <h1 className="break-words text-title font-semibold">{notice.title}</h1>
        <NoticeStatusChips notice={notice} />
        <p className="text-body text-ink-muted">
          {notice.author_name ?? t('Society office')} ·{' '}
          {notice.published_at
            ? `${t('Published')} ${noticeDateTime(notice.published_at, locale)}`
            : notice.status === 'scheduled' && notice.scheduled_for
              ? t('Posts on {date}', {
                  date: noticeDateTime(notice.scheduled_for, locale),
                })
              : `${t('Created')} ${noticeDateTime(notice.created_at, locale)}`}
          {notice.edited_at
            ? ` · ${t('Edited')} ${noticeDateTime(notice.edited_at, locale)}`
            : ''}
        </p>
      </header>
      <Card className="min-w-0" title={t('Reach')}>
        <dl className="grid gap-space-2 text-body">
          <div className="flex flex-wrap gap-space-2">
            <dt className="text-body-strong">{t('Planning Status:')}</dt>
            <dd>{t(PLANNING_STATUS_LABELS[notice.planning_status])}</dd>
          </div>
          <div className="flex flex-wrap gap-space-2">
            <dt className="text-body-strong">{t('Audience:')}</dt>
            <dd>{noticeAudienceLabel(notice, locale)}</dd>
          </div>
          <div className="flex flex-wrap gap-space-2">
            <dt className="text-body-strong">{t('Read By:')}</dt>
            <dd>
              {notice.audience_count !== undefined
                ? t('{read} of {total} residents', {
                    read: notice.read_count ?? 0,
                    total: notice.audience_count,
                  })
                : (notice.read_count ?? 0)}
            </dd>
          </div>
          <div className="flex flex-wrap gap-space-2">
            <dt className="text-body-strong">{t('Expires:')}</dt>
            <dd>
              {notice.expires_at
                ? noticeDateTime(notice.expires_at, locale)
                : t('Never')}
            </dd>
          </div>
        </dl>
      </Card>
      {notice.acknowledgement_summary ? (
        <Card className="min-w-0" title={t('Acknowledgements')}>
          <dl className="grid gap-space-2 text-body">
            <div className="flex flex-wrap gap-space-2">
              <dt className="text-body-strong">{t('Acknowledged:')}</dt>
              <dd>{notice.acknowledgement_summary.acknowledged}</dd>
            </div>
            <div className="flex flex-wrap gap-space-2">
              <dt className="text-body-strong">{t('Outstanding now:')}</dt>
              <dd>{notice.acknowledgement_summary.outstanding}</dd>
            </div>
            <div className="flex flex-wrap gap-space-2">
              <dt className="text-body-strong">{t('No longer eligible:')}</dt>
              <dd>{notice.acknowledgement_summary.no_longer_eligible}</dd>
            </div>
          </dl>
          {notice.outstanding_names.length > 0 ? (
            <div className="mt-space-3 grid gap-space-2">
              <p className="text-body-strong">
                {t('Current outstanding residents')}
              </p>
              <ul className="list-disc pl-space-5 text-body">
                {notice.outstanding_names.map((resident) => (
                  <li key={resident.user_id}>
                    {resident.name ?? t('Name unavailable')}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      ) : null}
      <Card className="min-w-0" title={t('Notice')}>
        <div className="grid gap-space-3">
          <p className="whitespace-pre-wrap break-words text-body">
            {notice.body}
          </p>
          {attachmentUrl ? (
            <a
              className="text-body text-brand underline"
              href={attachmentUrl}
              rel="noreferrer"
              target="_blank"
            >
              {t('View Attachment')}
            </a>
          ) : null}
        </div>
      </Card>
      {canManagePlan ? (
        <>
          <Card className="min-w-0" title={t('Planning')}>
            <NoticePlanForm
              key={proposals
                .filter(({ status }) => status === 'accepted')
                .map(({ id }) => id)
                .join(',')}
              noticeId={notice.id}
              plan={notice.plan}
            />
          </Card>
        </>
      ) : (
        <>
          {notice.plan ? (
            <Card className="min-w-0" title={t('Planning')}>
              <dl className="grid gap-space-2 text-body">
                {(
                  [
                    ['Prepared by:', notice.plan.prepared_by],
                    ['Notice board location:', notice.plan.display_location],
                    [
                      'Priority:',
                      notice.plan.priority
                        ? t(PRIORITY_LABELS[notice.plan.priority])
                        : null,
                    ],
                    ['Next action:', notice.plan.next_action],
                    [
                      'Next action date:',
                      notice.plan.next_action_on
                        ? noticeDay(notice.plan.next_action_on, locale)
                        : null,
                    ],
                  ] as const
                ).map(([label, value]) => (
                  <div className="flex flex-wrap gap-space-2" key={label}>
                    <dt className="text-body-strong">{t(label)}</dt>
                    <dd>{value ?? t('Not set')}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          ) : null}
        </>
      )}
      {canProposePlan ? (
        <Card className="min-w-0" title={t('Propose Planning Details')}>
          <NoticePlanForm noticeId={notice.id} plan={notice.plan} proposal />
        </Card>
      ) : null}
      <NoticePlanProposals proposals={proposals} canReview={canManagePlan} />
      {notice.can_manage ? (
        <NoticeManageControls
          noticeId={notice.id}
          pinned={notice.pinned}
          status={notice.status}
          updatedAt={notice.updated_at}
        />
      ) : (
        <p className="text-body text-ink-muted">
          {t('Only the author or an administrator can change this notice.')}
        </p>
      )}
    </section>
  );
}
