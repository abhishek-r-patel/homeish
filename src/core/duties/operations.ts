// Authorise P69 Duty settings and eligible-person operations.
import 'server-only';
import { z } from 'zod';
import { createRequestId } from '../errors';
import { authorizeRequest } from '../permissions/authorize';
import { enforceRateLimit } from '../rate-limit';
import { parseModuleInput } from '../db/validated-rpc';
import { buildRequestContext } from '../tenancy/request-context';
import {
  changeDutyOccurrence,
  generateDutySchedule,
  previewDutySchedule,
  readDutyPeople,
  readDutyDetail,
  readDutyQueue,
  readDutySummary,
  exportDutySummary,
  readDutySettings,
  refreshDutyCover,
  saveDutyException,
  saveDutySeries,
  saveDutySettings,
  previewDutySource,
  reconcileDutySource,
  saveDutySourceRule,
  readDutySourceRules,
  readDutyInspectionRechecks,
} from './queries';
import {
  dutyExceptionInputSchema,
  dutyChangeInputSchema,
  dutyScheduleSchema,
  dutySeriesInputSchema,
  dutySettingsInputSchema,
  dutySourcePreviewInputSchema,
  dutySourceRuleInputSchema,
} from './schemas';

export async function getDutySettings(requestId = createRequestId()) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:overview',
  });
  return readDutySettings(context);
}

export async function getDutyPeople(requestId = createRequestId()) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:manage',
  });
  return readDutyPeople(context);
}

export async function updateDutySettings(
  input: unknown,
  requestId = createRequestId(),
) {
  const values = parseModuleInput(dutySettingsInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:manage',
    write: true,
  });
  await enforceRateLimit(
    'otherWritesUserMinute',
    context.userId,
    context.requestId,
  );
  return saveDutySettings(context, values);
}

export async function previewDutyDates(
  input: unknown,
  requestId = createRequestId(),
) {
  const schedule = parseModuleInput(dutyScheduleSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:manage',
  });
  return previewDutySchedule(context, schedule);
}

export async function createOrUpdateDuty(
  input: unknown,
  requestId = createRequestId(),
) {
  const values = parseModuleInput(dutySeriesInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:manage',
    write: true,
  });
  await enforceRateLimit(
    'otherWritesUserMinute',
    context.userId,
    context.requestId,
  );
  return saveDutySeries(context, values);
}

export async function createDutyException(
  input: unknown,
  requestId = createRequestId(),
) {
  const values = parseModuleInput(dutyExceptionInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:manage',
    write: true,
  });
  await enforceRateLimit(
    'otherWritesUserMinute',
    context.userId,
    context.requestId,
  );
  return saveDutyException(context, values);
}

export async function refreshDutySchedule(requestId = createRequestId()) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:manage',
    write: true,
  });
  await enforceRateLimit(
    'otherWritesUserMinute',
    context.userId,
    context.requestId,
  );
  return generateDutySchedule(context);
}

export async function changeDuty(
  input: unknown,
  requestId = createRequestId(),
) {
  const values = parseModuleInput(dutyChangeInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:work',
    write: true,
  });
  await enforceRateLimit(
    'otherWritesUserMinute',
    context.userId,
    context.requestId,
  );
  return changeDutyOccurrence(context, values);
}

export async function refreshAutomaticCover(requestId = createRequestId()) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:manage',
    write: true,
  });
  await enforceRateLimit(
    'otherWritesUserMinute',
    context.userId,
    context.requestId,
  );
  return refreshDutyCover(context);
}

export async function previewDutySourceMatches(
  input: unknown,
  requestId = createRequestId(),
) {
  const values = parseModuleInput(dutySourcePreviewInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:manage',
  });
  return previewDutySource(context, values);
}

export async function saveDutyConnection(
  input: unknown,
  requestId = createRequestId(),
) {
  const values = parseModuleInput(dutySourceRuleInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:manage',
    write: true,
  });
  await enforceRateLimit(
    'otherWritesUserMinute',
    context.userId,
    context.requestId,
  );
  return saveDutySourceRule(context, values);
}

