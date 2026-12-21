// Show unit delivery preferences, expected deliveries, pending decisions and history.
import {
  cancelDeliveryPreAnnouncementAction,
  collectDeliveryAction,
  preAnnounceDeliveryAction,
  respondToDeliveryAction,
  respondToAwayDeliveryAction,
  setDeliveryPreferenceAction,
} from '@/app/(resident)/deliveries/actions';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage, type MessageValues } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { DeliveryActionForm } from '@/modules/delivery/components/action-form';
import { DeliveryRealtimeRefresh } from '@/modules/delivery/components/realtime-refresh';
import { HouseholdPackage } from '@/modules/delivery/components/household-package';
import { isDeliveryAwaitingResidentResponse } from '@/modules/delivery/presentation';
import { getAwayHomeStatus } from '@/core/away/operations';
import {
  getDeliveryPreference,
  getDeliveryCustodyState,
  getDeliveryRealtimeSocietyId,
  getDeliverySettings,
  getDeliverySocietyTimezone,
  listDeliveryEntries,
  listDeliveryPreAnnouncements,
  listHouseholdPackages,
  listDeliveryUnits,
  requireDeliveryResident,
} from '@/modules/delivery/server/operations';

function unitLabel(unit: { block: string | null; number: string }) {
  return unit.block ? `${unit.block} · ${unit.number}` : unit.number;
}

function dateTime(value: string, timeZone: string, locale: Locale) {
  return formatLocalizedDateTime(new Date(value), locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  });
}

