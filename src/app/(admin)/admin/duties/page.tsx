// Manage P69 Duties, schedules, assignments, exceptions and reviews.
import { DutyDetailView } from '@/components/duties/detail';
import { DutyWorkspace } from '@/components/duties/workspace';
import { DutyReport } from '@/components/duties/report';
import { ErrorPanel } from '@/components/ui/feedback';
import {
  getDutyDetail,
  getDutySummary,
  getDutyWorkspace,
} from '@/core/duties/operations';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';

export const metadata = {
  title: 'Duties | Homeish',
  robots: { index: false, follow: false },
};

const QUEUES = [
  'today',
  'upcoming',
  'review',
  'exceptions',
  'history',
  'my_shift',
] as const;
type Queue = (typeof QUEUES)[number];

export default async function DutiesAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const requested = typeof params.queue === 'string' ? params.queue : 'today';
  const queue = QUEUES.includes(requested as Queue)
    ? (requested as Queue)
    : 'today';
  const selected = typeof params.duty === 'string' ? params.duty : null;
  const locale = await getRequestLocale();
  const workspace = await getDutyWorkspace(queue);
  const [detail, summary] = await Promise.all([
    selected ? getDutyDetail(selected) : Promise.resolve(null),
    getDutySummary(),
  ]);
  return (
    <DutyWorkspace
      {...workspace}
      basePath="/admin/duties"
      locale={locale}
      queue={queue}
    >
      {detail ? (
        <DutyDetailView canManage={workspace.canManage} detail={detail} />
      ) : selected ? (
        <ErrorPanel
          message={translateMessage(locale, 'Refresh the page and try again.')}
          title={translateMessage(locale, 'Duty Not Found')}
        />
      ) : null}
      {workspace.canManage ? (
        <DutyReport locale={locale} rows={summary} />
      ) : null}
    </DutyWorkspace>
  );
}
