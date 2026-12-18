// Show the guard delivery workflow, expected deliveries, waiting responses and parcels.
import {
  collectDeliveryAsGuardAction,
  createDeliveryEntryAction,
  moveDeliveryAction,
  overrideDeliveryAction,
} from '@/app/(guard)/guard/deliveries/actions';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import { translateMessage, type MessageValues } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { DeliveryActionForm } from '@/modules/delivery/components/action-form';
import { DeliveryPhotoUpload } from '@/modules/delivery/components/photo-upload';
import { DeliveryRealtimeRefresh } from '@/modules/delivery/components/realtime-refresh';
import { CollectPackage } from '@/modules/delivery/components/collect-package';
import { DeskCount } from '@/modules/delivery/components/desk-count';
import { GuardPackageCases } from '@/modules/delivery/components/package-case';
import { CustodyDamageUpload } from '@/modules/delivery/components/custody-damage-upload';
import { ReceivePackage } from '@/modules/delivery/components/receive-package';
import {
  getDeliveryRealtimeSocietyId,
  getDeliveryCustodyState,
  getDeliverySettings,
  getDeliverySocietyTimezone,
  listDeliveryEntries,
  listDeliveryPreAnnouncements,
  getDeliveryGuardQueue,
  listDeliveryLocations,
  listDeliveryUnits,
} from '@/modules/delivery/server/operations';
import { requireIdentifiedGuard } from '@/modules/guards/server/operations';

function unitLabel(unit: { block: string | null; number: string }) {
  return unit.block ? `${unit.block} · ${unit.number}` : unit.number;
}

function dateTime(value: string, timeZone: string, locale: 'en' | 'hi') {
  return formatLocalizedDateTime(new Date(value), locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  });
}

