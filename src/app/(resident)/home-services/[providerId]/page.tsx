// Show one home-service provider with its ratings, comments and the resident's own rating.
import {
  HOME_SERVICES_PAGE_METADATA,
  HomeServicesProviderPage,
} from '@/modules/home-services/components/server-pages';
export const metadata = HOME_SERVICES_PAGE_METADATA;
export default function Page({
  params,
}: {
  params: Promise<{ providerId: string }>;
}) {
  return <HomeServicesProviderPage params={params} />;
}
