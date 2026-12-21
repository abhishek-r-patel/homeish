// Resident notice acknowledgement actions.
'use server';

import { revalidatePath } from 'next/cache';
import { runServerAction } from '@/core/actions/server-action';
import { acknowledgeNotice } from '@/modules/notices/server/content-operations';
import { submitNoticeSuggestion } from '@/modules/notices/server/suggestions';

function parseInput(formData: FormData): unknown {
  const raw = formData.get('input');
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function acknowledgeNoticeAction(formData: FormData) {
  return runServerAction('notice.acknowledge', async (requestId) => {
    const notice = await acknowledgeNotice(parseInput(formData), requestId);
    revalidatePath(`/notices/${notice.id}`);
    return {
      data: notice,
      message: 'Your acknowledgement was saved for this notice version.',
    };
  });
}

export async function submitNoticeSuggestionAction(formData: FormData) {
  return runServerAction('notice.suggestion_submit', async (requestId) => {
    const suggestion = await submitNoticeSuggestion(
      parseInput(formData),
      requestId,
    );
    revalidatePath('/notices');
    return {
      data: suggestion,
      message: 'Your suggestion was sent privately to the society managers.',
    };
  });
}
