// Editable account profile fields, including the saved font preference.
'use client';

import {
  saveDefaultFlatAction,
  saveStartingPlaceAction,
  updateProfileAction,
} from '@/app/profile/actions';
import { useLanguage } from '@/components/language-provider';
import { LanguageSelector } from '@/components/language-selector';
import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { TextInput } from '@/components/ui/text-input';
import type { ServerActionResult } from '@/core/actions/server-action';
import type { getProfile } from '@/modules/members/server/operations';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState, useTransition } from 'react';
import { ThemePreferenceControl } from './theme-preference';
import { PrivacyOwnControls } from '@/components/toolkit/privacy-exit';
import type {
  ExitRequest,
  PrivacyWorkspace,
} from '@/core/schemas/privacy-exit';
import type { PrivacyReviewerCandidate } from '@/components/toolkit/privacy-exit';
import {
  openPrivacyCaseAction,
  nominatePrivacyReviewerAction,
  respondPrivacyNominationAction,
  saveExitContactConsentAction,
  saveAdultDeclarationAction,
  submitOwnerResidenceAction,
  reportOwnerResidenceAction,
  saveGateDelegationAction,
} from '@/app/profile/actions';
import {
  GateDelegationControls,
  OwnerResidenceProfileControls,
} from '@/components/toolkit/owner-residence';
import type {
  AdultDeclaration,
  OwnerResidenceLink,
} from '@/core/schemas/household-eligibility';
import {
  createGateShareAction,
  revokeGateShareAction,
} from '@/app/(resident)/gate-activity/actions';
import { GateSharingControls } from '@/components/gate-activity/sharing';
import type {
  GateActivityDelegation,
  GateActivityShare,
} from '@/core/gate-activity/schemas';
type Profile = Awaited<ReturnType<typeof getProfile>>;
type GateProfile = {
  units: readonly {
    unitId: string;
    unitNumber: string;
    eligibility: {
      canShare: boolean;
      canDelegate: boolean;
      delegated: boolean;
    } | null;
    shareCandidates: readonly {
      membershipId: string;
      name: string | null;
      relationship: string;
    }[];
    delegationCandidates: readonly {
      membershipId: string;
      name: string | null;
      relationship: string;
    }[];
  }[];
  delegations: readonly GateActivityDelegation[];
  shares: readonly GateActivityShare[];
};

export function ProfileForm({ profile }: { profile: Profile }) {
  const { locale, translate } = useLanguage();
  const { translateFeedback } = useUiTranslator();
  const router = useRouter();
  const [result, setResult] = useState<ServerActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const nextResult = await updateProfileAction(formData);
      setResult(nextResult);
      if (nextResult.ok) router.refresh();
    });
  }

  return (
    <div className="grid gap-space-4" lang={locale}>
      <LanguageSelector />
      <form className="grid gap-space-4" onSubmit={submit}>
        <TextInput
          id="profile-email"
          label={translate('Email Address')}
          readOnly
          value={profile.email}
        />
        <TextInput
          autoComplete="name"
          defaultValue={profile.full_name}
          id="profile-name"
          label={translate('Full Name')}
          maxLength={120}
          name="fullName"
          required
        />
        <TextInput
          autoComplete="tel"
          defaultValue={profile.phone ?? ''}
          id="profile-phone"
          label={translate('Phone Number')}
          maxLength={16}
          name="phone"
          type="tel"
        />
        <label
          className="grid gap-space-1 text-body-strong"
          htmlFor="font-preference"
        >
          {translate('Font Preference')}
          <select
            className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-focus"
            defaultValue={profile.font_preference}
            id="font-preference"
            name="fontPreference"
          >
            <option value="manrope_sora">
              {translate('Homeish Typography')}
            </option>
            <option value="device_default">
              {translate('Use Device Default')}
            </option>
          </select>
        </label>
        <Button disabled={pending} loading={pending} type="submit">
          {translate('Save Profile')}
        </Button>
        {result?.message ? (
          <p
            aria-live="polite"
            className={`text-caption ${result.ok ? 'text-success' : 'text-danger'}`}
            role="status"
          >
            {translateFeedback(result.message)}
            {!result.ok && result.fieldErrors
              ? ` ${Object.values(result.fieldErrors)
                  .map((message) => translateFeedback(message))
                  .join(' ')}`
              : ''}
          </p>
        ) : null}
      </form>
    </div>
  );
}

