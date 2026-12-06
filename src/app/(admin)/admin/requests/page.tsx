// Keep the Next.js route thin; the module owns the screen and data load.
import { ServiceRequestAdminScreen } from '@/modules/service-requests/components/admin-screen';

export const metadata = {
  title: 'Requests | Homeish',
  robots: { index: false, follow: false },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <ServiceRequestAdminScreen searchParams={searchParams} />;
}
