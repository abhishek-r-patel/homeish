// Authorize directory vehicle and emergency-contact mutations.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  directoryEmergencyContactIdInputSchema,
  directoryEmergencyContactInputSchema,
  directoryVehicleIdInputSchema,
  directoryVehicleInputSchema,
  directoryVehicleVerificationInputSchema,
} from '../schemas/validation';
import {
  getDirectoryContext,
  getDirectoryManagementContext,
} from './operation-context';

export async function saveDirectoryVehicle(input: unknown, requestId: string) {
  const { context, societyId } = await getDirectoryManagementContext(requestId);
  const vehicle = parseModuleInput(directoryVehicleInputSchema, input);
  return callModuleRpc(
    context,
    'directory_vehicle_save',
    {
      p_society_id: societyId,
      p_vehicle_id: vehicle.vehicleId,
      p_unit_id: vehicle.unitId,
      p_membership_id: vehicle.membershipId,
      p_vehicle_type: vehicle.vehicleType,
      p_registration_number: vehicle.registrationNumber,
      p_tag_number: vehicle.tagNumber,
      p_client_request_id: vehicle.clientRequestId,
    },
    z.uuid(),
    'Could not save the vehicle. Check the registration number and try again.',
  );
}

export async function verifyDirectoryVehicle(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getDirectoryContext(
    'directory:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(
    directoryVehicleVerificationInputSchema,
    input,
  );
  await callModuleRpc(
    context,
    'directory_vehicle_verify',
    {
      p_society_id: societyId,
      p_vehicle_id: values.vehicleId,
      p_is_verified: values.isVerified,
    },
    z.null(),
    'Could not update vehicle verification.',
  );
}

export async function deactivateDirectoryVehicle(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getDirectoryManagementContext(requestId);
  const { vehicleId } = parseModuleInput(directoryVehicleIdInputSchema, input);
  await callModuleRpc(
    context,
    'directory_vehicle_deactivate',
    { p_society_id: societyId, p_vehicle_id: vehicleId },
    z.null(),
    'Could not deactivate the vehicle.',
  );
}

export async function saveDirectoryEmergencyContact(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getDirectoryManagementContext(requestId);
  const contact = parseModuleInput(directoryEmergencyContactInputSchema, input);
  return callModuleRpc(
    context,
    'directory_emergency_contact_save',
    {
      p_society_id: societyId,
      p_contact_id: contact.contactId,
      p_unit_id: contact.unitId,
      p_membership_id: contact.membershipId,
      p_full_name: contact.fullName,
      p_relationship: contact.relationship,
      p_phone: contact.phone,
      p_client_request_id: contact.clientRequestId,
    },
    z.uuid(),
    'Could not save the emergency contact. Check the contact details.',
  );
}

export async function deactivateDirectoryEmergencyContact(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getDirectoryManagementContext(requestId);
  const { contactId } = parseModuleInput(
    directoryEmergencyContactIdInputSchema,
    input,
  );
  await callModuleRpc(
    context,
    'directory_emergency_contact_deactivate',
    { p_society_id: societyId, p_contact_id: contactId },
    z.null(),
    'Could not deactivate the emergency contact.',
  );
}
