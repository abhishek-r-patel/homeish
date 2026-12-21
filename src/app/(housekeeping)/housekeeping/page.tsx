// Load the permission-scoped inventory workspace for housekeeping supervisors.
import { ComingUp } from '@/components/home/dashboard-graphs';
import { QuickActionTiles } from '@/components/home/dashboard-sections';
import { ModuleIconTile } from '@/components/ui/module-icon';
import { createRequestId } from '@/core/errors';
import { getComingUp } from '@/core/home/dashboard-reads';
import { hasPermission } from '@/core/permissions';
import {
  getAllowedQuickActions,
  getConfiguredQuickActions,
} from '@/core/home/workspace-operations';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { CallGate } from '@/modules/guards/components/call-gate';
import { listGateContacts } from '@/modules/guards/server/operations';
import {
  InventoryWorkspace,
  type InventorySearch,
} from '@/modules/housekeeping/components/workspace';
import { getDutyWorkspace } from '@/core/duties/operations';
import Link from 'next/link';
import { translateMessage } from '@/core/i18n/messages';
import {
  getAmenityDamageCases,
  getAmenityEquipment,
  getAmenityReservations,
  getStandaloneAmenityEquipmentHires,
} from '@/modules/amenity/server/operations';
import { AmenityFacilityOperations } from '@/modules/amenity/components/facility-operations';
import { todayInTimeZone } from '@/modules/billing/server/format';
import { getMeteringResourceWorkspace } from '@/modules/metering/server/resources';
import { MeteringResourceLog } from '@/modules/metering/components/resource-log';
import { MeteringSeasonal } from '@/modules/metering/components/seasonal';
export const metadata = {
  title: 'Housekeeping Inventory | Homeish',
  robots: { index: false, follow: false },
};
export default async function HousekeepingPage({
  searchParams,
}: {
  searchParams: Promise<InventorySearch>;
}) {
  const context = await buildRequestContext(createRequestId());
  // The layout also admits supervisors who only have Service Requests on.
  const showInventory =
    context.enabledModules.has('housekeeping') &&
    hasPermission(context.roles, 'housekeeping', 'stock:list');
  const [quickActions, allQuickActions, comingUp, search, gateContacts] =
    await Promise.all([
      getConfiguredQuickActions(context, 'hk_supervisor'),
      getAllowedQuickActions(context, 'hk_supervisor'),
      getComingUp(context),
      searchParams,
      listGateContacts(),
    ]);
  const duties = await getDutyWorkspace('my_shift');
  const showAmenityInspection =
    context.enabledModules.has('amenity') &&
    hasPermission(context.roles, 'amenity', 'amenity:inspect');
  const [
    amenityEquipment,
    amenityReservations,
    amenityDamageCases,
    amenityEquipmentHires,
  ] = showAmenityInspection
    ? await Promise.all([
        getAmenityEquipment('amenity:inspect'),
        getAmenityReservations(
          todayInTimeZone('Asia/Kolkata'),
          'amenity:inspect',
        ),
        getAmenityDamageCases('amenity:inspect'),
        getStandaloneAmenityEquipmentHires('amenity:inspect'),
      ])
    : [[], [], [], []];
  const showMeteringResources =
    context.enabledModules.has('metering') &&
    hasPermission(context.roles, 'metering', 'metering:resources:read');
  const meteringResources = showMeteringResources
    ? await getMeteringResourceWorkspace()
    : null;
  const locale =
    context.languagePreference === 'hi' && context.isHindiEnabled ? 'hi' : 'en';
  const t = (source: string) => translateMessage(locale, source);
  return (
    <section className="grid gap-space-5">
      <header className="flex items-center gap-space-4 rounded-lg border border-rule bg-surface p-space-5 shadow-card">
        <ModuleIconTile moduleKey="housekeeping" />
        <div className="grid gap-space-1">
          <div className="flex flex-1 flex-wrap items-start justify-between gap-space-3">
            <div className="grid gap-space-1">
              <p className="text-caption font-semibold uppercase tracking-wide text-brand">
                Housekeeping
              </p>
              <h1 className="text-heading font-semibold">Today’s Work</h1>
            </div>
            <CallGate contacts={gateContacts} />
          </div>
        </div>
      </header>
      <QuickActionTiles
        actions={quickActions}
        availableActions={allQuickActions}
        firstFourOnPhone
      />
      <ComingUp items={comingUp} timezone="Asia/Kolkata" />
      {duties.settings.enabled ? (
        <Link
          className="flex min-h-16 items-center gap-space-3 rounded-lg border border-rule bg-surface px-space-4 text-body-strong shadow-card"
          href="/housekeeping/duties"
        >
          <ModuleIconTile moduleKey="core" size="sm" />
          {t('Duties')}
        </Link>
      ) : null}
      {showInventory ? <InventoryWorkspace search={search} /> : null}
      {showAmenityInspection ? (
        <AmenityFacilityOperations
          amenities={amenityReservations.map((reservation) => ({
            id: reservation.amenity_id,
            name: reservation.amenity_name,
          }))}
          canInspect
          canManage={false}
          canReserve={false}
          damageCases={amenityDamageCases}
          equipment={amenityEquipment}
          reservations={amenityReservations}
          equipmentHires={amenityEquipmentHires}
        />
      ) : null}
      {meteringResources ? (
        <>
          <MeteringResourceLog workspace={meteringResources} />
          <MeteringSeasonal workspace={meteringResources} />
        </>
      ) : null}
    </section>
  );
}
