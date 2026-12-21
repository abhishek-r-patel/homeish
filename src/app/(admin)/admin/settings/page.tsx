// Configure self-registration for the active society.
import { GettingStartedControl } from '@/components/society/getting-started-control';
import { JoinCodeControls } from '@/components/society/join-code-controls';
import { LanguageSettingsControls } from '@/components/society/language-settings-controls';
import { ManagingBodyName } from '@/components/society/managing-body-name';
import { ErrorPanel } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { AppError, createRequestId } from '@/core/errors';
import { translateMessage } from '@/core/i18n/messages';
import {
  getHindiAvailability,
  getJoinCodeSettings,
} from '@/core/society/operations';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { AmenityCalendarSettings } from '@/modules/amenity/components/settings';
import { getAmenityCalendarSettings } from '@/modules/amenity/server/operations';
import { DataCleanupControls } from '@/modules/compliance/components/data-cleanup';
import { getDataCleanupRules } from '@/modules/compliance/server/operations';
import { getManagingBodyName } from '@/modules/tenancy/server/workspace-settings';
import { listSocietyMembers } from '@/modules/members/server/operations';
import { getAdminAwaySettings } from '@/core/away/operations';
import { AwaySettingsControls } from '@/components/away/settings';
import Link from 'next/link';
import {
  getExitRequests,
  getExitInventory,
  getExitReleases,
  getPreservationHolds,
  getPrivacyWorkspace,
  getSocietyStorageSummary,
} from '@/core/toolkit/privacy-exit';
import {
  SocietyExitControls,
  PrivacyNominationControls,
  StoragePrivacyControls,
  type PrivacyAdminActions,
} from '@/components/toolkit/privacy-exit';
import {
  createExitReleaseAction,
  createPreservationHoldAction,
  extendPreservationHoldAction,
  decidePrivacyCaseAction,
  assignPrivacyCaseAction,
  recordExitDrillAction,
  prepareExitInventoryAction,
  recheckExitInventoryAction,
  revokeExitReleaseAction,
  recordExitReceiptAction,
  replaceExitCustodianAction,
  respondPrivacyNominationAction,
  setAwaySettingsAction,
  saveExitRequestAction,
} from './actions';

export const metadata = {
  title: 'Society Settings | Homeish',
  robots: { index: false, follow: false },
};

