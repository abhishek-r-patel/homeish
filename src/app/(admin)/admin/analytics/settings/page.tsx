// Let administrators choose which analytics the committee dashboard shows.
import { AnalyticsSettingsView } from '@/modules/analytics/components/settings';
import { AnalyticsRouteState } from '@/modules/analytics/components/shared';
import { updateAnalyticsSettingsAction } from '@/app/(admin)/admin/analytics/actions';
import { getAnalyticsSettings } from '@/modules/analytics/server/operations';
import { loadAnalyticsPage } from '@/modules/analytics/server/page-access';

export const metadata = {
  title: 'Analytics settings | Homeish',
  robots: { index: false, follow: false },
};

export default async function AdminAnalyticsSettingsPage() {
  const result = await loadAnalyticsPage(getAnalyticsSettings);
  if (result.state) {
    return (
      <AnalyticsRouteState
        deniedMessage="Only society administrators can change analytics settings."
        kind={result.state}
        returnHref="/admin/analytics"
        returnLabel="Back to analytics"
      />
    );
  }
  return (
    <AnalyticsSettingsView
      action={updateAnalyticsSettingsAction}
      dashboardHref="/admin/analytics"
      settings={result.data}
    />
  );
}
