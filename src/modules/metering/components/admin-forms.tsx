// Manage meters, rates, the reading approval queue, utility billing and the consumption report.
'use client';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { ValidationError } from '@/core/errors';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  METERING_REASON_MAX,
  METERING_SCOPES,
  METERING_TYPES,
  meteringMeterInputSchema,
  meteringRateInputSchema,
  meteringReviewInputSchema,
  type MeteringAdminMeter,
  type MeteringAdminWorkspace,
  type MeteringQueueItem,
  type MeteringScope,
} from '@/modules/metering/schemas/validation';
import {
  METERING_SCOPE_LABELS,
  METERING_TYPE_LABELS,
  METERING_UNIT_LABELS,
  meteringConsumption,
  meteringRatePaiseFromRupees,
} from '@/modules/metering/server/presentation';
import { useId, useState } from 'react';
import { MeteringPhotoLink, meteringMeterName } from './reading-controls';
import {
  meteringDisplayDate,
  meteringDisplayTime,
  meteringDisplayValue,
  useMeteringCopy,
  type MeteringActions,
} from './shared';

export function MeterForm({
  meter,
  workspace,
  actions,
}: {
  meter: MeteringAdminMeter | null;
  workspace: MeteringAdminWorkspace;
  actions: MeteringActions;
}) {
  const { locale, t } = useMeteringCopy();
  const id = useId();
  const [scope, setScope] = useState<MeteringScope>(meter?.scope ?? 'unit');
  return (
    <ModuleActionForm
      action={actions.saveMeter}
      idempotent
      submitLabel={
        meter ? t('Save meter {label}', { label: meter.label }) : t('Add meter')
      }
      input={(form, clientRequestId) =>
        meteringMeterInputSchema.parse({
          meterId: meter?.id ?? null,
          meterType: meter?.meter_type ?? form.get('meterType'),
          scope: meter?.scope ?? scope,
          unitId: meter
            ? meter.unit_id
            : scope === 'unit'
              ? String(form.get('unitId') ?? '') || null
              : null,
          label: String(form.get('label') ?? ''),
          serialNumber: String(form.get('serialNumber') ?? ''),
          initialReading: meter?.has_readings
            ? meter.initial_reading
            : String(form.get('initialReading') ?? ''),
          active: form.get('active') === 'on',
          expectedVersion: meter?.version ?? null,
          clientRequestId,
        })
      }
    >
      {meter ? (
        <p className="text-caption text-ink-muted">
          {t(METERING_TYPE_LABELS[meter.meter_type])} ·{' '}
          {meter.unit_number
            ? t('Unit {unit}', { unit: meter.unit_number })
            : t(METERING_SCOPE_LABELS.common)}
          . {t('Type, scope and unit cannot change; add a new meter instead.')}
        </p>
      ) : (
        <>
          <SelectInput
            id={`${id}-type`}
            name="meterType"
            label={t('Meter type')}
            required
            options={METERING_TYPES.map((value) => ({
              value,
              label: `${t(METERING_TYPE_LABELS[value])} (${METERING_UNIT_LABELS[value]})`,
            }))}
          />
          <SelectInput
            id={`${id}-scope`}
            name="scope"
            label={t('Belongs to')}
            required
            value={scope}
            onChange={(event) =>
              setScope(event.currentTarget.value as MeteringScope)
            }
            options={METERING_SCOPES.map((value) => ({
              value,
              label: t(METERING_SCOPE_LABELS[value]),
            }))}
            helpText={t('Common-area meters are never billed to a unit.')}
          />
          {scope === 'unit' ? (
            <SelectInput
              id={`${id}-unit`}
              name="unitId"
              label={t('Unit')}
              required
              placeholder={t('Choose a unit')}
              options={workspace.units.map((unit) => ({
                value: unit.id,
                label: t('Unit {unit}', { unit: unit.number }),
              }))}
            />
          ) : null}
        </>
      )}
      <TextInput
        id={`${id}-label`}
        name="label"
        label={t('Meter label')}
        helpText={t('For example A-101 water or Clubhouse DG.')}
        required
        maxLength={60}
        defaultValue={meter?.label}
        autoComplete="off"
      />
      <TextInput
        id={`${id}-serial`}
        name="serialNumber"
        label={t('Serial number (optional)')}
        maxLength={60}
        defaultValue={meter?.serial_number ?? ''}
        autoComplete="off"
      />
      {meter?.has_readings ? (
        <p className="text-caption text-ink-muted">
          {t(
            'Starting reading {value}. It cannot change after readings exist.',
            {
              value: meteringDisplayValue(meter.initial_reading, locale),
            },
          )}
        </p>
      ) : (
        <TextInput
          id={`${id}-initial`}
          name="initialReading"
          label={t('Starting reading')}
          helpText={t(
            'The meter value when Homeish starts tracking it. Up to 3 decimals.',
          )}
          inputMode="decimal"
          required
          maxLength={20}
          defaultValue={meter ? meter.initial_reading : '0'}
          autoComplete="off"
        />
      )}
      <CheckboxInput
        id={`${id}-active`}
        name="active"
        label={t('In use')}
        description={t('Readings can only be added to meters in use.')}
        defaultChecked={meter?.active ?? true}
      />
    </ModuleActionForm>
  );
}

