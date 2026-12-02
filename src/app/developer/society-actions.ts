// Validate and authorize developer-console mutations at the server boundary.
'use server';

import { requireDeveloperContext } from '@/core/developer/operation-context';
import {
  societyInputSchema,
  type DeveloperActionResult,
} from '@/core/developer/schemas';
import {
  createSociety,
  setSocietyStatus,
  toggleModule,
  updateModuleSettings,
  updateSociety,
  updateSocietyLogo,
} from '@/core/developer/society-operations';
import {
  setResidentModuleVisibility,
  updateModuleSettingAccess,
} from '@/core/developer/workspace-operations';
import { ValidationError } from '@/core/errors';
import { MODULE_KEYS } from '@/core/modules';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import {
  parseForm,
  parseValue,
  runDeveloperAction,
  settingAccessSchema,
  settingsSchema,
  societyIdSchema,
  societyLogoPathSchema,
  societyStatusInputSchema,
  toggleSchema,
} from './action-context';

export async function createSocietyAction(
  formData: FormData,
): Promise<DeveloperActionResult> {
  return runDeveloperAction('developer.societies.create', async (requestId) => {
    const context = await requireDeveloperContext(requestId);
    const input = parseForm(societyInputSchema, formData);
    const societyId = await createSociety(context, input);
    revalidatePath('/developer');
    return { ok: true, message: 'Society created.', societyId };
  });
}

export async function updateSocietyAction(
  formData: FormData,
): Promise<DeveloperActionResult> {
  return runDeveloperAction('developer.societies.update', async (requestId) => {
    const context = await requireDeveloperContext(requestId);
    const societyId = parseValue(societyIdSchema, formData.get('societyId'));
    const input = parseForm(societyInputSchema, formData, [
      'societyId',
      'logoPath',
    ]);
    const logoPath = parseValue(
      societyLogoPathSchema,
      formData.get('logoPath') ?? '',
    );
    await updateSociety(context, societyId, input);
    await updateSocietyLogo(
      context,
      societyId,
      logoPath === '' ? null : logoPath,
    );
    revalidatePath(`/developer/societies/${societyId}`);
    revalidatePath('/developer');
    return { ok: true, message: 'Society details saved.' };
  });
}

export async function setSocietyStatusAction(
  formData: FormData,
): Promise<DeveloperActionResult> {
  return runDeveloperAction(
    'developer.societies.setStatus',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const { societyId, status } = parseForm(
        societyStatusInputSchema,
        formData,
      );
      await setSocietyStatus(context, societyId, status);
      revalidatePath(`/developer/societies/${societyId}`);
      revalidatePath('/developer');
      return { ok: true, message: 'Society status updated.' };
    },
  );
}

export async function toggleModuleAction(
  formData: FormData,
): Promise<DeveloperActionResult> {
  return runDeveloperAction('developer.modules.toggle', async (requestId) => {
    const context = await requireDeveloperContext(requestId);
    const input = parseForm(toggleSchema, formData);
    await toggleModule(
      context,
      input.societyId,
      input.moduleKey,
      input.enabled,
    );
    revalidatePath('/developer/modules');
    return { ok: true, message: 'Module setting saved.' };
  });
}

export async function updateModuleSettingsAction(
  formData: FormData,
): Promise<DeveloperActionResult> {
  return runDeveloperAction(
    'developer.modules.updateSettings',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const input = parseForm(settingsSchema, formData);
      let settings: unknown;
      try {
        settings = JSON.parse(input.settings);
      } catch {
        throw new ValidationError({
          settings: 'Enter valid JSON settings.',
        });
      }

      try {
        await updateModuleSettings(
          context,
          input.societyId,
          input.moduleKey,
          settings,
        );
      } catch (error) {
        if (error instanceof z.ZodError) {
          throw new ValidationError({
            settings: error.issues[0]?.message ?? 'Settings are not valid.',
          });
        }
        throw error;
      }
      revalidatePath('/developer/modules');
      return { ok: true, message: 'Module settings saved.' };
    },
  );
}

export async function updateModuleSettingAccessAction(
  formData: FormData,
): Promise<DeveloperActionResult> {
  return runDeveloperAction(
    'developer.modules.updateSettingAccess',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const input = parseForm(settingAccessSchema, formData);
      await updateModuleSettingAccess(
        context,
        input.societyId,
        input.moduleKey,
        input.settingKey,
        input.adminCanEdit,
      );
      revalidatePath('/developer/modules');
      revalidatePath('/admin/settings');
      return { ok: true, message: 'Admin edit access saved.' };
    },
  );
}

export async function setResidentModuleVisibilityAction(formData: FormData) {
  return runDeveloperAction(
    'developer.modules.residentVisibility',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const societyId = parseValue(z.uuid(), formData.get('societyId'));
      const moduleKey = parseValue(
        z.enum(MODULE_KEYS),
        formData.get('moduleKey'),
      );
      const residentsVisible = formData.get('residentsVisible') === 'true';
      await setResidentModuleVisibility(
        context,
        societyId,
        moduleKey,
        residentsVisible,
      );
      revalidatePath('/developer/modules');
      return { ok: true, message: 'Resident visibility saved.' };
    },
  );
}
