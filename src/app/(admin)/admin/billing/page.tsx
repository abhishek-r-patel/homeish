// Keep the Next.js route thin; the module owns the screen and data load.
import { BillingAdminWorkspace } from '@/modules/billing/components/admin-workspace';

export const metadata = {
  title: 'Billing | Homeish',
  robots: { index: false, follow: false },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <BillingAdminWorkspace searchParams={searchParams} />;
}
