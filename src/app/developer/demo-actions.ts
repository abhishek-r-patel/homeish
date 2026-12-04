// Validate and authorize developer-only demo schedule and reset actions.
'use server';

import { revalidatePath } from 'next/cache';
import { runDeveloperAction } from './action-context';
import { requireDeveloperContext } from '@/core/developer/operation-context';
import { saveDeveloperDemoSchedule } from '@/core/developer/demo-operations';
import { resetDemo } from '@/core/demo/reset';
import { z } from 'zod';

export async function saveDemoScheduleAction(formData: FormData) {
  return runDeveloperAction(
    'developer.demo.scheduleSave',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      const enabled = String(formData.get('enabled')) === 'true';
      const weekdays = formData
        .getAll('weekday')
        .map((value) => z.coerce.number().int().min(1).max(7).parse(value));
      await saveDeveloperDemoSchedule(context, { enabled, weekdays });
      revalidatePath('/developer');
      return { ok: true, message: 'Demo reset schedule saved.' };
    },
  );
}

export async function resetDemoNowAction() {
  return runDeveloperAction('developer.demo.resetNow', async (requestId) => {
    await requireDeveloperContext(requestId);
    await resetDemo(undefined, requestId);
    revalidatePath('/developer');
    return { ok: true, message: 'Demo data and files were reset.' };
  });
}
