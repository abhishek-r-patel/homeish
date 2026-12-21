// Manage unreserved P82 requests and one-shot Amenity availability watches.
'use client';
import { useId, useState } from 'react';
import {
  createAmenityRequestBundleAction,
  createAmenityRequestAction,
  decideAmenityRequestAction,
  previewAmenityRequestAction,
  saveAmenityWatchAction,
  stopAmenityWatchAction,
} from '@/app/(resident)/amenities/actions';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { useUiTranslator } from '@/components/ui/language';
import {
  amenityRequestDecisionInputSchema,
  amenityRequestBundleInputSchema,
  amenityRequestPreviewInputSchema,
  amenityRequestInputSchema,
  amenityWatchInputSchema,
  amenityWatchStopInputSchema,
  type AmenityWorkspace,
} from '@/modules/amenity/schemas/validation';

type RequestView = {
  id: string;
  amenity_id: string;
  amenity_name: string;
  slot_id: string;
  unit_id: string;
  local_date: string;
  guest_count: number;
  status: string;
  decision_reason: string | null;
  version: number;
  created_at: string;
  items: {
    id: string;
    amenity_name: string;
    local_date: string;
    guest_count: number;
    status: string;
  }[];
};
type WatchView = {
  id: string;
  amenity_id: string;
  amenity_name: string;
  slot_id: string | null;
  local_date: string;
  any_time: boolean;
  active: boolean;
  notified_at: string | null;
  created_at: string;
};

function uuid() {
  return crypto.randomUUID();
}

