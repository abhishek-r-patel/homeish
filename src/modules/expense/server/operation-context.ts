// Share authorized Expense request context and small RPC display helpers.
import 'server-only';
import { AppError, createRequestId } from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import {
  buildRequestContext,
  type RequestContext,
} from '../../../core/tenancy/request-context';
type Access = 'read' | 'manage' | 'approve';
const PERMISSIONS: Record<Access, string> = {
  read: 'expense:list',
  manage: 'expense:manage',
  approve: 'expense:approve',
};
export const EXPENSE_PAGE_SIZE = 50;

export async function expenseContext(
  access: Access,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'expense',
    permission: PERMISSIONS[access],
    write: access !== 'read',
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}

export async function signReceipt(
  context: RequestContext,
  path: string | null,
) {
  if (!path) return null;
  const { data, error } = await context.db.storage
    .from('expense-files')
    .createSignedUrl(path, 300);
  if (error || !data)
    throw new Error('Could not open the private expense receipt.', {
      cause: error,
    });
  return data.signedUrl;
}

export async function withReceiptUrls<
  T extends { receipt_path: string | null },
>(context: RequestContext, rows: T[]) {
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      receiptUrl: await signReceipt(context, row.receipt_path),
    })),
  );
}

export async function expenseSocietyName(
  context: RequestContext,
  societyId: string,
) {
  const { data, error } = await context.db
    .from('societies')
    .select('name')
    .eq('id', societyId)
    .single();
  if (error || !data)
    throw new Error('Could not load the society name.', { cause: error });
  return data.name;
}

export function pageOffset(page: number) {
  return (Math.max(1, Math.floor(page)) - 1) * EXPENSE_PAGE_SIZE;
}
