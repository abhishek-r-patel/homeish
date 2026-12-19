// Read supplier settlement and evidence exceptions from existing records.
import 'server-only';
import { callModuleRpc } from '../../../core/db/validated-rpc';
import { vendorSupplierReviewSchema } from '../schemas/supplier-review';
import { getVendorContext } from './operations';

export async function getVendorSupplierReview() {
  const { context, societyId } = await getVendorContext('vendor:list');
  return callModuleRpc(
    context,
    'vendor_supplier_review_get',
    { p_society_id: societyId },
    vendorSupplierReviewSchema,
    'Could not load supplier evidence. Refresh and retry.',
  );
}
