// Validate P35 toolkit input and read models, and derive the advisory checklist, adoption and action-plan summaries.
import { z } from 'zod';
import { TOOLKIT_PRIORITIES } from './adoption-validation';
import {
  optionalDate,
  optionalText,
  optionalUuid,
  version,
} from './validation-shared';

export const ACTION_TASK_CATEGORIES = [
  'governance',
  'finance',
  'compliance',
  'operations',
  'communication',
  'technology',
  'safety',
] as const;
export type ActionTaskCategory = (typeof ACTION_TASK_CATEGORIES)[number];
export const ACTION_TASK_CATEGORY_LABELS: Readonly<
  Record<ActionTaskCategory, string>
> = {
  governance: 'Governance',
  finance: 'Finance',
  compliance: 'Compliance',
  operations: 'Operations',
  communication: 'Communication',
  technology: 'Technology',
  safety: 'Safety',
};

export const ACTION_TASK_STATUSES = [
  'not_started',
  'in_progress',
  'done',
  'blocked',
] as const;
export type ActionTaskStatus = (typeof ACTION_TASK_STATUSES)[number];
export const ACTION_TASK_STATUS_LABELS: Readonly<
  Record<ActionTaskStatus, string>
> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  done: 'Done',
  blocked: 'Work held up',
};

export const ACTION_TIMELINES = [
  'done',
  'overdue',
  'upcoming',
  'on_track',
] as const;
export type ActionTimeline = (typeof ACTION_TIMELINES)[number];

export const ACTION_PLAN_NAME_MAX = 120;
export const ACTION_PLAN_NOTES_MAX = 1000;
export const ACTION_TASK_TITLE_MAX = 300;
export const ACTION_TASK_DAY_MAX = 3650;
export const ACTION_TASK_LINK_MAX = 2048;
export const LINKED_ACTION_DONE_MESSAGE =
  'Complete the linked meeting action instead.';

export const actionPlanSaveInputSchema = z
  .object({
    planId: z.uuid().nullable(),
    name: z.string().trim().min(1, 'Name the plan.').max(ACTION_PLAN_NAME_MAX),
    startOn: z.iso.date('Choose a start date.'),
    notes: optionalText(ACTION_PLAN_NOTES_MAX),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid().nullable(),
  })
  .strict()
  .refine(
    (input) => (input.planId === null) === (input.expectedVersion === null),
    { path: ['expectedVersion'], message: 'Refresh the plan and retry.' },
  )
  .refine((input) => input.planId !== null || input.clientRequestId !== null, {
    path: ['clientRequestId'],
    message: 'Retry the request.',
  });
export type ActionPlanSaveInput = z.infer<typeof actionPlanSaveInputSchema>;

export const actionPlanArchiveInputSchema = z
  .object({
    planId: z.uuid(),
    archived: z.boolean(),
    expectedVersion: version,
  })
  .strict();

export const actionPlanSampleInputSchema = z
  .object({
    name: optionalText(ACTION_PLAN_NAME_MAX),
    startOn: optionalDate,
    clientRequestId: z.uuid(),
  })
  .strict();

export const actionTaskDeleteInputSchema = z
  .object({
    taskId: z.uuid(),
    expectedVersion: version,
    reason: z
      .string()
      .trim()
      .min(1, 'Enter a reason for removing this task.')
      .max(300),
  })
  .strict();

const taskDay = z.coerce
  .number('Enter a day number.')
  .int('Enter a whole day number.')
  .min(1, 'Days start at 1.')
  .max(ACTION_TASK_DAY_MAX, `Use a day up to ${ACTION_TASK_DAY_MAX}.`);

export const actionTaskSaveInputSchema = z
  .object({
    taskId: z.uuid().nullable(),
    planId: z.uuid(),
    title: z
      .string()
      .trim()
      .min(1, 'Describe the task.')
      .max(ACTION_TASK_TITLE_MAX),
    category: z.enum(ACTION_TASK_CATEGORIES, 'Choose a category.'),
    priority: z.enum(TOOLKIT_PRIORITIES, 'Choose a priority.'),
    ownerMembershipId: optionalUuid,
    startDay: taskDay,
    endDay: taskDay,
    status: z.enum(ACTION_TASK_STATUSES, 'Choose a status.'),
    progress: z.coerce
      .number('Enter progress from 0 to 100.')
      .int('Enter progress from 0 to 100.')
      .min(0, 'Enter progress from 0 to 100.')
      .max(100, 'Enter progress from 0 to 100.'),
    notes: optionalText(ACTION_PLAN_NOTES_MAX),
    evidenceUrl: optionalText(ACTION_TASK_LINK_MAX).refine(
      (value) => value === null || /^https?:\/\/\S+$/i.test(value),
      'Enter an evidence link starting with http:// or https://.',
    ),
    meetingActionItemId: optionalUuid,
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid().nullable(),
  })
  .strict()
  .refine((input) => input.endDay >= input.startDay, {
    path: ['endDay'],
    message: 'The end day must be on or after the start day.',
  })
  .refine((input) => !(input.meetingActionItemId && input.status === 'done'), {
    path: ['status'],
    message: LINKED_ACTION_DONE_MESSAGE,
  })
  .refine(
    (input) => (input.taskId === null) === (input.expectedVersion === null),
    { path: ['expectedVersion'], message: 'Refresh the task and retry.' },
  )
  .refine((input) => input.taskId !== null || input.clientRequestId !== null, {
    path: ['clientRequestId'],
    message: 'Retry the request.',
  });
