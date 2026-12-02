// Apply a resident's own directory visibility choices.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { directoryVisibilityInputSchema } from '../schemas/validation';
import { getDirectoryContext } from './operation-context';

export async function setDirectoryVisibility(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getDirectoryContext(
    'directory:manage_household',
    true,
    requestId,
  );
  const values = parseModuleInput(directoryVisibilityInputSchema, input);
  await callModuleRpc(
    context,
    'directory_set_visibility',
    {
      p_society_id: societyId,
      p_name_visible: values.nameVisible,
      p_unit_visible: values.unitVisible,
      p_phone_visible: values.phoneVisible,
    },
    z.null(),
    'Could not save directory visibility settings.',
  );
}
