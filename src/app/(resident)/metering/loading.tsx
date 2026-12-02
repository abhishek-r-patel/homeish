// Keep metering navigation responsive without showing placeholder records.
import { MeteringRouteState } from '@/modules/metering/components/shared';
export default function Loading() {
  return <MeteringRouteState kind="loading" />;
}