export async function refreshDutyConnection(
  sourceKind: unknown,
  requestId = createRequestId(),
) {
  const kind = parseModuleInput(
    dutySourcePreviewInputSchema.pick({ sourceKind: true }),
    { sourceKind },
  ).sourceKind;
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:manage',
    write: true,
  });
  return reconcileDutySource(context, kind);
}

export async function getDutyWorkspace(
  queue:
    | 'today'
    | 'upcoming'
    | 'review'
    | 'exceptions'
    | 'history'
    | 'my_shift' = 'today',
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:work',
  });
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const through = new Date(`${today}T00:00:00Z`);
  through.setUTCDate(through.getUTCDate() + 29);
  const throughDay = through.toISOString().slice(0, 10);
  const [settings, items, people, sourceRules, inspectionRechecks] =
    await Promise.all([
      readDutySettings(context),
      readDutyQueue(context, queue, today, throughDay),
      context.roles.includes('admin')
        ? readDutyPeople(context)
        : Promise.resolve([]),
      context.roles.includes('admin')
        ? readDutySourceRules(context)
        : Promise.resolve([]),
      readDutyInspectionRechecks(context),
    ]);
  const rechecks = new Map(
    inspectionRechecks.map((recheck) => [recheck.occurrence_id, recheck]),
  );
  const scopedItems = items
    .map((item) => {
      const recheck = rechecks.get(item.id);
      return recheck
        ? {
            ...item,
            can_review:
              item.can_review &&
              (recheck.status === 'pass' || item.state !== 'submitted'),
          }
        : item;
    })
    .filter((item) => queue !== 'review' || item.can_review);
  return {
    settings,
    items: scopedItems,
    people,
    canManage: context.roles.includes('admin'),
    canReview:
      context.roles.includes('admin') || context.roles.includes('committee'),
    sourceAvailability: {
      inspection: context.enabledModules.has('service_request'),
      contract: context.enabledModules.has('amc'),
      inventory: context.enabledModules.has('housekeeping'),
    },
    sourceRules,
  };
}

export async function getDutyDetail(
  occurrenceId: string,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:work',
  });
  const [detail, inspections] = await Promise.all([
    readDutyDetail(context, occurrenceId),
    readDutyInspectionRechecks(context),
  ]);
  const inspection = inspections.find(
    (item) => item.occurrence_id === occurrenceId,
  );
  return {
    ...detail,
    can_review:
      detail.can_review &&
      (!inspection ||
        inspection.status === 'pass' ||
        detail.state !== 'submitted'),
    inspection_recheck: inspection
      ? {
          status: inspection.status,
          due_at: inspection.due_at,
          late: inspection.late,
          issue_id: inspection.issue_id,
          linked_staff: inspection.linked_staff,
        }
      : null,
  };
}

export async function getDutyCalendar(
  from: string,
  through: string,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:overview',
  });
  const settings = await readDutySettings(context);
  if (!settings.enabled) return [];
  const rows = await readDutyQueue(context, 'upcoming', from, through, 100);
  return rows.map((row) => ({
    source: 'duty' as const,
    item_id: row.id,
    title: row.title,
    occurs_at: row.due_at,
    href: `/admin/duties?queue=upcoming&duty=${row.id}`,
  }));
}

function localDayDate(offset: number) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const value = new Date(`${parts}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}

export async function getDutySummary(requestId = createRequestId()) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:overview',
  });
  return readDutySummary(context, localDayDate(-29), localDayDate(0));
}

export async function getDutyExport(
  from: string,
  through: string,
  requestId = createRequestId(),
) {
  const range = parseModuleInput(
    z.object({
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      through: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    { from, through },
  );
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'core',
    permission: 'duties:export',
    write: true,
  });
  await enforceRateLimit(
    'exportsUserHourly',
    context.userId,
    context.requestId,
  );
  return exportDutySummary(context, range.from, range.through);
}
