// Keep guard-sensitive delivery mutations behind the verified service client.
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { privilegedClient } from './server-client';

type CreateDeliveryEntryArgs = {
  p_actor_id: string;
  p_society_id: string;
  p_unit_id: string;
  p_guard_id: string;
  p_company: string;
  p_delivery_person: string | null;
  p_delivery_type: string;
  p_photo_path: string | null;
  p_client_request_id: string;
  p_request_id: string;
};

type OverrideDeliveryArgs = {
  p_actor_id: string;
  p_entry_id: string;
  p_guard_id: string;
  p_decision: string;
  p_reason: string;
  p_request_id: string;
};

type CollectDeliveryAsGuardArgs = {
  p_actor_id: string;
  p_entry_id: string;
  p_guard_id: string;
  p_request_id: string;
};

type CustodyOperation =
  | 'delivery_custody_activate'
  | 'delivery_custody_create_entry'
  | 'delivery_custody_override'
  | 'delivery_custody_receive'
  | 'delivery_custody_refuse'
  | 'delivery_verify_pickup'
  | 'delivery_confirm_pickup'
  | 'delivery_damage_prepare'
  | 'delivery_damage_upload_issue'
  | 'delivery_hand_back'
  | 'delivery_confirm_disposal'
  | 'delivery_move'
  | 'delivery_start_count'
  | 'delivery_check_count_line'
  | 'delivery_sign_count'
  | 'delivery_add_count_extra'
  | 'delivery_save_location'
  | 'delivery_archive_location'
  | 'gate_shift_briefing'
  | 'delivery_custody_daily_task';

export function createDeliveryEntryPrivileged<T>(
  args: CreateDeliveryEntryArgs,
): Promise<T> {
  return invokeUntypedRpc<T>(privilegedClient, 'delivery_create_entry', args);
}

export function overrideDeliveryPrivileged<T>(
  args: OverrideDeliveryArgs,
): Promise<T> {
  return invokeUntypedRpc<T>(privilegedClient, 'delivery_override', args);
}

export function collectDeliveryAsGuardPrivileged<T>(
  args: CollectDeliveryAsGuardArgs,
): Promise<T> {
  return invokeUntypedRpc<T>(
    privilegedClient,
    'delivery_mark_collected_guard',
    args,
  );
}

export function runDeliveryCustodyPrivileged<T>(
  operation: CustodyOperation,
  args: Record<string, unknown>,
): Promise<T> {
  return invokeUntypedRpc<T>(privilegedClient, operation, args);
}

export async function issueDeliveryDamageUploadPrivileged(path: string) {
  const { data, error } = await privilegedClient.storage
    .from('delivery-damage')
    .createSignedUploadUrl(path);
  if (error || !data) {
    throw new Error('Could not issue the damage upload token.', {
      cause: error,
    });
  }
  return data.signedUrl;
}

export async function downloadDeliveryDamagePrivileged(path: string) {
  const { data, error } = await privilegedClient.storage
    .from('delivery-damage')
    .download(path);
  if (error || !data) {
    throw new Error('Could not download the delivery damage photo.', {
      cause: error,
    });
  }
  return data.arrayBuffer();
}

export async function verifyDeliveryDamageUploadPrivileged(
  path: string,
  expectedType: 'image/jpeg' | 'image/png',
  expectedSize: number,
) {
  const segments = path.split('/');
  const name = segments.at(-1);
  if (!name) throw new Error('The damage photo path is invalid.');
  const { data, error } = await privilegedClient.storage
    .from('delivery-damage')
    .list(segments.slice(0, -1).join('/'), { limit: 3, search: name });
  const metadata = data?.find((file) => file.name === name)?.metadata as
    Record<string, unknown> | undefined;
  if (
    error ||
    !metadata ||
    metadata.mimetype !== expectedType ||
    Number(metadata.size) !== expectedSize
  ) {
    throw new Error('The damage photo could not be verified.', {
      cause: error,
    });
  }
}

export function runDeliveryCustodyDailyTaskPrivileged(
  societyId: string,
  periodKey: string,
) {
  return invokeUntypedRpc(privilegedClient, 'delivery_custody_daily_task', {
    p_society_id: societyId,
    p_period_key: periodKey,
  });
}

export async function listDeliveryDamageRetentionFiles(today: string) {
  return invokeUntypedRpc(
    privilegedClient,
    'delivery_damage_retention_files_list',
    {
      p_today: today,
    },
  );
}

export async function completeDeliveryDamageRetention(
  fileIds: string[],
  claim: string,
) {
  return invokeUntypedRpc(
    privilegedClient,
    'delivery_damage_retention_complete',
    { p_file_ids: fileIds, p_claim: claim },
  );
}

export function runDeliveryRetentionPrivileged(today: string) {
  return invokeUntypedRpc(privilegedClient, 'delivery_retention_run', {
    p_today: today,
  });
}
