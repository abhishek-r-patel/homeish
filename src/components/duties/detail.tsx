// Show the selected P69 Duty with role-appropriate actions.
import type { DutyDetail } from '@/core/duties/schemas';
import { DutyReview } from './review';

export function DutyDetailView({
  detail,
  canManage,
}: {
  detail: DutyDetail;
  canManage: boolean;
}) {
  return <DutyReview canManage={canManage} detail={detail} />;
}
