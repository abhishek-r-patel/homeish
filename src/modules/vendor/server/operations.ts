// Authorise shared vendor reads used by vendor and cross-module callers.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { AppError, createRequestId } from '../../../core/errors';
import { canAdminEditAllModuleSettings } from '../../../core/modules/setting-access';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { enforceRateLimit } from '../../../core/rate-limit';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import { vendorWorkspaceSchema } from '../schemas/vendor-read-models';
import { vendorWorkOrdersSchema } from '../schemas/register-read-models';

export async function getVendorContext(
  permission: string,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'vendor', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit(
      'otherWritesUserMinute',
      context.userId,
      context.requestId,
    );
  }
  return { context, societyId: context.societyId };
}

export async function getVendorWorkspace() {
  const { context, societyId } = await getVendorContext('vendor:list');
  const [workspace, canEditSettings] = await Promise.all([
    callModuleRpc(
      context,
      'vendor_workspace_get',
      { p_society_id: societyId },
      vendorWorkspaceSchema,
      'Could not load vendors and purchases. Refresh and retry.',
    ),
    canAdminEditAllModuleSettings('vendor', context),
  ]);
  return { ...workspace, can_edit_settings: canEditSettings };
}

export type VendorRegisterScope = { vendorId?: string };

export function vendorRegisterArgs(
  societyId: string,
  scope: VendorRegisterScope,
) {
  return scope.vendorId
    ? {
        p_society_id: societyId,
        p_vendor_id: parseModuleInput(z.uuid(), scope.vendorId),
      }
    : { p_society_id: societyId };
}

export async function getVendorWorkOrders(scope: VendorRegisterScope = {}) {
  const { context, societyId } = await getVendorContext('vendor:list');
  return callModuleRpc(
    context,
    'vendor_work_orders_get',
    vendorRegisterArgs(societyId, scope),
    vendorWorkOrdersSchema,
    'Could not load work orders. Refresh and retry.',
  );
}
