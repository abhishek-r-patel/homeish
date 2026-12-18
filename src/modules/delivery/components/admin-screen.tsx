// Show the society delivery log and administrator-only delivery settings.
import { updateDeliverySettingsAction } from '@/app/(admin)/admin/deliveries/actions';
import { FeatureTabs } from '@/components/home/feature-tabs';
import { Card } from '@/components/ui/record-display';
import { getFeatureTabs } from '@/core/home/feature-tabs';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { DeliveryActionForm } from '@/modules/delivery/components/action-form';
import { DeliveryRealtimeRefresh } from '@/modules/delivery/components/realtime-refresh';
import { CustodyReport } from '@/modules/delivery/components/custody-report';
import { DeskSettings } from '@/modules/delivery/components/desk-settings';
import { PackageCases } from '@/modules/delivery/components/package-case';
import {
  getDeliveryAdminAccess,
  getDeliveryAdminCases,
  getDeliveryCustodyReport,
  getDeliveryCaseSummaries,
  getDeliveryCustodyState,
  getDeliveryRealtimeSocietyId,
  getDeliverySettings,
  getDeliverySocietyTimezone,
  listDeliveryEntries,
  listDeliveryLocations,
  listDeliveryUnits,
} from '@/modules/delivery/server/operations';

function dateTime(value: string, locale: 'en' | 'hi', timeZone: string) {
  return formatLocalizedDateTime(new Date(value), locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  });
}

function unitLabel(unit: { block: string | null; number: string }) {
  return unit.block ? `${unit.block} · ${unit.number}` : unit.number;
}