export function RateForm({ actions }: { actions: MeteringActions }) {
  const { t } = useMeteringCopy();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.setRate}
      idempotent
      submitLabel={t('Save rate')}
      input={(form, clientRequestId) => {
        const ratePaise = meteringRatePaiseFromRupees(
          String(form.get('rate') ?? ''),
        );
        if (ratePaise === null) {
          throw new ValidationError({
            rate: t('Enter rupees with up to 2 decimals, for example 8.50.'),
          });
        }
        return meteringRateInputSchema.parse({
          meterType: form.get('meterType'),
          ratePaise,
          clientRequestId,
        });
      }}
    >
      <SelectInput
        id={`${id}-type`}
        name="meterType"
        label={t('Meter type')}
        required
        options={METERING_TYPES.map((value) => ({
          value,
          label: t(METERING_TYPE_LABELS[value]),
        }))}
      />
      <TextInput
        id={`${id}-rate`}
        name="rate"
        label={t('Rate in rupees per unit of usage')}
        helpText={t(
          'Per kL of water, kWh of electricity or DG, or SCM of gas. Applies to readings not yet billed.',
        )}
        inputMode="decimal"
        required
        maxLength={12}
        autoComplete="off"
      />
    </ModuleActionForm>
  );
}

export function QueueItem({
  item,
  canManage,
  actions,
  fileRequest,
}: {
  item: MeteringQueueItem;
  canManage: boolean;
  actions: MeteringActions;
  fileRequest?: typeof fetch;
}) {
  const { locale, t } = useMeteringCopy();
  const id = useId();
  const unit = METERING_UNIT_LABELS[item.meter_type];
  const preview = meteringConsumption(item.base_value, item.reading_value);
  return (
    <li className="grid gap-space-3 rounded-md border border-rule p-space-4">
      <div className="grid gap-space-1">
        <p className="font-semibold">
          {meteringMeterName(
            {
              label: item.meter_label,
              meter_type: item.meter_type,
              unit_number: item.unit_number,
            },
            t,
          )}
        </p>
        <p className="text-body">
          {meteringDisplayValue(item.reading_value, locale)} {unit} {t('on')}{' '}
          {meteringDisplayDate(item.reading_date, locale)} · {t('previous')}{' '}
          {meteringDisplayValue(item.base_value, locale)} {unit}
        </p>
        <p className="text-body">
          {preview.isReset
            ? t(
                'Lower than the previous reading: counts as {zero} usage and resets the meter. Reason: {reason}.',
                {
                  zero: formatLocalizedNumber(0, locale),
                  reason:
                    item.lower_reason ?? t('none given, add one to approve'),
                },
              )
            : t('Usage {value} {unit}', {
                value: meteringDisplayValue(preview.consumption, locale),
                unit,
              })}
        </p>
        <p className="text-caption text-ink-muted">
          {t('Sent by')} {item.submitted_by ?? t('a resident')} ·{' '}
          {meteringDisplayTime(item.created_at, locale)}
        </p>
      </div>
      {item.photo_path ? (
        <MeteringPhotoLink path={item.photo_path} request={fileRequest} />
      ) : null}
      {canManage ? (
        <div className="grid gap-space-3 md:grid-cols-2">
          <ModuleActionForm
            action={actions.review}
            submitLabel={t('Approve')}
            input={(form) =>
              meteringReviewInputSchema.parse({
                readingId: item.id,
                decision: 'approve',
                reason: String(form.get('reason') ?? ''),
              })
            }
          >
            {preview.isReset && !item.lower_reason ? (
              <TextAreaInput
                id={`${id}-approve`}
                name="reason"
                label={t('Why is the reading lower?')}
                required
                maxLength={METERING_REASON_MAX}
              />
            ) : null}
          </ModuleActionForm>
          <ModuleActionForm
            action={actions.review}
            submitLabel={t('Reject')}
            input={(form) =>
              meteringReviewInputSchema.parse({
                readingId: item.id,
                decision: 'reject',
                reason: String(form.get('reason') ?? ''),
              })
            }
          >
            <TextAreaInput
              id={`${id}-reject`}
              name="reason"
              label={t('Reason for rejecting')}
              helpText={t(
                'The resident sees this, for example the photo is unclear.',
              )}
              required
              maxLength={METERING_REASON_MAX}
            />
          </ModuleActionForm>
        </div>
      ) : null}
    </li>
  );
}