export function ProfileContent({
  profile,
  privacy,
  exitRequests,
  reviewers,
  adultDeclaration,
  ownerResidence,
  gateProfile,
}: {
  profile: Profile;
  privacy?: PrivacyWorkspace;
  exitRequests?: readonly ExitRequest[];
  reviewers?: readonly PrivacyReviewerCandidate[];
  adultDeclaration?: AdultDeclaration;
  ownerResidence?: readonly OwnerResidenceLink[];
  gateProfile?: GateProfile;
}) {
  const { locale, translate } = useLanguage();
  return (
    <main
      className="mx-auto grid min-h-dvh max-w-content-default content-start gap-space-5 px-space-4 py-space-6"
      lang={locale}
    >
      <Link className="text-brand underline-offset-2 hover:underline" href="/">
        {translate('Back to Homeish')}
      </Link>
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">
          {translate('Your Profile')}
        </h1>
        <p className="text-body text-ink-muted">
          {translate(
            'Update your contact details and saved display preferences.',
          )}
        </p>
      </header>
      <Card title={translate('Account Details')}>
        <ProfileForm profile={profile} />
      </Card>
      <Card title={translate('Appearance')}>
        <ThemePreferenceControl />
      </Card>
      {profile.hasMultiplePlaces ? (
        <Card title={translate('Starting Place')}>
          <StartingPlaceForm profile={profile} />
        </Card>
      ) : null}
      {profile.residentFlats.length > 1 ? (
        <Card title={translate('Default Flat View')}>
          <FlatPreferenceForm profile={profile} />
        </Card>
      ) : null}
      {privacy ? (
        <PrivacyOwnControls
          workspace={privacy}
          exitRequests={exitRequests}
          candidates={reviewers}
          actions={{
            openCase: openPrivacyCaseAction,
            saveContactConsent: saveExitContactConsentAction,
            nominateReviewer: nominatePrivacyReviewerAction,
            respondNomination: respondPrivacyNominationAction,
          }}
        />
      ) : null}
      {adultDeclaration && ownerResidence ? (
        <OwnerResidenceProfileControls
          declaration={adultDeclaration}
          links={ownerResidence}
          actions={{
            saveAdult: saveAdultDeclarationAction,
            submitResidence: submitOwnerResidenceAction,
            reportResidence: reportOwnerResidenceAction,
            saveDelegation: saveGateDelegationAction,
          }}
        />
      ) : null}
      {gateProfile?.units.map((unit) => (
        <section key={unit.unitId} className="grid gap-space-5">
          {unit.eligibility?.canDelegate ? (
            <GateDelegationControls
              unitId={unit.unitId}
              unitNumber={unit.unitNumber}
              candidates={unit.delegationCandidates}
              delegations={gateProfile.delegations}
              action={saveGateDelegationAction}
            />
          ) : null}
          {unit.eligibility?.canShare ? (
            <GateSharingControls
              unitId={unit.unitId}
              candidates={unit.shareCandidates}
              shares={gateProfile.shares.filter(
                (share) => share.unitId === unit.unitId && !share.isRecipient,
              )}
              createAction={createGateShareAction}
              revokeAction={revokeGateShareAction}
            />
          ) : null}
        </section>
      ))}
    </main>
  );
}

function FlatPreferenceForm({ profile }: { profile: Profile }) {
  const { translate } = useLanguage();
  const { translateFeedback } = useUiTranslator();
  const router = useRouter();
  const [result, setResult] = useState<ServerActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const nextResult = await saveDefaultFlatAction(
        new FormData(event.currentTarget),
      );
      setResult(nextResult);
      if (nextResult.ok) router.refresh();
    });
  }

  return (
    <form className="grid gap-space-4" onSubmit={submit}>
      <label className="grid gap-space-1 text-body-strong" htmlFor="flat-scope">
        {translate('Show on Resident Pages')}
        <select
          className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-focus"
          defaultValue={
            profile.residentAllFlats
              ? 'all'
              : (profile.residentFlats.find((flat) => flat.selected)?.unit_id ??
                profile.residentFlats[0]?.unit_id ??
                '')
          }
          id="flat-scope"
          name="flatScope"
        >
          {profile.residentFlats.map((flat) => (
            <option key={flat.unit_id} value={flat.unit_id ?? ''}>
              {flat.label}
            </option>
          ))}
          <option value="all">{translate('All My Flats Together')}</option>
        </select>
      </label>
      <p className="text-caption text-ink-muted">
        {translate(
          'Items from all flats are labelled with their flat. You can switch temporarily from the place picker.',
        )}
      </p>
      <Button disabled={pending} loading={pending} type="submit">
        {translate('Save Flat View')}
      </Button>
      {result?.message ? (
        <p
          aria-live="polite"
          className={`text-caption ${result.ok ? 'text-success' : 'text-danger'}`}
          role="status"
        >
          {translateFeedback(result.message)}
        </p>
      ) : null}
    </form>
  );
}

function StartingPlaceForm({ profile }: { profile: Profile }) {
  const { translate } = useLanguage();
  const { translateFeedback } = useUiTranslator();
  const router = useRouter();
  const [result, setResult] = useState<ServerActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const nextResult = await saveStartingPlaceAction(formData);
      setResult(nextResult);
      if (nextResult.ok) router.refresh();
    });
  }

  return (
    <form className="grid gap-space-4" onSubmit={submit}>
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor="starting-place"
      >
        {translate('When I Sign In, Open')}
        <select
          className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-focus"
          defaultValue={profile.startingPlace}
          id="starting-place"
          name="startingPlace"
        >
          <option value="last_used">
            {translate('Last Place Used on This Device')}
          </option>
          {profile.placeOptions.map((place) => (
            <option key={place.value} value={place.value}>
              {translate(place.label)}
            </option>
          ))}
        </select>
      </label>
      <p className="text-caption text-ink-muted">
        {translate(
          'This choice is saved to your account. Each device otherwise remembers its last place.',
        )}
      </p>
      <Button disabled={pending} loading={pending} type="submit">
        {translate('Save Starting Place')}
      </Button>
      {result?.message ? (
        <p
          aria-live="polite"
          className={`text-caption ${result.ok ? 'text-success' : 'text-danger'}`}
          role="status"
        >
          {translateFeedback(result.message)}
        </p>
      ) : null}
    </form>
  );
}
