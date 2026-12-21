// Save and read finite Away schedules through the household eligibility boundary.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '../db/validated-rpc';
import { AppError, createRequestId } from '../errors';
import { authorizeRequest } from '../permissions/authorize';
import { enforceRateLimit } from '../rate-limit';
import { buildRequestContext } from '../tenancy/request-context';
import {
  awayCancelInputSchema,
  awayReturnInputSchema,
  awayScheduleInputSchema,
  awayScheduleSchema,
  awaySettingInputSchema,
  awaySettingSchema,
  awayScheduleReviewInputSchema,
  awayScheduleReviewSchema,
  awayReviewedScheduleInputSchema,
  awayScheduleEditInputSchema,
  awayFlatReturnReviewSchema,
  awayFlatReturnInputSchema,
} from './schemas';

export async function awayContext(
  permission: 'away:own' | 'away:manage' | 'away:flag',
  requestId = createRequestId(),
  write = false,
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'core', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit(
      'otherWritesUserMinute',
      context.userId,
      context.requestId,
    );
  }
  return { context, societyId: context.societyId };
}

export async function getAwaySettings() {
  const access = await awayContext('away:own');
  return callModuleRpc(
    access.context,
    'away_settings_get',
    { p_society_id: access.societyId },
    awaySettingSchema,
    'Could not load Away Mode settings.',
  );
}

export async function getAdminAwaySettings() {
  const access = await awayContext('away:manage');
  return callModuleRpc(
    access.context,
    'away_settings_get',
    { p_society_id: access.societyId },
    awaySettingSchema,
    'Could not load Away Mode settings.',
  );
}

