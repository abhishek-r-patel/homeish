// Calculate whether a requester may still confirm or reopen a request.
import type { ServiceRequestStatus } from '@/modules/service-requests/schemas/validation';

export function canRequesterChangeResolvedRequest({
  status,
  resolvedAt,
  closedAt,
  autoCloseDays,
  now = new Date(),
}: {
  status: ServiceRequestStatus;
  resolvedAt: string | null;
  closedAt: string | null;
  autoCloseDays: number;
  now?: Date;
}) {
  if (status !== 'resolved' && status !== 'closed') return false;
  const reference = Date.parse(closedAt ?? resolvedAt ?? '');
  if (!Number.isFinite(reference)) return false;
  return now.getTime() <= reference + autoCloseDays * 24 * 60 * 60 * 1000;
}
