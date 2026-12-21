// Load the authorized charge and unit choices for the bill generator.
import { BillingGenerator } from '@/modules/billing/components/generator';
import { MaintenanceScheduleReview } from '@/modules/billing/components/schedule-review';
import { getBillingGeneratorOptions } from '@/modules/billing/server/operations';
import { getBillingMaintenanceSchedules } from '@/modules/billing/server/schedule-operations';
import { getMaintenanceScenarios } from '@/modules/expense/server/scenario-operations';
import { todayInIndia } from '@/lib/india-time';

export const metadata = {
  title: 'Generate Bills | Homeish',
  robots: { index: false, follow: false },
};

export default async function BillingGeneratePage() {
  const today = todayInIndia();
  const month = Number(today.slice(5, 7));
  const financialYear = Number(today.slice(0, 4)) - (month < 4 ? 1 : 0);
  const [options, scenarios, schedules] = await Promise.all([
    getBillingGeneratorOptions(),
    getMaintenanceScenarios(financialYear),
    getBillingMaintenanceSchedules(),
  ]);
  return (
    <div className="grid gap-space-5">
      {scenarios ? (
        <MaintenanceScheduleReview
          canManage
          scenarios={scenarios}
          schedules={schedules}
          today={today}
        />
      ) : null}
      <BillingGenerator {...options} />
    </div>
  );
}
