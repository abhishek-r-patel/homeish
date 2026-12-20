// Manage meters, rates, the reading approval queue, utility billing and the consumption report.
'use client';
import { Banner } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  meteringBillingRunInputSchema,
  type MeteringAdminWorkspace,
} from '@/modules/metering/schemas/validation';
import {
  METERING_UNIT_LABELS,
  METERING_USAGE_FLAG_LABELS,
  meteringUsageFlag,
} from '@/modules/metering/server/presentation';
import { useId } from 'react';
import { meteringMeterName } from './reading-controls';
import {
  meteringDisplayMonth,
  meteringDisplayPaise,
  meteringDisplayTime,
  meteringDisplayValue,
  useMeteringCopy,
  type MeteringActions,
} from './shared';

const REPORT_MONTHS = 6;

export function BillingCard({
  workspace,
  actions,
}: {
  workspace: MeteringAdminWorkspace;
  actions: MeteringActions;
}) {
  const { locale, t } = useMeteringCopy();
  const id = useId();
  const { charges } = workspace;
  return (
    <Card
      title={t('Utility Billing')}
      description={t(
        'Monthly bill generation adds approved unit-meter readings to a separate utility bill for each unit, once. Use this to add readings for units not yet covered. Common-area meters are never billed.',
      )}
    >
      <div className="grid gap-space-4">
        {!workspace.billing_enabled ? (
          <Banner tone="info" title={t('Billing Is Turned Off')}>
            {t(
              'Readings and reports still work. Nothing is billed, and readings approved while billing is off are never billed later.',
            )}
          </Banner>
        ) : null}
        <dl className="grid gap-space-2 md:grid-cols-2">
          <div>
            <dt className="text-caption text-ink-muted">
              {t('Waiting to Bill')}
            </dt>
            <dd className="text-body">
              {formatLocalizedNumber(charges.pending_count, locale)}
              {charges.pending_without_rate > 0
                ? ` (${t('{count} need a rate first.', {
                    count: formatLocalizedNumber(
                      charges.pending_without_rate,
                      locale,
                    ),
                  })})`
                : ''}
            </dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">
              {t('Billed so Far')}
            </dt>
            <dd className="text-body">
              {t('{count} charges, {amount}', {
                count: formatLocalizedNumber(charges.billed_count, locale),
                amount: meteringDisplayPaise(charges.billed_paise, locale),
              })}
            </dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">{t('No Charge')}</dt>
            <dd className="text-body">
              {formatLocalizedNumber(charges.no_charge_count, locale)}
            </dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">{t('Last Billed')}</dt>
            <dd className="text-body">
              {charges.last_billed_at
                ? meteringDisplayTime(charges.last_billed_at, locale)
                : t('Not yet')}
            </dd>
          </div>
        </dl>
        {workspace.can_manage && workspace.billing_enabled ? (
          <ModuleActionForm
            action={actions.runBilling}
            submitLabel={t('Add Usage to Bills')}
            confirmMessage={t(
              "Add approved usage up to this date to each unit's bills? Usage already billed is never added again.",
            )}
            confirmVariant="primary"
            input={(form) =>
              meteringBillingRunInputSchema.parse({
                billDate: String(form.get('billDate') ?? ''),
              })
            }
          >
            <TextInput
              id={`${id}-date`}
              name="billDate"
              type="date"
              label={t('Bill Date')}
              helpText={t(
                'Readings dated on or before this day are billed. Run it once a month.',
              )}
              required
              max={workspace.today}
              defaultValue={workspace.today}
            />
          </ModuleActionForm>
        ) : null}
      </div>
    </Card>
  );
}

export function ReportCard({
  workspace,
}: {
  workspace: MeteringAdminWorkspace;
}) {
  const { locale, t } = useMeteringCopy();
  const { months, meters } = workspace.report;
  const shownFrom = Math.max(0, months.length - REPORT_MONTHS);
  const shown = months.slice(shownFrom);
  return (
    <Card
      title={t('Usage by Month')}
      description={t(
        "Flags: high is more than twice the average of the previous {count} months with usage; zero is no usage on an occupied unit's meter in a month with a reading.",
        {
          count: formatLocalizedNumber(3, locale),
        },
      )}
    >
      {meters.length === 0 ? (
        <p className="text-body text-ink-muted">
          {t('No approved readings in the last {count} months.', {
            count: formatLocalizedNumber(months.length, locale),
          })}
        </p>
      ) : (
        <div
          className="overflow-x-auto"
          role="region"
          tabIndex={0}
          aria-label={t('Usage per meter table')}
        >
          <table className="w-full min-w-[40rem] border-collapse text-left text-body">
            <caption className="sr-only">
              {t('Usage per meter for the last {count} months', {
                count: formatLocalizedNumber(shown.length, locale),
              })}
            </caption>
            <thead>
              <tr>
                <th scope="col" className="p-space-2">
                  {t('Meter')}
                </th>
                {shown.map((month) => (
                  <th key={month} scope="col" className="p-space-2">
                    {meteringDisplayMonth(month, locale)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {meters.map((meter) => (
                <tr key={meter.meter_id} className="border-t border-rule">
                  <th scope="row" className="p-space-2 font-semibold">
                    {meteringMeterName(meter, t)}
                  </th>
                  {shown.map((month, offset) => {
                    const index = shownFrom + offset;
                    const period = meter.periods[index];
                    const flag = meteringUsageFlag(meter, meter.periods, index);
                    return (
                      <td key={month} className="p-space-2 align-top">
                        {period && period.readings > 0 ? (
                          <>
                            {meteringDisplayValue(period.consumption, locale)}{' '}
                            {METERING_UNIT_LABELS[meter.meter_type]}
                            {period.resets > 0 ? (
                              <span className="block text-caption text-ink-muted">
                                {t('Meter reset')}
                              </span>
                            ) : null}
                            {flag ? (
                              <span className="block text-caption font-semibold text-danger">
                                {t(METERING_USAGE_FLAG_LABELS[flag])}
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-ink-muted">
                            {t('No reading')}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