export function AmenityAvailabilityControls({
  workspace,
  requests,
  watches,
  createAction = createAmenityRequestAction,
  createBundleAction = createAmenityRequestBundleAction,
  previewAction = previewAmenityRequestAction,
  decideAction = decideAmenityRequestAction,
  watchAction = saveAmenityWatchAction,
  stopAction = stopAmenityWatchAction,
}: {
  workspace: AmenityWorkspace;
  requests: RequestView[];
  watches: WatchView[];
  createAction?: ModuleFormAction;
  createBundleAction?: ModuleFormAction;
  previewAction?: ModuleFormAction;
  decideAction?: ModuleFormAction;
  watchAction?: ModuleFormAction;
  stopAction?: ModuleFormAction;
}) {
  const id = useId();
  const { translate: t } = useUiTranslator();
  const [previews, setPreviews] = useState<
    Record<
      string,
      {
        available: boolean;
        version: number;
        items: {
          item_id: string;
          available: boolean;
          rules_changed: boolean;
          competing_request_ids: string[];
        }[];
      }
    >
  >({});
  return (
    <Card
      title={t('Requests and Availability')}
      description={t(
        'Requests never reserve capacity. A matching availability alert never gives priority.',
      )}
    >
      <div className="grid gap-space-5">
        <ModuleActionForm
          action={createAction}
          submitLabel={t('Request Admin Review')}
          input={(form) =>
            amenityRequestInputSchema.parse({
              amenityId: String(form.get('amenityId') ?? ''),
              slotId: String(form.get('slotId') ?? ''),
              date: String(form.get('date') ?? ''),
              unitId: String(form.get('unitId') ?? ''),
              guestCount: Number(form.get('guestCount') ?? 0),
              rulesAccepted: form.get('rulesAccepted') === 'true',
              clientRequestId: uuid(),
            })
          }
        >
          <SelectInput
            id={`${id}-request-amenity`}
            label={t('Facility')}
            name="amenityId"
            options={workspace.amenities.map((amenity) => ({
              value: amenity.id,
              label: amenity.name,
            }))}
            required
          />
          <SelectInput
            id={`${id}-request-slot`}
            label={t('Requested slot')}
            name="slotId"
            options={workspace.slots.map((slot) => ({
              value: slot.id,
              label: `${slot.start} to ${slot.end}`,
            }))}
            required
          />
          <SelectInput
            id={`${id}-request-unit`}
            label={t('Unit')}
            name="unitId"
            options={workspace.units.map((unit) => ({
              value: unit.id,
              label: unit.number,
            }))}
            required
          />
          <TextInput
            id={`${id}-request-date`}
            label={t('Date')}
            name="date"
            required
            type="date"
          />
          <TextInput
            id={`${id}-request-guests`}
            inputMode="numeric"
            label={t('Guest count')}
            name="guestCount"
            required
          />
          <label className="inline-flex min-h-11 items-center gap-space-2">
            <input name="rulesAccepted" type="checkbox" value="true" />
            {t('I acknowledge the current rules')}
          </label>
        </ModuleActionForm>

        <ModuleActionForm
          action={createBundleAction}
          submitLabel={t('Request Room Bundle')}
          input={(form) =>
            amenityRequestBundleInputSchema.parse({
              unitId: String(form.get('bundleUnitId') ?? ''),
              rulesAccepted: form.get('bundleRulesAccepted') === 'true',
              items: [0, 1, 2, 3, 4].flatMap((index) => {
                const amenityId = String(
                  form.get(`bundleAmenity${index}`) ?? '',
                );
                if (!amenityId) return [];
                return [
                  {
                    amenityId,
                    slotId: String(form.get(`bundleSlot${index}`) ?? ''),
                    date: String(form.get(`bundleDate${index}`) ?? ''),
                    guestCount: Number(form.get(`bundleGuests${index}`) ?? 0),
                  },
                ];
              }),
              clientRequestId: uuid(),
            })
          }
        >
          <SelectInput
            id={`${id}-bundle-unit`}
            label={t('Unit')}
            name="bundleUnitId"
            options={workspace.units.map((unit) => ({
              value: unit.id,
              label: unit.number,
            }))}
            required
          />
          {[0, 1, 2, 3, 4].map((index) => (
            <fieldset
              className="grid gap-space-2 border-t border-rule pt-space-3"
              key={index}
            >
              <legend className="text-body-strong">
                {index === 0
                  ? t('Required room')
                  : `${t('Optional room')} ${index + 1}`}
              </legend>
              <SelectInput
                id={`${id}-bundle-amenity-${index}`}
                label={t('Facility')}
                name={`bundleAmenity${index}`}
                options={[
                  { value: '', label: t('Do not include this room') },
                  ...workspace.amenities.map((amenity) => ({
                    value: amenity.id,
                    label: amenity.name,
                  })),
                ]}
                required={index === 0}
              />
              <SelectInput
                id={`${id}-bundle-slot-${index}`}
                label={t('Recurring slot')}
                name={`bundleSlot${index}`}
                options={workspace.slots.map((slot) => ({
                  value: slot.id,
                  label: `${
                    workspace.amenities.find(
                      (amenity) => amenity.id === slot.amenity_id,
                    )?.name ?? t('Facility')
                  } · ${slot.start} to ${slot.end}`,
                }))}
                required={index === 0}
              />
              <TextInput
                id={`${id}-bundle-date-${index}`}
                label={t('Date')}
                name={`bundleDate${index}`}
                required={index === 0}
                type="date"
              />
              <TextInput
                id={`${id}-bundle-guests-${index}`}
                inputMode="numeric"
                label={t('Guest count')}
                name={`bundleGuests${index}`}
                required={index === 0}
              />
            </fieldset>
          ))}
          <label className="inline-flex min-h-11 items-center gap-space-2">
            <input name="bundleRulesAccepted" type="checkbox" value="true" />
            {t('I acknowledge the current rules for every selected room')}
          </label>
        </ModuleActionForm>

        <ModuleActionForm
          action={watchAction}
          submitLabel={t('Notify When Available')}
          input={(form) =>
            amenityWatchInputSchema.parse({
              amenityId: String(form.get('watchAmenityId') ?? ''),
              slotId: String(form.get('watchSlotId') || '').trim() || null,
              date: String(form.get('watchDate') ?? ''),
              unitId: String(form.get('watchUnitId') ?? ''),
              anyTime: form.get('anyTime') === 'true',
              guestCount: Number(form.get('watchGuestCount') ?? 0),
              sourceRequestId: null,
              clientRequestId: uuid(),
            })
          }
        >
          <SelectInput
            id={`${id}-watch-amenity`}
            label={t('Facility to watch')}
            name="watchAmenityId"
            options={workspace.amenities.map((amenity) => ({
              value: amenity.id,
              label: amenity.name,
            }))}
            required
          />
          <TextInput
            id={`${id}-watch-guests`}
            inputMode="numeric"
            label={t('Guests to match')}
            name="watchGuestCount"
            required
          />
          <SelectInput
            id={`${id}-watch-slot`}
            label={t('Exact slot')}
            name="watchSlotId"
            options={[
              { value: '', label: t('Any time on the date') },
              ...workspace.slots.map((slot) => ({
                value: slot.id,
                label: `${slot.start} to ${slot.end}`,
              })),
            ]}
          />
          <TextInput
            id={`${id}-watch-date`}
            label={t('Date to watch')}
            name="watchDate"
            required
            type="date"
          />
          <SelectInput
            id={`${id}-watch-unit`}
            label={t('Unit')}
            name="watchUnitId"
            options={workspace.units.map((unit) => ({
              value: unit.id,
              label: unit.number,
            }))}
            required
          />
          <label className="inline-flex min-h-11 items-center gap-space-2">
            <input name="anyTime" type="checkbox" value="true" />
            {t('Match any time on this date')}
          </label>
        </ModuleActionForm>

        <div className="grid gap-space-3">
          <h3 className="text-body-strong">{t('Amenity requests')}</h3>
          {requests.map((request) => (
            <Card key={request.id} title={request.amenity_name}>
              <p>
                {request.local_date} · {request.status}
              </p>
              {request.decision_reason ? (
                <p>{request.decision_reason}</p>
              ) : null}
              {workspace.can_manage && request.status === 'pending' ? (
                <div className="grid gap-space-2 expanded:grid-cols-2">
                  <ModuleActionForm
                    action={previewAction}
                    onSaved={(data) =>
                      setPreviews((current) => ({
                        ...current,
                        [request.id]: data as {
                          available: boolean;
                          version: number;
                          items: {
                            item_id: string;
                            available: boolean;
                            rules_changed: boolean;
                            competing_request_ids: string[];
                          }[];
                        },
                      }))
                    }
                    submitLabel={t('Preview Approval Impact')}
                    input={() =>
                      amenityRequestPreviewInputSchema.parse({
                        requestId: request.id,
                      })
                    }
                  >
                    <span className="sr-only">
                      {t('Preview Approval Impact')}
                    </span>
                  </ModuleActionForm>
                  {previews[request.id] ? (
                    <>
                      <p className="text-caption">
                        {previews[request.id]!.available
                          ? t(
                              'The complete room bundle is currently available.',
                            )
                          : t(
                              'One or more rooms changed or are unavailable. Refresh choices before approval.',
                            )}
                      </p>
                      <p className="text-caption">
                        {t('{count} competing pending requests', {
                          count: new Set(
                            previews[request.id]!.items.flatMap(
                              (item) => item.competing_request_ids,
                            ),
                          ).size,
                        })}
                      </p>
                    </>
                  ) : null}
                  <ModuleActionForm
                    action={decideAction}
                    submitLabel={t('Approve Request')}
                    input={() =>
                      amenityRequestDecisionInputSchema.parse({
                        requestId: request.id,
                        decision: 'approved',
                        reason: null,
                        expectedVersion: request.version,
                        clientRequestId: uuid(),
                      })
                    }
                  >
                    <span className="sr-only">{t('Approve Request')}</span>
                  </ModuleActionForm>
                  <ModuleActionForm
                    action={decideAction}
                    submitLabel={t('Reject Request')}
                    input={(form) =>
                      amenityRequestDecisionInputSchema.parse({
                        requestId: request.id,
                        decision: 'rejected',
                        reason: String(form.get('reason') ?? ''),
                        expectedVersion: request.version,
                        clientRequestId: uuid(),
                      })
                    }
                  >
                    <TextInput
                      id={`${id}-${request.id}-reason`}
                      label={t('Unavailable reason')}
                      maxLength={500}
                      name="reason"
                      required
                    />
                  </ModuleActionForm>
                </div>
              ) : null}
              {request.items.length > 1 ? (
                <ul className="text-caption">
                  {request.items.map((item) => (
                    <li key={item.id}>
                      {item.amenity_name} · {item.local_date} ·{' '}
                      {item.guest_count} {t('guests')}
                    </li>
                  ))}
                </ul>
              ) : null}
            </Card>
          ))}
        </div>

        <div className="grid gap-space-3">
          <h3 className="text-body-strong">{t('Availability watches')}</h3>
          {watches.length ? (
            watches.map((watch) => (
              <Card key={watch.id} title={watch.amenity_name}>
                <p>
                  {watch.local_date} ·{' '}
                  {watch.any_time ? t('Any time') : t('Exact slot')}
                </p>
                {watch.active ? (
                  <ModuleActionForm
                    action={stopAction}
                    submitLabel={t('Stop Watch')}
                    input={() =>
                      amenityWatchStopInputSchema.parse({ watchId: watch.id })
                    }
                  >
                    <span className="sr-only">{t('Stop Watch')}</span>
                  </ModuleActionForm>
                ) : (
                  <p className="text-caption text-ink-muted">
                    {watch.notified_at
                      ? t('One matching alert was sent; the watch stopped.')
                      : t('Watch stopped.')}
                  </p>
                )}
              </Card>
            ))
          ) : (
            <p className="text-caption text-ink-muted">
              {t('No availability watch saved.')}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
