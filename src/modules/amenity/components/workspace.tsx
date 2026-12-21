// Show local-date availability with anonymous occupied slots and private household bookings.
import { Card } from '@/components/ui/record-display';
import { createComponentTranslator } from '@/core/i18n/catalogs/hi-components';
import {
  formatLocalizedCurrency,
  formatLocalizedDateTime,
  formatLocalizedNumber,
} from '@/core/i18n/format';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import {
  getAmenityCalendarMonth,
  getAmenityCapacitySettings,
  getAmenityFacilitiesReport,
  getAmenitySeries,
  getAmenityRequests,
  getAmenityWatches,
  getAmenityEquipment,
  getAmenityEquipmentReplacementWork,
  getAmenityReservations,
  getAmenityDamageCases,
  getAmenityInspectionSupervisors,
  getStandaloneAmenityEquipmentHires,
  getAmenityFacilitySummary,
  getAmenityWorkspace,
} from '@/modules/amenity/server/operations';
import {
  formatBillingTimestamp,
  formatRupees,
} from '@/modules/billing/server/format';
import { RiTimeLine } from '@remixicon/react';
import { AmenityCalendarView } from './calendar';
import {
  AmenityBookingForm,
  AmenityCancellationForm,
  AmenityForm,
} from './controls';
import { AmenityDepositControls } from './deposit-controls';
import { AmenityFacilitiesView } from './facilities';
import { AmenityCapacityControls } from './capacity-controls';
import { AmenitySeriesControls } from './series-controls';
import { AmenityAvailabilityControls } from './availability-controls';
import { AmenityFacilityOperations } from './facility-operations';
import { AmenityProgrammes } from './programmes';
import { getAmenityProgrammes } from '../server/programmes';
import { selectAccessibleAmenityIds } from '../accessibility-search';
import {
  AMENITY_ACCESSIBILITY_FEATURES,
  amenityAccessibilityFilterSchema,
} from '../schemas/validation';

function amenityFee(paise: number, locale: 'en' | 'hi') {
  return locale === 'hi'
    ? formatLocalizedCurrency(paise, locale)
    : formatRupees(paise);
}

function amenityDateTime(value: string, timeZone: string, locale: 'en' | 'hi') {
  return locale === 'hi'
    ? formatLocalizedDateTime(new Date(value), locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone,
      })
    : formatBillingTimestamp(value, timeZone);
}

