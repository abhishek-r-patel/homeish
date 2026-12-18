// Show a housekeeping supervisor only their own and reviewable P69 Duties.
import { DutyDetailView } from '@/components/duties/detail';
import { DutyWorkspace } from '@/components/duties/workspace';
import { getDutyDetail, getDutyWorkspace } from '@/core/duties/operations';
import { getRequestLocale } from '@/core/i18n/request-locale';

export const metadata = {
  title: 'Duties | Homeish',
  robots: { index: false, follow: false },
};

export default async function DutiesHousekeepingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const queue =
    params.queue === 'upcoming' || params.queue === 'history'
      ? params.queue
      : 'my_shift';
  const selected = typeof params.duty === 'string' ? params.duty : null;
  const [locale, workspace, detail] = await Promise.all([
    getRequestLocale(),
    getDutyWorkspace(queue),
    selected ? getDutyDetail(selected) : Promise.resolve(null),
  ]);
  return (
    <DutyWorkspace
      {...workspace}
      basePath="/housekeeping/duties"
      locale={locale}
      queue={queue}
    >
      {detail ? <DutyDetailView canManage={false} detail={detail} /> : null}
    </DutyWorkspace>
  );
}
