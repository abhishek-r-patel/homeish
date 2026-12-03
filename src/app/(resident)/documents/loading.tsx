// Keep resident document navigation responsive without showing placeholder files.
import { DocumentRouteState } from '@/modules/document/components/workspace';
export default function Loading() {
  return <DocumentRouteState kind="loading" />;
}
