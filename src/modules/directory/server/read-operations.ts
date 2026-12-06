// Read role-scoped resident, vehicle and emergency-contact directory records.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { AppError, createRequestId } from '../../../core/errors';
import { enforceRateLimit } from '../../../core/rate-limit';
import {
  directoryGuardVehicleSchema,
  directoryHouseholdSchema,
  directoryPageInputSchema,
  directoryVisibilitySchema,
} from '../schemas/validation';
import {
  directoryEmergencyContactPageSchema,
  directoryResidentPageSchema,
  directoryVehiclePageSchema,
  getDirectoryContext,
} from './operation-context';

export async function getDirectoryResidents(input: unknown = {}) {
  const { context, societyId } = await getDirectoryContext('directory:list');
  const page = parseModuleInput(directoryPageInputSchema, input);
  return callModuleRpc(
    context,
    'directory_resident_list',
    {
      p_society_id: societyId,
      p_search: page.search || null,
      p_limit: page.limit,
      p_offset: page.offset,
    },
    directoryResidentPageSchema,
    'Could not load the resident directory.',
  );
}

export async function getDirectoryVehicles(input: unknown = {}) {
  const { context, societyId } = await getDirectoryContext('directory:list');
  const page = parseModuleInput(directoryPageInputSchema, input);
  return callModuleRpc(
    context,
    'directory_vehicle_list',
    {
      p_society_id: societyId,
      p_limit: page.limit,
      p_offset: page.offset,
    },
    directoryVehiclePageSchema,
    'Could not load directory vehicles.',
  );
}

export async function getDirectoryEmergencyContacts(
  unitId: unknown,
  input: unknown = {},
) {
  const { context, societyId } = await getDirectoryContext('directory:list');
  const parsedUnitId = parseModuleInput(z.uuid(), unitId);
  const page = parseModuleInput(directoryPageInputSchema, input);
  return callModuleRpc(
    context,
    'directory_emergency_contacts_list',
    {
      p_society_id: societyId,
      p_unit_id: parsedUnitId,
      p_limit: page.limit,
      p_offset: page.offset,
    },
    directoryEmergencyContactPageSchema,
    'Could not load emergency contacts.',
  );
}

export async function getDirectoryMyPreferences() {
  const { context, societyId } = await getDirectoryContext(
    'directory:manage_household',
  );
  const rows = await callModuleRpc(
    context,
    'directory_my_preferences',
    { p_society_id: societyId },
    z.array(directoryVisibilitySchema).length(1),
    'Could not load directory visibility settings.',
  );
  return rows[0]!;
}

export async function getDirectoryMyHouseholds() {
  const { context, societyId } = await getDirectoryContext(
    'directory:manage_household',
  );
  return callModuleRpc(
    context,
    'directory_my_households',
    { p_society_id: societyId },
    z.array(directoryHouseholdSchema),
    'Could not load your active household units.',
  );
}

export async function lookupDirectoryVehicle(
  registrationNumber: unknown,
  requestId = createRequestId(),
) {
  const { context, societyId } = await getDirectoryContext(
    'directory:lookup_vehicle',
    false,
    requestId,
  );
  await enforceRateLimit(
    'otherWritesUserMinute',
    context.userId,
    context.requestId,
  );
  const registration = parseModuleInput(
    z
      .string()
      .trim()
      .min(1)
      .max(32)
      .transform((value) => value.replace(/[\s-]/g, '').toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9]{4,16}$/)),
    registrationNumber,
  );
  return callModuleRpc(
    context,
    'directory_guard_vehicle_lookup',
    { p_society_id: societyId, p_registration_number: registration },
    z.array(directoryGuardVehicleSchema),
    'Could not look up the vehicle.',
  );
}

export async function assertDirectoryLookupAccess() {
  await getDirectoryContext('directory:lookup_vehicle');
}

export async function getDirectoryManagementAccess() {
  const { context } = await getDirectoryContext('directory:list');
  if (!context.roles.some((role) => role === 'admin' || role === 'committee')) {
    throw new AppError('FORBIDDEN');
  }
  return { canManage: context.roles.includes('admin') };
}
