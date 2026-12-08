// Expose the authenticated Homeish support create action without calling Zoho in the browser.
'use server';

import { revalidatePath } from 'next/cache';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import { createSupportTicket } from '@/core/support/operations';

export async function createSupportTicketAction(formData: FormData) {
  return runServerAction<{
    id: string;
    number: string | null;
    status: string;
  }>('support.ticket.create', async (requestId) => {
    const ticket = await createSupportTicket(
      readModuleActionInput(formData),
      requestId,
    );
    revalidatePath('/support/tickets');
    revalidatePath(`/support/${ticket.id}`);
    return {
      data: {
        id: ticket.id,
        number: ticket.zoho_number,
        status: ticket.status,
      },
      message: ticket.zoho_number
        ? `Support ticket ${ticket.zoho_number} was created.`
        : "Saved, but not sent to support yet. We'll retry automatically.",
    };
  });
}
