// Apply a resident's own directory visibility choices.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  directoryVisibilityInputSchema,
  directoryProtectionInputSchema,
  directoryObjectionInputSchema,
  directoryOccupancyInputSchema,
  directoryVehicleSettingSchema,
  directoryProtectionRenewInputSchema,
  directoryVisibilityRestoreInputSchema,
} from '../schemas/validation';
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

export async function requestDirectoryProtection(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getDirectoryContext(
    'directory:manage_household',
    true,
    requestId,
  );
  const values = parseModuleInput(directoryProtectionInputSchema, input);
  return callModuleRpc(
    context,
    'directory_protection_request',
    {
      p_society_id: societyId,
      p_unit_id: values.unitId,
      p_scope_kind: values.scopeKind,
      p_subject_type: values.subjectType,
      p_vehicle_id: values.vehicleId,
      p_reason_category: values.reasonCategory,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The Directory protection was not opened.',
  );
}

export async function objectToDirectoryRemoval(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getDirectoryContext(
    'directory:manage_household',
    true,
    requestId,
  );
  const values = parseModuleInput(directoryObjectionInputSchema, input);
  return callModuleRpc(
    context,
    'directory_protection_objection_open',
    {
      p_society_id: societyId,
      p_protection_id: values.protectionId,
      p_reason: values.reason,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The Directory protection objection was not opened.',
  );
}

export async function saveDirectoryOccupancy(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getDirectoryContext(
    'directory:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(directoryOccupancyInputSchema, input);
  return callModuleRpc(
    context,
    'directory_occupancy_confirm',
    {
      p_society_id: societyId,
      p_unit_id: values.unitId,
      p_state: values.state,
      p_evidence_reference: values.evidenceReference,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The directory occupancy label changed.',
  );
}

export async function saveDirectoryVehicleSetting(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getDirectoryContext(
    'directory:manage',
    true,
    requestId,
  );
  const setting = parseModuleInput(directoryVehicleSettingSchema, input);
  await callModuleRpc(
    context,
    'directory_vehicle_setting_set',
    {
      p_society_id: societyId,
      p_enabled: setting.listVerifiedVehicles,
      p_expected_version: setting.version,
      p_request_id: context.requestId,
    },
    z.number().int().positive(),
    'The vehicle listing setting changed.',
  );
}

export async function renewDirectoryProtection(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getDirectoryContext(
    'directory:manage_household',
    true,
    requestId,
  );
  const values = parseModuleInput(directoryProtectionRenewInputSchema, input);
  await callModuleRpc(
    context,
    'directory_protection_renew',
    {
      p_society_id: societyId,
      p_protection_id: values.protectionId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.null(),
    'The annual Directory protection review changed.',
  );
}

export async function restoreDirectoryVisibility(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getDirectoryContext(
    'directory:manage_household',
    true,
    requestId,
  );
  const values = parseModuleInput(directoryVisibilityRestoreInputSchema, input);
  await callModuleRpc(
    context,
    'directory_visibility_restore',
    {
      p_society_id: societyId,
      p_unit_id: values.unitId,
      p_protection_ids: values.protectionIds,
      p_preview_fingerprint: values.previewFingerprint,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.null(),
    'The selected Directory fields were not restored. Refresh the neighbour preview.',
  );
}
