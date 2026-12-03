// Show an accessible loading state while the administrative moving workspace is authorised.
import { TenancyRouteState } from '@/modules/tenancy/components/route-state';
export default function Loading() {
  return <TenancyRouteState kind="loading" />;
}
