// Share same-society directory authorization and response contracts.
import 'server-only';
import { z } from 'zod';
import { AppError, createRequestId } from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import {
  directoryEmergencyContactSchema,
  directoryPageSchema,
  directoryResidentSchema,
  directoryVehicleSchema,
} from '../schemas/validation';

export const directoryResidentPageSchema = directoryPageSchema(
  directoryResidentSchema,
);
export const directoryVehiclePageSchema = directoryPageSchema(
  directoryVehicleSchema,
);
export const directoryEmergencyContactPageSchema = directoryPageSchema(
  directoryEmergencyContactSchema,
);

export async function getDirectoryContext(
  permission: string,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'directory', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}

export async function getDirectoryManagementContext(requestId: string) {
  const context = await buildRequestContext(requestId);
  const permission = context.roles.includes('admin')
    ? 'directory:manage'
    : 'directory:manage_household';
  authorizeRequest(context, {
    moduleKey: 'directory',
    permission,
    write: true,
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}

export { z };
