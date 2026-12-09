// Decide which delivery entries residents may still act on.
import type { DeliveryEntry } from '@/modules/delivery/schemas/delivery';

export function isDeliveryAwaitingResidentResponse(
  entry: Pick<DeliveryEntry, 'status' | 'is_response_overdue'>,
) {
  return (
    entry.status === 'pending_response' && entry.is_response_overdue !== true
  );
}
