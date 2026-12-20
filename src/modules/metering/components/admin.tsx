// Manage meters, rates, the reading approval queue, utility billing and the consumption report.
'use client';
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { type MeteringAdminWorkspace } from '@/modules/metering/schemas/validation';
import type { MeteringResourceWorkspace } from '@/modules/metering/schemas/resources';
import {
  METERING_CHARGE_LABELS,
  METERING_SOURCE_LABELS,
  METERING_TYPE_LABELS,
  METERING_UNIT_LABELS,
} from '@/modules/metering/server/presentation';
import { MeterForm, QueueItem, RateForm } from './admin-forms';
import { BillingCard, ReportCard } from './admin-reports';
import { MeteringResourceImport } from './resource-import';
import { MeteringResourceLog } from './resource-log';
import { MeteringSeasonal } from './seasonal';
import {
  MeteringPhotoLink,
  MeteringReadingForm,
  meteringMeterName,
} from './reading-controls';
import {
  METERING_ACTIONS,
  meteringDisplayDate,
  meteringDisplayPaise,
  meteringDisplayRate,
  meteringDisplayTime,
  meteringDisplayValue,
  useMeteringCopy,
  type MeteringActions,
} from './shared';

export function MeteringAdminView({
  workspace,
  actions = METERING_ACTIONS,
  fileRequest,
  resourceWorkspace,
}: {
  workspace: MeteringAdminWorkspace;
  actions?: MeteringActions;
  fileRequest?: typeof fetch;
  resourceWorkspace?: MeteringResourceWorkspace;
}) {
  const { locale, t } = useMeteringCopy();
  const activeMeters = workspace.meters.filter((meter) => meter.active);
  const inactive = workspace.meters.filter((meter) => !meter.active);

  return (
    <section className="grid min-w-0 gap-space-5">
      <h1 className="text-title font-semibold">{t('Utility Meters')}</h1>
      {workspace.can_manage ? null : (
        <Banner tone="neutral" title={t('View Only')}>
          {t(
            'Only administrators can change meters and rates, review readings and bill usage.',
          )}
        </Banner>
      )}

      {resourceWorkspace ? (
        <>
          <MeteringResourceLog
            workspace={resourceWorkspace}
            actions={actions}
          />
          {resourceWorkspace.can_manage ? (
            <MeteringResourceImport actions={actions} />
          ) : null}
          <MeteringSeasonal workspace={resourceWorkspace} actions={actions} />
        </>
      ) : null}

      <Card
        title={t('Readings to Review ({count})', {
          count: formatLocalizedNumber(workspace.queue.length, locale),
        })}
        description={t(
          'Residents send readings with a photo. Check the photo before approving; only approved readings count.',
        )}
      >
        {workspace.queue.length === 0 ? (
          <p className="text-body text-ink-muted">{t('Nothing to review.')}</p>
        ) : (
          <ul className="grid gap-space-3">
            {workspace.queue.map((item) => (
              <QueueItem
                key={item.id}
                item={item}
                canManage={workspace.can_manage}
                actions={actions}
                fileRequest={fileRequest}
              />
            ))}
          </ul>
        )}
      </Card>

      {workspace.can_manage && activeMeters.length > 0 ? (
        <Card
          title={t('Record a Reading')}
          description={t('Readings you record are approved straight away.')}
        >
          <MeteringReadingForm
            meters={activeMeters}
            today={workspace.today}
            action={actions.record}
            mode="record"
            request={fileRequest}
          />
        </Card>
      ) : null}

      <Card
        title={t('Meters')}
        description={t('{count} meters in use.', {
          count: formatLocalizedNumber(activeMeters.length, locale),
        })}
      >
        <div className="grid gap-space-4">
          {workspace.meters.length === 0 ? (
            <p className="text-body text-ink-muted">{t('No meters yet.')}</p>
          ) : (
            <ul className="grid gap-space-3">
              {[...activeMeters, ...inactive].map((meter) => (
                <li
                  key={meter.id}
                  className="grid gap-space-2 rounded-md border border-rule p-space-4"
                >
                  <p className="font-semibold">{meteringMeterName(meter, t)}</p>
                  <p className="text-caption text-ink-muted">
                    {meter.serial_number
                      ? `${t('Serial')} ${meter.serial_number} · `
                      : ''}
                    {t(meter.active ? 'In use' : 'Not in use')} ·{' '}
                    {meter.last_reading_date
                      ? t('Last {value} {unit} on {date}', {
                          value: meteringDisplayValue(meter.base_value, locale),
                          unit: METERING_UNIT_LABELS[meter.meter_type],
                          date: meteringDisplayDate(
                            meter.last_reading_date,
                            locale,
                          ),
                        })
                      : t('Starting {value} {unit}', {
                          value: meteringDisplayValue(meter.base_value, locale),
                          unit: METERING_UNIT_LABELS[meter.meter_type],
                        })}
                  </p>
                  {workspace.can_manage ? (
                    <details className="grid gap-space-2">
                      <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                        {t('Edit {label}', { label: meter.label })}
                      </summary>
                      <MeterForm
                        meter={meter}
                        workspace={workspace}
                        actions={actions}
                      />
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {workspace.can_manage ? (
            <details className="grid gap-space-2">
              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                {t('Add a Meter')}
              </summary>
              <MeterForm meter={null} workspace={workspace} actions={actions} />
            </details>
          ) : null}
        </div>
      </Card>

      <Card
        title={t('Rates')}
        description={t(
          'One flat rate per meter type. The rate in force when usage is billed is stored on each charge.',
        )}
      >
        <div className="grid gap-space-4">
          {workspace.rates.length === 0 ? (
            <p className="text-body text-ink-muted">
              {t('No rates yet. Usage stays unbilled until a rate is set.')}
            </p>
          ) : (
            <ul className="grid gap-space-2">
              {workspace.rates.map((rate) => (
                <li key={rate.meter_type} className="text-body">
                  {t(METERING_TYPE_LABELS[rate.meter_type])}:{' '}
                  {meteringDisplayRate(
                    rate.rate_paise,
                    rate.meter_type,
                    locale,
                  )}{' '}
                  ({t('since')} {meteringDisplayTime(rate.set_at, locale)})
                </li>
              ))}
            </ul>
          )}
          {workspace.can_manage ? <RateForm actions={actions} /> : null}
          {workspace.rate_history.length > workspace.rates.length ? (
            <details className="grid gap-space-2">
              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                {t('Rate History')}
              </summary>
              <ul className="grid gap-space-2">
                {workspace.rate_history.map((rate) => (
                  <li key={rate.id} className="text-caption">
                    {t(METERING_TYPE_LABELS[rate.meter_type])}:{' '}
                    {meteringDisplayRate(
                      rate.rate_paise,
                      rate.meter_type,
                      locale,
                    )}{' '}
                    {t('from')} {meteringDisplayTime(rate.set_at, locale)}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </Card>

      <BillingCard workspace={workspace} actions={actions} />

      <ReportCard workspace={workspace} />

      <Card title={t('Recent Readings')}>
        {workspace.recent.length === 0 ? (
          <p className="text-body text-ink-muted">{t('No readings yet.')}</p>
        ) : (
          <ul className="grid gap-space-3">
            {workspace.recent.map((reading) => (
              <li
                key={reading.id}
                className="grid gap-space-1 rounded-md border border-rule p-space-4"
              >
                <p className="font-semibold">
                  {meteringMeterName(
                    {
                      label: reading.meter_label,
                      meter_type: reading.meter_type,
                      unit_number: reading.unit_number,
                    },
                    t,
                  )}
                </p>
                <p className="text-body">
                  {meteringDisplayValue(reading.reading_value, locale)}{' '}
                  {METERING_UNIT_LABELS[reading.meter_type]} {t('on')}{' '}
                  {meteringDisplayDate(reading.reading_date, locale)}
                  {reading.consumption !== null
                    ? ` · ${t('usage {value}', {
                        value: `${meteringDisplayValue(reading.consumption, locale)} ${METERING_UNIT_LABELS[reading.meter_type]}`,
                      })}`
                    : ''}
                  {reading.is_reset
                    ? ` · ${t('reset:')} ${reading.lower_reason}`
                    : ''}
                </p>
                <p className="text-caption text-ink-muted">
                  {reading.status === 'rejected'
                    ? `${t('Rejected:')} ${reading.rejection_reason ?? ''}`
                    : t('Approved')}{' '}
                  · {t(METERING_SOURCE_LABELS[reading.source])}
                  {reading.charge_status
                    ? ` · ${t(METERING_CHARGE_LABELS[reading.charge_status])}${reading.charge_status === 'billed' && reading.charge_amount_paise !== null ? ` ${meteringDisplayPaise(reading.charge_amount_paise, locale)}` : ''}`
                    : ''}
                </p>
                {reading.photo_path ? (
                  <MeteringPhotoLink
                    path={reading.photo_path}
                    request={fileRequest}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
