// Keep parking navigation responsive without showing placeholder records.
import { ParkingRouteState } from '@/modules/parking/components/shared';
export default function Loading() {
  return <ParkingRouteState kind="loading" />;
}
