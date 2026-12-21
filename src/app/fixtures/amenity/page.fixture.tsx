// Exercise amenity definition, snapshot booking and full-credit cancellation without database writes.
'use client';
import { useState } from 'react';
import {
  AmenityForm,
  AmenityBookingForm,
  AmenityCancellationForm,
} from '@/modules/amenity/components/controls';
import { AmenityCalendarView } from '@/modules/amenity/components/calendar';
import { AmenityFacilitiesView } from '@/modules/amenity/components/facilities';
import { AmenityCalendarSettings } from '@/modules/amenity/components/settings';
import { AmenityCapacityControls } from '@/modules/amenity/components/capacity-controls';
import { AmenitySeriesControls } from '@/modules/amenity/components/series-controls';
import { AmenityAvailabilityControls } from '@/modules/amenity/components/availability-controls';
import { AmenityFacilityOperations } from '@/modules/amenity/components/facility-operations';
import {
  AmenityProgrammes,
  type ProgrammeActions,
} from '@/modules/amenity/components/programmes';
import { Banner } from '@/components/ui/feedback';
import { SelectInput } from '@/components/ui/select-input';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import {
  amenityInputSchema,
  amenityBookingInputSchema,
  amenityCancelInputSchema,
  amenityActivityInputSchema,
  amenityEquipmentReplacementDecisionInputSchema,
  amenityEquipmentReplacementOfferInputSchema,
  amenityCalendarVisibilityInputSchema,
  type Amenity,
  type AmenityBooking,
  type AmenitySlot,
  type AmenityEquipmentReplacementWork,
} from '@/modules/amenity/schemas/validation';
import { rupeesFromPaise } from '@/modules/billing/schemas/validation';
const id = '9a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const slotId = '7a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const unitId = '6a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const replacementWorkId = '59696d6f-774c-41d1-ae47-6254d4a8f4cf';
const replacementSourceId = '49696d6f-774c-41d1-ae47-6254d4a8f4cf';
const replacementBookingId = '39696d6f-774c-41d1-ae47-6254d4a8f4cf';
const date = '2099-01-05';
function input(data: FormData): unknown {
  const raw = data.get('input');
  if (typeof raw !== 'string')
    throw new Error('Missing amenity fixture input.');
  return JSON.parse(raw);
}
export default function AmenityFixturePage() {
  const [programmeRole, setProgrammeRole] = useState<'resident' | 'admin'>(
    'resident',
  );
  const [replacementRole, setReplacementRole] = useState<'resident' | 'admin'>(
    'admin',
  );
  const [amenity, setAmenity] = useState<Amenity | null>(null);
  const [booking, setBooking] = useState<AmenityBooking | null>(null);
  const [ledger, setLedger] = useState<number[]>([]);
  const [slots, setSlots] = useState<AmenitySlot[]>([]);
  const [replacementWork, setReplacementWork] = useState<
    AmenityEquipmentReplacementWork[]
  >([
    {
      id: replacementWorkId,
      source_kind: 'linked',
      source_id: replacementSourceId,
      booking_id: replacementBookingId,
      unit_number: 'A-101',
      original_equipment_id: id,
      original_equipment_name: 'Stackable chairs',
      replacement_equipment_id: null,
      replacement_equipment_name: null,
      quantity: 1,
      starts_at: '2099-01-05T09:00:00.000Z',
      ends_at: '2099-01-05T11:00:00.000Z',
      original_fee_paise: 2000,
      original_deposit_paise: 5000,
      can_decide: true,
      status: 'open',
      version: 1,
      created_at: '2098-12-01T00:00:00.000Z',
      updated_at: '2098-12-01T00:00:00.000Z',
    },
  ]);
  const save: ModuleFormAction = async (data) => {
    const parsed = amenityInputSchema.safeParse(input(data));
    if (!parsed.success)
      return {
        ok: false,
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0].message,
      };
    const v = parsed.data;
    setAmenity({
      id,
      name: v.name,
      capacity: v.capacity,
      fee_paise: v.feeRupees,
      deposit_paise: v.depositRupees === 0 ? null : v.depositRupees,
      deposit_required_before_confirmation:
        v.depositRequired && v.depositRupees > 0,
      rules: v.rules,
      active: v.active,
      updated_at: new Date().toISOString(),
    });
    setSlots(
      v.slots.map((s, i) => ({
        id: i === 0 ? slotId : crypto.randomUUID(),
        amenity_id: id,
        ...s,
      })),
    );
    return { ok: true, message: 'Amenity and recurring slots saved.' };
  };
  const book: ModuleFormAction = async (data) => {
    const parsed = amenityBookingInputSchema.safeParse(input(data));
    if (!parsed.success)
      return {
        ok: false,
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0].message,
      };
    if (!amenity) throw new Error('Define an amenity first.');
    if (booking?.status === 'confirmed')
      return {
        ok: false,
        code: 'VALIDATION_FAILED',
        message: 'This exclusive slot is already booked.',
      };
    const v = parsed.data;
    if (v.guestCount > amenity.capacity || (amenity.rules && !v.rulesAccepted))
      return {
        ok: false,
        code: 'VALIDATION_FAILED',
        message: 'Check guests and accept the rules.',
      };
    setBooking({
      id: crypto.randomUUID(),
      amenity_id: id,
      amenity_name: amenity.name,
      unit_number: 'A-101',
      starts_at: `${date}T${slots[0]!.start}:00Z`,
      ends_at: `${date}T${slots[0]!.end}:00Z`,
      guest_count: v.guestCount,
      fee_paise: amenity.fee_paise,
      rules_snapshot: amenity.rules,
      status: 'confirmed',
      cancel_reason: null,
      cancelled_at: null,
      cancelled_by_name: null,
      can_cancel: true,
      deposit: null,
    });
    if (amenity.fee_paise) setLedger((rows) => [...rows, amenity.fee_paise]);
    return { ok: true, message: 'Booking confirmed.' };
  };
  const cancel: ModuleFormAction = async (data) => {
    const v = amenityCancelInputSchema.parse(input(data));
    if (!booking) throw new Error('Missing booking.');
    if (booking.status !== 'cancelled') {
      if (booking.fee_paise) setLedger((rows) => [...rows, -booking.fee_paise]);
      setBooking({
        ...booking,
        status: 'cancelled',
        cancel_reason: v.reason ?? 'Cancelled by resident',
        cancelled_at: '2026-12-15T03:30:00.000Z',
        cancelled_by_name: 'Demo Resident 1',
        can_cancel: false,
      });
    }
    return {
      ok: true,
      message: 'Booking cancelled with a full ledger credit.',
    };
  };
  const saveCalendar: ModuleFormAction = async (data) => {
    const parsed = amenityCalendarVisibilityInputSchema.safeParse(input(data));
    return parsed.success
      ? {
          ok: true,
          message: `Calendar visibility saved: ${parsed.data.identity}.`,
        }
      : {
          ok: false,
          code: 'VALIDATION_FAILED',
          message: 'Choose a listed calendar visibility mode.',
        };
  };
  const saveDepositPolicy: ModuleFormAction = async () => ({
    ok: true,
    message: 'Amenity deposit confirmation policy saved.',
  });
  const recordActivity: ModuleFormAction = async (data) => {
    const parsed = amenityActivityInputSchema.safeParse(input(data));
    return parsed.success
      ? {
          ok: true,
          data: crypto.randomUUID(),
          message: 'Facility activity recorded.',
        }
      : {
          ok: false,
          code: 'VALIDATION_FAILED',
          message: parsed.error.issues[0]?.message ?? 'Check the activity.',
        };
  };
  const fixtureAction: ModuleFormAction = async () => ({
    ok: true,
    message: 'Facility action saved in the synthetic fixture.',
  });
  const offerReplacement: ModuleFormAction = async (data) => {
    const values = amenityEquipmentReplacementOfferInputSchema.parse(
      input(data),
    );
    setReplacementWork((items) =>
      items.map((work) =>
        work.id === values.workId
          ? {
              ...work,
              replacement_equipment_id: values.replacementEquipmentId,
              replacement_equipment_name:
                values.replacementEquipmentId === slotId
                  ? 'Folding chairs'
                  : 'Equivalent item',
              status: 'offered',
              version: work.version + 1,
              updated_at: new Date().toISOString(),
            }
          : work,
      ),
    );
    return {
      ok: true,
      message: 'Equivalent equipment offered in the synthetic fixture.',
    };
  };
  const decideReplacement: ModuleFormAction = async (data) => {
    const values = amenityEquipmentReplacementDecisionInputSchema.parse(
      input(data),
    );
    setReplacementWork((items) =>
      items.map((work) =>
        work.id === values.workId
          ? {
              ...work,
              status:
                values.decision === 'accept'
                  ? 'accepted'
                  : values.decision === 'cancel'
                    ? 'cancelled'
                    : 'replan_requested',
              version: work.version + 1,
              updated_at: new Date().toISOString(),
            }
          : work,
      ),
    );
    return {
      ok: true,
      message:
        values.decision === 'accept'
          ? 'Equivalent equipment accepted in the synthetic fixture.'
          : 'Replacement decision saved in the synthetic fixture.',
    };
  };
  const facilityWorkspace = {
    today: date,
    date,
    timezone: 'Asia/Kolkata',
    can_manage: true,
    can_book: true,
    billing_enabled: true,
    expense_enabled: true,
    deposit_confirmation_policy: 'per_amenity' as const,
    amenities: [
      {
        id,
        name: amenity?.name ?? 'Hall',
        capacity: amenity?.capacity ?? 10,
        fee_paise: amenity?.fee_paise ?? 0,
        deposit_paise: amenity?.deposit_paise ?? null,
        deposit_required_before_confirmation:
          amenity?.deposit_required_before_confirmation ?? false,
        rules: amenity?.rules ?? 'Keep the hall clean',
        active: true,
        updated_at: amenity?.updated_at ?? '2026-12-19T10:00:00.000Z',
      },
    ],
    slots,
    occurrences: [],
    units: [{ id: unitId, number: 'A-101' }],
    expense_accounts: [],
    busy: [],
    bookings: booking ? [booking] : [],
  };
  const programmeActions: ProgrammeActions = {
    saveOrganiser: fixtureAction,
    saveAgreement: fixtureAction,
    saveBatch: fixtureAction,
    saveSession: fixtureAction,
    enrol: fixtureAction,
    grantMakeup: fixtureAction,
    recordAttendance: fixtureAction,
    redeemMakeup: fixtureAction,
    alert: fixtureAction,
    saveSales: fixtureAction,
    issueStatement: fixtureAction,
    deposit: fixtureAction,
    guestLimit: fixtureAction,
    changeSession: fixtureAction,
    changeAgreement: fixtureAction,
    previewStatement: async () => ({
      ok: true,
      data: {
        subtotal_paise: 50000,
        equipment_paise: 0,
        credit_paise: 0,
        amount_due_paise: 50000,
        rate_snapshot: {
          rate_basis: 'session',
          rate_paise: 50000,
          sales_rate_bps: null,
          monthly_mode: 'active_days',
          due_days: 15,
          cancelled_fee_paise: 0,
        },
        lines: [
          {
            session_id: '8a696d6f-774c-41d1-ae47-6254d4a8f4cf',
            line_kind: 'usage',
            description: 'Delivered programme session',
            basis: '1 session at the agreed rate',
            quantity: 1,
            rate_paise: 50000,
            amount_paise: 50000,
          },
        ],
      },
      message: 'Facility action saved in the synthetic fixture.',
    }),
    linkReceipt: fixtureAction,
    openDispute: fixtureAction,
    resolveDispute: fixtureAction,
  };
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-content-default gap-space-5 px-space-4 py-space-6 text-ink">
      <Banner title="Synthetic amenity fixture" tone="info">
        Development-only simulated actions and ledger. No database writes.
        Reload to reset.
      </Banner>
      <SelectInput
        id="venue-fixture-role"
        label="Venue fixture role"
        value={programmeRole}
        options={[
          { value: 'resident', label: 'resident' },
          { value: 'admin', label: 'admin' },
        ]}
        onChange={(event) =>
          setProgrammeRole(
            event.currentTarget.value === 'admin' ? 'admin' : 'resident',
          )
        }
      />
      <SelectInput
        id="amenity-replacement-role"
        label="Equipment replacement role"
        value={replacementRole}
        options={[
          { value: 'resident', label: 'resident' },
          { value: 'admin', label: 'admin' },
        ]}
        onChange={(event) =>
          setReplacementRole(
            event.currentTarget.value === 'admin' ? 'admin' : 'resident',
          )
        }
      />
      <h1 className="text-title font-semibold">Amenity workflows</h1>
      <section aria-label="Amenity calendar settings">
        <AmenityCalendarSettings
          identity="booker_name"
          directoryEnabled
          canManage
          action={saveCalendar}
          depositPolicy="per_amenity"
          depositPolicyAction={saveDepositPolicy}
        />
      </section>
      <AmenityCalendarView
        baseHref="/fixtures/amenity"
        calendar={{
          month: '2026-11',
          timezone: 'Asia/Kolkata',
          identity_mode: 'booker_name',
          items: [
            {
              amenity_id: id,
              amenity_name: 'Hall',
              starts_at: '2026-11-22T03:30:00Z',
              ends_at: '2026-11-22T05:30:00Z',
              booker_name: 'Synthetic Resident',
              unit_number: null,
              overlap_warning: false,
            },
            {
              amenity_id: id,
              amenity_name: 'Hall',
              starts_at: '2026-11-23T03:30:00Z',
              ends_at: '2026-11-23T05:30:00Z',
              booker_name: null,
              unit_number: null,
              overlap_warning: true,
            },
          ],
        }}
      />
      <AmenityFacilitiesView
        action={recordActivity}
        report={{
          timezone: 'Asia/Kolkata',
          can_record: true,
          limit: 100,
          offset: 0,
          total: 0,
          source_choices: [
            {
              source_kind: 'asset',
              source_id: id,
              label: 'Synthetic lift · Tower A',
            },
          ],
          items: [],
        }}
      />
      <AmenityCapacityControls
        action={fixtureAction}
        capacity={{
          can_manage: true,
          equipment_hire_enabled: true,
          damage_mode: 'deposit_first',
          amenities: [
            {
              id,
              name: amenity?.name ?? 'Hall',
              capacity: amenity?.capacity ?? 10,
              parent_amenity_id: null,
              guest_capacity: amenity?.capacity ?? 10,
              booking_mode: 'shared',
              setup_minutes: 30,
              cleanup_minutes: 15,
              lead_minutes: 1440,
              horizon_days: 90,
              daily_limit: 1,
              rolling_limit: 3,
              weekly_peak_limit: 2,
              accessibility_features: ['wheelchair_access'],
              updated_at: amenity?.updated_at ?? '2026-12-19T10:00:00.000Z',
            },
          ],
        }}
        settingsAction={fixtureAction}
      />
      <AmenitySeriesControls
        changeAction={fixtureAction}
        saveAction={fixtureAction}
        series={[]}
        workspace={facilityWorkspace}
      />
      <AmenityAvailabilityControls
        createAction={fixtureAction}
        decideAction={fixtureAction}
        requests={[]}
        stopAction={fixtureAction}
        watchAction={fixtureAction}
        watches={[]}
        workspace={facilityWorkspace}
      />
      <AmenityFacilityOperations
        amenities={facilityWorkspace.amenities}
        canInspect
        canManage={replacementRole === 'admin'}
        canReserve
        checkAction={fixtureAction}
        damageCases={[]}
        equipment={[
          {
            id,
            amenity_id: id,
            name: 'Stackable chairs',
            quantity: 12,
            unavailable_quantity: 1,
            fee_paise: 2000,
            deposit_paise: 5000,
            active: true,
            version: 1,
            updated_at: '2026-12-19T10:00:00.000Z',
          },
          {
            id: slotId,
            amenity_id: null,
            name: 'Folding chairs',
            quantity: 1,
            unavailable_quantity: 0,
            fee_paise: 3500,
            deposit_paise: 7000,
            active: true,
            version: 1,
            updated_at: '2026-12-19T10:00:00.000Z',
          },
        ]}
        replacementWork={replacementWork.map((work) => ({
          ...work,
          can_decide: replacementRole === 'resident',
        }))}
        offerReplacementAction={offerReplacement}
        decideReplacementAction={decideReplacement}
        openDamageAction={fixtureAction}
        reserveAction={fixtureAction}
        reservations={[]}
        respondDamageAction={fixtureAction}
        saveEquipmentAction={fixtureAction}
        settleDamageAction={fixtureAction}
        transitionAction={fixtureAction}
      />
      <AmenityProgrammes
        actions={programmeActions}
        amenities={facilityWorkspace.amenities}
        units={facilityWorkspace.units}
        workspace={{
          can_manage: programmeRole === 'admin',
          amenities: [
            {
              id,
              name: amenity?.name ?? 'Hall',
              programme_guest_limit: 0,
              updated_at: amenity?.updated_at ?? '2026-12-19T10:00:00.000Z',
            },
          ],
          organisers: [
            {
              id,
              name: 'Synthetic organiser',
              organiser_kind: 'external',
              contact_reference: 'private-reference',
              active: true,
              version: 1,
            },
          ],
          agreements: [
            {
              id: slotId,
              organiser_id: id,
              title: 'Evening yoga hire',
              programme_kind: 'class',
              starts_on: '2026-12-01',
              ends_on: '2099-12-31',
              rate_basis: 'session',
              rate_paise: '50000',
              sales_rate_bps: null,
              cancellation_fee_paise: '0',
              monthly_mode: 'active_days',
              due_days: 15,
              deposit_paise: '200000',
              terms: 'Only the listed class and session fee.',
              status: 'active',
              version: 1,
            },
          ],
          batches: [
            {
              id: unitId,
              agreement_id: slotId,
              title: 'December batch',
              booking_mode: 'drop_in',
              seat_capacity: 12,
              trial_enabled: true,
              status: 'open',
              version: 1,
            },
          ],
          sessions: [
            {
              id: '8a696d6f-774c-41d1-ae47-6254d4a8f4cf',
              batch_id: unitId,
              starts_at: '2099-12-20T03:30:00.000Z',
              ends_at: '2099-12-20T05:00:00.000Z',
              seat_capacity: 12,
              organiser_guest_count: 0,
              status: 'scheduled',
              version: 1,
              remaining_seats: 4,
            },
          ],
          enrolments: [],
          makeups: [],
          statements: [
            {
              id: 'dbe08e08-40c0-4be0-b21e-7b54a2e3fc6a',
              agreement_id: slotId,
              period_month: '2099-12-01',
              version: 1,
              due_date: '2100-01-15',
              amount_due_paise: '50000',
              paid_paise: '10000',
              dispute_paise: '5000',
              status: 'part_paid',
              pdf_path: null,
              issued_at: '2100-01-01T10:00:00.000Z',
            },
          ],
          disputes: [
            {
              id: 'ef3f0fbe-5f3d-4c50-ac0d-83d2e77b9e7e',
              statement_id: 'dbe08e08-40c0-4be0-b21e-7b54a2e3fc6a',
              line_id: null,
              amount_paise: '5000',
              reason: 'Synthetic disputed line.',
              status: 'open',
              resolution: null,
              opened_at: '2100-01-02T10:00:00.000Z',
            },
          ],
        }}
      />
      <section
        aria-label="Amenity definition"
        className="grid min-w-0 gap-space-3"
      >
        <h2 className="text-heading font-semibold">Amenity definition</h2>
        <AmenityForm
          key={amenity?.updated_at ?? 'new'}
          amenity={amenity ?? undefined}
          slots={slots}
          action={save}
        />
      </section>
      <p>Ledger entries: {ledger.length}</p>
      <p>
        Ledger balance: Rs.{' '}
        {rupeesFromPaise(ledger.reduce((sum, row) => sum + row, 0))}
      </p>
      {amenity && booking?.status !== 'confirmed' ? (
        <section
          aria-label="Resident booking"
          className="grid min-w-0 gap-space-3"
        >
          <h2 className="text-heading font-semibold">Resident booking</h2>
          <AmenityBookingForm
            key={amenity.updated_at}
            amenity={amenity}
            occurrence={{
              slot_id: slotId,
              amenity_id: id,
              starts_at: `${date}T${slots[0]!.start}:00Z`,
              ends_at: `${date}T${slots[0]!.end}:00Z`,
              available: true,
            }}
            date={date}
            units={[{ id: unitId, number: 'A-101' }]}
            action={book}
          />
        </section>
      ) : null}
      {booking ? (
        <section
          aria-label="Booking snapshot"
          className="grid min-w-0 gap-space-3"
        >
          <h2 className="text-heading font-semibold">Booking snapshot</h2>
          <p>Status: {booking.status}</p>
          <p>Snapshot fee: Rs. {rupeesFromPaise(booking.fee_paise)}</p>
          <p>Accepted rules: {booking.rules_snapshot}</p>
          <p>
            Snapshot time: {booking.starts_at.slice(11, 16)} to{' '}
            {booking.ends_at.slice(11, 16)}
          </p>
          {booking.can_cancel ? (
            <>
              <section aria-label="Resident cancellation">
                <h3 className="text-body-strong">Resident cancellation</h3>
                <AmenityCancellationForm
                  booking={booking}
                  admin={false}
                  action={cancel}
                />
              </section>
              <section aria-label="Administrator cancellation">
                <h3 className="text-body-strong">Administrator cancellation</h3>
                <AmenityCancellationForm
                  booking={booking}
                  admin
                  action={cancel}
                />
              </section>
            </>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