export async function GuardDeliveriesScreen() {
  const locale = await getRequestLocale();
  const t = (source: string, values?: MessageValues) =>
    translateMessage(locale, source, values);
  const [
    guard,
    units,
    waiting,
    uncollected,
    today,
    settings,
    societyId,
    timezone,
    expected,
  ] = await Promise.all([
    requireIdentifiedGuard(),
    listDeliveryUnits(),
    listDeliveryEntries('waiting'),
    listDeliveryEntries('uncollected'),
    listDeliveryEntries('today'),
    getDeliverySettings(),
    getDeliveryRealtimeSocietyId(),
    getDeliverySocietyTimezone(),
    listDeliveryPreAnnouncements(),
  ]);
  const custody = await getDeliveryCustodyState();
  let locations: Awaited<ReturnType<typeof listDeliveryLocations>> = [];
  let queue: Awaited<ReturnType<typeof getDeliveryGuardQueue>> | null = null;
  if (custody.cutoverAt) {
    [locations, queue] = await Promise.all([
      listDeliveryLocations(),
      getDeliveryGuardQueue(),
    ]);
  }
  const unitLabels = new Map(units.map((unit) => [unit.id, unitLabel(unit)]));

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <p className="text-caption font-semibold uppercase tracking-wide text-ink-muted">
          {t('Gate · Handled by {name}', { name: guard.name })}
        </p>
        <h1 className="text-title font-semibold">{t('Deliveries')}</h1>
      </header>
      <DeliveryRealtimeRefresh gate societyId={societyId} />
      {custody.cutoverAt && queue ? (
        <>
          <ReceivePackage
            locale={locale}
            locations={locations}
            packages={queue.requested}
          />
          <CollectPackage
            locations={locations}
            units={units.map((unit) => ({
              id: unit.id,
              label: unitLabel(unit),
            }))}
          />
          <DeskCount
            counts={queue.counts}
            locale={locale}
            locations={locations}
          />
          <GuardPackageCases cases={queue.resolutionCases} locale={locale} />
          <Card
            description={t(
              'Move only after the package is physically at the destination.',
            )}
            title={t('Move and Current Stock')}
          >
            {queue.stock.length ? (
              <ul className="grid gap-space-3">
                {queue.stock.map((item) => (
                  <li
                    className="grid gap-space-2 rounded-md border border-rule p-space-3"
                    key={item.id}
                  >
                    <p className="font-semibold">
                      {item.reference} · {item.company} · {item.unit}
                    </p>
                    <p className="text-caption text-ink-muted">
                      {item.desk} · {item.shelf}
                    </p>
                    <DeliveryActionForm
                      action={moveDeliveryAction}
                      className="flex flex-wrap items-end gap-space-2"
                    >
                      <input name="entryId" type="hidden" value={item.id} />
                      <input
                        name="expectedDeskId"
                        type="hidden"
                        value={item.deskId}
                      />
                      <input
                        name="expectedVersion"
                        type="hidden"
                        value={item.version}
                      />
                      <label className="grid gap-space-1">
                        {t('Destination Shelf')}
                        <select
                          className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                          name="shelfId"
                        >
                          {locations.flatMap((desk) =>
                            desk.shelves
                              .filter((shelf) => shelf.id !== item.shelfId)
                              .map((shelf) => (
                                <option key={shelf.id} value={shelf.id}>
                                  {desk.name} · {shelf.name}
                                </option>
                              )),
                          )}
                        </select>
                      </label>
                      <button
                        className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
                        type="submit"
                      >
                        {t('Move After Arrival')}
                      </button>
                    </DeliveryActionForm>
                    {settings.later_damage_photo_enabled ? (
                      <CustodyDamageUpload
                        entryId={item.id}
                        version={item.version}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body text-ink-muted">
                {t('No parcels are currently held at a desk.')}
              </p>
            )}
          </Card>
        </>
      ) : null}

      <Card
        description={t(
          "The unit's standing preference is applied automatically; otherwise residents are asked.",
        )}
        title={t('Log a Delivery')}
      >
        {units.length ? (
          <DeliveryActionForm
            action={createDeliveryEntryAction}
            className="grid gap-space-3"
            protectUnsavedChanges={false}
            requestIdStorageKey={`homeish:delivery-entry:${societyId}`}
          >
            <input name="clientRequestId" type="hidden" value="" />
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="delivery-unit"
            >
              {t('Unit')}
              <select
                className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                id="delivery-unit"
                name="unitId"
                required
              >
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unitLabel(unit)}
                  </option>
                ))}
              </select>
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="delivery-company"
            >
              {t('Company or Platform')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                list="delivery-company-options"
                id="delivery-company"
                maxLength={60}
                name="company"
                required
              />
              <datalist id="delivery-company-options">
                <option value="Amazon" />
                <option value="BigBasket" />
                <option value="Blinkit" />
                <option value="Dunzo" />
                <option value="Flipkart" />
                <option value="Swiggy" />
                <option value="Zepto" />
                <option value="Zomato" />
              </datalist>
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="delivery-person"
            >
              {t('Delivery Person (Optional)')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                id="delivery-person"
                maxLength={120}
                name="deliveryPerson"
              />
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="delivery-type"
            >
              {t('Type')}
              <select
                className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                id="delivery-type"
                name="deliveryType"
                required
              >
                <option value="food">{t('Food')}</option>
                <option value="parcel">{t('Parcel')}</option>
                <option value="grocery">{t('Grocery')}</option>
                <option value="other">{t('Other')}</option>
              </select>
            </label>
            <DeliveryPhotoUpload unitSelectId="delivery-unit" />
            <button
              className="min-h-14 rounded-md bg-brand px-space-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-focus"
              type="submit"
            >
              {t('Notify Resident')}
            </button>
          </DeliveryActionForm>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No active units are available.')}
          </p>
        )}
      </Card>

      <Card
        description={t('Residents told the gate about these deliveries.')}
        title={t('Expected Deliveries')}
      >
        {expected.length ? (
          <ul className="grid gap-space-3">
            {expected.map((announcement) => (
              <li
                className="grid gap-space-1 rounded-md border border-rule p-space-3"
                key={announcement.id}
              >
                <p className="text-body-strong">{announcement.platform}</p>
                <p className="text-caption text-ink-muted">
                  {unitLabels.get(announcement.unit_id) ?? t('Unit')} ·{' '}
                  {dateTime(announcement.expected_from, timezone, locale)}{' '}
                  {t('to')}{' '}
                  {dateTime(announcement.expected_to, timezone, locale)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No expected deliveries.')}
          </p>
        )}
      </Card>

      <Card
        description={t('Residents have {minutes} minutes to respond.', {
          minutes: settings.response_timeout_minutes,
        })}
        title={t('Waiting for Response')}
      >
        {waiting.length ? (
          <ul className="grid gap-space-3">
            {waiting.map((entry) => (
              <li
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
                key={entry.id}
              >
                <p className="text-body-strong">{entry.company}</p>
                <p className="text-caption text-ink-muted">
                  {unitLabels.get(entry.unit_id) ?? t('Unit')} ·{' '}
                  {entry.delivery_type}
                  {entry.delivery_person ? ` · ${entry.delivery_person}` : ''}
                </p>
                {entry.respond_by ? (
                  <p className="text-caption text-ink-muted">
                    {t('Respond by {date}', {
                      date: dateTime(entry.respond_by, timezone, locale),
                    })}
                  </p>
                ) : null}
                {entry.is_response_overdue ? (
                  <DeliveryActionForm
                    action={overrideDeliveryAction}
                    className="grid gap-space-2"
                    protectUnsavedChanges={false}
                  >
                    <input name="entryId" type="hidden" value={entry.id} />
                    <label
                      className="grid gap-space-1 text-caption"
                      htmlFor={`delivery-override-${entry.id}`}
                    >
                      {t('Decision and Reason for Handling the Timeout')}
                      <select
                        className="min-h-14 rounded-md border border-rule bg-surface px-space-3"
                        defaultValue="allowed"
                        name="decision"
                      >
                        <option value="allowed">{t('Send Inside')}</option>
                        {settings.leave_at_gate_enabled ? (
                          <option value="left_at_gate">
                            {t('Leave at Gate')}
                          </option>
                        ) : null}
                        <option value="denied">{t('Deny / Return')}</option>
                        <option value="closed">{t('Close Request')}</option>
                      </select>
                      <textarea
                        className="min-h-20 rounded-md border border-rule px-space-3 py-space-2"
                        id={`delivery-override-${entry.id}`}
                        maxLength={500}
                        name="reason"
                        required
                      />
                    </label>
                    <button
                      className="min-h-14 w-fit rounded-md border border-rule-strong px-space-3 font-semibold"
                      type="submit"
                    >
                      {t('Record Guard Decision')}
                    </button>
                  </DeliveryActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No deliveries are waiting for a response.')}
          </p>
        )}
      </Card>

      <Card
        description={t('Parcels are overdue after {days} days.', {
          days: settings.uncollected_days,
        })}
        title={t('Uncollected at the Gate')}
      >
        {uncollected.length ? (
          <ul className="grid gap-space-3">
            {uncollected.map((entry) => (
              <li
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
                key={entry.id}
              >
                <p className="text-body-strong">
                  {entry.company}
                  {entry.is_uncollected_overdue ? (
                    <span className="ml-space-2 text-danger">
                      {t('Overdue')}
                    </span>
                  ) : null}
                </p>
                <p className="text-caption text-ink-muted">
                  {unitLabels.get(entry.unit_id) ?? t('Unit')} ·{' '}
                  {entry.delivery_type}
                </p>
                {entry.photo_url ? (
                  <a
                    className="w-fit text-body-strong underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-focus"
                    href={entry.photo_url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {t('View Delivery Photo')}
                  </a>
                ) : null}
                {entry.received_at ? (
                  <time
                    className="text-caption text-ink-muted"
                    dateTime={entry.received_at}
                  >
                    {t('Left at gate {date}', {
                      date: dateTime(entry.received_at, timezone, locale),
                    })}
                  </time>
                ) : null}
                {!custody.cutoverAt ? (
                  <DeliveryActionForm
                    action={collectDeliveryAsGuardAction}
                    className="w-fit"
                    protectUnsavedChanges={false}
                  >
                    <input name="entryId" type="hidden" value={entry.id} />
                    <button
                      className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold focus-visible:outline-2 focus-visible:outline-focus"
                      type="submit"
                    >
                      {t('Mark Collected')}
                    </button>
                  </DeliveryActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No parcels are waiting to be collected.')}
          </p>
        )}
      </Card>

      <Card title={t('Today at the Gate')}>
        {today.length ? (
          <ol className="grid gap-space-2">
            {today.map((entry) => (
              <li
                className="rounded-md border border-rule p-space-3"
                key={entry.id}
              >
                <p className="text-body-strong">{entry.company}</p>
                <p className="text-caption text-ink-muted">
                  {unitLabels.get(entry.unit_id) ?? t('Unit')} ·{' '}
                  {entry.delivery_type} · {entry.status.replaceAll('_', ' ')}
                </p>
                <time
                  className="text-caption text-ink-muted"
                  dateTime={entry.created_at}
                >
                  {dateTime(entry.created_at, timezone, locale)}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No deliveries were logged today.')}
          </p>
        )}
      </Card>
    </section>
  );
}