export async function AmenityWorkspace({
  accessibilityFeatures,
  date,
  month,
  audience = 'resident',
}: {
  accessibilityFeatures?: string | string[];
  date?: string;
  month?: string;
  audience?: 'resident' | 'management';
}) {
  const w = await getAmenityWorkspace(date);
  const [
    calendar,
    facilities,
    capacity,
    series,
    requests,
    watches,
    equipment,
    equipmentReplacementWork,
    reservations,
    damageCases,
    supervisors,
    equipmentHires,
    facilitySummary,
    programmes,
  ] = await Promise.all([
    getAmenityCalendarMonth(month),
    audience === 'management'
      ? getAmenityFacilitiesReport()
      : Promise.resolve(null),
    getAmenityCapacitySettings(),
    getAmenitySeries(),
    getAmenityRequests(),
    getAmenityWatches(),
    getAmenityEquipment(),
    getAmenityEquipmentReplacementWork(),
    getAmenityReservations(w.date),
    getAmenityDamageCases(),
    w.can_manage ? getAmenityInspectionSupervisors() : Promise.resolve([]),
    getStandaloneAmenityEquipmentHires(),
    w.can_manage ? getAmenityFacilitySummary() : Promise.resolve(null),
    getAmenityProgrammes(),
  ]);
  const locale = await getRequestLocale();
  const t = createComponentTranslator(locale, (source, values) =>
    translateMessage(locale, source, values),
  );
  const selectedAccessibility = amenityAccessibilityFilterSchema.parse(
    accessibilityFeatures === undefined
      ? []
      : Array.isArray(accessibilityFeatures)
        ? accessibilityFeatures
        : [accessibilityFeatures],
  );
  const visibleAmenityIds = selectAccessibleAmenityIds(
    capacity.amenities,
    selectedAccessibility,
  );
  const visibleAmenities = w.amenities.filter((amenity) =>
    visibleAmenityIds.has(amenity.id),
  );
  const filteredWorkspace = {
    ...w,
    amenities: visibleAmenities,
    slots: w.slots.filter((slot) => visibleAmenityIds.has(slot.amenity_id)),
    occurrences: w.occurrences.filter((occurrence) =>
      visibleAmenityIds.has(occurrence.amenity_id),
    ),
  };
  const formatTime = (value: string) =>
    amenityDateTime(value, w.timezone, locale);
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <h1 className="text-title font-semibold">{t('Amenity Booking')}</h1>
      <p>
        {t(
          'One exclusive reservation per slot. Book at least 24 hours ahead; no maximum booking horizon or daily unit limit. All times use {timezone}.',
          { timezone: w.timezone },
        )}
      </p>
      <form method="get" className="grid min-w-0 gap-space-3">
        <label htmlFor="amenity-date">{t('Booking Date')}</label>
        <input
          className="min-h-12 w-full min-w-0 rounded-md border border-rule px-space-3"
          id="amenity-date"
          name="date"
          type="date"
          required
          defaultValue={w.date}
        />
        <fieldset className="grid gap-space-2">
          <legend className="font-semibold">
            {t('Accessibility features')}
          </legend>
          <div className="grid gap-space-2 medium:grid-cols-2">
            {AMENITY_ACCESSIBILITY_FEATURES.map((feature) => (
              <label
                className="inline-flex min-h-11 items-center gap-space-2"
                key={feature}
              >
                <input
                  defaultChecked={selectedAccessibility.includes(feature)}
                  name="accessibility"
                  type="checkbox"
                  value={feature}
                />
                {t(feature.replaceAll('_', ' '))}
              </label>
            ))}
          </div>
        </fieldset>
        <button
          type="submit"
          className="min-h-12 rounded-md border border-rule"
        >
          {t('Show Availability and Bookings')}
        </button>
      </form>
      <AmenityCalendarView
        calendar={calendar}
        baseHref={audience === 'management' ? '/admin/amenities' : '/amenities'}
      />
      {w.can_manage ? (
        <Card title={t('Add Amenity')}>
          <AmenityForm />
        </Card>
      ) : null}
      {!visibleAmenities.length && selectedAccessibility.length ? (
        <Card title={t('No matching spaces')}>
          <p>
            {t(
              'No spaces match all selected accessibility features. Change the filters and search again.',
            )}
          </p>
        </Card>
      ) : null}
      <AmenityProgrammes
        workspace={programmes}
        amenities={w.amenities.map(({ id, name }) => ({ id, name }))}
        units={w.units.map(({ id, number }) => ({ id, number }))}
      />
      {!w.billing_enabled ? (
        <p>
          {t(
            'Billing is disabled. Only free slots can be booked; cancellations still credit existing paid bookings.',
          )}
        </p>
      ) : null}
      {visibleAmenities.map((a) => (
        <Card key={a.id} title={a.name}>
          <div className="grid min-w-0 gap-space-3">
            <p>
              {t('Maximum guests: {count} · Fee: {amount}', {
                count: formatLocalizedNumber(a.capacity, locale),
                amount: amenityFee(a.fee_paise, locale),
              })}
              {!a.active ? ` · ${t('Inactive')}` : ''}
            </p>
            {a.deposit_paise !== null ? (
              <p>
                {t('Refundable deposit {amount}', {
                  amount: amenityFee(a.deposit_paise, locale),
                })}
                {a.deposit_required_before_confirmation
                  ? ` · ${t('Required before confirmation')}`
                  : ` · ${t('Outstanding after immediate confirmation')}`}
              </p>
            ) : null}
            {w.can_manage ? (
              <details>
                <summary className="min-h-12 cursor-pointer content-center">
                  {t('Edit Amenity and Recurring Slots')}
                </summary>
                <AmenityForm
                  key={a.updated_at}
                  amenity={a}
                  slots={w.slots.filter((s) => s.amenity_id === a.id)}
                />
              </details>
            ) : null}
            {w.occurrences
              .filter((o) => o.amenity_id === a.id)
              .map((o) =>
                (() => {
                  const capacityMode = capacity.amenities.find(
                    (item) => item.id === a.id,
                  )?.booking_mode;
                  const canAttempt =
                    (o.available || capacityMode === 'shared') &&
                    w.can_book &&
                    w.units.length > 0;
                  return (
                    <div
                      key={o.slot_id}
                      className={`grid min-w-0 gap-space-2 rounded-lg border bg-surface p-space-3 shadow-card ${o.available ? 'border-brand/40 border-l-4 border-l-brand' : 'border-rule'}`}
                    >
                      <p className="flex items-center gap-space-2 text-body-strong">
                        <RiTimeLine
                          aria-hidden="true"
                          className="size-5 shrink-0 text-brand"
                        />
                        {formatTime(o.starts_at)} {t('to')}{' '}
                        {formatTime(o.ends_at)}
                      </p>
                      {canAttempt ? (
                        <AmenityBookingForm
                          key={`${o.slot_id}:${w.date}:${a.updated_at}`}
                          amenity={a}
                          occurrence={o}
                          date={w.date}
                          units={w.units}
                        />
                      ) : (
                        <p>
                          {!w.can_book
                            ? t('Read-only access.')
                            : o.available
                              ? t('Active occupancy is required to book.')
                              : t(
                                  'Booked or unavailable: check the 24-hour lead and billing status.',
                                )}
                        </p>
                      )}
                    </div>
                  );
                })(),
              )}
            {!w.occurrences.some((o) => o.amenity_id === a.id) ? (
              <p>{t('No recurring slots on this date.')}</p>
            ) : null}
          </div>
        </Card>
      ))}
      <Card title={t('Bookings for This Date')}>
        {w.bookings.length ? (
          <ul className="grid min-w-0 gap-space-3">
            {w.bookings.map((b) => (
              <li
                key={b.id}
                className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-3"
              >
                <p className="text-body-strong">
                  {b.amenity_name} · {t('Unit {unit}', { unit: b.unit_number })}{' '}
                  · {b.status}
                </p>
                <p>
                  {formatTime(b.starts_at)} {t('to')} {formatTime(b.ends_at)} ·{' '}
                  {formatLocalizedNumber(b.guest_count, locale)} {t('guests')} ·{' '}
                  {t('Snapshotted fee {amount}', {
                    amount: amenityFee(b.fee_paise, locale),
                  })}
                </p>
                {b.rules_snapshot ? (
                  <details>
                    <summary className="min-h-12 cursor-pointer content-center">
                      {t('Accepted Booking Rules')}
                    </summary>
                    <p className="whitespace-pre-wrap break-words">
                      {b.rules_snapshot}
                    </p>
                  </details>
                ) : null}
                {b.cancel_reason ? <p>{b.cancel_reason}</p> : null}
                {b.cancelled_at && b.cancelled_by_name ? (
                  <p className="text-caption text-ink-muted">
                    {t('Cancelled by {name} on {time}', {
                      name: b.cancelled_by_name,
                      time: formatTime(b.cancelled_at),
                    })}
                  </p>
                ) : null}
                <AmenityDepositControls
                  accounts={w.expense_accounts}
                  admin={w.can_manage}
                  booking={b}
                />
                {b.can_cancel ? (
                  <AmenityCancellationForm booking={b} admin={w.can_manage} />
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p>
            {t(
              'No accessible bookings on this date. Other units’ occupied slots remain anonymous.',
            )}
          </p>
        )}
      </Card>
      {facilities ? <AmenityFacilitiesView report={facilities} /> : null}
      {facilitySummary ? (
        <Card title={t('Shared Facility Summary')}>
          <ul className="grid gap-space-2">
            <li>
              {t('{count} upcoming reservations', {
                count: facilitySummary.upcoming_reservations,
              })}
            </li>
            <li>
              {t('{count} equipment returns due', {
                count: facilitySummary.equipment_returns_due,
              })}
            </li>
            <li>
              {t('{count} open damage reviews', {
                count: facilitySummary.open_damage_reviews,
              })}
            </li>
            <li>
              {t('{count} reservations today', {
                count: facilitySummary.today_reservations,
              })}
            </li>
          </ul>
        </Card>
      ) : null}
      {w.can_manage ? <AmenityCapacityControls capacity={capacity} /> : null}
      {w.can_book ? (
        <AmenitySeriesControls series={series} workspace={filteredWorkspace} />
      ) : null}
      {w.can_book ? (
        <AmenityAvailabilityControls
          requests={requests}
          watches={watches}
          workspace={filteredWorkspace}
        />
      ) : null}
      <AmenityFacilityOperations
        canInspect={w.can_manage}
        canManage={w.can_manage}
        canReserve={w.can_book}
        damageCases={damageCases}
        amenities={w.amenities}
        equipment={equipment}
        replacementWork={equipmentReplacementWork}
        reservations={reservations}
        supervisors={supervisors}
        equipmentHires={equipmentHires}
        units={w.units}
      />
    </section>
  );
}
