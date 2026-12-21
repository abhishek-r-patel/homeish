// Save the developer-declared storage limit with recent MFA and audit.
'use server';
import {
  readModuleActionInput,
  runServerAction,
} from '@/core/actions/server-action';
import { setDeveloperStorageCapacity } from '@/core/toolkit/privacy-exit';

export async function setDeveloperStorageCapacityAction(form: FormData) {
  return runServerAction('/developer/usage', async (requestId) => ({
    data: await setDeveloperStorageCapacity(
      readModuleActionInput(form),
      requestId,
    ),
    message: 'Declared storage capacity saved.',
  }));
}
