// Keep patrol navigation responsive without showing placeholder records.
import { PatrolRouteState } from '@/modules/patrol/components/shared';
export default function Loading() {
  return <PatrolRouteState kind="loading" />;
}