export default async function SocietySettingsPage() {
  const context = await buildRequestContext(createRequestId());
  const canManage = context.roles.includes('admin');
  const canViewLanguage = canManage || context.roles.includes('committee');
  if (!canViewLanguage) throw new AppError('FORBIDDEN');

  const locale =
    context.languagePreference === 'hi' && context.isHindiEnabled ? 'hi' : 'en';
  const t = (source: string) => translateMessage(locale, source);
  const canViewFunds = context.enabledModules.has('expense') && canViewLanguage;
  const [
    registrationSettings,
    languageSettings,
    amenitySettings,
    cleanupRules,
    managingBodyName,
    storage,
    holds,
    privacy,
    exitRequests,
    exitReleases,
    members,
    awaySettings,
  ] = await Promise.all([
    canManage ? getJoinCodeSettings(context) : Promise.resolve(null),
    context.enabledModules.has('language')
      ? getHindiAvailability(context)
      : Promise.resolve(null),
    context.enabledModules.has('amenity')
      ? getAmenityCalendarSettings()
      : Promise.resolve(null),
    getDataCleanupRules(),
    getManagingBodyName(context),
    canManage ? getSocietyStorageSummary() : Promise.resolve(null),
    canManage ? getPreservationHolds() : Promise.resolve([]),
    getPrivacyWorkspace(),
    canManage ? getExitRequests() : Promise.resolve([]),
    canManage ? getExitReleases() : Promise.resolve([]),
    canManage ? listSocietyMembers() : Promise.resolve(null),
    canManage ? getAdminAwaySettings() : Promise.resolve(null),
  ]);
  const privacyActions: PrivacyAdminActions = {
    hold: createPreservationHoldAction,
    extendHold: extendPreservationHoldAction,
    decideCase: decidePrivacyCaseAction,
    assignCase: assignPrivacyCaseAction,
    saveExit: saveExitRequestAction,
    releaseExit: createExitReleaseAction,
    prepareInventory: prepareExitInventoryAction,
    recheckInventory: recheckExitInventoryAction,
    revokeRelease: revokeExitReleaseAction,
    recordReceipt: recordExitReceiptAction,
    replaceCustodian: replaceExitCustodianAction,
    drill: recordExitDrillAction,
  };
  const exitInventories = Object.fromEntries(
    await Promise.all(
      exitRequests.map(async (request) => [
        request.id,
        await getExitInventory(request.id),
      ]),
    ),
  );
  if (!canManage && !languageSettings && !amenitySettings && !canViewFunds) {
    return (
      <ErrorPanel
        message={t(
          'Ask your platform developer to enable Language Support for this society.',
        )}
        title={t('Language Settings Are Not Enabled')}
      />
    );
  }

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">
          {t(
            canManage
              ? 'Society Settings'
              : languageSettings
                ? 'Language Settings'
                : 'Society Settings',
          )}
        </h1>
        <p className="text-body text-ink-muted">
          {t(
            canManage
              ? 'Manage society registration and language availability.'
              : languageSettings
                ? 'View the languages available to members of this society.'
                : 'Review the society settings available to committee members.',
          )}
        </p>
      </header>
      {registrationSettings ? (
        <Card
          description={t(
            'Requests remain pending until an administrator approves them.',
          )}
          title={t('Society Join Code')}
        >
          <JoinCodeControls initialJoinCode={registrationSettings.joinCode} />
        </Card>
      ) : null}
      <Card
        description={t(
          'This name appears in the place picker and society work headings.',
        )}
        title={t('Managing Body')}
      >
        <ManagingBodyName canManage={canManage} name={managingBodyName} />
      </Card>
      {canManage ? (
        <Card
          description={t(
            'Return the setup checklist to the dashboard after hiding it.',
          )}
          title={t('Getting Started')}
        >
          <GettingStartedControl />
        </Card>
      ) : null}
      {canManage && awaySettings ? (
        <AwaySettingsControls
          setting={awaySettings}
          action={setAwaySettingsAction}
        />
      ) : null}
      {canManage ? (
        <Card
          description={t(
            'Configure recurring Duties, assignments, proof and optional source connections.',
          )}
          title={t('Society Operations Calendar')}
        >
          <Link className="text-brand underline" href="/admin/duties">
            {t('Open Duties Settings')}
          </Link>
        </Card>
      ) : null}
      {!languageSettings && canManage ? (
        <Card
          description={t(
            'Ask your platform developer to enable Language Support for this society.',
          )}
          title={t('Language Settings Are Not Enabled')}
        >
          <p className="text-body text-ink-muted">
            {t(
              'English is always available. Hindi is optional for this society.',
            )}
          </p>
        </Card>
      ) : null}
      {languageSettings ? (
        <Card
          description={t(
            'English is always available. Hindi is optional for this society.',
          )}
          title={t('Language Availability')}
        >
          <div id="language">
            <LanguageSettingsControls
              canManage={languageSettings.canManage}
              initialHindiAvailable={languageSettings.hindiAvailable}
              initialVersion={languageSettings.version}
            />
          </div>
        </Card>
      ) : null}
      {amenitySettings ? (
        <Card
          description={t(
            'Choose what resident identity, if any, appears on the month calendar.',
          )}
          title={t('Amenities')}
        >
          <AmenityCalendarSettings
            identity={amenitySettings.resident_calendar_identity}
            depositPolicy={amenitySettings.deposit_confirmation_policy}
            directoryEnabled={amenitySettings.directory_enabled}
            canManage={amenitySettings.can_manage}
            settingsAccess={amenitySettings.settingsAccess}
          />
        </Card>
      ) : null}
      {canViewFunds ? (
        <Card
          description={t(
            canManage
              ? 'Name society funds and set the Accounts opening allocations.'
              : 'Review society funds and their Accounts opening allocations.',
          )}
          title={t('Society Funds')}
        >
          <Link className="text-brand underline" href="/admin/expenses/funds">
            {t('Open Fund Management')}
          </Link>
        </Card>
      ) : null}
      <Card
        description={t(
          'Keep records permanently by default, or opt in to audited age-based deletion.',
        )}
        title={t('Data Cleanup')}
      >
        <DataCleanupControls canManage={canManage} rules={cleanupRules} />
      </Card>
      {canManage && storage ? (
        <StoragePrivacyControls
          storage={storage}
          holds={holds}
          workspace={privacy}
          candidates={members?.members}
          actions={privacyActions}
        />
      ) : null}
      {!canManage && context.roles.includes('committee') ? (
        <PrivacyNominationControls
          workspace={privacy}
          respondAction={respondPrivacyNominationAction}
          decideAction={decidePrivacyCaseAction}
        />
      ) : null}
      {canManage ? (
        <SocietyExitControls
          requests={exitRequests}
          inventories={exitInventories}
          releases={exitReleases}
          actions={privacyActions}
        />
      ) : null}
    </section>
  );
}
