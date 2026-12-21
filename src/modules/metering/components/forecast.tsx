// Compare complete reviewed utility periods and show forecast assumptions without creating actuals.
'use client';
import { useMemo, useState } from 'react';
import { Banner } from '@/components/ui/feedback';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import type {
  MeteringResource,
  MeteringResourceLog,
} from '@/modules/metering/schemas/resources';
import {
  meteringResourceForecast,
  meteringResourcePeriodSummary,
  meteringResourceSupplyScenario,
  meteringResourceUsageWindow,
} from '@/modules/metering/resource-math';
import { meteringDisplayValue, useMeteringCopy } from './shared';

function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function previousMonthYear(date: string) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCFullYear(value.getUTCFullYear() - 1);
  return value.toISOString().slice(0, 7);
}

export function MeteringResourceForecast({
  resource,
  logs,
}: {
  resource: MeteringResource;
  logs: readonly MeteringResourceLog[];
}) {
  const { locale, t } = useMeteringCopy();
  const latest =
    logs
      .filter(
        (log) => log.resource_id === resource.id && log.status === 'confirmed',
      )
      .map(({ local_date }) => local_date)
      .sort()
      .at(-1) ?? new Date().toISOString().slice(0, 10);
  const [horizon, setHorizon] = useState<'7' | '30'>('30');
  const [startDate, setStartDate] = useState(shiftDate(latest, -29));
  const [endDate, setEndDate] = useState(latest);
  const [scenarioSupplyQuantity, setScenarioSupplyQuantity] = useState('0');
  const [scenarioSupplyDate, setScenarioSupplyDate] = useState(
    shiftDate(latest, 1),
  );
  const current = meteringResourceUsageWindow(
    logs,
    resource.id,
    startDate,
    endDate,
  );
  const priorStart = `${previousMonthYear(endDate)}-01`;
  const priorMonthDate = new Date(`${priorStart}T00:00:00.000Z`);
  priorMonthDate.setUTCMonth(priorMonthDate.getUTCMonth() + 1);
  const priorEnd = shiftDate(priorMonthDate.toISOString().slice(0, 10), -1);
  const prior = meteringResourceUsageWindow(
    logs,
    resource.id,
    priorStart,
    priorEnd,
  );
  const summary = useMemo(
    () => meteringResourcePeriodSummary(resource, logs),
    [logs, resource],
  );
  const forecast = meteringResourceForecast({
    usage: current.usage,
    completeDays: current.complete ? current.expectedDays : 0,
    horizonDays: Number(horizon) as 7 | 30,
    stock: summary.balance,
  });
  const scenarioStart = shiftDate(endDate, 1);
  const scenarioEnd = shiftDate(scenarioStart, Number(horizon) - 1);
  const scenarioDay = Math.floor(
    (Date.parse(`${scenarioSupplyDate}T00:00:00.000Z`) -
      Date.parse(`${scenarioStart}T00:00:00.000Z`)) /
      86_400_000,
  );
  const supplyScenario =
    current.complete &&
    summary.balance !== null &&
    forecast.dailyRate !== null &&
    forecast.dailyRate !== '0' &&
    Number.isInteger(scenarioDay) &&
    /^\d{1,11}(?:\.\d{1,3})?$/.test(scenarioSupplyQuantity) &&
    scenarioDay >= 0 &&
    scenarioDay < Number(horizon)
      ? meteringResourceSupplyScenario({
          stock: summary.balance,
          dailyRate: forecast.dailyRate,
          horizonDays: Number(horizon) as 7 | 30,
          supplyQuantity: scenarioSupplyQuantity,
          supplyOnDay: scenarioDay,
          startsOn: scenarioStart,
        })
      : null;

  return (
    <div className="grid gap-space-3 rounded-md border border-rule bg-surface-sunken p-space-4">
      <div className="grid gap-space-3 medium:grid-cols-3">
        <TextInput
          id={`resource-start-${resource.id}`}
          label={t('Compare from')}
          type="date"
          value={startDate}
          max={endDate}
          onChange={(event) => setStartDate(event.currentTarget.value)}
        />
        <TextInput
          id={`resource-end-${resource.id}`}
          label={t('Compare through')}
          type="date"
          value={endDate}
          min={startDate}
          onChange={(event) => setEndDate(event.currentTarget.value)}
        />
        <SelectInput
          id={`resource-horizon-${resource.id}`}
          label={t('Forecast horizon')}
          value={horizon}
          onChange={(event) =>
            setHorizon(event.currentTarget.value === '7' ? '7' : '30')
          }
          options={[
            { value: '7', label: t('7 days') },
            { value: '30', label: t('30 days') },
          ]}
        />
      </div>
      <p className="text-body">
        {t('Selected reviewed use')}:{' '}
        {meteringDisplayValue(current.usage, locale)} {resource.unit} ·{' '}
        {current.completeDays}/{current.expectedDays} {t('complete days')}
      </p>
      <p className="text-body">
        {t('Same month last year')}:{' '}
        {prior.complete
          ? `${meteringDisplayValue(prior.usage, locale)} ${resource.unit}`
          : t('Incomplete or unavailable')}
      </p>
      <p className="text-body">
        {horizon} {t('day demand forecast')}:{' '}
        {forecast.demand
          ? `${meteringDisplayValue(forecast.demand, locale)} ${resource.unit}`
          : t('Unavailable')}
      </p>
      <p className="text-caption text-ink-muted">{forecast.reason}</p>
      {resource.tank_capacity ? (
        <p className="text-caption text-ink-muted">
          {t('Configured tank capacity')}: {resource.tank_capacity}{' '}
          {resource.unit}. {t('This is not current stock.')}
        </p>
      ) : null}
      {!current.complete ? (
        <Banner tone="neutral" title={t('Incomplete resource period')}>
          {t(
            'Missing is unknown, not zero. Add every reviewed day or choose another complete period before relying on the forecast.',
          )}
        </Banner>
      ) : null}
      {summary.balance === null ? (
        <p className="text-caption text-ink-muted">
          {t('Missing opening level. Balance is unavailable.')}
        </p>
      ) : (
        <p className="text-body">
          {t('Predicted balance')}:{' '}
          {meteringDisplayValue(summary.balance, locale)} {resource.unit}
          {summary.actualLevel
            ? ` · ${t('Recorded level')}: ${meteringDisplayValue(summary.actualLevel, locale)} ${resource.unit}`
            : ''}
        </p>
      )}
      {current.complete && summary.balance !== null ? (
        <div className="grid gap-space-3 border-t border-rule pt-space-3">
          <p className="font-semibold">{t('Dated supply scenario')}</p>
          <p className="text-caption text-ink-muted">
            {t('Change this local example only; it never writes an order.')}
          </p>
          <div className="grid gap-space-3 medium:grid-cols-2">
            <TextInput
              id={`resource-supply-quantity-${resource.id}`}
              inputMode="decimal"
              label={t('Scenario supply quantity')}
              value={scenarioSupplyQuantity}
              onChange={(event) =>
                setScenarioSupplyQuantity(event.currentTarget.value)
              }
            />
            <TextInput
              id={`resource-supply-date-${resource.id}`}
              label={t('Scenario supply date')}
              min={scenarioStart}
              max={scenarioEnd}
              type="date"
              value={scenarioSupplyDate}
              onChange={(event) =>
                setScenarioSupplyDate(event.currentTarget.value)
              }
            />
          </div>
          {supplyScenario ? (
            <>
              <p className="text-body">
                {t('Projected stock at {date}', {
                  date: scenarioEnd,
                })}
                : {meteringDisplayValue(supplyScenario.finalStock, locale)}{' '}
                {resource.unit}
              </p>
              <p className="text-body">
                {t('Projected depletion date')}: {supplyScenario.depletionOn} ·{' '}
                {supplyScenario.supplyAfterDepletion
                  ? t('Supply arrives after depletion.')
                  : t('Supply arrives before depletion.')}
              </p>
              {supplyScenario.shortage !== '0' ? (
                <Banner tone="warning" title={t('Projected shortage')}>
                  {meteringDisplayValue(supplyScenario.shortage, locale)}{' '}
                  {resource.unit} {t('by the end of the selected horizon.')}
                </Banner>
              ) : null}
            </>
          ) : (
            <p className="text-caption text-ink-muted">
              {t(
                'A nonzero reviewed daily rate and a date in the forecast horizon are required.',
              )}
            </p>
          )}
        </div>
      ) : null}
      {summary.variance?.breached ? (
        <Banner tone="warning" title={t('Resource comparison needs review')}>
          {t(
            'The recorded level differs by {value}%. No loss, charge or bill has been inferred.',
            {
              value:
                summary.variance.percentageDifference ??
                summary.variance.absoluteDifference,
            },
          )}
        </Banner>
      ) : null}
    </div>
  );
}
