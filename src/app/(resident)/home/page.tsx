// Render the authorized resident home without turning access failures into empty data.
import { ResidentHome } from '@/components/home/resident-home';
import { HomeRealtimeRefresh } from '@/components/home/realtime-refresh';
import { ErrorPanel } from '@/components/ui/feedback';
import { AppError } from '@/core/errors';
import { getResidentHome, type ResidentHomeData } from '@/core/home/operations';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';
import { listGateContacts } from '@/modules/guards/server/operations';
import { getAwayHomeStatus } from '@/core/away/operations';
import Link from 'next/link';
import { Card } from '@/components/ui/record-display';

export const metadata = {
  title: 'Home | Homeish',
  robots: { index: false, follow: false },
};

export default async function ResidentHomePage() {
  let data: ResidentHomeData;
  try {
    data = await getResidentHome();
  } catch (error) {
    if (error instanceof AppError && error.code === 'FORBIDDEN') {
      const locale = await getRequestLocale();
      return (
        <section className="grid gap-space-5">
          <h1 className="text-title font-semibold">
            {translateMessage(locale, 'Home')}
          </h1>
          <ErrorPanel
            message={translateMessage(
              locale,
              'An active resident membership is required to view this home. Contact your society administrator if you need help with your access.',
            )}
            title={translateMessage(locale, 'Home access is not available')}
          />
        </section>
      );
    }
    throw error;
  }
  const gateContacts = await listGateContacts();
  const away = await getAwayHomeStatus(data.snapshot.units.map(({ id }) => id));

  return (
    <div className="grid gap-space-4">
      <HomeRealtimeRefresh
        deliveryEnabled={data.deliveryEnabled}
        nextResponseAt={data.snapshot.next_response_at}
        serverNow={data.snapshot.server_now}
        societyId={data.societyId}
        unitIds={data.snapshot.units.map(({ id }) => id)}
        userId={data.userId}
        visitorEnabled={data.visitorEnabled}
      />
      <ResidentHome
        comingUp={data.comingUp}
        graph={data.graph}
        gateContacts={gateContacts}
        outstanding={data.outstanding}
        quickActions={data.quickActions}
        allQuickActions={data.allQuickActions}
        shortcuts={data.shortcuts}
        snapshot={data.snapshot}
        suspended={data.suspended}
      />
      {away.enabled ? (
        <Card title="Away">
          <p className="text-body">
            {away.current
              ? 'An Away period is active for one of your flats.'
              : away.next
                ? `Next Away start: ${away.next.startsAt}`
                : 'No Away periods are scheduled.'}
          </p>
          <Link className="text-brand underline" href="/away">
            Review Away
          </Link>
        </Card>
      ) : null}
    </div>
  );
}
