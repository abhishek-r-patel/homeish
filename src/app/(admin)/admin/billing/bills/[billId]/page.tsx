// Admin bill detail with PDF download and audited waive or cancel actions.
import { notFound } from 'next/navigation';
import { BillAdminActions } from '@/modules/billing/components/bill-adjustments';
import { WaiverReview } from '@/modules/billing/components/waiver-review';
import { BillDetail } from '@/modules/billing/components/bill-detail';
import { isUuid, todayInTimeZone } from '@/modules/billing/server/format';
import {
  getBillingAdminContext,
  getBillingBill,
  listBillingBillWaivers,
} from '@/modules/billing/server/operations';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';
import { recordBillShareAction } from '../../actions';

export const metadata = {
  title: 'Bill | Homeish',
  robots: { index: false, follow: false },
};

export default async function AdminBillPage({
  params,
}: {
  params: Promise<{ billId: string }>;
}) {
  const locale = await getRequestLocale();
  const { billId } = await params;
  if (!isUuid(billId)) notFound();
  const [admin, bill, waivers] = await Promise.all([
    getBillingAdminContext(),
    getBillingBill(billId),
    listBillingBillWaivers(billId),
  ]);
  return (
    <BillDetail
      backHref="/admin/billing?tab=bills"
      backLabel={translateMessage(locale, 'Bills')}
      bill={bill}
      ledgerHref={`/admin/billing/units/${bill.unit_id}`}
      shareAction={recordBillShareAction}
      today={todayInTimeZone(admin.timezone)}
    >
      {admin.canManage ? <BillAdminActions bill={bill} /> : null}
      <WaiverReview
        canReview={admin.canReviewWaivers}
        canWithdraw={admin.canManage}
        requests={waivers}
      />
    </BillDetail>
  );
}
