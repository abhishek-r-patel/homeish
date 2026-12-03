// Keep asset register navigation responsive without showing placeholder records.
import { AssetRouteState } from '@/modules/asset/components/shared';
export default function Loading() {
  return <AssetRouteState kind="loading" />;
}
