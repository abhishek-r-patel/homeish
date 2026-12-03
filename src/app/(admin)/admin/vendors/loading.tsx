// Keep vendor navigation responsive without showing placeholder records.
import { VendorRouteState } from '@/modules/vendor/components/shared';
export default function Loading() {
  return <VendorRouteState kind="loading" />;
}
