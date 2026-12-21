// Configure P82 shared capacity, whole-space links, buffers and access features.
'use client';
import { useId, useState } from 'react';
import {
  previewAmenityClosureAction,
  saveAmenityCapacityAction,
  saveAmenityClosureAction,
  saveAmenityFacilitySettingsAction,
} from '@/app/(resident)/amenities/actions';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import {
  AMENITY_ACCESSIBILITY_FEATURES,
  amenityCapacityInputSchema,
  amenityFacilitySettingsInputSchema,
  amenityClosurePreviewInputSchema,
  amenityClosureSaveInputSchema,
  type AmenityCapacitySettings,
} from '@/modules/amenity/schemas/validation';

function optionalNumber(raw: FormDataEntryValue | null) {
  const value = String(raw ?? '').trim();
  return value === '' ? null : Number(value);
}

export function AmenityCapacityControls({
  capacity,
  action = saveAmenityCapacityAction,
  settingsAction = saveAmenityFacilitySettingsAction,
  previewClosureAction = previewAmenityClosureAction,
  closureAction = saveAmenityClosureAction,
}: {
  capacity: AmenityCapacitySettings;
  action?: ModuleFormAction;
  settingsAction?: ModuleFormAction;
  previewClosureAction?: ModuleFormAction;
  closureAction?: ModuleFormAction;
}) {
  const id = useId();
  const { translate: t } = useUiTranslator();
  const [closureImpact, setClosureImpact] = useState<{
    amenityId: string;
    startsLocal: string;
    endsLocal: string;
    affected: { reservation_id: string }[];
  } | null>(null);
  if (!capacity.can_manage) return null;
  return (
    <Card
      title={t('Shared Capacity and Access')}
      description={t(
        'Keep exclusive history unchanged. Shared mode, room parts and buffers affect only new reservations.',
      )}
    >
      <div className="grid gap-space-5">
        <ModuleActionForm
          action={settingsAction}
          submitLabel={t('Save Facility Policy')}
          input={(form) =>
            amenityFacilitySettingsInputSchema.parse({
              equipmentHireEnabled: form.get('equipmentHireEnabled') === 'true',
              damageMode: String(form.get('damageMode') ?? ''),
            })
          }
        >
          <label className="inline-flex min-h-11 items-center gap-space-2">
            <input
              defaultChecked={capacity.equipment_hire_enabled}
              name="equipmentHireEnabled"
              type="checkbox"
              value="true"
            />
            {t('Allow optional paid equipment hire')}
          </label>
          <SelectInput
            defaultValue={capacity.damage_mode}
            id={`${id}-damage-mode`}
            label={t('Damage settlement mode')}
            name="damageMode"
            options={[
              {
                value: 'deposit_first',
                label: t('Deduct held deposit first, then explicit fine'),
              },
              {
                value: 'full_fine',
                label: t(
                  'Fine the whole amount and refund the deposit externally',
                ),
              },
            ]}
          />
        </ModuleActionForm>
        <div className="grid gap-space-3 rounded-md border border-rule p-space-3">
          <h3 className="text-body-strong">
            {t('Planned and Emergency Closure')}
          </h3>
          <ModuleActionForm
            action={previewClosureAction}
            onSaved={(data) => {
              const result = data as {
                amenity_id: string;
                starts_local: string;
                ends_local: string;
                affected: { reservation_id: string }[];
              };
              setClosureImpact({
                amenityId: result.amenity_id,
                startsLocal: result.starts_local,
                endsLocal: result.ends_local,
                affected: result.affected,
              });
            }}
            submitLabel={t('Preview Closure Impact')}
            input={(form) =>
              amenityClosurePreviewInputSchema.parse({
                amenityId: String(form.get('amenityId') ?? ''),
                startsLocal: String(form.get('startsLocal') ?? ''),
                endsLocal: String(form.get('endsLocal') ?? ''),
              })
            }
          >
            <SelectInput
              id={`${id}-closure-amenity`}
              label={t('Facility')}
              name="amenityId"
              options={capacity.amenities.map((amenity) => ({
                value: amenity.id,
                label: amenity.name,
              }))}
            />
            <TextInput
              id={`${id}-closure-start`}
              label={t('Closure starts')}
              name="startsLocal"
              required
              type="datetime-local"
            />
            <TextInput
              id={`${id}-closure-end`}
              label={t('Closure ends')}
              name="endsLocal"
              required
              type="datetime-local"
            />
          </ModuleActionForm>
          {closureImpact ? (
            <ModuleActionForm
              action={closureAction}
              submitLabel={t('Save Closure')}
              input={(form) =>
                amenityClosureSaveInputSchema.parse({
                  amenityId: closureImpact.amenityId,
                  startsLocal: closureImpact.startsLocal,
                  endsLocal: closureImpact.endsLocal,
                  closureKind: String(form.get('closureKind') ?? ''),
                  reason: String(form.get('closureReason') ?? ''),
                  confirmedNoConflicts: closureImpact.affected.length === 0,
                  clientRequestId: crypto.randomUUID(),
                })
              }
            >
              <p className="text-caption">
                {t('{count} affected reservations', {
                  count: closureImpact.affected.length,
                })}
              </p>
              <SelectInput
                id={`${id}-closure-kind`}
                label={t('Closure kind')}
                name="closureKind"
                options={
                  closureImpact.affected.length
                    ? [{ value: 'emergency', label: t('Emergency') }]
                    : [
                        { value: 'planned', label: t('Planned') },
                        { value: 'emergency', label: t('Emergency') },
                      ]
                }
              />
              <TextInput
                id={`${id}-closure-reason`}
                label={t('Closure reason')}
                maxLength={500}
                minLength={5}
                name="closureReason"
                required
              />
            </ModuleActionForm>
          ) : null}
        </div>
        {capacity.amenities.map((amenity) => (
          <details
            className="rounded-md border border-rule p-space-3"
            key={amenity.id}
          >
            <summary className="cursor-pointer text-body-strong">
              {amenity.name} · {t(amenity.booking_mode)}
            </summary>
            <ModuleActionForm
              action={action}
              submitLabel={t('Save Capacity Rules')}
              input={(form) =>
                amenityCapacityInputSchema.parse({
                  amenityId: amenity.id,
                  parentAmenityId:
                    String(form.get('parentAmenityId') || '') || null,
                  bookingMode: String(form.get('bookingMode') ?? ''),
                  setupMinutes: Number(form.get('setupMinutes') ?? 0),
                  cleanupMinutes: Number(form.get('cleanupMinutes') ?? 0),
                  leadMinutes: Number(form.get('leadMinutes') ?? 0),
                  horizonDays: optionalNumber(form.get('horizonDays')),
                  dailyLimit: optionalNumber(form.get('dailyLimit')),
                  rollingLimit: optionalNumber(form.get('rollingLimit')),
                  weeklyPeakLimit: optionalNumber(form.get('weeklyPeakLimit')),
                  guestCapacity: Number(
                    form.get('guestCapacity') ?? amenity.capacity,
                  ),
                  accessibilityFeatures: form
                    .getAll('accessibilityFeatures')
                    .map(String),
                  expectedUpdatedAt: amenity.updated_at,
                })
              }
            >
              <SelectInput
                id={`${id}-${amenity.id}-parent`}
                defaultValue={amenity.parent_amenity_id ?? ''}
                label={t('Whole-space parent')}
                name="parentAmenityId"
                options={[
                  { value: '', label: t('This is a whole space') },
                  ...capacity.amenities
                    .filter(
                      (candidate) =>
                        candidate.id !== amenity.id &&
                        candidate.parent_amenity_id === null,
                    )
                    .map((candidate) => ({
                      value: candidate.id,
                      label: candidate.name,
                    })),
                ]}
              />
              <SelectInput
                id={`${id}-${amenity.id}-mode`}
                defaultValue={amenity.booking_mode}
                label={t('Booking mode')}
                name="bookingMode"
                options={[
                  { value: 'exclusive', label: t('Exclusive') },
                  { value: 'shared', label: t('Shared capacity') },
                ]}
              />
              <div className="grid gap-space-3 expanded:grid-cols-3">
                <TextInput
                  defaultValue={amenity.setup_minutes}
                  id={`${id}-${amenity.id}-setup`}
                  inputMode="numeric"
                  label={t('Setup minutes')}
                  name="setupMinutes"
                  required
                />
                <TextInput
                  defaultValue={amenity.cleanup_minutes}
                  id={`${id}-${amenity.id}-cleanup`}
                  inputMode="numeric"
                  label={t('Cleaning minutes')}
                  name="cleanupMinutes"
                  required
                />
                <TextInput
                  defaultValue={amenity.lead_minutes}
                  id={`${id}-${amenity.id}-lead`}
                  inputMode="numeric"
                  label={t('Lead minutes')}
                  name="leadMinutes"
                  required
                />
              </div>
              <div className="grid gap-space-3 expanded:grid-cols-4">
                <TextInput
                  defaultValue={amenity.horizon_days ?? ''}
                  id={`${id}-${amenity.id}-horizon`}
                  inputMode="numeric"
                  label={t('Booking horizon days')}
                  name="horizonDays"
                />
                <TextInput
                  defaultValue={amenity.daily_limit ?? ''}
                  id={`${id}-${amenity.id}-daily`}
                  inputMode="numeric"
                  label={t('Daily household limit')}
                  name="dailyLimit"
                />
                <TextInput
                  defaultValue={amenity.rolling_limit ?? ''}
                  id={`${id}-${amenity.id}-rolling`}
                  inputMode="numeric"
                  label={t('Rolling seven-day limit')}
                  name="rollingLimit"
                />
                <TextInput
                  defaultValue={amenity.weekly_peak_limit ?? ''}
                  id={`${id}-${amenity.id}-peak`}
                  inputMode="numeric"
                  label={t('Weekly peak limit')}
                  name="weeklyPeakLimit"
                />
              </div>
              <TextInput
                defaultValue={amenity.guest_capacity}
                id={`${id}-${amenity.id}-guest-capacity`}
                inputMode="numeric"
                label={t('Maximum guests per booking')}
                max={amenity.capacity}
                min={0}
                name="guestCapacity"
                required
              />
              <fieldset className="grid gap-space-2">
                <legend className="text-body-strong">
                  {t('Accessibility features')}
                </legend>
                {AMENITY_ACCESSIBILITY_FEATURES.map((feature) => (
                  <label
                    className="inline-flex min-h-11 items-center gap-space-2"
                    key={feature}
                  >
                    <input
                      defaultChecked={amenity.accessibility_features.includes(
                        feature,
                      )}
                      name="accessibilityFeatures"
                      type="checkbox"
                      value={feature}
                    />
                    {t(feature.replaceAll('_', ' '))}
                  </label>
                ))}
              </fieldset>
            </ModuleActionForm>
          </details>
        ))}
      </div>
    </Card>
  );
}
