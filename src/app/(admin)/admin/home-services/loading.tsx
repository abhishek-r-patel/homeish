// Keep home-services navigation responsive without showing placeholder records.
import { HomeServicesRouteState } from '@/modules/home-services/components/shared';
export default function Loading() {
  return <HomeServicesRouteState kind="loading" />;
}
