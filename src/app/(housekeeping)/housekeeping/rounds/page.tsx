// Show today's daily common-area checks for housekeeping supervisors.
import {
  ServiceRequestInspectionRechecks,
  ServiceRequestRoundsChecklist,
} from '@/modules/service-requests/components/rounds';
import { getServiceRequestRoundsWorkspace } from '@/modules/service-requests/server/operations';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';
import { RepairCheckQueue } from '@/modules/service-requests/components/repair-checks';
import { getRepairCheckQueue } from '@/modules/service-requests/server/operations';
import { AppError } from '@/core/errors';
import { getTenancyPermitOutcomes } from '@/modules/tenancy/server/transfers/permit-outcomes';
import { PermitOutcomes } from '@/modules/tenancy/components/permit-outcomes';

export const metadata = {
  title: 'Daily Checks | Homeish',
  robots: { index: false, follow: false },
};

export default async function HousekeepingRoundsPage() {
  const locale = await getRequestLocale();
  const t = (source: string) => translateMessage(locale, source);
  const workspace = await getServiceRequestRoundsWorkspace();
  const repairChecks = await getRepairCheckQueue();
  let permitOutcomes: Awaited<
    ReturnType<typeof getTenancyPermitOutcomes>
  > | null = null;
  try {
    permitOutcomes = await getTenancyPermitOutcomes();
  } catch (error) {
    if (
      !(error instanceof AppError) ||
      !['MODULE_DISABLED', 'FORBIDDEN'].includes(error.code)
    ) {
      throw error;
    }
  }
  return (
    <section className="grid min-w-0 gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Daily Checks')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Mark each point OK or Issue once a day. An issue can raise a new request or link an open one.',
          )}
        </p>
      </header>
      <ServiceRequestRoundsChecklist
        options={workspace.options}
        today={workspace.today}
      />
      {workspace.canRecheck ? (
        <ServiceRequestInspectionRechecks inspections={workspace.unresolved} />
      ) : null}
      <RepairCheckQueue items={repairChecks} />
      {permitOutcomes ? <PermitOutcomes workspace={permitOutcomes} /> : null}
    </section>
  );
}
