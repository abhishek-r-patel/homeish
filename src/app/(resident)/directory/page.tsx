// Render the read-only resident directory without treating denied access as empty data.
import { ResidentDirectory } from '@/modules/directory/components/resident-directory';
import { ErrorPanel } from '../../../components/ui/feedback';
import { HouseholdDirectoryControls } from '@/modules/directory/components/household-controls';
import {
  getDirectoryEmergencyContacts,
  getDirectoryMyHouseholds,
  getDirectoryMyPreferences,
  getDirectoryFlats,
  getDirectoryProtections,
  getDirectoryVehicles,
  getDirectoryVisibilityPreview,
} from '@/modules/directory/server/read-operations';
import { AppError, createRequestId } from '../../../core/errors';
import { ModuleDisabledPage } from '../../../core/modules/module-disabled-page';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import { getRequestLocale } from '../../../core/i18n/request-locale';
import { translateMessage } from '../../../core/i18n/messages';
import { DirectoryVisibilityPreview } from '@/modules/directory/components/visibility-preview';

export const metadata = {
  title: 'Resident Directory | Homeish',
  robots: { index: false, follow: false },
};

export default async function ResidentDirectoryPage() {
  const locale = await getRequestLocale();
  const t = (source: string) => translateMessage(locale, source);
  let residents: Awaited<ReturnType<typeof getDirectoryFlats>>;
  let protections: Awaited<ReturnType<typeof getDirectoryProtections>> = [];
  let householdControls: {
    contacts: {
      unitId: string;
      page: Awaited<ReturnType<typeof getDirectoryEmergencyContacts>>;
    }[];
    households: Awaited<ReturnType<typeof getDirectoryMyHouseholds>>;
    preferences: Awaited<ReturnType<typeof getDirectoryMyPreferences>>;
    vehicles: Awaited<ReturnType<typeof getDirectoryVehicles>>;
  } | null = null;
  let previews: Awaited<ReturnType<typeof getDirectoryVisibilityPreview>>[] =
    [];
  try {
    const context = await buildRequestContext(createRequestId());
    residents = await getDirectoryFlats({ limit: 10, offset: 0 });
    if (
      context.roles.includes('resident') &&
      !context.roles.includes('admin') &&
      !context.roles.includes('committee')
    ) {
      const [preferences, households, vehicles, ownProtections] =
        await Promise.all([
          getDirectoryMyPreferences(),
          getDirectoryMyHouseholds(),
          getDirectoryVehicles({ limit: 10, offset: 0 }),
          getDirectoryProtections(),
        ]);
      protections = ownProtections;
      const contacts = await Promise.all(
        households.map(async ({ unit_id: unitId }) => ({
          unitId,
          page: await getDirectoryEmergencyContacts(unitId, {
            limit: 10,
            offset: 0,
          }),
        })),
      );
      householdControls = {
        contacts,
        households,
        preferences,
        vehicles,
      };
      previews = await Promise.all(
        households.map(({ unit_id }) => getDirectoryVisibilityPreview(unit_id)),
      );
    }
  } catch (error) {
    if (error instanceof AppError && error.code === 'MODULE_DISABLED') {
      return <ModuleDisabledPage moduleKey="directory" returnHref="/home" />;
    }
    if (error instanceof AppError && error.code === 'FORBIDDEN') {
      return (
        <section className="grid gap-space-5">
          <h1 className="text-title font-semibold">
            {t('Resident Directory')}
          </h1>
          <ErrorPanel
            message={t(
              'An active household membership is required to browse the directory. Contact your society administrator if you need help with your access.',
            )}
            title={t('Directory Access Is Not Available')}
          />
        </section>
      );
    }
    throw error;
  }
  return (
    <div className="grid gap-space-6">
      <ResidentDirectory
        key={JSON.stringify(residents)}
        residents={residents}
        protections={protections}
        households={householdControls?.households ?? []}
      />
      <DirectoryVisibilityPreview previews={previews} />
      {householdControls ? (
        <HouseholdDirectoryControls
          key={JSON.stringify(householdControls)}
          {...householdControls}
        />
      ) : null}
    </div>
  );
}
