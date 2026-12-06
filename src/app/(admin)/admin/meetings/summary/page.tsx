// Show the P43.5 meeting and committee summary to administrators and committee members.
import { MeetingRouteState } from '@/modules/meeting/components/shared';
import { MeetingSummaryView } from '@/modules/meeting/components/summary';
import { readReportPeriod } from '@/modules/analytics/server/report-period';
import { loadMeetingPage } from '@/modules/meeting/server/page-access';
import { getMeetingGovernanceSummary } from '@/modules/meeting/server/summary-operations';

export const metadata = {
  title: 'Meeting Summary | Homeish',
  robots: { index: false, follow: false },
};

export default async function AdminMeetingSummaryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const period = readReportPeriod((await searchParams).period);
  const result = await loadMeetingPage(['admin', 'committee'], () =>
    getMeetingGovernanceSummary(period),
  );
  if (result.state) {
    return (
      <MeetingRouteState
        kind={result.state}
        returnHref="/admin/meetings"
        retryHref={`/admin/meetings/summary?period=${period}`}
      />
    );
  }
  return <MeetingSummaryView summary={result.data} />;
}
