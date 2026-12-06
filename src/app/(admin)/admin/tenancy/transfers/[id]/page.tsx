// Show one authorized transfer case without adding a module or navigation entry.
import { TenancyTransferDetailPage } from '@/modules/tenancy/components/transfer-pages';
import { TENANCY_PAGE_METADATA } from '@/modules/tenancy/components/server-pages';
export const metadata = TENANCY_PAGE_METADATA;

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <TenancyTransferDetailPage params={params} />;
}
