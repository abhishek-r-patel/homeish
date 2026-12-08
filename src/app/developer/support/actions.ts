// Handle audited developer support-ticket and settings actions.
'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import {
  retryDeveloperSupportTicket,
  setDeveloperSupportPaused,
  setDeveloperSupportVisibility,
} from '@/core/developer/support-operations';
import { ValidationError } from '@/core/errors';

export async function retrySupportTicketAction(formData: FormData) {
  return runServerAction<null>('developer.support.retry', async (requestId) => {
    const input = z
      .object({ ticketId: z.uuid() })
      .strict()
      .safeParse(readModuleActionInput(formData));
    if (!input.success) {
      throw new ValidationError({ ticketId: 'Choose a support ticket.' });
    }
    await retryDeveloperSupportTicket(input.data.ticketId, requestId);
    revalidatePath('/developer/support');
    return { data: null, message: 'Support ticket retry requested.' };
  });
}

export async function setSupportPausedAction(formData: FormData) {
  return runServerAction<null>('developer.support.pause', async (requestId) => {
    await setDeveloperSupportPaused(readModuleActionInput(formData), requestId);
    revalidatePath('/developer/support');
    return { data: null, message: 'Support ticket pause setting saved.' };
  });
}

export async function setSupportVisibilityAction(formData: FormData) {
  return runServerAction<null>(
    'developer.support.visibility',
    async (requestId) => {
      await setDeveloperSupportVisibility(
        readModuleActionInput(formData),
        requestId,
      );
      revalidatePath('/developer/support');
      return { data: null, message: 'Support ticket visibility saved.' };
    },
  );
}
