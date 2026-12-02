// Validate and authorize developer-console mutations at the server boundary.
'use server';

import { requireDeveloperContext } from '@/core/developer/operation-context';
import {
  saveDeveloperOnboarding,
  setDeveloperCommitteeHistorySetting,
  setDeveloperFeatureRequestStatus,
  setResidentsJoinedPercent,
} from '@/core/developer/workspace-operations';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import {
  featureStatusSchema,
  joinedPercentSchema,
  onboardingInputSchema,
  parseForm,
  runDeveloperAction,
} from './action-context';

export async function saveDeveloperOnboardingAction(formData: FormData) {
  return runDeveloperAction(
    'developer.society.saveOnboarding',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const input = onboardingInputSchema.parse({
        societyId: formData.get('societyId'),
        stage: formData.get('stage'),
        agreedModules: formData.getAll('agreedModule'),
        goLiveOn: formData.get('goLiveOn'),
        contactName: formData.get('contactName'),
        contactPhone: formData.get('contactPhone'),
        contactEmail: formData.get('contactEmail'),
        notes: formData.get('notes'),
      });
      await saveDeveloperOnboarding(context, input);
      revalidatePath(`/developer/societies/${input.societyId}`);
      return { ok: true, message: 'Onboarding record saved.' };
    },
  );
}

export async function setDeveloperFeatureRequestStatusAction(
  formData: FormData,
) {
  return runDeveloperAction(
    'developer.featureRequest.setStatus',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const input = parseForm(featureStatusSchema, formData);
      await setDeveloperFeatureRequestStatus(
        context,
        input.requestId,
        input.status,
      );
      revalidatePath('/developer');
      revalidatePath('/admin/features');
      return { ok: true, message: 'Feature request status saved.' };
    },
  );
}

export async function setResidentsJoinedPercentAction(formData: FormData) {
  return runDeveloperAction(
    'developer.workspace.residentsJoinedPercent',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const input = parseForm(joinedPercentSchema, formData);
      await setResidentsJoinedPercent(context, input.societyId, input.percent);
      revalidatePath(`/developer/societies/${input.societyId}`);
      revalidatePath('/admin');
      return { ok: true, message: 'Residents-joined threshold saved.' };
    },
  );
}

export async function setDeveloperCommitteeHistoryAction(formData: FormData) {
  return runDeveloperAction(
    'developer.society.committeeHistory',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const societyId = z.uuid().parse(String(formData.get('societyId') ?? ''));
      const enabled = String(formData.get('enabled') ?? '') === 'true';
      await setDeveloperCommitteeHistorySetting(context, societyId, enabled);
      revalidatePath(`/developer/societies/${societyId}`);
      return {
        ok: true,
        message: enabled
          ? 'Committee members can now see change history.'
          : 'Committee change-history access is off.',
      };
    },
  );
}
