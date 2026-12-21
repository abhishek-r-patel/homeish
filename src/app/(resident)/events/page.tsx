// Show the resident's upcoming or past events with each home's RSVP state.
import { EventRouteState } from '@/modules/event/components/shared';
import { ResidentEventListView } from '@/modules/event/components/resident';
import { getEventMemberList } from '@/modules/event/server/operations';
import { loadEventPage } from '@/modules/event/server/page-access';
import { eventMemberFilterSchema } from '@/modules/event/schemas/validation';
import {
  getEventCampaigns,
  getEventCampaignSummary,
} from '@/modules/event/server/campaigns';
import {
  EventCampaignContribute,
  type CampaignResidentActions,
} from '@/modules/event/components/contribute';
import {
  saveEventCampaignPledgeAction,
  setEventCampaignVolunteerAction,
  submitEventCampaignContributionAction,
  withdrawEventCampaignRecognitionAction,
} from './server-actions';

export const metadata = {
  title: 'Events | Homeish',
  robots: { index: false, follow: false },
};

const campaignActions: CampaignResidentActions = {
  volunteer: setEventCampaignVolunteerAction,
  pledge: saveEventCampaignPledgeAction,
  contribution: submitEventCampaignContributionAction,
  withdrawRecognition: withdrawEventCampaignRecognitionAction,
};

export default async function ResidentEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view } = await searchParams;
  const filter = eventMemberFilterSchema.parse(
    typeof view === 'string' ? view : null,
  );
  const result = await loadEventPage(['resident'], async () => {
    const [list, campaigns] = await Promise.all([
      getEventMemberList(filter),
      getEventCampaigns(),
    ]);
    const summaries = await Promise.all(
      campaigns.campaigns
        .filter(({ status }) => status === 'published')
        .map(({ id }) => getEventCampaignSummary({ campaignId: id })),
    );
    return { list, summaries };
  });
  if (result.state) {
    return (
      <EventRouteState
        kind={result.state}
        returnHref="/home"
        retryHref="/events"
      />
    );
  }
  return (
    <>
      <ResidentEventListView list={result.data.list} filter={filter} />
      <EventCampaignContribute
        summaries={result.data.summaries}
        actions={campaignActions}
      />
    </>
  );
}
