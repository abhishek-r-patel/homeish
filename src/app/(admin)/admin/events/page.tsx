// Show the administrator and committee events workspace with a status filter.
import { EventRouteState } from '@/modules/event/components/shared';
import { EventAdminListView } from '@/modules/event/components/admin';
import { getEventAdminList } from '@/modules/event/server/operations';
import { loadEventPage } from '@/modules/event/server/page-access';
import { eventAdminFilterSchema } from '@/modules/event/schemas/validation';
import {
  getEventCampaigns,
  getEventCampaignSummary,
} from '@/modules/event/server/campaigns';
import {
  assignEventCampaignVolunteerAction,
  cancelEventCampaignAction,
  linkEventCampaignSpendAction,
  publishEventCampaignAction,
  publishEventCampaignUtilisationAction,
  recordEventCampaignRefundAction,
  releaseEventCampaignVenueAction,
  reserveEventCampaignVenueAction,
  reviewEventCampaignContributionAction,
  saveEventCampaignAction,
  saveEventCampaignDispositionAction,
  saveEventCampaignSupplierAction,
  submitEventCampaignSponsorshipAction,
  withdrawEventCampaignRecognitionAction,
} from './server-actions';
import {
  EventCampaignAdminWorkspace,
  type CampaignAdminActions,
} from '@/modules/event/components/campaign';
import {
  EventCampaignUtilisation,
  type CampaignFinanceActions,
} from '@/modules/event/components/utilisation';
import { getEventBlockOptions } from '@/modules/event/server/operations';

export const metadata = {
  title: 'Events | Homeish',
  robots: { index: false, follow: false },
};

const campaignActions: CampaignAdminActions = {
  save: saveEventCampaignAction,
  publish: publishEventCampaignAction,
  cancel: cancelEventCampaignAction,
  assignVolunteer: assignEventCampaignVolunteerAction,
  saveSupplier: saveEventCampaignSupplierAction,
  reserveVenue: reserveEventCampaignVenueAction,
  releaseVenue: releaseEventCampaignVenueAction,
  submitSponsorship: submitEventCampaignSponsorshipAction,
};
const campaignFinanceActions: CampaignFinanceActions = {
  reviewContribution: reviewEventCampaignContributionAction,
  linkSpend: linkEventCampaignSpendAction,
  recordRefund: recordEventCampaignRefundAction,
  saveDisposition: saveEventCampaignDispositionAction,
  publishUtilisation: publishEventCampaignUtilisationAction,
  withdrawRecognition: withdrawEventCampaignRecognitionAction,
};

export default async function AdminEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string | string[] }>;
}) {
  const { filter: rawFilter } = await searchParams;
  const filter = eventAdminFilterSchema.parse(
    typeof rawFilter === 'string' ? rawFilter : null,
  );
  const result = await loadEventPage(['admin', 'committee'], async () => {
    const [events, campaigns, blocks] = await Promise.all([
      getEventAdminList(filter),
      getEventCampaigns(),
      getEventBlockOptions(),
    ]);
    const summaries = await Promise.all(
      campaigns.campaigns.map(({ id }) =>
        getEventCampaignSummary({ campaignId: id }),
      ),
    );
    return { events, campaigns, summaries, blocks: blocks.blocks };
  });
  if (result.state) {
    return (
      <EventRouteState
        kind={result.state}
        returnHref="/admin"
        retryHref="/admin/events"
      />
    );
  }
  return (
    <>
      <EventAdminListView workspace={result.data.events} filter={filter} />
      <EventCampaignAdminWorkspace
        list={result.data.campaigns}
        summaries={result.data.summaries}
        events={result.data.events.items.map(({ id, title }) => ({
          id,
          title,
        }))}
        blocks={result.data.blocks}
        actions={result.data.campaigns.can_manage ? campaignActions : undefined}
      />
      <EventCampaignUtilisation
        summaries={result.data.summaries}
        actions={
          result.data.campaigns.can_manage ? campaignFinanceActions : undefined
        }
      />
    </>
  );
}