export async function ResidentDeliveriesScreen() {
  const locale = await getRequestLocale();
  const t = (source: string, values?: MessageValues) =>
    translateMessage(locale, source, values);
  await requireDeliveryResident();
  const [units, entries, settings, societyId, timezone] = await Promise.all([
    listDeliveryUnits('own'),
    listDeliveryEntries('all'),
    getDeliverySettings(),
    getDeliveryRealtimeSocietyId(),
    getDeliverySocietyTimezone(),
  ]);
  const preferences = await Promise.all(
    units.map(async (unit) => ({
      unit,
      preference: await getDeliveryPreference(unit.id),
    })),
  );
  const expected = units.length
    ? await listDeliveryPreAnnouncements(units.map((unit) => unit.id))
    : [];
  const announceRequestId = crypto.randomUUID();
  const unitLabels = new Map(units.map((unit) => [unit.id, unitLabel(unit)]));
  const approverUnitIds = new Set(
    units.filter((unit) => unit.canManagePreference).map((unit) => unit.id),
  );
  const waiting = entries.filter(isDeliveryAwaitingResidentResponse);
  const custody = await getDeliveryCustodyState();
  const awayUnitIds = new Set(
    (
      await Promise.all(
        units.map(async (unit) =>
          (await getAwayHomeStatus([unit.id])).current ? unit.id : null,
        ),
      )
    ).filter((id): id is string => id !== null),
  );
  const packages = custody.cutoverAt ? await listHouseholdPackages() : [];
  const responseOptions = [
    { decision: 'allowed', label: t('Send Inside') },
    ...(settings.leave_at_gate_enabled
      ? [{ decision: 'left_at_gate', label: t('Leave at Gate') }]
      : []),
    { decision: 'denied', label: t('Deny / Return') },
  ] as const;
  const awayResponseOptions = (deliveryType: string) =>
    [
      ...(deliveryType === 'food' || deliveryType === 'grocery'
        ? [{ decision: 'allowed', label: t('Allow This Delivery') }]
        : []),
      { decision: 'wait', label: t('Wait While Courier Holds It') },
      ...(custody.cutoverAt
        ? [{ decision: 'desk', label: t('Receive at Verified Desk') }]
        : []),
      { decision: 'return', label: t('Ask Courier to Return') },
    ] as const;

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Deliveries')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Respond to deliveries at the gate and track parcels left for collection.',
          )}
        </p>
      </header>
      <DeliveryRealtimeRefresh societyId={societyId} />
      {custody.cutoverAt ? (
        <section
          aria-labelledby="household-packages"
          className="grid gap-space-4"
        >
          <h2 className="text-heading font-semibold" id="household-packages">
            {t('Packages in Custody')}
          </h2>
          {packages.length ? (
            packages.map((item) => (
              <HouseholdPackage
                item={item}
                key={item.id}
                unit={
                  unitLabels.get(
                    entries.find((entry) => entry.id === item.id)?.unit_id ??
                      '',
                  ) ?? t('Your unit')
                }
              />
            ))
          ) : (
            <p className="text-body text-ink-muted">
              {t('No packages are currently held at the desk.')}
            </p>
          )}
        </section>
      ) : null}

      <Card
        description={t(
          "Only active unit approvers can change that unit's standing rule.",
        )}
        title={t('Delivery Preferences')}
      >
        {preferences.length ? (
          <ul className="grid gap-space-3">
            {preferences.map(({ unit, preference }) => (
              <li
                className="rounded-md border border-rule p-space-3"
                key={unit.id}
              >
                <h2 className="mb-space-2 text-body-strong">
                  {unitLabel(unit)}
                </h2>
                {unit.canManagePreference ? (
                  <DeliveryActionForm
                    action={setDeliveryPreferenceAction}
                    className="grid gap-space-3"
                  >
                    <input name="unitId" type="hidden" value={unit.id} />
                    <label
                      className="grid gap-space-1 text-body-strong"
                      htmlFor={`delivery-rule-${unit.id}`}
                    >
                      {t('When a Delivery Arrives')}
                      <select
                        className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                        defaultValue={
                          preference.rule === 'always_leave_at_gate' &&
                          !settings.leave_at_gate_enabled
                            ? 'ask'
                            : preference.rule
                        }
                        id={`delivery-rule-${unit.id}`}
                        name="rule"
                      >
                        <option value="ask">{t('Ask Me (Default)')}</option>
                        <option value="always_allow">
                          {t('Always Allow Inside')}
                        </option>
                        {settings.leave_at_gate_enabled ? (
                          <option value="always_leave_at_gate">
                            {t('Always Leave at the Gate')}
                          </option>
                        ) : null}
                      </select>
                    </label>
                    <button
                      className="min-h-12 w-fit rounded-md bg-brand px-space-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-focus"
                      type="submit"
                    >
                      {t('Save Preference')}
                    </button>
                  </DeliveryActionForm>
                ) : (
                  <p className="text-caption text-ink-muted">
                    {t(
                      'Current rule: {rule}. Ask a unit approver to change it.',
                      { rule: preference.rule },
                    )}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('Your account has no active unit occupancy.')}
          </p>
        )}
      </Card>

      <Card
        description={t(
          'Tell the gate about a delivery you expect. Guards see it until the window ends.',
        )}
        title={t('Expected Deliveries')}
      >
        {units.length ? (
          <DeliveryActionForm
            action={preAnnounceDeliveryAction}
            className="grid gap-space-3"
          >
            <input
              name="clientRequestId"
              type="hidden"
              value={announceRequestId}
            />
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="announce-unit"
            >
              {t('Unit')}
              <select
                className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                id="announce-unit"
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
              htmlFor="announce-platform"
            >
              {t('Platform or Sender')}
              <input
                autoComplete="off"
                className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                id="announce-platform"
                maxLength={60}
                name="platform"
                placeholder={t('For example, Amazon')}
                required
              />
            </label>
            <div className="grid gap-space-3 sm:grid-cols-2">
              <label
                className="grid min-w-0 gap-space-1 text-body-strong"
                htmlFor="announce-from"
              >
                {t('Expected From')}
                <input
                  className="min-h-12 min-w-0 rounded-md border border-rule bg-surface px-space-3"
                  id="announce-from"
                  name="expectedFrom"
                  required
                  type="datetime-local"
                />
              </label>
              <label
                className="grid min-w-0 gap-space-1 text-body-strong"
                htmlFor="announce-to"
              >
                {t('Expected Until')}
                <input
                  aria-describedby="announce-window-help"
                  className="min-h-12 min-w-0 rounded-md border border-rule bg-surface px-space-3"
                  id="announce-to"
                  name="expectedTo"
                  required
                  type="datetime-local"
                />
              </label>
            </div>
            <p
              className="text-caption text-ink-muted"
              id="announce-window-help"
            >
              {t(
                'Society time ({timezone}). The window can be up to 24 hours.',
                {
                  timezone,
                },
              )}
            </p>
            <button
              className="min-h-12 w-fit rounded-md bg-brand px-space-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-focus"
              type="submit"
            >
              {t('Tell the Gate')}
            </button>
          </DeliveryActionForm>
        ) : (
          <p className="text-body text-ink-muted">
            {t('Your account has no active unit occupancy.')}
          </p>
        )}
        {expected.length ? (
          <ul className="mt-space-4 grid gap-space-3">
            {expected.map((announcement) => (
              <li
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
                key={announcement.id}
              >
                <div>
                  <p className="text-body-strong">{announcement.platform}</p>
                  <p className="text-caption text-ink-muted">
                    {unitLabels.get(announcement.unit_id) ?? t('Your unit')} ·{' '}
                    {dateTime(announcement.expected_from, timezone, locale)} to{' '}
                    {dateTime(announcement.expected_to, timezone, locale)}
                  </p>
                </div>
                <DeliveryActionForm
                  action={cancelDeliveryPreAnnouncementAction}
                  className="w-fit"
                >
                  <input
                    name="announcementId"
                    type="hidden"
                    value={announcement.id}
                  />
                  <button
                    aria-label={t('Cancel expected {platform} delivery', {
                      platform: announcement.platform,
                    })}
                    className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold focus-visible:outline-2 focus-visible:outline-focus"
                    type="submit"
                  >
                    {t('Cancel')}
                  </button>
                </DeliveryActionForm>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-space-4 text-body text-ink-muted">
            {t('No expected deliveries.')}
          </p>
        )}
      </Card>

      <Card
        description={t(
          'The first active unit approver to respond closes the request.',
        )}
        title={t('Waiting for Your Response')}
      >
        {waiting.length ? (
          <ul className="grid gap-space-3">
            {waiting.map((entry) => (
              <li
                className="grid gap-space-3 rounded-md border border-rule p-space-4"
                key={entry.id}
              >
                <div>
                  <h2 className="text-body-strong">{entry.company}</h2>
                  <p className="text-caption text-ink-muted">
                    {unitLabels.get(entry.unit_id) ?? t('Your unit')} ·{' '}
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
                </div>
                {approverUnitIds.has(entry.unit_id) ? (
                  <div className="flex flex-wrap gap-space-2">
                    {(awayUnitIds.has(entry.unit_id)
                      ? awayResponseOptions(entry.delivery_type)
                      : responseOptions
                    ).map(({ decision, label }) => (
                      <DeliveryActionForm
                        action={
                          awayUnitIds.has(entry.unit_id)
                            ? respondToAwayDeliveryAction
                            : respondToDeliveryAction
                        }
                        className="inline"
                        key={decision}
                      >
                        <input name="entryId" type="hidden" value={entry.id} />
                        <input name="decision" type="hidden" value={decision} />
                        <button
                          className={`min-h-12 rounded-md px-space-4 font-semibold focus-visible:outline-2 focus-visible:outline-focus ${decision === 'allowed' ? 'bg-brand text-white' : 'border border-rule-strong text-ink'}`}
                          type="submit"
                        >
                          {label}
                        </button>
                      </DeliveryActionForm>
                    ))}
                  </div>
                ) : (
                  <p className="text-caption text-ink-muted">
                    {t('A unit approver can respond to this delivery.')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No deliveries are waiting for a response.')}
          </p>
        )}
      </Card>

      <Card title={t('Delivery History')}>
        {entries.length ? (
          <ol className="grid gap-space-3">
            {entries.map((entry) => (
              <li
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
                key={entry.id}
              >
                <div>
                  <p className="text-body-strong">{entry.company}</p>
                  <p className="text-caption text-ink-muted">
                    {unitLabels.get(entry.unit_id) ?? t('Your unit')} ·{' '}
                    {entry.delivery_type} · {entry.status.replaceAll('_', ' ')}
                  </p>
                  <time
                    className="text-caption text-ink-muted"
                    dateTime={entry.created_at}
                  >
                    {dateTime(entry.created_at, timezone, locale)}
                  </time>
                </div>
                {entry.status === 'left_at_gate' && !custody.cutoverAt ? (
                  <DeliveryActionForm
                    action={collectDeliveryAction}
                    className="w-fit"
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
          </ol>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No delivery history yet.')}
          </p>
        )}
      </Card>
    </section>
  );
}
