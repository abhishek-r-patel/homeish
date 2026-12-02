// Show the resident's own posts and listings in every review state.
import { CommunityMyItemsView } from '@/modules/community/components/resident-my-items';
import { CommunityRouteState } from '@/modules/community/components/shared';
import { getCommunityMyItems } from '@/modules/community/server/reads';
import { loadCommunityPage } from '@/modules/community/server/page-access';

export const metadata = {
  title: 'My posts and listings | Homeish',
  robots: { index: false, follow: false },
};

export default async function CommunityMinePage() {
  const result = await loadCommunityPage(['resident'], getCommunityMyItems);
  if (result.state) {
    return (
      <CommunityRouteState
        kind={result.state}
        returnHref="/community"
        retryHref="/community/mine"
      />
    );
  }
  return <CommunityMyItemsView items={result.data} />;
}
