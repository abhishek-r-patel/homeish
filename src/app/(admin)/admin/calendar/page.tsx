// Show the society work calendar from existing meetings, events, bookings and dues.
import { SocietyCalendar } from '@/components/home/society-calendar';
import { getWorkspaceCalendar } from '@/core/home/workspace-discovery';
import { getDutyCalendar } from '@/core/duties/operations';
import { Banner } from '@/components/ui/feedback';
import { logUnexpectedError } from '@/core/logging/error-logger';
import { createRequestId } from '@/core/errors';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';

export const metadata = {
  title: 'Calendar | Homeish',
  robots: { index: false, follow: false },
};

export default async function AdminCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const { month: requested } = await searchParams;
  const now = new Date();
  const month =
    requested && /^\d{4}-(0[1-9]|1[0-2])$/.test(requested)
      ? requested
      : now.toISOString().slice(0, 7);
  const [year, monthNumber] = month.split('-').map(Number);
  const items = await getWorkspaceCalendar({
    from: new Date(Date.UTC(year!, monthNumber! - 1, 1)).toISOString(),
    to: new Date(Date.UTC(year!, monthNumber!, 1)).toISOString(),
  });
  const fromDay = `${month}-01`;
  const throughDay = new Date(Date.UTC(year!, monthNumber!, 0))
    .toISOString()
    .slice(0, 10);
  let duties: Awaited<ReturnType<typeof getDutyCalendar>> = [];
  let dutyError: string | null = null;
  try {
    duties = await getDutyCalendar(fromDay, throughDay);
  } catch (error) {
    const requestId = createRequestId();
    dutyError = await logUnexpectedError(error, {
      requestId,
      route: '/admin/calendar',
      source: 'server',
      moduleKey: 'core',
    });
  }
  const locale = await getRequestLocale();
  return (
    <section className="grid gap-space-4">
      {dutyError ? (
        <Banner tone="danger">
          {translateMessage(
            locale,
            'The Duties feed is unavailable. Other calendar dates are still shown.',
          )}{' '}
          {dutyError}
        </Banner>
      ) : null}
      <SocietyCalendar items={[...items, ...duties]} month={month} />
    </section>
  );
}
