// Run P71A team, pattern, rota, cover and coverage operations.
import 'server-only';

import { z } from 'zod';
import {
  staffCoverageRuleInputSchema,
  staffCoverConfirmInputSchema,
  staffCoverProposeInputSchema,
  staffCoverageSchema,
  staffCoverSettingsInputSchema,
  staffCoverWorkspaceSchema,
  staffDelegationInputSchema,
  staffPatternInputSchema,
  staffReliefInputSchema,
  staffRestInputSchema,
  staffRotaPublishInputSchema,
  staffTeamInputSchema,
  staffTimeOffInputSchema,
  staffAccountLinkInputSchema,
  staffWeekPreviewSchema,
} from '../schemas/cover';
import {
  getStaffCoverContext,
  parseCoverInput,
  staffCoverRpc,
} from './cover-access';
import { staffRpc } from './queries';

export async function getStaffCoverWorkspace(weekStart?: string) {
  const { context, societyId } = await getStaffCoverContext('staff:summary');
  const timeZone = await staffTimeZone(context, societyId);
  const resolvedWeek = weekStart ?? mondayInTimeZone(timeZone);
  const [workspace, preview] = await Promise.all([
    staffRpc(
      context,
      'staff_cover_workspace',
      { p_society_id: societyId },
      staffCoverWorkspaceSchema,
      'Could not load staff cover settings.',
    ),
    staffRpc(
      context,
      'staff_week_preview',
      { p_society_id: societyId, p_week_start: resolvedWeek },
      staffWeekPreviewSchema,
      'Could not load the weekly staff plan.',
    ),
  ]);
  return {
    ...workspace,
    preview,
    societyId,
    weekStart: resolvedWeek,
    timeZone,
  };
}

async function staffTimeZone(
  context: Awaited<ReturnType<typeof getStaffCoverContext>>['context'],
  societyId: string,
) {
  const { data, error } = await context.db
    .from('societies')
    .select('timezone')
    .eq('id', societyId)
    .maybeSingle();
  if (error || !data) throw new Error('Could not load the society calendar.');
  return data.timezone;
}

function mondayInTimeZone(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone,
    year: 'numeric',
  }).formatToParts(new Date());
  const part = (type: 'year' | 'month' | 'day') =>
    parts.find((value) => value.type === type)?.value;
  const day = `${part('year')}-${part('month')}-${part('day')}`;
  const current = new Date(`${day}T00:00:00Z`);
  current.setUTCDate(current.getUTCDate() - ((current.getUTCDay() + 6) % 7));
  return current.toISOString().slice(0, 10);
}

export async function saveStaffCoverSettings(
  input: unknown,
  requestId: string,
) {
  const values = parseCoverInput(staffCoverSettingsInputSchema, input);
  await staffCoverRpc(
    'staff:plan',
    'staff_cover_settings_save',
    {
      p_delegation_enabled: values.delegationEnabled,
      p_manager_title: values.managerTitle,
      p_publication_policy: values.publicationPolicy,
      p_strict_overdue_clearance: values.strictOverdueClearance,
      p_request_id: requestId,
    },
    z.unknown(),
    'Could not save staff cover settings.',
    { requestId, write: true },
  );
}

export async function saveStaffTeam(input: unknown, requestId: string) {
  const values = parseCoverInput(staffTeamInputSchema, input);
  const { result } = await staffCoverRpc(
    'staff:plan',
    'staff_team_save',
    {
      p_team_id: values.teamId,
      p_name: values.name,
      p_active: values.active,
      p_request_id: requestId,
    },
    z.uuid(),
    'Could not save the staff team.',
    { requestId, write: true },
  );
  return result;
}

