// Read the P50 society-wide repair summary.
import 'server-only';
import { callModuleRpc } from '../../../core/db/validated-rpc';
import { contextFor } from './operation-context';
import { majorWorksSummarySchema } from '@/modules/major-works/schemas/consent-validation';

export async function getMajorWorksSummary() {
  const { context, societyId } = await contextFor('admin_read');
  return callModuleRpc(
    context,
    'major_works_summary_get',
    { p_society_id: societyId },
    majorWorksSummarySchema,
    'Could not load the major-works summary.',
  );
}
