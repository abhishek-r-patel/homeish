// Select, save and change an atomic P82 set of Amenity dates.
'use client';
import { useId } from 'react';
import {
  changeAmenitySeriesDateAction,
  saveAmenitySeriesAction,
} from '@/app/(resident)/amenities/actions';
import { Card } from '@/components/ui/record-display';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { useUiTranslator } from '@/components/ui/language';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import {
  amenitySeriesDateChangeInputSchema,
  amenitySeriesInputSchema,
  type AmenitySeries,
  type AmenityWorkspace,
} from '@/modules/amenity/schemas/validation';

function uuid() {
  return crypto.randomUUID();
}

export function AmenitySeriesControls({
  workspace,
  series,
  saveAction = saveAmenitySeriesAction,
  changeAction = changeAmenitySeriesDateAction,
}: {
  workspace: AmenityWorkspace;
  series: AmenitySeries;
  saveAction?: ModuleFormAction;
  changeAction?: ModuleFormAction;
}) {
  const id = useId();
  const { translate: t } = useUiTranslator();
  return (
    <Card
      title={t('Repeated Facility Dates')}
      description={t(
        'Every date is checked together. No selected date is saved if one becomes unavailable.',
      )}
    >
      <div className="grid gap-space-5">
        <ModuleActionForm
          action={saveAction}
          submitLabel={t('Save All Selected Dates')}
          input={(form) =>
            amenitySeriesInputSchema.parse({
              amenityId: String(form.get('amenityId') ?? ''),
              slotId: String(form.get('slotId') ?? ''),
              unitId: String(form.get('unitId') ?? ''),
              pattern: String(form.get('pattern') ?? ''),
              guestCount: Number(form.get('guestCount') ?? 0),
              rulesAccepted: form.get('rulesAccepted') === 'true',
              dates: String(form.get('dates') ?? '')
                .split(/[\n,]/)
                .map((value) => value.trim())
                .filter(Boolean),
              expectedUpdatedAt: String(form.get('expectedUpdatedAt') ?? ''),
              clientRequestId: uuid(),
            })
          }
        >
          <SelectInput
            id={`${id}-amenity`}
            label={t('Facility')}
            name="amenityId"
            options={workspace.amenities.map((amenity) => ({
              value: amenity.id,
              label: amenity.name,
            }))}
            required
          />
          <SelectInput
            id={`${id}-slot`}
            label={t('Recurring slot')}
            name="slotId"
            options={workspace.slots.map((slot) => ({
              value: slot.id,
              label: `${slot.start} to ${slot.end}`,
            }))}
            required
          />
          <SelectInput
            id={`${id}-unit`}
            label={t('Unit')}
            name="unitId"
            options={workspace.units.map((unit) => ({
              value: unit.id,
              label: unit.number,
            }))}
            required
          />
          <SelectInput
            id={`${id}-pattern`}
            label={t('Pattern')}
            name="pattern"
            options={[
              { value: 'single_dates', label: t('Selected dates') },
              { value: 'weekly', label: t('Weekly') },
              { value: 'alternate_weekly', label: t('Alternate week') },
              { value: 'monthly_day', label: t('Monthly day') },
              { value: 'monthly_weekday', label: t('Monthly weekday') },
            ]}
          />
          <TextInput
            id={`${id}-guests`}
            inputMode="numeric"
            label={t('Repeated date guest count')}
            name="guestCount"
            required
          />
          <label className="grid gap-space-1">
            <span className="text-caption text-ink-muted">
              {t('One date per line, or separated by commas')}
            </span>
            <textarea
              className="min-h-32 rounded-md border border-rule-strong bg-surface p-space-3"
              name="dates"
              required
            />
          </label>
          <SelectInput
            id={`${id}-version`}
            label={t('Current facility rules and price version')}
            name="expectedUpdatedAt"
            options={workspace.amenities.map((amenity) => ({
              value: amenity.updated_at,
              label: `${amenity.name} · ${amenity.updated_at}`,
            }))}
            required
          />
          <label className="inline-flex min-h-11 items-center gap-space-2">
            <input name="rulesAccepted" type="checkbox" value="true" />
            {t('I acknowledge the current rules for every selected date')}
          </label>
        </ModuleActionForm>

        <div className="grid gap-space-3">
          <h3 className="text-body-strong">{t('Saved date sets')}</h3>
          {series.length ? (
            series.map((item) => (
              <Card key={item.id} title={`${t(item.pattern)} · ${item.status}`}>
                <div className="grid gap-space-2">
                  {item.dates.map((date) => (
                    <div
                      className="grid gap-space-2 border-t border-rule pt-space-2"
                      key={date.id}
                    >
                      <p>
                        {date.local_date} · {t(date.state)}
                      </p>
                      {date.state === 'confirmed' ? (
                        <div className="grid gap-space-2 expanded:grid-cols-2">
                          {(['skip', 'cancel'] as const).map((action) => (
                            <ModuleActionForm
                              action={changeAction}
                              key={action}
                              submitLabel={
                                action === 'skip'
                                  ? t('Skip This Date')
                                  : t('Cancel This Date')
                              }
                              input={() =>
                                amenitySeriesDateChangeInputSchema.parse({
                                  seriesDateId: date.id,
                                  action,
                                  newDate: null,
                                  reason: null,
                                  expectedVersion: date.version,
                                })
                              }
                            >
                              <span className="sr-only">{action}</span>
                            </ModuleActionForm>
                          ))}
                          <ModuleActionForm
                            action={changeAction}
                            submitLabel={t('Move This Date')}
                            input={(form) =>
                              amenitySeriesDateChangeInputSchema.parse({
                                seriesDateId: date.id,
                                action: 'move',
                                newDate:
                                  String(form.get('newDate') ?? '') || null,
                                reason:
                                  String(form.get('reason') ?? '') || null,
                                expectedVersion: date.version,
                              })
                            }
                          >
                            <TextInput
                              id={`${id}-${date.id}-new-date`}
                              label={t('New date')}
                              name="newDate"
                              required
                              type="date"
                            />
                            <TextInput
                              id={`${id}-${date.id}-reason`}
                              label={t('Move reason')}
                              maxLength={500}
                              name="reason"
                            />
                          </ModuleActionForm>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </Card>
            ))
          ) : (
            <p className="text-caption text-ink-muted">
              {t('No repeated dates saved.')}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
