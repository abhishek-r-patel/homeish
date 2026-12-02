// Keep the Next.js route thin; the module owns the screen and data load.
import { ServiceRequestResidentScreen } from '@/modules/service-requests/components/resident-screen';

export const metadata = {
  title: 'Requests | Homeish',
  robots: { index: false, follow: false },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <ServiceRequestResidentScreen searchParams={searchParams} />;
}