export async function saveStaffArea(input: unknown, requestId: string) {
  const values = z
    .object({
      areaId: z.uuid().nullable(),
      label: z.string().trim().min(1).max(80),
      active: z.boolean(),
    })
    .strict()
    .parse(input);
  return (
    await staffCoverRpc(
      'staff:plan',
      'staff_area_save',
      {
        p_area_id: values.areaId,
        p_label: values.label,
        p_active: values.active,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not save the work area.',
      { requestId, write: true },
    )
  ).result;
}

export async function saveStaffDelegation(input: unknown, requestId: string) {
  const values = parseCoverInput(staffDelegationInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:plan',
      'staff_delegation_save',
      {
        p_membership_id: values.membershipId,
        p_scope: values.scope,
        p_title: values.title,
        p_team_ids: values.teamIds,
        p_active: values.active,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not save the supervisor scope.',
      { requestId, write: true },
    )
  ).result;
}

export async function linkStaffAccount(input: unknown, requestId: string) {
  const values = parseCoverInput(staffAccountLinkInputSchema, input);
  await staffCoverRpc(
    'staff:plan',
    'staff_account_link',
    {
      p_staff_id: values.staffId,
      p_user_id: values.userId,
      p_active: values.active,
      p_request_id: requestId,
    },
    z.unknown(),
    'Could not save the staff account link.',
    { requestId, write: true },
  );
}

export async function saveStaffPattern(input: unknown, requestId: string) {
  const values = parseCoverInput(staffPatternInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:plan',
      'staff_pattern_save',
      {
        p_pattern_id: values.patternId,
        p_staff_id: values.staffId,
        p_team_id: values.teamId,
        p_area_id: values.areaId,
        p_vendor_contract_id: values.vendorContractId,
        p_mode: values.mode,
        p_weekdays: values.weekdays,
        p_starts_at: values.startsAt,
        p_ends_at: values.endsAt,
        p_fixed_weekly_off: values.fixedWeeklyOff,
        p_flexible_weekly_off: values.flexibleWeeklyOff,
        p_effective_from: values.effectiveFrom,
        p_effective_through: values.effectiveThrough,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not save the usual shift pattern.',
      { requestId, write: true },
    )
  ).result;
}

export async function publishStaffRota(input: unknown, requestId: string) {
  const values = parseCoverInput(staffRotaPublishInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:plan',
      'staff_rota_publish',
      {
        p_team_id: values.teamId,
        p_week_start: values.weekStart,
        p_shortage_reason: values.shortageReason,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not publish this staff week.',
      { requestId, write: true },
    )
  ).result;
}

export async function confirmNoStaffShifts(input: unknown, requestId: string) {
  const values = z
    .object({
      teamId: z.uuid(),
      weekStart: z.iso.date(),
      dates: z.array(z.iso.date()).min(1),
    })
    .strict()
    .parse(input);
  return (
    await staffCoverRpc(
      'staff:plan',
      'staff_rota_no_shifts',
      {
        p_team_id: values.teamId,
        p_week_start: values.weekStart,
        p_dates: values.dates,
        p_request_id: requestId,
      },
      z.number().int().nonnegative(),
      'Could not confirm No Shifts for the selected dates.',
      { requestId, write: true },
    )
  ).result;
}

export async function saveStaffTimeOff(input: unknown, requestId: string) {
  const values = parseCoverInput(staffTimeOffInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:record',
      'staff_time_off_save',
      {
        p_staff_id: values.staffId,
        p_starts_on: values.startsOn,
        p_ends_on: values.endsOn,
        p_kind: values.kind,
        p_state: values.state,
        p_reason: values.reason,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not save staff time off.',
      { requestId, write: true },
    )
  ).result;
}

export async function recordStaffRest(input: unknown, requestId: string) {
  const values = parseCoverInput(staffRestInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:record',
      'staff_rest_record',
      {
        p_staff_id: values.staffId,
        p_rest_date: values.restDate,
        p_request_id: requestId,
      },
      z.iso.date(),
      'Could not record weekly rest.',
      { requestId, write: true },
    )
  ).result;
}

export async function proposeStaffCover(input: unknown, requestId: string) {
  const values = parseCoverInput(staffCoverProposeInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:plan',
      'staff_cover_propose',
      {
        p_shift_id: values.shiftId,
        p_replacement_staff_id: values.replacementStaffId,
        p_starts_at: values.startsAt,
        p_ends_at: values.endsAt,
        p_reason: values.reason,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not propose the replacement.',
      { requestId, write: true },
    )
  ).result;
}

export async function confirmStaffCover(input: unknown, requestId: string) {
  const values = parseCoverInput(staffCoverConfirmInputSchema, input);
  await staffCoverRpc(
    'staff:plan',
    'staff_cover_confirm',
    { p_cover_id: values.coverId, p_request_id: requestId },
    z.unknown(),
    'Could not confirm the replacement.',
    { requestId, write: true },
  );
}

export async function recordStaffRelief(input: unknown, requestId: string) {
  const values = parseCoverInput(staffReliefInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:record',
      'staff_relief_record',
      {
        p_staff_id: values.staffId,
        p_team_id: values.teamId,
        p_area_id: values.areaId,
        p_starts_at: values.startsAt,
        p_ends_at: values.endsAt,
        p_reason: values.reason,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not record the unplanned shift.',
      { requestId, write: true },
    )
  ).result;
}

export async function saveStaffCoverageRule(input: unknown, requestId: string) {
  const values = parseCoverInput(staffCoverageRuleInputSchema, input);
  return (
    await staffCoverRpc(
      'staff:plan',
      'staff_coverage_rule_save',
      {
        p_rule_id: values.ruleId,
        p_team_id: values.teamId,
        p_area_id: values.areaId,
        p_weekdays: values.weekdays,
        p_starts_at: values.startsAt,
        p_ends_at: values.endsAt,
        p_minimum_people: values.minimumPeople,
        p_active: values.active,
        p_request_id: requestId,
      },
      z.uuid(),
      'Could not save the coverage rule.',
      { requestId, write: true },
    )
  ).result;
}

export async function readStaffCoverage(weekStart: string, through?: string) {
  const throughDate =
    through ?? new Date(`${weekStart}T00:00:00Z`).toISOString().slice(0, 10);
  return (
    await staffCoverRpc(
      'staff:summary',
      'staff_coverage',
      {
        p_from: `${weekStart}T00:00:00`,
        p_through: `${throughDate}T23:59:59`,
      },
      staffCoverageSchema,
      'Could not review staff coverage.',
    )
  ).result;
}
