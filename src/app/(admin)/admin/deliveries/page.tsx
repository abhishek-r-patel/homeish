// Keep the role route thin and delegate the domain screen to its module.
import { AdminDeliveriesScreen } from '@/modules/delivery/components/admin-screen';

export const metadata = {
  title: 'Delivery Management | Homeish',
  robots: { index: false, follow: false },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  return <AdminDeliveriesScreen searchParams={searchParams} />;
}
