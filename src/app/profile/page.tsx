// Account profile settings for the signed-in user.
import { ErrorPanel } from '@/components/ui/feedback';
import { ProfileContent } from '@/modules/members/components/profile-controls';
import { LanguageProvider } from '@/components/language-provider';
import { AppError, createRequestId } from '@/core/errors';
import { isLocale } from '@/core/i18n/locale';
import {
  getProfile,
  listSocietyMembers,
} from '@/modules/members/server/operations';
import {
  getOwnExitRequests,
  getOwnPrivacyWorkspace,
} from '@/core/toolkit/privacy-exit';
import { buildRequestContext } from '@/core/tenancy/request-context';
import {
  getOwnAdultDeclaration,
  getOwnOwnerResidenceLinks,
  getHouseholdFlatEligibility,
} from '@/core/toolkit/household-eligibility';
import {
  getGateDelegationCandidates,
  getGateDelegations,
  getGateShareCandidates,
  getGateShares,
} from '@/core/gate-activity/sharing';
import { getResidentFlatOptions } from '@/core/home/workspace-operations';

export const metadata = {
  title: 'Profile | Homeish',
  robots: { index: false, follow: false },
};

export default async function ProfilePage() {
  let profile: Awaited<ReturnType<typeof getProfile>> | null = null;
  let loadError: unknown;
  try {
    profile = await getProfile();
  } catch (error) {
    loadError = error;
  }
  if (!profile) {
    if (
      loadError instanceof AppError &&
      ['UNAUTHENTICATED', 'SESSION_EXPIRED'].includes(loadError.code)
    ) {
      return (
        <ErrorPanel
          message="Sign in to view and update your account profile."
          title="Profile Unavailable"
        />
      );
    }
    if (loadError !== undefined) throw loadError;
    throw new Error('Profile lookup returned no result.');
  }
  if (!isLocale(profile.language_preference)) {
    throw new Error('The saved language preference is unsupported.');
  }
  const context = await buildRequestContext(createRequestId());
  const [
    privacy,
    exitRequests,
    memberDirectory,
    adultDeclaration,
    ownerResidence,
    gateProfileUnits,
  ] = context.roles.includes('resident')
    ? await Promise.all([
        getOwnPrivacyWorkspace(),
        getOwnExitRequests(),
        listSocietyMembers(),
        getOwnAdultDeclaration(),
        getOwnOwnerResidenceLinks(),
        (async () => {
          const [flats, delegations, shares] = await Promise.all([
            getResidentFlatOptions(context, context.societyId!),
            getGateDelegations(),
            getGateShares(),
          ]);
          return Promise.all(
            flats
              .filter((flat) => flat.unit_id !== null)
              .map(async (flat) => {
                const eligibility = await getHouseholdFlatEligibility(
                  flat.unit_id!,
                );
                const [shareCandidates, delegationCandidates] =
                  await Promise.all([
                    eligibility?.canShare
                      ? getGateShareCandidates(flat.unit_id!)
                      : Promise.resolve([]),
                    eligibility?.canDelegate
                      ? getGateDelegationCandidates(flat.unit_id!)
                      : Promise.resolve([]),
                  ]);
                return {
                  unitId: flat.unit_id!,
                  unitNumber: flat.label,
                  eligibility,
                  shareCandidates,
                  delegationCandidates,
                };
              }),
          ).then((units) => ({ units, delegations, shares }));
        })(),
      ])
    : [undefined, [], null, undefined, [], undefined];
  return (
    <LanguageProvider
      hindiEnabled={profile.isHindiEnabled}
      initialLocale={profile.language_preference}
      mode="account"
    >
      <ProfileContent
        profile={profile}
        privacy={privacy}
        exitRequests={exitRequests}
        reviewers={memberDirectory?.members}
        adultDeclaration={adultDeclaration}
        ownerResidence={ownerResidence}
        gateProfile={gateProfileUnits}
      />
    </LanguageProvider>
  );
}
