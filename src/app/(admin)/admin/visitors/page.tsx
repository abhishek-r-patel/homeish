// Keep the role route thin and delegate the domain screen to its module.
import { AdminVisitorsScreen } from '@/modules/visitor/components/admin-screen';

export const metadata = {
  title: 'Visitor management | Homeish',
  robots: { index: false, follow: false },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  return <AdminVisitorsScreen searchParams={searchParams} />;
}
