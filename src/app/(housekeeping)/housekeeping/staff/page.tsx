// Show the delegated staff schedule and attendance workspace.
import { Banner } from '@/components/ui/feedback';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';
import { CoverageWorkspace } from '@/modules/staff/components/coverage';
import { MonthReview } from '@/modules/staff/components/month-review';
import { ShiftRegister } from '@/modules/staff/components/shift-register';
import { WeeklyRota } from '@/modules/staff/components/weekly-rota';
import {
  getStaffCoverWorkspace,
  readStaffCoverage,
} from '@/modules/staff/server/schedule';
import {
  getStaffMonthReview,
  getStaffShiftRegister,
} from '@/modules/staff/server/statements';

export const metadata = {
  title: 'Staff Rota | Homeish',
  robots: { index: false, follow: false },
};

export default async function HousekeepingStaffPage() {
  const locale = await getRequestLocale();
  const t = (source: string) => translateMessage(locale, source);
  const workspace = await getStaffCoverWorkspace();
  const weekEnd = new Date(`${workspace.weekStart}T00:00:00Z`);
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 6);
  const month = `${workspace.weekStart.slice(0, 7)}-01`;
  const [coverage, shifts, review] = await Promise.all([
    readStaffCoverage(workspace.weekStart, weekEnd.toISOString().slice(0, 10)),
    getStaffShiftRegister(workspace.weekStart),
    getStaffMonthReview(month),
  ]);
  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Staff Rota')}</h1>
        <p className="text-body text-ink-muted">
          {t('See only the teams assigned to your current supervisor scope.')}
        </p>
        <Banner title={workspace.settings.manager_title} tone="info">
          {workspace.can_plan
            ? t('Your team scope is active for this workspace.')
            : t('Totals only. Ask an administrator for explicit team access.')}
        </Banner>
      </header>
      <WeeklyRota preview={workspace.preview} workspace={workspace} />
      <CoverageWorkspace
        coverage={coverage}
        preview={workspace.preview}
        workspace={workspace}
        timeZone={workspace.timeZone}
      />
      <ShiftRegister
        canCorrect={workspace.can_manage}
        shifts={shifts}
        timeZone={workspace.timeZone}
      />
      <MonthReview review={review} />
    </section>
  );
}