export async function AdminDeliveriesScreen({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const locale = await getRequestLocale();
  const t = (source: string) => translateMessage(locale, source);
  const access = await getDeliveryAdminAccess();
  const [{ q, status }, entries, units, settings, societyId, timezone] =
    await Promise.all([
      searchParams,
      listDeliveryEntries('all'),
      listDeliveryUnits(),
      access.canManage ? getDeliverySettings() : Promise.resolve(null),
      getDeliveryRealtimeSocietyId(),
      getDeliverySocietyTimezone(),
    ]);
  const unitLabels = new Map(units.map((unit) => [unit.id, unitLabel(unit)]));
  const query = q?.trim().toLocaleLowerCase() ?? '';
  const visibleEntries = entries.filter((entry) => {
    const matchesStatus =
      !status || status === 'all' || entry.status === status;
    const matchesQuery =
      !query ||
      entry.company.toLocaleLowerCase().includes(query) ||
      (entry.delivery_person?.toLocaleLowerCase().includes(query) ?? false) ||
      (unitLabels.get(entry.unit_id)?.toLocaleLowerCase().includes(query) ??
        false);
    return matchesStatus && matchesQuery;
  });
  const deliveryStatusLabels: Readonly<Record<string, string>> = {
    pending_response: 'Waiting',
    allowed: 'Allowed Inside',
    left_at_gate: 'Left at Gate',
    denied: 'Denied / Returned',
    collected: 'Collected',
    closed: 'Closed',
  };
  const custody = await getDeliveryCustodyState();
  const locations = custody.cutoverAt ? await listDeliveryLocations() : [];
  const reportThrough = new Date().toISOString().slice(0, 10);
  const reportFrom = new Date(
    Date.parse(reportThrough) - 30 * 24 * 60 * 60 * 1000,
  )
    .toISOString()
    .slice(0, 10);
  const report = custody.cutoverAt
    ? await getDeliveryCustodyReport({ from: reportFrom, to: reportThrough })
    : null;
  const cases = access.canManage ? await getDeliveryAdminCases() : [];
  const caseSummaries = custody.cutoverAt
    ? await getDeliveryCaseSummaries()
    : [];

  const featureTabs = await getFeatureTabs('gate');
  return (
    <section className="grid gap-space-5">
      <FeatureTabs items={featureTabs} />
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Delivery Management')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Review delivery activity and configure response and collection rules.',
          )}
        </p>
      </header>
      <DeliveryRealtimeRefresh societyId={societyId} />

      {access.canManage && settings ? (
        <Card
          description={t('Updates apply immediately to new delivery requests.')}
          title={t('Delivery Settings')}
        >
          <DeliveryActionForm
            action={updateDeliverySettingsAction}
            className="grid gap-space-3"
          >
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="delivery-response-timeout"
            >
              {t('Resident Response Timeout (Minutes)')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                defaultValue={settings.response_timeout_minutes}
                id="delivery-response-timeout"
                max={30}
                min={1}
                name="responseTimeoutMinutes"
                required
                type="number"
              />
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="delivery-uncollected-days"
            >
              {t('Mark Uncollected After (Days)')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                defaultValue={settings.uncollected_days}
                id="delivery-uncollected-days"
                max={90}
                min={1}
                name="uncollectedDays"
                required
                type="number"
              />
            </label>
            <label className="flex min-h-12 items-center gap-space-2 text-body-strong">
              <input
                defaultChecked={settings.leave_at_gate_enabled}
                name="leaveAtGateEnabled"
                type="checkbox"
              />
              {t('Allow Residents to Request Leaving Deliveries at the Gate')}
            </label>
            <label className="flex min-h-12 items-center gap-space-2 text-body-strong">
              <input
                defaultChecked={settings.multiple_desks_enabled}
                name="multipleDesksEnabled"
                type="checkbox"
              />
              {t('Multiple Desks')}
            </label>
            <label className="flex min-h-12 items-center gap-space-2 text-body-strong">
              <input
                defaultChecked={settings.later_damage_photo_enabled}
                name="laterDamagePhotoEnabled"
                type="checkbox"
              />
              {t('Require Photo for Later Damage Decisions')}
            </label>
            <button
              className="min-h-12 w-fit rounded-md bg-brand px-space-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-focus"
              type="submit"
            >
              {t('Save Settings')}
            </button>
          </DeliveryActionForm>
        </Card>
      ) : null}

      {access.canManage ? (
        <DeskSettings
          active={Boolean(custody.cutoverAt)}
          locale={locale}
          locations={locations}
          multipleDesks={settings?.multiple_desks_enabled ?? false}
        />
      ) : null}
      {access.canManage && custody.cutoverAt ? (
        <PackageCases cases={cases} locale={locale} userId={access.userId} />
      ) : null}
      {report ? (
        <CustodyReport
          canExport={access.canManage}
          caseSummaries={caseSummaries}
          from={reportFrom}
          locale={locale}
          report={report}
          through={reportThrough}
        />
      ) : null}

      <Card title={t('Delivery Log')}>
        <form className="mb-space-4 flex flex-wrap gap-space-2" method="get">
          <label
            className="grid gap-space-1 text-caption"
            htmlFor="delivery-search"
          >
            {t('Search Company, Person or Unit')}
            <input
              className="min-h-12 rounded-md border border-rule px-space-3"
              defaultValue={q ?? ''}
              id="delivery-search"
              name="q"
            />
          </label>
          <label
            className="grid gap-space-1 text-caption"
            htmlFor="delivery-status"
          >
            {t('Status')}
            <select
              className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
              defaultValue={status ?? 'all'}
              id="delivery-status"
              name="status"
            >
              <option value="all">{t('All')}</option>
              <option value="pending_response">{t('Waiting')}</option>
              <option value="allowed">{t('Allowed Inside')}</option>
              <option value="left_at_gate">{t('Left at Gate')}</option>
              <option value="denied">{t('Denied / Returned')}</option>
              <option value="collected">{t('Collected')}</option>
              <option value="closed">{t('Closed')}</option>
            </select>
          </label>
          <button
            className="min-h-12 self-end rounded-md bg-brand px-space-4 font-semibold text-white"
            type="submit"
          >
            {t('Filter')}
          </button>
        </form>
        {visibleEntries.length ? (
          <ol className="grid gap-space-3">
            {visibleEntries.map((entry) => (
              <li
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
                key={entry.id}
              >
                <p className="text-body-strong">{entry.company}</p>
                <p className="text-caption text-ink-muted">
                  {unitLabels.get(entry.unit_id) ?? t('Unit')} ·{' '}
                  {entry.delivery_type} ·{' '}
                  {t(deliveryStatusLabels[entry.status] ?? entry.status)}
                  {entry.delivery_person ? ` · ${entry.delivery_person}` : ''}
                </p>
                <time
                  className="text-caption text-ink-muted"
                  dateTime={entry.created_at}
                >
                  {dateTime(entry.created_at, locale, timezone)}
                </time>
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
                {entry.is_uncollected_overdue ? (
                  <p className="text-caption text-danger">
                    {t('Uncollected beyond the configured threshold.')}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No deliveries match these filters.')}
          </p>
        )}
      </Card>
    </section>
  );
}