export async function setAwaySettings(input: unknown, requestId: string) {
  const access = await awayContext('away:manage', requestId, true);
  const setting = parseModuleInput(awaySettingInputSchema, input);
  await callModuleRpc(
    access.context,
    'away_settings_set',
    {
      p_society_id: access.societyId,
      p_enabled: setting.enabled,
      p_expected_version: setting.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.number().int().positive(),
    'The Away setting changed.',
  );
}

export async function getAwaySchedules(unitId: string) {
  const access = await awayContext('away:own');
  return callModuleRpc(
    access.context,
    'away_schedules_get',
    {
      p_society_id: access.societyId,
      p_unit_id: parseModuleInput(z.uuid(), unitId),
    },
    z.array(awayScheduleSchema),
    'Could not load private Away schedules.',
  );
}

export async function saveAwaySchedule(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const schedule = parseModuleInput(awayScheduleInputSchema, input);
  return callModuleRpc(
    access.context,
    'away_schedule_save',
    {
      p_society_id: access.societyId,
      p_unit_id: schedule.unitId,
      p_repeat_kind: schedule.repeatKind,
      p_periods: schedule.periods,
      p_client_request_id: schedule.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.uuid(),
    'The Away schedule changed. Refresh the exact preview.',
  );
}

export async function reviewAwaySchedule(input: unknown) {
  const access = await awayContext('away:own');
  const review = parseModuleInput(awayScheduleReviewInputSchema, input);
  return callModuleRpc(
    access.context,
    'away_schedule_review',
    {
      p_society_id: access.societyId,
      p_unit_id: review.unitId,
      p_periods: review.periods,
    },
    awayScheduleReviewSchema,
    'Could not review the exact Away coverage.',
  );
}

export async function saveReviewedAwaySchedule(
  input: unknown,
  requestId: string,
) {
  const access = await awayContext('away:own', requestId, true);
  const schedule = parseModuleInput(awayReviewedScheduleInputSchema, input);
  return callModuleRpc(
    access.context,
    'away_schedule_save_reviewed',
    {
      p_society_id: access.societyId,
      p_unit_id: schedule.unitId,
      p_repeat_kind: schedule.repeatKind,
      p_periods: schedule.periods,
      p_review_purpose: schedule.reviewPurpose,
      p_preview_fingerprint: schedule.previewFingerprint,
      p_nobody_home_confirmed: schedule.nobodyHomeConfirmed,
      p_client_request_id: schedule.clientRequestId,
      p_request_id: access.context.requestId,
      p_source_decisions: schedule.sourceDecisions,
    },
    z.uuid(),
    'The reviewed Away schedule changed. Refresh the exact preview.',
  );
}

export async function reviewAwayScheduleEdit(input: unknown) {
  const access = await awayContext('away:own');
  const edit = parseModuleInput(
    awayScheduleEditInputSchema
      .pick({
        scheduleId: true,
        periodIds: true,
        periods: true,
      })
      .strict(),
    input,
  );
  return callModuleRpc(
    access.context,
    'away_schedule_edit_review',
    {
      p_society_id: access.societyId,
      p_schedule_id: edit.scheduleId,
      p_period_ids: edit.periodIds,
      p_periods: edit.periods,
    },
    awayScheduleReviewSchema,
    'Could not review the Away occurrence edit.',
  );
}

export async function saveAwayScheduleEdit(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const edit = parseModuleInput(awayScheduleEditInputSchema, input);
  await callModuleRpc(
    access.context,
    'away_schedule_edit_reviewed',
    {
      p_society_id: access.societyId,
      p_schedule_id: edit.scheduleId,
      p_period_ids: edit.periodIds,
      p_periods: edit.periods,
      p_preview_fingerprint: edit.previewFingerprint,
      p_expected_version: edit.expectedVersion,
      p_client_request_id: edit.clientRequestId,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The Away occurrence edit changed. Review it again.',
  );
}

export async function reviewAwayFlatReturn(unitId: string) {
  const access = await awayContext('away:own');
  return callModuleRpc(
    access.context,
    'away_flat_return_review',
    {
      p_society_id: access.societyId,
      p_unit_id: parseModuleInput(z.uuid(), unitId),
    },
    awayFlatReturnReviewSchema,
    'Could not review the flat-wide Away return.',
  );
}

export async function returnFromAllAway(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const returnInput = parseModuleInput(awayFlatReturnInputSchema, input);
  await callModuleRpc(
    access.context,
    'away_flat_return',
    {
      p_society_id: access.societyId,
      p_unit_id: returnInput.unitId,
      p_skip_future: returnInput.skipFuture,
      p_preview_fingerprint: returnInput.previewFingerprint,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'Away changed after the return review.',
  );
}

export async function cancelAwaySchedule(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const schedule = parseModuleInput(awayCancelInputSchema, input);
  await callModuleRpc(
    access.context,
    'away_cancel',
    {
      p_society_id: access.societyId,
      p_schedule_id: schedule.scheduleId,
      p_expected_version: schedule.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The Away schedule changed.',
  );
}

export async function returnFromAway(input: unknown, requestId: string) {
  const access = await awayContext('away:own', requestId, true);
  const schedule = parseModuleInput(awayReturnInputSchema, input);
  await callModuleRpc(
    access.context,
    'away_schedule_return',
    {
      p_society_id: access.societyId,
      p_schedule_id: schedule.scheduleId,
      p_ends_at: schedule.endsAt,
      p_expected_version: schedule.expectedVersion,
      p_request_id: access.context.requestId,
    },
    z.null(),
    'The return time changed. Refresh the current schedule.',
  );
}

export async function getAwayHomeStatus(unitIds: readonly string[]) {
  const setting = await getAwaySettings();
  if (!setting.enabled) return { enabled: false, current: false, next: null };
  const schedules = (
    await Promise.all(unitIds.map((unitId) => getAwaySchedules(unitId)))
  ).flat();
  const periods = schedules.flatMap((schedule) =>
    schedule.periods.filter((period) => Date.parse(period.endsAt) > Date.now()),
  );
  periods.sort(
    (left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt),
  );
  return {
    enabled: true,
    current: periods.some(
      (period) =>
        Date.parse(period.startsAt) <= Date.now() &&
        Date.parse(period.endsAt) > Date.now(),
    ),
    next: periods[0] ?? null,
  };
}
