// Review one private flat's finite Away schedules and exact caretakers.
import { ErrorPanel } from '@/components/ui/feedback';
import { AwayScheduleControls } from '@/components/away/schedule';
import { AwayVisitControls } from '@/components/away/visits';
import { AwayScheduleReviewControls } from '@/components/away/review';
import { AwayNeighbourInvitationControls } from '@/components/away/invitation';
import { getAwaySchedules, getAwaySettings } from '@/core/away/operations';
import {
  getAwayPendingRequests,
  getAwayVisitCandidates,
  getAwayVisits,
  getAwayNeighbourInvitations,
} from '@/core/away/visits';
import { AwayRequestControls } from '@/components/away/requests';
import { getResidentFlatOptions } from '@/core/home/workspace-operations';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { createRequestId } from '@/core/errors';
import {
  cancelAwayScheduleAction,
  issueAwayInvitationAction,
  respondAwayVisitAction,
  returnFromAwayAction,
  revokeAwayVisitAction,
  saveAwayScheduleAction,
  saveAwayVisitAction,
  respondAwayHelperAction,
  confirmAwayVisitPrivacyAction,
  reviewAwayScheduleAction,
  reviewAwayScheduleEditAction,
  saveAwayScheduleEditAction,
  reviewAwayFlatReturnAction,
  returnFromAllAwayAction,
  issueAwayNeighbourInvitationAction,
  claimAwayNeighbourInvitationAction,
  confirmAwayNeighbourInvitationAction,
  saveAwayVisitBatchAction,
} from './actions';

export const metadata = {
  title: 'Away | Homeish',
  robots: { index: false, follow: false },
};

export default async function AwayPage({
  searchParams,
}: {
  searchParams: Promise<{ unit?: string | string[] }>;
}) {
  const params = await searchParams;
  const context = await buildRequestContext(createRequestId());
  if (!context.societyId || !context.roles.includes('resident')) {
    return (
      <ErrorPanel
        title="Away Access Is Restricted"
        message="Use an active resident membership for the current society."
      />
    );
  }
  const setting = await getAwaySettings();
  if (!setting.enabled) {
    return (
      <ErrorPanel
        title="Away Mode Is Not Enabled"
        message="Ask the society administrator to enable Away Mode after reviewing the local gate safeguards."
      />
    );
  }
  const flats = (await getResidentFlatOptions(context, context.societyId))
    .filter((flat) => flat.unit_id !== null)
    .map((flat) => ({ id: flat.unit_id!, number: flat.label }));
  const unitId =
    typeof params.unit === 'string' &&
    flats.some(({ id }) => id === params.unit)
      ? params.unit
      : flats[0]?.id;
  if (!unitId) {
    return (
      <ErrorPanel
        title="No Active Flat"
        message="An active current household flat is required."
      />
    );
  }
  const society = await context.db
    .from('societies')
    .select('timezone')
    .eq('id', context.societyId)
    .single();
  if (society.error || !society.data?.timezone) {
    throw new Error('Could not load the society time zone.', {
      cause: society.error,
    });
  }
  const [schedules, visits, candidates, pendingRequests, neighbourInvitations] =
    await Promise.all([
      getAwaySchedules(unitId),
      getAwayVisits(unitId),
      getAwayVisitCandidates(unitId),
      getAwayPendingRequests(),
      getAwayNeighbourInvitations(unitId),
    ]);
  return (
    <section className="grid gap-space-5">
      <header>
        <h1 className="text-title font-semibold">Away</h1>
        <p className="text-body text-ink-muted">
          Plan one empty flat without granting broader gate, parcel or household
          access.
        </p>
      </header>
      <AwayRequestControls
        requests={pendingRequests}
        respondVisitAction={respondAwayVisitAction}
        respondHelperAction={respondAwayHelperAction}
      />
      <AwayScheduleControls
        unitId={unitId}
        timeZone={society.data.timezone}
        schedules={schedules}
        reviewAction={reviewAwayScheduleAction}
        saveAction={saveAwayScheduleAction}
        cancelAction={cancelAwayScheduleAction}
        returnAction={returnFromAwayAction}
      />
      <AwayScheduleReviewControls
        unitId={unitId}
        timeZone={society.data.timezone}
        schedules={schedules}
        reviewEditAction={reviewAwayScheduleEditAction}
        saveEditAction={saveAwayScheduleEditAction}
        reviewReturnAction={reviewAwayFlatReturnAction}
        returnAction={returnFromAllAwayAction}
      />
      <AwayVisitControls
        timeZone={society.data.timezone}
        schedules={schedules}
        visits={visits}
        candidates={candidates}
        saveAction={saveAwayVisitAction}
        saveBatchAction={saveAwayVisitBatchAction}
        revokeAction={revokeAwayVisitAction}
        confirmPrivacyAction={confirmAwayVisitPrivacyAction}
        issueInvitationAction={issueAwayInvitationAction}
      />
      <AwayNeighbourInvitationControls
        timeZone={society.data.timezone}
        schedules={schedules}
        invitations={neighbourInvitations}
        issueAction={issueAwayNeighbourInvitationAction}
        claimAction={claimAwayNeighbourInvitationAction}
        confirmAction={confirmAwayNeighbourInvitationAction}
      />
    </section>
  );
}
