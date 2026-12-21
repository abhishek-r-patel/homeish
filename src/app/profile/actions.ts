// Save the signed-in user's editable profile fields.
'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import { AppError, createRequestId, ValidationError } from '@/core/errors';
import { serverEnvironment } from '@/core/config/server-env';
import { LANGUAGE_PREFERENCE_COOKIE, isLocale } from '@/core/i18n/locale';
import {
  updateLanguagePreference,
  updateProfile,
} from '@/modules/members/server/operations';
import {
  saveResidentFlatSelection,
  saveStartingPlace,
} from '@/core/home/workspace-operations';
import { buildRequestContext } from '@/core/tenancy/request-context';
import {
  nominatePrivacyReviewer,
  openPrivacyCase,
  respondPrivacyNomination,
  saveExitContactConsent,
} from '@/core/toolkit/privacy-exit';
import {
  reportOwnerResidence,
  saveAdultDeclaration,
  submitOwnerResidence,
} from '@/core/toolkit/household-eligibility';
import { saveGateDelegation } from '@/core/gate-activity/sharing';

export async function updateProfileAction(formData: FormData) {
  return runServerAction('profile.update', async () => {
    await updateProfile(formData);
    revalidatePath('/profile');
    return 'Profile saved.';
  });
}

export async function saveLanguagePreferenceAction(input: unknown) {
  return runServerAction(
    'profile.updateLanguagePreference',
    async (requestId) => {
      await updateLanguagePreference(input, requestId);
      return 'Language preference saved.';
    },
  );
}

export async function saveStartingPlaceAction(formData: FormData) {
  return runServerAction('profile.updateStartingPlace', async () => {
    await saveStartingPlace(formData);
    revalidatePath('/profile');
    return 'Starting place saved.';
  });
}

export async function saveDefaultFlatAction(formData: FormData) {
  return runServerAction('profile.updateDefaultFlat', async () => {
    const value = formData.get('flatScope');
    const allFlats = value === 'all';
    if (!allFlats && typeof value !== 'string') {
      throw new ValidationError({ flat: 'Choose one of your flats.' });
    }
    const context = await buildRequestContext(createRequestId());
    if (!context.societyId) throw new AppError('FORBIDDEN');
    await saveResidentFlatSelection({
      societyId: context.societyId,
      unitId: allFlats ? null : value,
      allFlats,
    });
    revalidatePath('/profile');
    revalidatePath('/home');
    return 'Flat preference saved.';
  });
}

export async function saveDeviceLanguageAction(input: unknown) {
  return runServerAction('language.saveDevicePreference', async () => {
    if (!isLocale(input)) {
      throw new ValidationError({ language: 'Choose English or Hindi.' });
    }
    (await cookies()).set(LANGUAGE_PREFERENCE_COOKIE, input, {
      httpOnly: true,
      maxAge: 365 * 24 * 60 * 60,
      path: '/',
      sameSite: 'lax',
      secure: serverEnvironment.public.NEXT_PUBLIC_APP_ENV !== 'local',
    });
    return 'Language preference saved.';
  });
}

export async function openPrivacyCaseAction(formData: FormData) {
  return runServerAction('/profile', async (requestId) => ({
    data: await openPrivacyCase(readModuleActionInput(formData), requestId),
    message: 'Privacy request sent to the private review path.',
  }));
}

export async function nominatePrivacyReviewerAction(formData: FormData) {
  return runServerAction('/profile', async (requestId) => ({
    data: await nominatePrivacyReviewer(
      readModuleActionInput(formData),
      requestId,
    ),
    message: 'Private reviewer nomination sent.',
  }));
}

export async function respondPrivacyNominationAction(formData: FormData) {
  return runServerAction('/profile', async (requestId) => {
    await respondPrivacyNomination(readModuleActionInput(formData), requestId);
    return 'Nomination response saved for this case only.';
  });
}

export async function saveExitContactConsentAction(formData: FormData) {
  return runServerAction('/profile', async (requestId) => ({
    data: await saveExitContactConsent(
      readModuleActionInput(formData),
      requestId,
    ),
    message: 'Contact export consent saved for this current copy.',
  }));
}

export async function saveAdultDeclarationAction(formData: FormData) {
  return runServerAction('/profile', async (requestId) => ({
    data: await saveAdultDeclaration(
      readModuleActionInput(formData),
      requestId,
    ),
    message: 'Private adult declaration saved for this membership.',
  }));
}

export async function submitOwnerResidenceAction(formData: FormData) {
  return runServerAction('/profile', async (requestId) => ({
    data: await submitOwnerResidence(
      readModuleActionInput(formData),
      requestId,
    ),
    message: 'Owner-residence status submitted for admin verification.',
  }));
}

export async function reportOwnerResidenceAction(formData: FormData) {
  return runServerAction('/profile', async (requestId) => ({
    data: await reportOwnerResidence(
      readModuleActionInput(formData),
      requestId,
    ),
    message: 'Residence access paused for admin resolution.',
  }));
}

export async function saveGateDelegationAction(formData: FormData) {
  return runServerAction('/profile', async (requestId) => ({
    data: await saveGateDelegation(readModuleActionInput(formData), requestId),
    message: 'Verified gate-history delegation saved for this rental.',
  }));
}
