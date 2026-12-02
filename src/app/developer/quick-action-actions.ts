// Validate and authorize developer-console mutations at the server boundary.
'use server';

import { requireDeveloperContext } from '@/core/developer/operation-context';
import { type DeveloperActionResult } from '@/core/developer/schemas';
import {
  resetQuickActionDefaults,
  updateQuickActionDefaults,
} from '@/core/developer/workspace-operations';
import { revalidatePath } from 'next/cache';

import {
  parseValue,
  quickActionDefaultsScopeSchema,
  quickActionKeysSchema,
  quickActionRoleSchema,
  runDeveloperAction,
  societyIdSchema,
} from './action-context';

export async function updateQuickActionDefaultsAction(
  formData: FormData,
): Promise<DeveloperActionResult> {
  return runDeveloperAction(
    'developer.workspace.updateQuickActionDefaults',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const scope = parseValue(
        quickActionDefaultsScopeSchema,
        formData.get('societyId'),
      );
      const role = parseValue(quickActionRoleSchema, formData.get('role'));
      const actionKeys = parseValue(
        quickActionKeysSchema,
        formData.getAll('actionKey'),
      );
      await updateQuickActionDefaults(
        context,
        scope === 'all' ? null : scope,
        role,
        actionKeys,
      );
      revalidatePath('/developer/modules');
      revalidatePath('/admin');
      revalidatePath('/home');
      return { ok: true, message: 'Quick-action defaults saved.' };
    },
  );
}

export async function resetQuickActionDefaultsAction(
  formData: FormData,
): Promise<DeveloperActionResult> {
  return runDeveloperAction(
    'developer.workspace.resetQuickActionDefaults',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const societyId = parseValue(societyIdSchema, formData.get('societyId'));
      const role = parseValue(quickActionRoleSchema, formData.get('role'));
      await resetQuickActionDefaults(context, societyId, role);
      revalidatePath('/developer/modules');
      revalidatePath('/admin');
      revalidatePath('/home');
      return { ok: true, message: 'Society override removed.' };
    },
  );
}
