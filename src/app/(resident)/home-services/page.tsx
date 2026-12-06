// Show residents the society's listed home-service providers to browse, search and call.
import {
  HOME_SERVICES_PAGE_METADATA,
  HomeServicesDirectoryPage,
} from '@/modules/home-services/components/server-pages';
export const metadata = HOME_SERVICES_PAGE_METADATA;
export default function Page() {
  return <HomeServicesDirectoryPage />;
}
