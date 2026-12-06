// Let a resident create a marketplace listing that waits for administrator review.
import { CommunityNewListingView } from '@/modules/community/components/resident-listing';
import { CommunityRouteState } from '@/modules/community/components/shared';
import { loadCommunityPage } from '@/modules/community/server/page-access';
import { communityResidentActions } from '../../action-set';

export const metadata = {
  title: 'New Listing | Homeish',
  robots: { index: false, follow: false },
};

export default async function CommunityNewListingPage() {
  const result = await loadCommunityPage(['resident'], async () => true);
  if (result.state) {
    return (
      <CommunityRouteState
        kind={result.state}
        returnHref="/community/marketplace"
      />
    );
  }
  return <CommunityNewListingView actions={communityResidentActions} />;
}
