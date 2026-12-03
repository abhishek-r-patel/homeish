// Validate and authorize developer-console mutations at the server boundary.
'use server';

import { setErrorStatus } from '@/core/developer/log-operations';
import {
  eraseUser,
  requireDeveloperContext,
} from '@/core/developer/operation-context';
import {
  firstAdminSchema,
  type DeveloperActionResult,
} from '@/core/developer/schemas';
import { createFirstAdmin } from '@/core/developer/society-operations';
import { revalidatePath } from 'next/cache';

import {
  errorStatusSchema,
  parseForm,
  parseValue,
  runDeveloperAction,
  societyIdSchema,
  userErasureSchema,
} from './action-context';

export async function createFirstAdminAction(
  formData: FormData,
): Promise<DeveloperActionResult> {
  return runDeveloperAction(
    'developer.members.createFirstAdmin',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const societyId = parseValue(societyIdSchema, formData.get('societyId'));
      const input = parseForm(firstAdminSchema, formData, ['societyId']);
      await createFirstAdmin(context, societyId, input.email);
      revalidatePath(`/developer/societies/${societyId}`);
      return { ok: true, message: 'First admin invitation created.' };
    },
  );
}

export async function setErrorStatusAction(
  formData: FormData,
): Promise<DeveloperActionResult> {
  return runDeveloperAction('developer.errors.update', async (requestId) => {
    const context = await requireDeveloperContext(requestId);
    const input = parseForm(errorStatusSchema, formData);
    await setErrorStatus(context, input.errorId, input.status, input.note);
    revalidatePath('/developer/errors');
    revalidatePath(`/developer/errors/${input.errorId}`);
    return { ok: true, message: 'Error status updated.' };
  });
}

export async function eraseUserAction(
  formData: FormData,
): Promise<DeveloperActionResult> {
  return runDeveloperAction('developer.users.erase', async (requestId) => {
    const context = await requireDeveloperContext(requestId);
    const { userId } = parseForm(userErasureSchema, formData);
    await eraseUser(context, userId);
    revalidatePath('/developer');
    revalidatePath('/developer/audit');
    revalidatePath('/developer/errors');
    return {
      ok: true,
      message: 'Auth account deleted; historical records remain anonymized.',
    };
  });
}
