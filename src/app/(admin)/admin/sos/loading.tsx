// Keep emergency navigation responsive without placeholder alerts.
import { SosRouteState } from '@/modules/sos/components/workspace';
export default function Loading() {
  return <SosRouteState kind="loading" />;
}
