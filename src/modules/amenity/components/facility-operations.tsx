// Reserve equipment, record checks and settle P82 damage without exposing other flats' data.
'use client';
import { useId } from 'react';
import {
  assignAmenityInspectionAction,
  assignStandaloneAmenityEquipmentAction,
  decideAmenityEquipmentReplacementAction,
  openAmenityDamageAction,
  recordAmenityCheckAction,
  reserveAmenityEquipmentAction,
  respondAmenityDamageAction,
  saveAmenityEquipmentAction,
  settleAmenityDamageAction,
  resolveAmenityDamageAction,
  reserveStandaloneAmenityEquipmentAction,
  transitionStandaloneAmenityEquipmentAction,
  recordStandaloneEquipmentDepositEventAction,
  offerAmenityEquipmentReplacementAction,
  transitionAmenityEquipmentAction,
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
  amenityCheckInputSchema,
  amenityDamageOpenInputSchema,
  amenityDamageResponseInputSchema,
  amenityDamageSettleInputSchema,
  amenityDamageResolveInputSchema,
  amenityEquipmentReserveInputSchema,
  amenityEquipmentSaveInputSchema,
  amenityEquipmentTransitionInputSchema,
  amenityStandaloneEquipmentReserveInputSchema,
  amenityStandaloneEquipmentTransitionInputSchema,
  amenityStandaloneEquipmentAssignmentInputSchema,
  amenityStandaloneEquipmentDepositEventInputSchema,
  amenityEquipmentReplacementDecisionInputSchema,
  amenityEquipmentReplacementOfferInputSchema,
  amenityInspectionAssignmentInputSchema,
  type AmenityEquipmentReplacementWork,
} from '@/modules/amenity/schemas/validation';

type Equipment = {
  id: string;
  amenity_id: string | null;
  name: string;
  quantity: number;
  unavailable_quantity: number;
  fee_paise: number;
  deposit_paise: number;
  active: boolean;
  version: number;
  updated_at: string;
};
type Reservation = {
  id: string;
  booking_id: string;
  amenity_id: string;
  amenity_name: string;
  unit_id: string;
  unit_number: string;
  actual_starts_at: string;
  actual_ends_at: string;
  guest_count: number;
  attendee_count: number;
  assigned_supervisor_membership_id: string | null;
  status: string;
  version: number;
  equipment: {
    id: string;
    equipment_id: string;
    name: string;
    quantity: number;
    issued_quantity: number;
    returned_quantity: number;
    status: string;
    version: number;
  }[];
};
type DamageCase = {
  id: string;
  reservation_id: string;
  booking_id: string;
  amount_paise: number;
  evidence_path: string;
  reason: string;
  status: string;
  response_deadline: string;
  household_response: string | null;
  household_note: string | null;
  resolution_note: string | null;
  deduction_paise: number | null;
  fine_paise: number | null;
  refund_paise: number | null;
  version: number;
};
type StandaloneHire = {
  id: string;
  equipment_id: string;
  equipment_name: string;
  unit_id: string;
  starts_at: string;
  ends_at: string;
  quantity: number;
  deposit_total_paise: number;
  deposit_held_paise: number;
  status: string;
  version: number;
  assigned_supervisor_membership_id: string | null;
};

function uuid() {
  return crypto.randomUUID();
}

