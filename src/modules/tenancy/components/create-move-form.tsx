// Collect one validated move request without changing household access.
'use client';

import { createTenancyAction } from '@/app/(resident)/tenancy/actions';
import { Combobox } from '@/components/ui/combobox';
import {
  DatePicker,
  TimePicker,
  type TimeParts,
} from '@/components/ui/date-time-inputs';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { ValidationError } from '@/core/errors';
import { localTimeToIso } from '@/lib/local-time';
import {
  tenancyKindSchema,
  tenancyMoveInputSchema,
  type TenancyWorkspace,
} from '@/modules/tenancy/schemas/moves/validation';
import {
  TENANCY_KIND_LABELS,
  tenancyTenantChoices,
} from '@/modules/tenancy/server/moves/presentation';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { z } from 'zod';
import { useTenancyPresentation } from './presentation';

function localInstant(date: string, time: TimeParts, timezone: string) {
  const hour = (Number(time.hour) % 12) + (time.period === 'PM' ? 12 : 0);
  return localTimeToIso(
    `${date}T${String(hour).padStart(2, '0')}:${time.minute}`,
    timezone,
  );
}

export function TenancyCreateForm({
  workspace,
  baseHref,
  action = createTenancyAction,
  onCreated,
}: {
  workspace: TenancyWorkspace;
  baseHref: string;
  action?: ModuleFormAction;
  onCreated?: (moveId: string) => void;
}) {
  const { t, time } = useTenancyPresentation();
  const id = useId();
  const router = useRouter();
  const [kind, setKind] = useState<'move_in' | 'move_out'>('move_in');
  const [unitId, setUnitId] = useState<string | null>(
    workspace.units.length === 1 ? workspace.units[0]!.id : null,
  );
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(() => {
    const tomorrow = new Date(`${workspace.today}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    return tomorrow.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState(startDate);
  const [expiry, setExpiry] = useState('');
  const [startTime, setStartTime] = useState<TimeParts>({
    hour: '9',
    minute: '00',
    period: 'AM',
  });
  const [endTime, setEndTime] = useState<TimeParts>({
    hour: '10',
    minute: '00',
    period: 'AM',
  });
  const tenants = tenancyTenantChoices(workspace, unitId, kind);
  const bookings = workspace.bookings.filter(
    (booking) => booking.unit_id === unitId,
  );
  return (
    <Card
      title={t('New Move Request')}
      description={t(
        'Approval schedules the move only. An administrator confirms actual completion before household access changes.',
      )}
    >
      <ModuleActionForm
        action={action}
        idempotent
        refresh={false}
        submitDisabled={
          !unitId ||
          !tenantId ||
          !startDate ||
          !endDate ||
          (kind === 'move_in' && !expiry)
        }
        submitLabel={t('Create Move Request')}
        onSaved={(data) => {
          const moveId = z.uuid().parse(data);
          if (onCreated) onCreated(moveId);
          else router.push(`${baseHref}/${moveId}`);
        }}
        input={(_, clientRequestId) => {
          const startsAt = localInstant(
            startDate,
            startTime,
            workspace.timezone,
          );
          const endsAt = localInstant(endDate, endTime, workspace.timezone);
          const booking = bookings.find((item) => item.id === bookingId);
          if (
            booking &&
            (Date.parse(booking.starts_at) > Date.parse(startsAt) ||
              Date.parse(booking.ends_at) < Date.parse(endsAt))
          ) {
            throw new ValidationError({
              amenityBookingId:
                'Choose a confirmed amenity booking covering the entire moving window, or leave it unlinked.',
            });
          }
          return tenancyMoveInputSchema.parse({
            unitId,
            tenantMembershipId: tenantId,
            kind,
            startsAt,
            endsAt,
            agreementExpiresOn: kind === 'move_in' ? expiry : null,
            amenityBookingId: bookingId,
            clientRequestId,
          });
        }}
      >
        <SelectInput
          id={`${id}-kind`}
          label={t('Move Type')}
          value={kind}
          options={Object.entries(TENANCY_KIND_LABELS).map(
            ([value, label]) => ({ value, label: t(label) }),
          )}
          onChange={(event) => {
            setKind(tenancyKindSchema.parse(event.currentTarget.value));
            setTenantId(null);
          }}
        />
        <Combobox
          id={`${id}-unit`}
          label={workspace.unit_label}
          required
          value={unitId}
          options={workspace.units.map((unit) => ({
            value: unit.id,
            label: unit.number,
          }))}
          onChange={(value) => {
            setUnitId(value);
            setTenantId(null);
            setBookingId(null);
          }}
          emptyMessage={t(
            'No eligible household. Ask an administrator to review Core setup.',
          )}
        />
        <Combobox
          id={`${id}-tenant`}
          label={t('Tenant or Invitation')}
          required
          value={tenantId}
          disabled={!unitId}
          options={tenants.map((tenant) => ({
            value: tenant.id,
            label: `${tenant.name}${tenant.status === 'active' ? '' : t(' (Invitation)')}`,
          }))}
          onChange={setTenantId}
          helpText={t(
            kind === 'move_in'
              ? 'Use the existing Core invitation. The tenant must claim it before completion.'
              : 'Choose a currently active tenant of this household.',
          )}
          emptyMessage={t(
            'No eligible tenant. Ask an administrator to invite or assign the tenant in Core first.',
          )}
        />
        <div className="grid gap-space-4 expanded:grid-cols-2">
          <div className="grid content-start gap-space-3">
            <DatePicker
              id={`${id}-start-date`}
              label={t('Move Start Date')}
              min={workspace.today}
              value={startDate}
              onChange={(value) => {
                setStartDate(value);
                if (endDate < value) setEndDate(value);
                if (expiry && expiry < value) setExpiry('');
              }}
            />
            <TimePicker
              id={`${id}-start-time`}
              label={t('Move Start Time')}
              required
              timeZone={workspace.timezone}
              value={startTime}
              onChange={setStartTime}
            />
          </div>
          <div className="grid content-start gap-space-3">
            <DatePicker
              id={`${id}-end-date`}
              label={t('Move End Date')}
              min={startDate}
              value={endDate}
              onChange={setEndDate}
            />
            <TimePicker
              id={`${id}-end-time`}
              label={t('Move End Time')}
              required
              timeZone={workspace.timezone}
              value={endTime}
              onChange={setEndTime}
            />
          </div>
        </div>
        {kind === 'move_in' ? (
          <DatePicker
            id={`${id}-expiry`}
            label={t('Rental Agreement Expiry')}
            min={startDate}
            helpText={t(
              'Use the actual expiry date in the mandatory rental agreement.',
            )}
            required
            value={expiry}
            onChange={setExpiry}
          />
        ) : null}
        {workspace.amenity_enabled ? (
          <SelectInput
            id={`${id}-booking`}
            label={t('Existing Amenity Booking (Optional)')}
            helpText={t(
              'Only a confirmed booking for this household covering the entire window can be linked. This does not reserve anything.',
            )}
            value={bookingId ?? ''}
            onChange={(event) =>
              setBookingId(event.currentTarget.value || null)
            }
            options={[
              { value: '', label: t('No Linked Booking') },
              ...bookings.map((booking) => ({
                value: booking.id,
                label: `${booking.name}: ${time(booking.starts_at, workspace.timezone)}`,
              })),
            ]}
          />
        ) : null}
        <p className="text-caption text-ink-muted">
          {t(
            'No move fee or deposit. Choose all required details to create a request.',
          )}
          {t(
            kind === 'move_in'
              ? ' Attach the rental agreement after creation; an active owner must then consent.'
              : ' Positive unit dues block completion when Billing is enabled.',
          )}
        </p>
      </ModuleActionForm>
    </Card>
  );
}
