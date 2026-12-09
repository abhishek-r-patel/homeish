// Keep the Next.js route thin; the module owns the shared detail screen.
import { ServiceRequestResidentDetailScreen } from '@/modules/service-requests/components/resident-detail-screen';

export const metadata = {
  title: 'Request | Homeish',
  robots: { index: false, follow: false },
};

export default async function Page({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  return <ServiceRequestResidentDetailScreen params={params} />;
}
