// Keep P77 approval, future-rate transfer, communication and return visibly separate.
'use client';

import { useId } from 'react';
import {
  communicateBillingMaintenanceScheduleAction,
  prepareBillingMaintenanceScheduleAction,
  returnBillingMaintenanceToSetupAction,
} from '@/app/(admin)/admin/billing/actions';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Banner } from '@/components/ui/feedback';
import { StatusChip } from '@/components/ui/data-display';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import { formatLocalizedDate } from '@/core/i18n/format';
import type { MaintenanceScheduleReview } from '@/modules/billing/schemas/generation-validation';
import type { MaintenanceScenario } from '@/modules/expense/schemas/scenario-validation';

function dateLabel(value: string, locale: 'en' | 'hi') {
  return formatLocalizedDate(new Date(`${value}T00:00:00.000Z`), locale, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function MaintenanceScheduleReview({
  scenarios,
  schedules,
  canManage,
  today,
  prepareAction = prepareBillingMaintenanceScheduleAction,
  communicationAction = communicateBillingMaintenanceScheduleAction,
  returnAction = returnBillingMaintenanceToSetupAction,
}: {
  scenarios: MaintenanceScenario;
  schedules: MaintenanceScheduleReview;
  canManage: boolean;
  today: string;
  prepareAction?: typeof prepareBillingMaintenanceScheduleAction;
  communicationAction?: typeof communicateBillingMaintenanceScheduleAction;
  returnAction?: typeof returnBillingMaintenanceToSetupAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const existingByVersion = new Map(
    schedules.map((schedule) => [schedule.scenario_version_id, schedule]),
  );
  const groups = Array.from(
    new Map(
      schedules.map((schedule) => [
        schedule.scenario_version_id,
        schedules.filter(
          (item) => item.scenario_version_id === schedule.scenario_version_id,
        ),
      ]),
    ).entries(),
  );
  return (
    <Card
      title={t('Future Maintenance Rates')}
      description={t(
        'Approval, transfer, communication and bill generation are separate. Preparing rates never creates a bill.',
      )}
    >
      <div className="grid gap-space-4">
        {scenarios.scenarios
          .filter(
            (scenario) =>
              scenario.approved_on &&
              !existingByVersion.has(scenario.version_id),
          )
          .map((scenario) =>
            canManage ? (
              <ModuleActionForm
                action={prepareAction}
                idempotent
                confirmMessage={t(
                  'Prepare only these dated future charges? Bills and communication remain separate.',
                )}
                confirmVariant="primary"
                input={() => ({
                  versionId: scenario.version_id,
                  mappings: scenario.charges.map((charge) => ({
                    chargeTypeId: charge.charge_type_id,
                    months: scenario.months,
                  })),
                })}
                key={scenario.version_id}
                submitLabel={t('Prepare Rates')}
              >
                <div className="grid gap-space-2">
                  <p className="font-semibold">{scenario.name}</p>
                  <p className="text-caption text-ink-muted">
                    {t('Approved on {date}; reference {reference}.', {
                      date: scenario.approved_on ?? '',
                      reference: scenario.approval_reference ?? '',
                    })}
                  </p>
                  <ul className="list-disc pl-space-5 text-caption">
                    {scenario.charges.map((charge) => (
                      <li key={charge.charge_type_id}>
                        {charge.charge_name} ·{' '}
                        {scenario.months
                          .map((month) => dateLabel(month, locale ?? 'en'))
                          .join(' · ')}
                      </li>
                    ))}
                  </ul>
                </div>
              </ModuleActionForm>
            ) : null,
          )}
        {groups.map(([versionId, versionSchedules]) => {
          const pending = versionSchedules.every(
            (schedule) => schedule.status === 'prepared',
          );
          const active = versionSchedules.filter(
            (schedule) => schedule.status === 'active',
          );
          return (
            <section
              className="grid gap-space-3 rounded-md border border-rule p-space-3"
              key={versionId}
            >
              <div className="flex flex-wrap items-start justify-between gap-space-2">
                <div>
                  <p className="font-semibold">
                    {versionSchedules[0]!.scenario_name} · {t('Revision')}{' '}
                    {versionSchedules[0]!.revision}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {versionSchedules
                      .map((schedule) => schedule.charge_name)
                      .join(' · ')}
                  </p>
                </div>
                <StatusChip
                  status={
                    pending ? 'expense_budget.draft' : 'expense_budget.approved'
                  }
                />
              </div>
              {versionSchedules.map((schedule) => (
                <div
                  className="rounded-md bg-surface-sunken p-space-3 text-caption"
                  key={schedule.id}
                >
                  <p className="font-semibold">{schedule.charge_name}</p>
                  <p>
                    {schedule.covered_months
                      .map((month) => dateLabel(month, locale ?? 'en'))
                      .join(' · ')}
                  </p>
                  {schedule.channel ? (
                    <p>
                      {t('Communication')}: {t(schedule.channel)} ·{' '}
                      {schedule.announced_on} · {schedule.affected_unit_count}{' '}
                      {t('flats')}
                    </p>
                  ) : null}
                </div>
              ))}
              {versionSchedules.some((schedule) => schedule.budget_stale) ? (
                <Banner tone="danger">
                  {t(
                    'The approved source changed. Billing is blocked until a fresh comparison is approved and communicated.',
                  )}
                </Banner>
              ) : null}
              {pending && canManage ? (
                <ModuleActionForm
                  action={communicationAction}
                  idempotent
                  confirmMessage={t(
                    'Confirm full household coverage? Scheduled rates become available for manual billing only.',
                  )}
                  confirmVariant="primary"
                  input={(data) => ({
                    versionId,
                    channel: data.get('channel'),
                    announcedOn: data.get('announcedOn'),
                    reference: data.get('reference') ?? '',
                  })}
                  submitLabel={t('Inform Households')}
                >
                  <SelectInput
                    id={`${id}-${versionId}-channel`}
                    name="channel"
                    label={t('Communication Method')}
                    options={[
                      { value: 'in_app', label: t('In-app announcement') },
                      { value: 'external', label: t('Outside communication') },
                    ]}
                  />
                  <TextInput
                    id={`${id}-${versionId}-announced`}
                    name="announcedOn"
                    label={t('Actual Communication Date')}
                    type="date"
                    max={today}
                    defaultValue={today}
                    required
                  />
                  <TextInput
                    id={`${id}-${versionId}-reference`}
                    name="reference"
                    label={t('Short Reference (required outside)')}
                    maxLength={200}
                  />
                </ModuleActionForm>
              ) : null}
              {active.map((schedule) =>
                canManage ? (
                  <details key={`${schedule.id}-return`}>
                    <summary className="min-h-12 cursor-pointer content-center font-semibold">
                      {t('Return {charge} to Current Setup', {
                        charge: schedule.charge_name,
                      })}
                    </summary>
                    <ModuleActionForm
                      action={returnAction}
                      idempotent
                      confirmMessage={t(
                        'Confirm the current normal rate and full communication before returning? No other charge changes.',
                      )}
                      confirmVariant="primary"
                      input={(data) => ({
                        versionId,
                        chargeTypeId: schedule.charge_type_id,
                        channel: data.get('channel'),
                        communicatedOn: data.get('communicatedOn'),
                        reference: data.get('reference'),
                      })}
                      submitLabel={t('Confirm Return')}
                    >
                      <p className="text-caption text-ink-muted">
                        {t(
                          'Review the current normal rate in Billing setup before confirming the return.',
                        )}
                      </p>
                      <SelectInput
                        id={`${id}-${schedule.id}-return-channel`}
                        name="channel"
                        label={t('Return Communication')}
                        options={[
                          { value: 'in_app', label: t('In-app announcement') },
                          {
                            value: 'external',
                            label: t('Outside communication'),
                          },
                        ]}
                      />
                      <TextInput
                        id={`${id}-${schedule.id}-return-date`}
                        name="communicatedOn"
                        label={t('Actual Communication Date')}
                        type="date"
                        max={today}
                        required
                      />
                      <TextInput
                        id={`${id}-${schedule.id}-return-ref`}
                        name="reference"
                        label={t('Return Communication Reference')}
                        maxLength={200}
                        required
                      />
                    </ModuleActionForm>
                  </details>
                ) : null,
              )}
            </section>
          );
        })}
        {!scenarios.scenarios.some((scenario) => scenario.approved_on) &&
        groups.length === 0 ? (
          <Banner tone="info">
            {t(
              'Record a comparison approval on Budget before preparing future rates.',
            )}
          </Banner>
        ) : null}
      </div>
    </Card>
  );
}
