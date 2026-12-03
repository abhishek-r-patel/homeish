// Keep resident moving navigation responsive without showing placeholder records or balances.
import { TenancyRouteState } from '@/modules/tenancy/components/route-state';
export default function Loading() {
  return <TenancyRouteState kind="loading" />;
}
