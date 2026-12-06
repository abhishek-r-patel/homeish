// Show a resident's slots, linked vehicles, waitlist requests, visitor passes and wrong-parking reports.
'use client';
import {
  type ParkingAllocation,
  type ParkingPass,
  type ParkingReport,
} from '@/modules/parking/schemas/validation';
import {
  PARKING_PASS_STATE_LABELS,
  PARKING_REPORT_STATUS_LABELS,
  PARKING_SLOT_TYPE_LABELS,
  parkingPassState,
  parkingVehicleTypeLabel,
} from '@/modules/parking/server/presentation';
import { type ReactNode } from 'react';
import { ParkingPhotoLink } from './photo-controls';
import {
  ParkingQuickAction,
  parkingDisplayTime,
  useParkingCopy,
  type ParkingActions,
} from './shared';

export function SlotCard({
  allocation,
  directoryEnabled,
  actions,
}: {
  allocation: ParkingAllocation;
  directoryEnabled: boolean;
  actions: ParkingActions;
}) {
  const { t } = useParkingCopy();
  return (
    <li className="grid gap-space-3 rounded-md border border-rule p-space-4">
      <div className="grid gap-space-1">
        <p className="text-body-strong">
          {t('Slot {label} · {type}', {
            label: allocation.slot_label,
            type: t(PARKING_SLOT_TYPE_LABELS[allocation.slot_type]),
          })}
        </p>
        <p className="text-caption text-ink-muted">
          {t('Unit {unit}', { unit: allocation.unit_number })}
          {allocation.location_note ? ` · ${allocation.location_note}` : ''}
        </p>
      </div>
      {directoryEnabled ? (
        allocation.vehicles.length > 0 ? (
          <div className="grid gap-space-2">
            <p className="text-caption text-ink-muted">
              {t('Vehicles from your directory that use this slot.')}
              {allocation.slot_type === 'two_wheeler'
                ? ` ${t('This slot takes two-wheelers only.')}`
                : ` ${t('This slot takes one car plus any number of two-wheelers.')}`}
            </p>
            <ul className="grid gap-space-2">
              {allocation.vehicles.map((vehicle) => (
                <li
                  key={vehicle.vehicle_id}
                  className="grid gap-space-2 medium:grid-cols-[1fr_auto] medium:items-center"
                >
                  <p>
                    {vehicle.registration_number} ·{' '}
                    {parkingVehicleTypeLabel(vehicle.vehicle_type)}
                    {vehicle.linked
                      ? ` · ${t('uses this slot')}`
                      : vehicle.linked_elsewhere
                        ? ` · ${t('uses another slot')}`
                        : ''}
                  </p>
                  {vehicle.linked_elsewhere && !vehicle.linked ? null : (
                    <ParkingQuickAction
                      action={actions.setVehicleLink}
                      label={
                        vehicle.linked
                          ? t('Stop Using Slot for {number}', {
                              number: vehicle.registration_number,
                            })
                          : t('Use Slot for {number}', {
                              number: vehicle.registration_number,
                            })
                      }
                      input={{
                        allocationId: allocation.id,
                        vehicleId: vehicle.vehicle_id,
                        linked: !vehicle.linked,
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-caption text-ink-muted">
            {t(
              'Add your vehicles in the directory to show which ones use this slot.',
            )}
          </p>
        )
      ) : null}
    </li>
  );
}

export function PassItem({
  pass,
  actions,
  now,
}: {
  pass: ParkingPass;
  actions: ParkingActions;
  now: number;
}) {
  const { locale, t } = useParkingCopy();
  const state = parkingPassState(pass, now);
  return (
    <li className="grid gap-space-2 rounded-md border border-rule p-space-4">
      <p className="text-body-strong">
        {pass.visitor_name} · {t('Slot {label}', { label: pass.slot_label })}
      </p>
      <p className="text-caption text-ink-muted">
        {t(PARKING_PASS_STATE_LABELS[state])} ·{' '}
        {parkingDisplayTime(pass.starts_at, locale)} –{' '}
        {parkingDisplayTime(pass.ends_at, locale)}
        {pass.vehicle_number ? ` · ${pass.vehicle_number}` : ''} ·{' '}
        {t('Unit {unit}', { unit: pass.unit_number })}
      </p>
      {state === 'upcoming' || state === 'current' ? (
        <ParkingQuickAction
          action={actions.cancelPass}
          label={t('Cancel Pass for {name}', { name: pass.visitor_name })}
          confirmMessage={t('Cancel this visitor pass?')}
          input={{ passId: pass.id }}
        />
      ) : null}
    </li>
  );
}

export function ParkingReportItem({
  report,
  request,
  children,
}: {
  report: ParkingReport;
  request?: typeof fetch;
  children?: ReactNode;
}) {
  const { locale, t } = useParkingCopy();
  return (
    <li className="grid gap-space-2 rounded-md border border-rule p-space-4">
      <p className="text-body-strong">
        {report.slot_label
          ? t('Slot {label}', { label: report.slot_label })
          : t('No slot')}
        {report.vehicle_number ? ` · ${report.vehicle_number}` : ''}
      </p>
      <p className="text-caption text-ink-muted">
        {t(PARKING_REPORT_STATUS_LABELS[report.status])} · {t('Reported by')}{' '}
        {report.is_mine
          ? t('you')
          : report.reporter_role === 'guard'
            ? t('a guard')
            : t('a resident')}{' '}
        {t('on')} {parkingDisplayTime(report.created_at, locale)}
        {report.matched_unit_number
          ? ` · ${t('Unit {unit}', { unit: report.matched_unit_number })}`
          : ` · ${t('No unit matched')}`}
      </p>
      {report.note ? <p>{report.note}</p> : null}
      {report.resolution_note ? (
        <p className="text-caption">
          {t('Resolution:')} {report.resolution_note}
        </p>
      ) : null}
      {report.photo_path ? (
        <ParkingPhotoLink path={report.photo_path} request={request} />
      ) : null}
      {children}
    </li>
  );
}
