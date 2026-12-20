// Show the guard's active visitor workflow and short, touch-friendly actions.
import {
  checkInPreApprovedVisitorAction,
  checkInVisitorAction,
  checkOutVisitorAction,
  createVisitorEntryAction,
  overrideVisitorAction,
  validateVisitorCodeAction,
  recordVisitorLeftAtGateAction,
} from '@/app/(guard)/guard/visitors/actions';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedTime } from '@/core/i18n/format';
import { translateMessage, type MessageValues } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { requireIdentifiedGuard } from '@/modules/guards/server/operations';
import { VisitorActionForm } from '@/modules/visitor/components/action-form';
import { VisitorCodeControl } from '@/modules/visitor/components/code-control';
import { VisitorPhotoUpload } from '@/modules/visitor/components/photo-upload';
import { VisitorRealtimeRefresh } from '@/modules/visitor/components/realtime-refresh';
import {
  getVisitorRealtimeSocietyId,
  getVisitorSettings,
  getVisitorSocietyTimezone,
  listVisitorEntries,
  listVisitorUnits,
} from '@/modules/visitor/server/operations';

function unitLabel(unit: { block: string | null; number: string }) {
  return unit.block ? `${unit.block} · ${unit.number}` : unit.number;
}

export async function GuardVisitorsScreen() {
  const locale = await getRequestLocale();
  const t = (source: string, values?: MessageValues) =>
    translateMessage(locale, source, values);
  const [guard, units, waiting, inside, today, settings, societyId, timezone] =
    await Promise.all([
      requireIdentifiedGuard(),
      listVisitorUnits(),
      listVisitorEntries('waiting'),
      listVisitorEntries('inside'),
      listVisitorEntries('today'),
      getVisitorSettings(),
      getVisitorRealtimeSocietyId(),
      getVisitorSocietyTimezone(),
    ]);
  const readyToCheckIn = today.filter((entry) => entry.status === 'approved');
  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <p className="text-caption font-semibold uppercase tracking-wide text-ink-muted">
          {t('Gate · Handled by {name}', { name: guard.name })}
        </p>
        <h1 className="text-title font-semibold">{t('Visitors')}</h1>
      </header>
      <VisitorRealtimeRefresh gate societyId={societyId} />

      <Card
        description={t("Send a request to the unit's active approvers.")}
        title={t('New Visitor')}
      >
        {units.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('No active units are available.')}
          </p>
        ) : (
          <VisitorActionForm
            action={createVisitorEntryAction}
            className="grid gap-space-3"
            protectUnsavedChanges={false}
            requestIdStorageKey={`homeish:visitor-entry:${societyId}`}
          >
            <input name="clientRequestId" type="hidden" value="" />
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="visitor-unit"
            >
              {t('Unit')}
              <select
                className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                id="visitor-unit"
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
              htmlFor="visitor-name"
            >
              {t('Visitor Name')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                id="visitor-name"
                maxLength={120}
                name="visitorName"
                required
              />
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="visitor-phone"
            >
              {t('Mobile Number (Optional)')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                id="visitor-phone"
                inputMode="tel"
                name="visitorPhone"
                type="tel"
              />
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="visitor-purpose"
            >
              {t('Purpose')}
              <select
                className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                id="visitor-purpose"
                name="purpose"
                required
              >
                <option value="guest">{t('Guest')}</option>
                <option value="cab">{t('Cab')}</option>
                <option value="service">{t('Service')}</option>
                <option value="official">{t('Official')}</option>
                <option value="other">{t('Other')}</option>
              </select>
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="visitor-people-count"
            >
              {t('Number of People')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                defaultValue={1}
                id="visitor-people-count"
                max={50}
                min={1}
                name="peopleCount"
                type="number"
              />
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="visitor-vehicle"
            >
              {t('Vehicle Number (Optional)')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                id="visitor-vehicle"
                maxLength={20}
                name="vehicleNo"
              />
            </label>
            <VisitorPhotoUpload
              required={settings.photo_required}
              unitSelectId="visitor-unit"
            />
            <button
              className="min-h-14 rounded-md bg-brand px-space-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-focus"
              type="submit"
            >
              {t('Notify Resident')}
            </button>
          </VisitorActionForm>
        )}
      </Card>

      <Card
        description={t('Waiting requests update on refresh.')}
        title={t('Waiting for Response')}
      >
        {waiting.length ? (
          <ul className="grid gap-space-3">
            {waiting.map((entry) => (
              <li
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
                key={entry.id}
              >
                <p className="text-body-strong">{entry.visitor_name}</p>
                <p className="text-caption text-ink-muted">
                  {entry.purpose} ·{' '}
                  {t('{count} people', { count: entry.people_count })}
                  {entry.is_blacklisted ? ` · ${t('Blacklist warning')}` : ''}
                </p>
                {entry.respond_by ? (
                  <p className="text-caption text-ink-muted">
                    <time dateTime={entry.respond_by}>
                      {t('Respond by {date}', {
                        date: formatLocalizedTime(
                          new Date(entry.respond_by),
                          locale,
                          { timeZone: timezone },
                        ),
                      })}
                    </time>
                  </p>
                ) : null}
                {settings.guard_override_allowed ? (
                  <VisitorActionForm
                    action={overrideVisitorAction}
                    className="grid gap-space-2"
                    protectUnsavedChanges={false}
                  >
                    <input name="entryId" type="hidden" value={entry.id} />
                    <label
                      className="grid gap-space-1 text-caption"
                      htmlFor={`override-${entry.id}`}
                    >
                      {t('Allow by Guard (Reason Required)')}
                      <input
                        className="min-h-14 rounded-md border border-rule px-space-3"
                        id={`override-${entry.id}`}
                        maxLength={500}
                        name="reason"
                        required
                      />
                    </label>
                    <button
                      className="min-h-12 rounded-md border border-rule-strong px-space-3 font-semibold text-ink"
                      type="submit"
                    >
                      {t('Allow by Guard')}
                    </button>
                  </VisitorActionForm>
                ) : (
                  <p className="text-caption text-ink-muted">
                    {t('Guard approval is disabled for this society.')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No visitors are waiting.')}
          </p>
        )}
      </Card>

      <Card
        description={t('Approved visitors who have not come in yet.')}
        title={t('Ready to Check In')}
      >
        {readyToCheckIn.length ? (
          <ul className="grid gap-space-3">
            {readyToCheckIn.map((entry) => (
              <li
                className="flex flex-wrap items-center justify-between gap-space-3 rounded-md border border-rule p-space-3"
                key={entry.id}
              >
                <div>
                  <p className="text-body-strong">{entry.visitor_name}</p>
                  <p className="text-caption text-ink-muted">
                    {entry.purpose} ·{' '}
                    {t('{count} people', { count: entry.people_count })}
                  </p>
                </div>
                <VisitorActionForm
                  action={checkInVisitorAction}
                  protectUnsavedChanges={false}
                >
                  <input name="entryId" type="hidden" value={entry.id} />
                  <button
                    className="min-h-12 rounded-md bg-brand px-space-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-focus"
                    type="submit"
                  >
                    {t('Check In')}
                  </button>
                </VisitorActionForm>
                <VisitorActionForm
                  action={recordVisitorLeftAtGateAction}
                  protectUnsavedChanges={false}
                >
                  <input name="entryId" type="hidden" value={entry.id} />
                  <button
                    className="min-h-12 rounded-md border border-rule px-space-4 font-semibold"
                    type="submit"
                  >
                    {t('Left Without Entering')}
                  </button>
                </VisitorActionForm>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No approved visitors are waiting to come in.')}
          </p>
        )}
      </Card>

      <Card
        description={t('Check out visitors as they leave.')}
        title={t('Inside Now')}
      >
        {inside.length ? (
          <ul className="grid gap-space-3">
            {inside.map((entry) => (
              <li
                className="flex flex-wrap items-center justify-between gap-space-3 rounded-md border border-rule p-space-3"
                key={entry.id}
              >
                <div>
                  <p className="text-body-strong">{entry.visitor_name}</p>
                  <p className="text-caption text-ink-muted">
                    {entry.is_overstay
                      ? t('Still inside · Overstay')
                      : t('Still inside')}
                  </p>
                </div>
                <VisitorActionForm
                  action={checkOutVisitorAction}
                  protectUnsavedChanges={false}
                >
                  <input name="entryId" type="hidden" value={entry.id} />
                  <button
                    className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
                    type="submit"
                  >
                    {t('Check Out')}
                  </button>
                </VisitorActionForm>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No visitors are inside.')}
          </p>
        )}
      </Card>

      <Card
        description={t('Entries handled at this gate today.')}
        title={t('Today')}
      >
        {today.length ? (
          <ol className="grid gap-space-2">
            {today.map((entry) => (
              <li
                className="rounded-md border border-rule p-space-3"
                key={entry.id}
              >
                <p className="text-body-strong">{entry.visitor_name}</p>
                <p className="text-caption text-ink-muted">
                  {entry.purpose} · {entry.status}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No visitor entries today.')}
          </p>
        )}
      </Card>

      <Card
        description={t(
          "Enter a 6-digit code from the resident's QR or message.",
        )}
        title={t('Validate Pre-approved Code')}
      >
        <VisitorCodeControl
          checkInAction={checkInPreApprovedVisitorAction}
          validateAction={validateVisitorCodeAction}
        />
      </Card>
    </section>
  );
}
