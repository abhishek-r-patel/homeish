// Display comparable gate totals and the audited export controls.
'use client';
import { Card } from '@/components/ui/record-display';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { SelectInput } from '@/components/ui/select-input';
import { Button } from '@/components/ui/button';
import type { gateSummarySchema } from '@/core/gate-activity/schemas';
import type { z } from 'zod';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { gateReportPreferenceInputSchema } from '@/core/gate-activity/schemas';
import { useUiTranslator } from '@/components/ui/language';
import { ComparisonChart } from '@/components/ui/charts';

type GateSummary = z.infer<typeof gateSummarySchema>;

export function GateActivityReports({
  summary,
  allowExport = false,
  preference,
  preferenceAction,
}: {
  summary: GateSummary;
  allowExport?: boolean;
  preference?: { enabled: boolean; version: number };
  preferenceAction?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Gate Activity Comparison')}
        description={t(
          'The current local window is compared with the immediately preceding equal window.',
        )}
      >
        <dl className="grid gap-space-3 medium:grid-cols-2">
          {(['current', 'previous'] as const).map((period) => (
            <div
              key={period}
              className="rounded-md border border-rule p-space-4"
            >
              <dt className="font-semibold capitalize">{t(period)}</dt>
              <dd>
                {summary[period].events} {t('events')}
              </dd>
              <dd>
                {summary[period].requests} {t('requests')}
              </dd>
              <dd>
                {summary[period].entries} {t('recorded entries')}
              </dd>
              <dd>
                {summary[period].refusals} {t('refusals')}
              </dd>
              <dd>
                {summary[period].unanswered} {t('unanswered')}
              </dd>
              <dd>
                {summary[period].notRecorded} {t('not recorded movements')}
              </dd>
              <dd>
                {t('Mean decision')}:{' '}
                {summary[period].meanDecisionMinutes ?? t('Not available')}{' '}
                {t('minutes')}
              </dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-space-4">
          <div>
            <h3 className="text-body-strong">{t('By category')}</h3>
            <ComparisonChart
              billedLabel={t('Previous')}
              collectedLabel={t('Current')}
              label={t('Gate activity by category')}
              points={summary.bySource.map((row) => ({
                label: t(row.label),
                billed: row.previous,
                collected: row.current,
              }))}
              value={(count) => String(count)}
            />
            <ul className="sr-only">
              {summary.bySource.map((row) => (
                <li key={row.label}>
                  {t(row.label)}: {row.current} {t('current')}, {row.previous}{' '}
                  {t('previous')}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-body-strong">{t('By identified gate')}</h3>
            <ComparisonChart
              billedLabel={t('Previous')}
              collectedLabel={t('Current')}
              label={t('Gate activity by identified guard')}
              points={summary.byGuard.map((row) => ({
                label: row.label,
                billed: row.previous,
                collected: row.current,
              }))}
              value={(count) => String(count)}
            />
            <ul className="sr-only">
              {summary.byGuard.map((row) => (
                <li key={row.label}>
                  {row.label}: {row.current} {t('current')}, {row.previous}{' '}
                  {t('previous')}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>
      {allowExport ? (
        <Card title={t('Audited Gate Event CSV')}>
          <form
            action="/api/gate-activity/export"
            method="get"
            className="grid gap-space-3"
          >
            <TextAreaInput
              id="gate-report-purpose"
              name="purpose"
              label={t('Purpose')}
              required
            />
            <div className="grid gap-space-3 medium:grid-cols-2">
              <TextInput
                id="gate-report-from"
                name="from"
                type="date"
                label={t('First local date')}
                required
              />
              <TextInput
                id="gate-report-to"
                name="to"
                type="date"
                label={t('Last local date')}
                required
              />
            </div>
            <SelectInput
              id="gate-report-source"
              name="source"
              label={t('Category')}
              options={[
                { value: '', label: t('All sources') },
                { value: 'visitor', label: t('Visitors') },
                { value: 'delivery', label: t('Deliveries') },
                { value: 'staff', label: t('Staff') },
                { value: 'helper', label: t('Helpers') },
              ]}
            />
            <Button type="submit">{t('Create Audited CSV')}</Button>
          </form>
        </Card>
      ) : null}
      {preference && preferenceAction ? (
        <Card title={t('Monday Gate Summary')}>
          <ModuleActionForm
            action={preferenceAction}
            submitLabel="Save Monday Summary"
            input={(form) =>
              gateReportPreferenceInputSchema.parse({
                enabled: form.get('enabled') === 'on',
                expectedVersion: preference.version,
              })
            }
          >
            <label className="flex min-h-12 items-center gap-space-2">
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={preference.enabled}
              />
              {t('Send a private in-app link each Monday')}
            </label>
          </ModuleActionForm>
        </Card>
      ) : null}
    </section>
  );
}
