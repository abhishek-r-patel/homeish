// Share Major Works authorization and society request context.
import 'server-only';
import { AppError, createRequestId } from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';
type Access = 'admin_read' | 'resident_read' | 'manage';
const PERMISSIONS: Record<Access, string> = {
  admin_read: 'major_works:list',
  resident_read: 'major_works:resident_read',
  manage: 'major_works:manage',
};

export async function contextFor(
  access: Access,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'major_works',
    permission: PERMISSIONS[access],
    write: access === 'manage',
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}