export function AmenityFacilityOperations({
  amenities,
  equipment,
  reservations,
  damageCases,
  supervisors = [],
  equipmentHires = [],
  replacementWork = [],
  units = [],
  canManage,
  canInspect,
  canReserve,
  saveEquipmentAction = saveAmenityEquipmentAction,
  reserveAction = reserveAmenityEquipmentAction,
  transitionAction = transitionAmenityEquipmentAction,
  checkAction = recordAmenityCheckAction,
  openDamageAction = openAmenityDamageAction,
  respondDamageAction = respondAmenityDamageAction,
  settleDamageAction = settleAmenityDamageAction,
  resolveDamageAction = resolveAmenityDamageAction,
  assignInspectionAction = assignAmenityInspectionAction,
  reserveStandaloneAction = reserveStandaloneAmenityEquipmentAction,
  transitionStandaloneAction = transitionStandaloneAmenityEquipmentAction,
  assignStandaloneAction = assignStandaloneAmenityEquipmentAction,
  recordStandaloneDepositAction = recordStandaloneEquipmentDepositEventAction,
  offerReplacementAction = offerAmenityEquipmentReplacementAction,
  decideReplacementAction = decideAmenityEquipmentReplacementAction,
}: {
  amenities: { id: string; name: string }[];
  equipment: Equipment[];
  reservations: Reservation[];
  damageCases: DamageCase[];
  supervisors?: { membership_id: string; name: string }[];
  equipmentHires?: StandaloneHire[];
  replacementWork?: AmenityEquipmentReplacementWork[];
  units?: { id: string; number: string }[];
  canManage: boolean;
  canInspect: boolean;
  canReserve: boolean;
  saveEquipmentAction?: ModuleFormAction;
  reserveAction?: ModuleFormAction;
  transitionAction?: ModuleFormAction;
  checkAction?: ModuleFormAction;
  openDamageAction?: ModuleFormAction;
  respondDamageAction?: ModuleFormAction;
  settleDamageAction?: ModuleFormAction;
  resolveDamageAction?: ModuleFormAction;
  assignInspectionAction?: ModuleFormAction;
  reserveStandaloneAction?: ModuleFormAction;
  transitionStandaloneAction?: ModuleFormAction;
  assignStandaloneAction?: ModuleFormAction;
  recordStandaloneDepositAction?: ModuleFormAction;
  offerReplacementAction?: ModuleFormAction;
  decideReplacementAction?: ModuleFormAction;
}) {
  const id = useId();
  const { translate: t } = useUiTranslator();
  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Equipment and Condition')}
        description={t(
          'All issue, return, attendance and damage records stay linked to one facility reservation.',
        )}
      >
        {canManage ? (
          <ModuleActionForm
            action={saveEquipmentAction}
            submitLabel={t('Save Equipment')}
            input={(form) =>
              amenityEquipmentSaveInputSchema.parse({
                equipmentId: null,
                amenityId: String(form.get('amenityId') || '').trim() || null,
                name: String(form.get('name') ?? ''),
                quantity: Number(form.get('quantity') ?? 0),
                feeRupees: String(form.get('feeRupees') ?? '0.00'),
                depositRupees: String(form.get('depositRupees') ?? '0.00'),
                active: form.get('active') === 'true',
                expectedVersion: null,
                clientRequestId: uuid(),
              })
            }
          >
            <SelectInput
              id={`${id}-equipment-amenity`}
              label={t('Linked facility')}
              name="amenityId"
              options={[
                { value: '', label: t('Standalone equipment') },
                ...amenities.map((amenity) => ({
                  value: amenity.id,
                  label: amenity.name,
                })),
              ]}
            />
            <TextInput
              id={`${id}-equipment-name`}
              label={t('Equipment')}
              name="name"
              required
            />
            <TextInput
              id={`${id}-equipment-quantity`}
              inputMode="numeric"
              label={t('Total stock')}
              name="quantity"
              required
            />
            <TextInput
              id={`${id}-equipment-fee`}
              inputMode="decimal"
              label={t('Optional hire fee')}
              name="feeRupees"
            />
            <TextInput
              id={`${id}-equipment-deposit`}
              inputMode="decimal"
              label={t('Optional deposit')}
              name="depositRupees"
            />
            <label className="inline-flex min-h-11 items-center gap-space-2">
              <input
                defaultChecked
                name="active"
                type="checkbox"
                value="true"
              />
              {t('Available for new reservations')}
            </label>
          </ModuleActionForm>
        ) : null}

        <div className="grid gap-space-3">
          {equipment.map((item) => (
            <div className="border-t border-rule pt-space-3" key={item.id}>
              <p className="text-body-strong">
                {item.name} · {item.quantity - item.unavailable_quantity}{' '}
                {t('available')}
              </p>
              <p className="text-caption text-ink-muted">
                {t('Fee {amount}', { amount: item.fee_paise })} ·{' '}
                {t('Deposit {amount}', { amount: item.deposit_paise })}
              </p>
              {canReserve && reservations.length ? (
                <ModuleActionForm
                  action={reserveAction}
                  submitLabel={t('Reserve Equipment')}
                  input={(form) =>
                    amenityEquipmentReserveInputSchema.parse({
                      equipmentId: item.id,
                      reservationId: String(form.get('reservationId') ?? ''),
                      quantity: Number(form.get('quantity') ?? 0),
                      clientRequestId: uuid(),
                    })
                  }
                >
                  <SelectInput
                    id={`${id}-${item.id}-reservation`}
                    label={t('Linked facility reservation')}
                    name="reservationId"
                    options={reservations.map((reservation) => ({
                      value: reservation.id,
                      label: `${reservation.amenity_name} · ${reservation.unit_number} · ${reservation.actual_starts_at.slice(0, 10)}`,
                    }))}
                    required
                  />
                  <TextInput
                    id={`${id}-${item.id}-quantity`}
                    inputMode="numeric"
                    label={t('Quantity')}
                    name="quantity"
                    required
                  />
                </ModuleActionForm>
              ) : null}
              {canReserve && item.amenity_id === null && units.length ? (
                <ModuleActionForm
                  action={reserveStandaloneAction}
                  submitLabel={t('Reserve Standalone Equipment')}
                  input={(form) =>
                    amenityStandaloneEquipmentReserveInputSchema.parse({
                      equipmentId: item.id,
                      unitId: String(form.get('standaloneUnitId') ?? ''),
                      startsLocal: String(
                        form.get('standaloneStartsLocal') ?? '',
                      ),
                      endsLocal: String(form.get('standaloneEndsLocal') ?? ''),
                      quantity: Number(form.get('standaloneQuantity') ?? 0),
                      clientRequestId: uuid(),
                    })
                  }
                >
                  <SelectInput
                    id={`${id}-${item.id}-standalone-unit`}
                    label={t('Unit')}
                    name="standaloneUnitId"
                    options={units.map((unit) => ({
                      value: unit.id,
                      label: unit.number,
                    }))}
                    required
                  />
                  <TextInput
                    id={`${id}-${item.id}-standalone-start`}
                    label={t('Equipment hire starts')}
                    name="standaloneStartsLocal"
                    required
                    type="datetime-local"
                  />
                  <TextInput
                    id={`${id}-${item.id}-standalone-end`}
                    label={t('Equipment hire ends')}
                    name="standaloneEndsLocal"
                    required
                    type="datetime-local"
                  />
                  <TextInput
                    id={`${id}-${item.id}-standalone-quantity`}
                    inputMode="numeric"
                    label={t('Quantity')}
                    name="standaloneQuantity"
                    required
                  />
                </ModuleActionForm>
              ) : null}
            </div>
          ))}
        </div>
      </Card>

      {replacementWork.length ? (
        <Card
          title={t('Equipment replacement work')}
          description={t(
            'An offer keeps the original item, quantity, interval, fee and deposit until the booking household decides.',
          )}
        >
          <div className="grid gap-space-4">
            {replacementWork.map((work) => {
              const replacementChoices = equipment.filter(
                (item) =>
                  item.id !== work.original_equipment_id &&
                  item.active &&
                  item.quantity >= work.quantity,
              );
              return (
                <div
                  className="grid gap-space-3 border-b border-rule pb-space-4"
                  key={work.id}
                >
                  <p className="text-body-strong">
                    {work.original_equipment_name} · {work.unit_number} ·{' '}
                    {t(work.status)}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {t('Quantity')}: {work.quantity} · {work.starts_at}{' '}
                    {t('to')} {work.ends_at}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {t('Original fee {amount}', {
                      amount: work.original_fee_paise,
                    })}{' '}
                    ·{' '}
                    {t('Original deposit {amount}', {
                      amount: work.original_deposit_paise,
                    })}
                  </p>
                  {canManage && ['open', 'offered'].includes(work.status) ? (
                    replacementChoices.length ? (
                      <ModuleActionForm
                        action={offerReplacementAction}
                        submitLabel={t('Offer Equivalent Equipment')}
                        input={(form) =>
                          amenityEquipmentReplacementOfferInputSchema.parse({
                            workId: work.id,
                            replacementEquipmentId: String(
                              form.get('replacementEquipmentId') ?? '',
                            ),
                            expectedVersion: work.version,
                            clientRequestId: uuid(),
                          })
                        }
                      >
                        <SelectInput
                          id={`${id}-${work.id}-replacement`}
                          label={t('Equivalent equipment')}
                          name="replacementEquipmentId"
                          options={replacementChoices.map((item) => ({
                            value: item.id,
                            label: item.name,
                          }))}
                          required
                        />
                      </ModuleActionForm>
                    ) : (
                      <p>{t('No equivalent active equipment is available.')}</p>
                    )
                  ) : null}
                  {work.can_decide &&
                  work.status === 'offered' &&
                  work.replacement_equipment_name ? (
                    <div className="grid gap-space-3">
                      <p className="font-semibold">
                        {t(
                          'Offered: {current} → {replacement}. Choose before the interval changes.',
                          {
                            current: work.original_equipment_name,
                            replacement: work.replacement_equipment_name,
                          },
                        )}
                      </p>
                      {(
                        [
                          ['accept', t('Accept Replacement')],
                          ['replan', t('Replan')],
                          ['cancel', t('Cancel Booking')],
                        ] as const
                      ).map(([decision, submitLabel]) => (
                        <ModuleActionForm
                          action={decideReplacementAction}
                          key={decision}
                          submitLabel={submitLabel}
                          input={() =>
                            amenityEquipmentReplacementDecisionInputSchema.parse(
                              {
                                workId: work.id,
                                decision,
                                expectedVersion: work.version,
                                clientRequestId: uuid(),
                              },
                            )
                          }
                        >
                          <span className="sr-only">{submitLabel}</span>
                        </ModuleActionForm>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      <Card title={t('Issue, Return and Condition Checks')}>
        <div className="grid gap-space-4">
          {reservations.map((reservation) => (
            <div
              className="grid gap-space-3 border-b border-rule pb-space-4"
              key={reservation.id}
            >
              <p className="text-body-strong">
                {reservation.amenity_name} · {reservation.unit_number}
              </p>
              {canManage ? (
                <ModuleActionForm
                  action={assignInspectionAction}
                  submitLabel={t('Assign Inspection Supervisor')}
                  input={(form) =>
                    amenityInspectionAssignmentInputSchema.parse({
                      reservationId: reservation.id,
                      membershipId:
                        String(form.get('membershipId') ?? '') || null,
                    })
                  }
                >
                  <SelectInput
                    defaultValue={
                      reservation.assigned_supervisor_membership_id ?? ''
                    }
                    id={`${id}-${reservation.id}-supervisor`}
                    label={t('Assigned housekeeping supervisor')}
                    name="membershipId"
                    options={[
                      { value: '', label: t('Admin inspection only') },
                      ...supervisors.map((supervisor) => ({
                        value: supervisor.membership_id,
                        label: supervisor.name,
                      })),
                    ]}
                  />
                </ModuleActionForm>
              ) : null}
              {canInspect ? (
                <>
                  <ModuleActionForm
                    action={checkAction}
                    submitLabel={t('Record Condition Check')}
                    input={(form) =>
                      amenityCheckInputSchema.parse({
                        reservationId: reservation.id,
                        phase: String(form.get('phase') ?? ''),
                        attendeeCount:
                          String(form.get('attendeeCount') ?? '') === ''
                            ? null
                            : Number(form.get('attendeeCount')),
                        note: String(form.get('note') || '') || null,
                        evidencePath:
                          String(form.get('evidencePath') || '') || null,
                        clientRequestId: uuid(),
                      })
                    }
                  >
                    <SelectInput
                      id={`${id}-${reservation.id}-phase`}
                      label={t('Check phase')}
                      name="phase"
                      options={[
                        { value: 'before', label: t('Before use') },
                        { value: 'attendance', label: t('Attendance') },
                        { value: 'after', label: t('After use') },
                      ]}
                    />
                    <TextInput
                      id={`${id}-${reservation.id}-attendance`}
                      inputMode="numeric"
                      label={t('Attendance count')}
                      name="attendeeCount"
                    />
                    <TextInput
                      id={`${id}-${reservation.id}-condition-note`}
                      label={t('Condition note')}
                      maxLength={1000}
                      name="note"
                    />
                    <TextInput
                      id={`${id}-${reservation.id}-condition-evidence`}
                      label={t('Private evidence reference')}
                      maxLength={500}
                      name="evidencePath"
                    />
                  </ModuleActionForm>
                  {reservation.equipment.map((item) => (
                    <ModuleActionForm
                      action={transitionAction}
                      key={item.id}
                      submitLabel={`${item.name}: ${t('Record Movement')}`}
                      input={(form) =>
                        amenityEquipmentTransitionInputSchema.parse({
                          equipmentReservationId: item.id,
                          action: String(form.get('action') ?? ''),
                          quantity: Number(form.get('quantity') ?? 0),
                          note: String(form.get('note') || '') || null,
                          evidencePath:
                            String(form.get('evidencePath') || '') || null,
                          expectedVersion: item.version,
                        })
                      }
                    >
                      <SelectInput
                        id={`${id}-${item.id}-action`}
                        label={t('Equipment action')}
                        name="action"
                        options={[
                          { value: 'issued', label: t('Issued') },
                          { value: 'returned', label: t('Returned') },
                          { value: 'missing', label: t('Missing') },
                          { value: 'damaged', label: t('Damaged') },
                        ]}
                      />
                      <TextInput
                        defaultValue={item.quantity}
                        id={`${id}-${item.id}-quantity`}
                        inputMode="numeric"
                        label={t('Quantity')}
                        name="quantity"
                        required
                      />
                      <TextInput
                        id={`${id}-${item.id}-note`}
                        label={t('Equipment note')}
                        maxLength={500}
                        name="note"
                      />
                      <TextInput
                        id={`${id}-${item.id}-evidence`}
                        label={t('Private evidence reference')}
                        maxLength={500}
                        name="evidencePath"
                      />
                    </ModuleActionForm>
                  ))}
                </>
              ) : null}
              {canInspect ? (
                <ModuleActionForm
                  action={openDamageAction}
                  submitLabel={t('Open Damage Review')}
                  input={(form) =>
                    amenityDamageOpenInputSchema.parse({
                      reservationId: reservation.id,
                      amountRupees: String(form.get('amountRupees') ?? ''),
                      evidencePath: String(form.get('evidencePath') ?? ''),
                      reason: String(form.get('reason') ?? ''),
                      clientRequestId: uuid(),
                    })
                  }
                >
                  <TextInput
                    id={`${id}-${reservation.id}-amount`}
                    inputMode="decimal"
                    label={t('Damage amount')}
                    name="amountRupees"
                    required
                  />
                  <TextInput
                    id={`${id}-${reservation.id}-damage-evidence`}
                    label={t('Private evidence reference')}
                    maxLength={500}
                    name="evidencePath"
                    required
                  />
                  <TextInput
                    id={`${id}-${reservation.id}-damage-reason`}
                    label={t('Damage reason')}
                    maxLength={1000}
                    minLength={5}
                    name="reason"
                    required
                  />
                </ModuleActionForm>
              ) : null}
            </div>
          ))}
        </div>
      </Card>

      {equipmentHires.length ? (
        <Card title={t('Standalone Equipment Hires')}>
          <div className="grid gap-space-3">
            {equipmentHires.map((hire) => (
              <div
                className="grid gap-space-2 border-b border-rule pb-space-3"
                key={hire.id}
              >
                <p className="text-body-strong">
                  {hire.equipment_name} · {hire.quantity} · {hire.status}
                </p>
                <p className="text-caption text-ink-muted">
                  {t('Deposit held {held} of {total}', {
                    held: hire.deposit_held_paise,
                    total: hire.deposit_total_paise,
                  })}
                </p>
                {canManage ? (
                  <ModuleActionForm
                    action={assignStandaloneAction}
                    submitLabel={t('Assign Inspection Supervisor')}
                    input={(form) =>
                      amenityStandaloneEquipmentAssignmentInputSchema.parse({
                        hireId: hire.id,
                        membershipId:
                          String(form.get('membershipId') ?? '') || null,
                      })
                    }
                  >
                    <SelectInput
                      defaultValue={
                        hire.assigned_supervisor_membership_id ?? ''
                      }
                      id={`${id}-${hire.id}-supervisor`}
                      label={t('Assigned housekeeping supervisor')}
                      name="membershipId"
                      options={[
                        { value: '', label: t('Admin inspection only') },
                        ...supervisors.map((supervisor) => ({
                          value: supervisor.membership_id,
                          label: supervisor.name,
                        })),
                      ]}
                    />
                  </ModuleActionForm>
                ) : null}
                {canManage && hire.deposit_total_paise > 0 ? (
                  <ModuleActionForm
                    action={recordStandaloneDepositAction}
                    submitLabel={t('Record External Deposit Event')}
                    input={(form) =>
                      amenityStandaloneEquipmentDepositEventInputSchema.parse({
                        hireId: hire.id,
                        kind: String(form.get('depositKind') ?? ''),
                        amountRupees: String(
                          form.get('depositAmountRupees') ?? '',
                        ),
                        eventDate: String(form.get('depositEventDate') ?? ''),
                        evidencePath: String(
                          form.get('depositEvidencePath') ?? '',
                        ),
                        reason: String(form.get('depositReason') ?? ''),
                      })
                    }
                  >
                    <SelectInput
                      id={`${id}-${hire.id}-deposit-kind`}
                      label={t('Deposit event')}
                      name="depositKind"
                      options={[
                        { value: 'receipt', label: t('Receipt') },
                        { value: 'refund', label: t('Refund') },
                        { value: 'deduction', label: t('Deduction') },
                      ]}
                    />
                    <TextInput
                      id={`${id}-${hire.id}-deposit-amount`}
                      inputMode="decimal"
                      label={t('Amount')}
                      name="depositAmountRupees"
                      required
                    />
                    <TextInput
                      id={`${id}-${hire.id}-deposit-date`}
                      label={t('Event date')}
                      name="depositEventDate"
                      required
                      type="date"
                    />
                    <TextInput
                      id={`${id}-${hire.id}-deposit-evidence`}
                      label={t('Private evidence reference')}
                      name="depositEvidencePath"
                      required
                    />
                    <TextInput
                      id={`${id}-${hire.id}-deposit-reason`}
                      label={t('Deposit reason')}
                      minLength={5}
                      name="depositReason"
                      required
                    />
                  </ModuleActionForm>
                ) : null}
                {canInspect ? (
                  <ModuleActionForm
                    action={transitionStandaloneAction}
                    submitLabel={t('Record Movement')}
                    input={(form) =>
                      amenityStandaloneEquipmentTransitionInputSchema.parse({
                        hireId: hire.id,
                        action: String(form.get('standaloneAction') ?? ''),
                        evidencePath:
                          String(form.get('standaloneEvidence') ?? '') || null,
                        expectedVersion: hire.version,
                      })
                    }
                  >
                    <SelectInput
                      id={`${id}-${hire.id}-action`}
                      label={t('Equipment action')}
                      name="standaloneAction"
                      options={[
                        { value: 'issued', label: t('Issued') },
                        { value: 'returned', label: t('Returned') },
                        { value: 'missing', label: t('Missing') },
                        { value: 'damaged', label: t('Damaged') },
                        { value: 'cancelled', label: t('Cancelled') },
                      ]}
                    />
                    <TextInput
                      id={`${id}-${hire.id}-evidence`}
                      label={t('Private evidence reference')}
                      name="standaloneEvidence"
                    />
                  </ModuleActionForm>
                ) : null}
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Card title={t('Damage Reviews')}>
        <div className="grid gap-space-3">
          {damageCases.map((damage) => (
            <div className="border-b border-rule pb-space-3" key={damage.id}>
              <p className="text-body-strong">{damage.reason}</p>
              <p className="text-caption text-ink-muted">
                {damage.amount_paise} paise · {damage.status} ·{' '}
                {t('Respond by')} {damage.response_deadline}
              </p>
              {damage.status === 'awaiting_response' ? (
                <ModuleActionForm
                  action={respondDamageAction}
                  submitLabel={t('Send Household Response')}
                  input={(form) =>
                    amenityDamageResponseInputSchema.parse({
                      caseId: damage.id,
                      response: String(form.get('response') ?? ''),
                      note: String(form.get('note') || '') || null,
                      expectedVersion: damage.version,
                    })
                  }
                >
                  <SelectInput
                    id={`${id}-${damage.id}-response`}
                    label={t('Response')}
                    name="response"
                    options={[
                      { value: 'agree', label: t('Agree with evidence') },
                      { value: 'dispute', label: t('Dispute with reason') },
                    ]}
                  />
                  <TextInput
                    id={`${id}-${damage.id}-note`}
                    label={t('Household note')}
                    maxLength={1000}
                    name="note"
                  />
                </ModuleActionForm>
              ) : null}
              {canManage &&
              ['agreed', 'awaiting_response'].includes(damage.status) ? (
                <ModuleActionForm
                  action={settleDamageAction}
                  submitLabel={t('Review Settlement')}
                  input={() =>
                    amenityDamageSettleInputSchema.parse({
                      caseId: damage.id,
                      expectedVersion: damage.version,
                      clientRequestId: uuid(),
                    })
                  }
                >
                  <span className="sr-only">{t('Review Settlement')}</span>
                </ModuleActionForm>
              ) : null}
              {canManage && damage.status === 'disputed' ? (
                <ModuleActionForm
                  action={resolveDamageAction}
                  submitLabel={t('Resolve Damage Dispute')}
                  input={(form) =>
                    amenityDamageResolveInputSchema.parse({
                      caseId: damage.id,
                      resolvedAmountRupees: String(
                        form.get('resolvedAmountRupees') ?? '',
                      ),
                      note: String(form.get('resolutionNote') ?? ''),
                      expectedVersion: damage.version,
                      clientRequestId: uuid(),
                    })
                  }
                >
                  <TextInput
                    id={`${id}-${damage.id}-resolved-amount`}
                    inputMode="decimal"
                    label={t('Resolved damage amount')}
                    name="resolvedAmountRupees"
                    required
                  />
                  <TextInput
                    id={`${id}-${damage.id}-resolution-note`}
                    label={t('Reasoned resolution')}
                    maxLength={1000}
                    minLength={5}
                    name="resolutionNote"
                    required
                  />
                </ModuleActionForm>
              ) : null}
            </div>
          ))}
        </div>
      </Card>
    </section>
  );
}
