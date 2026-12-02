// Keep the guard schedule responsive without exposing private loading placeholders.
import { TenancyRouteState } from '@/modules/tenancy/components/route-state';
export default function Loading() {
  return <TenancyRouteState kind="loading" />;
}
