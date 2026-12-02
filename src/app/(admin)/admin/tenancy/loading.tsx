// Show an accessible loading state while the administrative moving workspace is authorised.
import { TenancyRouteState } from '@/modules/tenancy/components/workspace';
export default function Loading() {
  return <TenancyRouteState kind="loading" />;
}
