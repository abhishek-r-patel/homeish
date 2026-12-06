// Let administrators manage slots, allocations, waitlists, reports and photo retention; committee members read only.
'use client';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  PARKING_CONDITION_STATUSES,
  PARKING_SLOT_TYPES,
  parkingAllocateInputSchema,
  parkingConditionInputSchema,
  parkingSlotInputSchema,
  type ParkingAdminWorkspace,
} from '@/modules/parking/schemas/validation';
import {
  PARKING_CONDITION_LABELS,
  PARKING_SLOT_TYPE_LABELS,
  parkingLinkedVehicles,
} from '@/modules/parking/server/presentation';
import { useId } from 'react';
import {
  ParkingQuickAction,
  parkingDisplayTime,
  useParkingCopy,
  type ParkingActions,
} from './shared';

export type AdminSlot = ParkingAdminWorkspace['slots'][number];

export function SlotForm({
  slot,
  actions,
}: {
  slot: AdminSlot | null;
  actions: ParkingActions;
}) {
  const { t } = useParkingCopy();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.saveSlot}
      idempotent
      submitLabel={
        slot ? t('Save Slot {label}', { label: slot.label }) : t('Add Slot')
      }
      input={(form, clientRequestId) =>
        parkingSlotInputSchema.parse({
          slotId: slot?.id ?? null,
          label: String(form.get('label') ?? ''),
          slotType: slot?.slot_type ?? form.get('slotType'),
          locationNote: String(form.get('locationNote') ?? ''),
          expectedVersion: slot?.version ?? null,
          clientRequestId,
        })
      }
    >
      <TextInput
        id={`${id}-label`}
        name="label"
        label={t('Slot Label or Number')}
        required
        maxLength={40}
        defaultValue={slot?.label}
        autoComplete="off"
      />
      {slot ? (
        <p className="text-caption text-ink-muted">
          {t(
            'Type: {type}. Archive the slot and add a new one to change its type.',
            {
              type: t(PARKING_SLOT_TYPE_LABELS[slot.slot_type]),
            },
          )}
        </p>
      ) : (
        <SelectInput
          id={`${id}-type`}
          name="slotType"
          label={t('Slot Type')}
          required
          options={PARKING_SLOT_TYPES.map((value) => ({
            value,
            label: t(PARKING_SLOT_TYPE_LABELS[value]),
          }))}
        />
      )}
      <TextInput
        id={`${id}-location`}
        name="locationNote"
        label={t('Location Note (Optional)')}
        helpText={t('For example Basement 1, near lift B.')}
        maxLength={200}
        defaultValue={slot?.location_note ?? ''}
        autoComplete="off"
      />
    </ModuleActionForm>
  );
}

export function AllocateForm({
  slot,
  workspace,
  actions,
}: {
  slot: AdminSlot;
  workspace: ParkingAdminWorkspace & { can_edit_settings?: boolean };
  actions: ParkingActions;
}) {
  const { t } = useParkingCopy();
  const id = useId();
  const next = workspace.queues.find(
    (request) =>
      request.slot_type === slot.slot_type && request.queue_position === 1,
  );
  return (
    <ModuleActionForm
      action={actions.allocate}
      submitLabel={t('Allocate Slot {label}', { label: slot.label })}
      input={(form) =>
        parkingAllocateInputSchema.parse({
          slotId: slot.id,
          unitId: form.get('unitId'),
          skipReason: String(form.get('skipReason') ?? ''),
        })
      }
    >
      <p className="text-caption text-ink-muted">
        {next
          ? t(
              'Next in the {type} waitlist: unit {unit}. Allocating to any other unit needs a reason, which is recorded.',
              {
                type: t(PARKING_SLOT_TYPE_LABELS[slot.slot_type]),
                unit: next.unit_number,
              },
            )
          : t('Nobody is waiting for this slot type.')}
      </p>
      <SelectInput
        id={`${id}-unit`}
        name="unitId"
        label={t('Unit')}
        required
        defaultValue={next?.unit_id ?? workspace.units[0]?.id}
        options={workspace.units.map((unit) => ({
          value: unit.id,
          label: t('Unit {unit}', { unit: unit.number }),
        }))}
      />
      {next ? (
        <TextAreaInput
          id={`${id}-reason`}
          name="skipReason"
          label={t(
            'Reason for Skipping the Waitlist (Only If Not the Next Unit)',
          )}
          maxLength={500}
        />
      ) : null}
    </ModuleActionForm>
  );
}