export type ActionTaskSaveInput = z.infer<typeof actionTaskSaveInputSchema>;

const actionTaskSchema = z.object({
  id: z.uuid(),
  plan_id: z.uuid(),
  title: z.string(),
  category: z.enum(ACTION_TASK_CATEGORIES),
  priority: z.enum(TOOLKIT_PRIORITIES),
  owner_membership_id: z.uuid().nullable(),
  owner_name: z.string().nullable(),
  start_day: z.number().int(),
  end_day: z.number().int(),
  start_on: z.iso.date(),
  due_on: z.iso.date(),
  days_left: z.number().int(),
  status: z.enum(ACTION_TASK_STATUSES),
  progress: z.number().int().min(0).max(100),
  timeline: z.enum(ACTION_TIMELINES),
  notes: z.string().nullable(),
  evidence_url: z.string().nullable(),
  meeting_action: z
    .object({
      id: z.uuid(),
      meeting_id: z.uuid(),
      title: z.string(),
      status: z.enum(['open', 'done']),
      due_on: z.iso.date(),
    })
    .nullable(),
  version: version,
  updated_at: z.string(),
  updated_by_name: z.string().nullable(),
});
export type ActionTask = z.infer<typeof actionTaskSchema>;

const actionPlanSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  start_on: z.iso.date(),
  notes: z.string().nullable().optional(),
  archived_at: z.string().nullable(),
  version: version.optional(),
  created_at: z.string().optional(),
  created_by_name: z.string().nullable().optional(),
  updated_at: z.string().optional(),
  updated_by_name: z.string().nullable().optional(),
  tasks: z.array(actionTaskSchema),
});
export type ActionPlan = z.infer<typeof actionPlanSchema>;

export const actionPlansSchema = z.object({
  today: z.iso.date(),
  can_manage: z.boolean(),
  can_delete_tasks: z.boolean().default(false),
  plans: z.array(actionPlanSchema),
});
export type ActionPlansView = z.infer<typeof actionPlansSchema>;

export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const ACTION_PLAN_WINDOW_DAYS = 7;

export function actionPlanSummary(tasks: readonly ActionTask[], today: string) {
  const windowEnd = addDays(today, ACTION_PLAN_WINDOW_DAYS);
  const open = tasks.filter((task) => task.status !== 'done');
  return {
    total: tasks.length,
    completed: tasks.length - open.length,
    inProgress: tasks.filter((task) => task.status === 'in_progress').length,
    overdue: tasks.filter((task) => task.timeline === 'overdue').length,
    highPriorityOpen: open.filter((task) => task.priority === 'high').length,
    progressPercent: tasks.length
      ? Math.round(
          tasks.reduce((sum, task) => sum + task.progress, 0) / tasks.length,
        )
      : 0,
    nextSevenDays: open.filter(
      (task) => task.due_on >= today && task.due_on <= windowEnd,
    ).length,
  };
}

/** Groups tasks by the plan week in which they are due (week 1 = plan days 1–7). */
export function actionPlanWeeks(plan: Pick<ActionPlan, 'start_on' | 'tasks'>) {
  const weeks = new Map<number, ActionTask[]>();
  for (const task of plan.tasks) {
    const week = Math.ceil(task.end_day / 7);
    weeks.set(week, [...(weeks.get(week) ?? []), task]);
  }
  return [...weeks.entries()]
    .sort(([left], [right]) => left - right)
    .map(([week, tasks]) => ({
      week,
      from: addDays(plan.start_on, (week - 1) * 7),
      to: addDays(plan.start_on, week * 7 - 1),
      tasks,
    }));
}

// Owner and meeting-action pickers ---------------------------------------------

export type ToolkitMemberOption = {
  membershipId: string;
  label: string;
  manager: boolean;
};

export type MeetingActionOption = {
  id: string;
  label: string;
};
