// Read private package state and run household-only pickup controls.
import 'server-only';
import { helperWindowSchema, householdPackageSchema } from '../schemas/custody';
import { getContext, parseInput, rpc } from './service-helpers';
import { uuid } from '../schemas/delivery';

export async function listHouseholdPackages() {
  const { context } = await getContext('delivery:household');
  const result = await rpc<unknown>(
    context,
    'delivery_household_packages',
    {},
    'Could not load household packages.',
  );
  if (!Array.isArray(result)) throw new Error('Package data is invalid.');
  return result.map((item) => householdPackageSchema.parse(item));
}

export async function getHouseholdPackage(entryId: string) {
  const { context } = await getContext('delivery:household');
  const parsedId = uuid.parse(entryId);
  return householdPackageSchema.parse(
    await rpc(
      context,
      'delivery_household_package',
      { p_entry_id: parsedId },
      'Could not load the package.',
    ),
  );
}

export async function replaceDeliveryPickupNumber(
  entryId: string,
  requestId: string,
) {
  const { context } = await getContext('delivery:household', true);
  return rpc(
    context,
    'delivery_replace_number',
    { p_entry_id: uuid.parse(entryId), p_request_id: requestId },
    'Could not replace the pickup number.',
  );
}

export async function setDeliveryHelperWindow(
  input: unknown,
  requestId: string,
) {
  const parsed = parseInput(helperWindowSchema, input);
  const { context } = await getContext('delivery:household', true);
  return rpc(
    context,
    'delivery_set_helper',
    {
      p_entry_id: parsed.entryId,
      p_ends_at: parsed.endsAt,
      p_request_id: requestId,
    },
    'Could not update helper pickup access.',
  );
}

export async function recordDeliveryPickupShare(
  entryId: string,
  channel: 'native' | 'copy',
  requestId: string,
) {
  const { context } = await getContext('delivery:household', true);
  return rpc(
    context,
    'delivery_record_share',
    {
      p_entry_id: uuid.parse(entryId),
      p_channel: channel,
      p_request_id: requestId,
    },
    'Could not record pickup sharing.',
  );
}