export function ConditionForm({
  slot,
  actions,
}: {
  slot: AdminSlot;
  actions: ParkingActions;
}) {
  const { t } = useParkingCopy();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.setCondition}
      submitLabel={t('Save Condition for Slot {label}', { label: slot.label })}
      input={(form) =>
        parkingConditionInputSchema.parse({
          slotId: slot.id,
          conditionStatus: form.get('conditionStatus'),
          expectedVersion: slot.version,
        })
      }
    >
      <SelectInput
        id={`${id}-condition`}
        name="conditionStatus"
        label={t('Slot Condition')}
        defaultValue={slot.condition_status ?? 'available'}
        options={PARKING_CONDITION_STATUSES.map((value) => ({
          value,
          label: t(PARKING_CONDITION_LABELS[value]),
        }))}
      />
    </ModuleActionForm>
  );
}

export function SlotItem({
  slot,
  workspace,
  actions,
}: {
  slot: AdminSlot;
  workspace: ParkingAdminWorkspace;
  actions: ParkingActions;
}) {
  const allocation = slot.allocation;
  const { locale, t } = useParkingCopy();
  const linked = allocation ? parkingLinkedVehicles(allocation) : [];
  const manage = workspace.can_manage && !slot.archived_at;
  return (
    <li className="grid gap-space-3 rounded-md border border-rule p-space-4">
      <div className="grid gap-space-1">
        <p className="text-body-strong">
          {t('Slot {label} · {type}', {
            label: slot.label,
            type: t(PARKING_SLOT_TYPE_LABELS[slot.slot_type]),
          })}
        </p>
        <p className="text-caption text-ink-muted">
          {slot.archived_at
            ? t('Archived {date}', {
                date: parkingDisplayTime(slot.archived_at ?? '', locale),
              })
            : allocation
              ? t('Allocated to unit {unit} since {date}', {
                  unit: allocation.unit_number,
                  date: parkingDisplayTime(allocation.started_at, locale),
                })
              : slot.slot_type === 'visitor'
                ? t('Visitor slot, used through visitor passes')
                : t('Free')}
          {slot.location_note ? ` · ${slot.location_note}` : ''}
        </p>
        <p className="text-caption">
          {t('Condition: {condition}', {
            condition: t(
              PARKING_CONDITION_LABELS[slot.condition_status ?? 'available'],
            ),
          })}
        </p>
        {allocation?.skip_reason ? (
          <p className="text-caption">
            {t('Waitlist skipped:')} {allocation.skip_reason}
          </p>
        ) : null}
        {workspace.directory_enabled && allocation ? (
          <p className="text-caption">
            {t('Vehicles:')}{' '}
            {linked.length > 0
              ? linked.map((vehicle) => vehicle.registration_number).join(', ')
              : t('none marked')}
          </p>
        ) : null}
      </div>
      {manage ? (
        <div className="grid gap-space-3">
          {allocation ? (
            <ParkingQuickAction
              action={actions.endAllocation}
              label={t('End Allocation of Slot {label}', { label: slot.label })}
              confirmMessage={t(
                "End unit {unit}'s allocation of slot {label}?",
                {
                  unit: allocation.unit_number,
                  label: slot.label,
                },
              )}
              input={{ allocationId: allocation.id }}
            />
          ) : slot.slot_type !== 'visitor' ? (
            <details className="grid gap-space-2">
              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                {t('Allocate Slot {label}', { label: slot.label })}
              </summary>
              <AllocateForm
                slot={slot}
                workspace={workspace}
                actions={actions}
              />
            </details>
          ) : null}
          <details className="grid gap-space-2">
            <summary className="min-h-12 cursor-pointer content-center text-brand underline">
              {t('Edit Slot {label}', { label: slot.label })}
            </summary>
            <SlotForm slot={slot} actions={actions} />
          </details>
          <details className="grid gap-space-2">
            <summary className="min-h-12 cursor-pointer content-center text-brand underline">
              {t('Set Condition for Slot {label}', { label: slot.label })}
            </summary>
            <ConditionForm slot={slot} actions={actions} />
          </details>
          {allocation ? null : (
            <ParkingQuickAction
              action={actions.archiveSlot}
              label={t('Archive Slot {label}', { label: slot.label })}
              confirmMessage={t('Archive slot {label}? Its history is kept.', {
                label: slot.label,
              })}
              input={{ slotId: slot.id, expectedVersion: slot.version }}
            />
          )}
        </div>
      ) : null}
    </li>
  );
}
