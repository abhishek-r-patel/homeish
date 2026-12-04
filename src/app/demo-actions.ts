// Host-locked server action for the public demo's six-role picker.
'use server';

import { runServerAction } from '@/core/actions/server-action';
import { tryAsDemoRole } from '@/core/demo/try-as';

export type TryAsDemoState = Awaited<ReturnType<typeof tryAsDemoAction>>;

export async function tryAsDemoAction(
  _previousState: unknown,
  formData: FormData,
) {
  return runServerAction('demo.tryAs', async (requestId) => {
    const destination = await tryAsDemoRole(
      {
        role: formData.get('role'),
        society: formData.get('society'),
      },
      requestId,
    );
    return { data: { destination } };
  });
}
