// Committee action-plan workspace (plans, tasks, weekly timeline, summaries) and the read-only "My tasks" view.
'use client';
import { Button } from '@/components/ui/button';
import { ActionMenu } from '@/components/ui/action-menu';
import { StatusChip } from '@/components/ui/data-display';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  ACTION_PLAN_NOTES_MAX,
  ACTION_TASK_CATEGORIES,
  ACTION_TASK_CATEGORY_LABELS,
  ACTION_TASK_DAY_MAX,
  ACTION_TASK_LINK_MAX,
  ACTION_TASK_STATUSES,
  ACTION_TASK_STATUS_LABELS,
  ACTION_TASK_TITLE_MAX,
  LINKED_ACTION_DONE_MESSAGE,
  actionPlanWeeks,
  actionTaskDeleteInputSchema,
  actionTaskSaveInputSchema,
  type ActionPlan,
  type ActionTask,
  type MeetingActionOption,
  type ToolkitMemberOption,
} from '@/core/toolkit/action-plan-validation';
import {
  PRIORITY_LABELS,
  TOOLKIT_PRIORITIES,
} from '@/core/toolkit/adoption-validation';
import { NOT_ADDED } from '@/core/toolkit/profile-validation';
import { useId, useState } from 'react';
import { useToolkitDates } from './shared';

export function WeeklyTimeline({ plan }: { plan: ActionPlan }) {
  const { translate: t } = useUiTranslator();
  const dates = useToolkitDates();
  return (
    <ol className="grid min-w-0 gap-space-3" aria-label={t('Weekly timeline')}>
      {actionPlanWeeks(plan).map((week) => (
        <li
          key={week.week}
          className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-4"
        >
          <h3 className="text-body-strong">
            {t('Week {week}', { week: week.week })}
            <span className="text-caption font-normal text-ink-muted">
              {` · ${dates.date(week.from)} – ${dates.date(week.to)}`}
            </span>
          </h3>
          <ul className="grid gap-space-2">
            {week.tasks.map((task) => (
              <li
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-space-2"
              >
                <span>
                  {task.title}
                  <span className="text-caption text-ink-muted">
                    {` · ${t('Due {date}', { date: dates.date(task.due_on) })} · ${task.progress}%`}
                  </span>
                </span>
                <StatusChip status={`action_task.${task.timeline}`} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

export function TaskItem({
  task,
  editable,
  members,
  meetingActions,
  action,
  deleteAction,
  onSaved,
}: {
  task: ActionTask;
  editable: boolean;
  members: readonly ToolkitMemberOption[];
  meetingActions: readonly MeetingActionOption[];
  action?: ModuleFormAction;
  deleteAction?: ModuleFormAction;
  onSaved?: (message: string) => void;
}) {
  const { translate: t } = useUiTranslator();
  const dates = useToolkitDates();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removePending, setRemovePending] = useState(false);
  const hasActionsMenu = Boolean(editable && action && deleteAction);
  return (
    <li
      className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-4"
      aria-label={task.title}
    >
      <div className="flex flex-wrap items-start justify-between gap-space-2">
        <h3 className="text-body-strong">{task.title}</h3>
        <StatusChip status={`action_task.${task.timeline}`} />
      </div>
      <dl className="grid min-w-0 gap-space-1 medium:grid-cols-2">
        <div>
          <dt className="text-caption text-ink-muted">{t('Category')}</dt>
          <dd>{t(ACTION_TASK_CATEGORY_LABELS[task.category])}</dd>
        </div>
        <div>
          <dt className="text-caption text-ink-muted">{t('Priority')}</dt>
          <dd>{t(PRIORITY_LABELS[task.priority])}</dd>
        </div>
        <div>
          <dt className="text-caption text-ink-muted">
            {t('Responsible person')}
          </dt>
          <dd>{task.owner_name ?? t('Not assigned')}</dd>
        </div>
        <div>
          <dt className="text-caption text-ink-muted">{t('Dates')}</dt>
          <dd>
            {`${dates.date(task.start_on)} – ${dates.date(task.due_on)}`}
            <span className="text-caption text-ink-muted">
              {` · ${t('Days {start}–{end}', {
                start: task.start_day,
                end: task.end_day,
              })}`}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-caption text-ink-muted">{t('Status')}</dt>
          <dd>{t(ACTION_TASK_STATUS_LABELS[task.status])}</dd>
        </div>
        <div>
          <dt className="text-caption text-ink-muted">{t('Progress')}</dt>
          <dd>{`${task.progress}%`}</dd>
        </div>
        {task.notes ? (
          <div className="medium:col-span-2">
            <dt className="text-caption text-ink-muted">{t('Notes')}</dt>
            <dd className="whitespace-pre-line">{task.notes}</dd>
          </div>
        ) : null}
        <div className="medium:col-span-2">
          <dt className="text-caption text-ink-muted">{t('Evidence link')}</dt>
          <dd>
            {task.evidence_url ? (
              <a
                className="text-brand underline"
                href={task.evidence_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {task.evidence_url}
              </a>
            ) : (
              t(NOT_ADDED)
            )}
          </dd>
        </div>
        {task.meeting_action ? (
          <div className="medium:col-span-2">
            <dt className="text-caption text-ink-muted">
              {t('Linked meeting action')}
            </dt>
            <dd>
              {task.meeting_action.title}
              {task.status !== 'done' ? (
                <span className="block text-caption text-ink-muted">
                  {t(LINKED_ACTION_DONE_MESSAGE)}
                </span>
              ) : null}
            </dd>
          </div>
        ) : null}
      </dl>
      {hasActionsMenu && !editing ? (
        <div className="flex justify-end">
          <ActionMenu
            disabled={removePending}
            items={[
              {
                id: `edit-${task.id}`,
                label: t('Edit task'),
                onSelect: () => setEditing(true),
              },
              {
                destructive: true,
                formId: `remove-${task.id}`,
                label: t('Remove task'),
              },
            ]}
            name={task.title}
          />
          <ModuleActionForm
            action={deleteAction!}
            submitLabel={t('Remove task')}
            confirmMessage={t(
              'Remove this task? Its history is retained and any linked meeting action stays unchanged.',
            )}
            confirmReason={{
              field: 'reason',
              label: t('Reason for removal'),
              maxLength: 300,
            }}
            formId={`remove-${task.id}`}
            hideSubmitButton
            onPendingChange={setRemovePending}
            onSaved={(_data, message) => {
              onSaved?.(message ?? 'Task removed. Its history is retained.');
            }}
            input={(form) =>
              actionTaskDeleteInputSchema.parse({
                taskId: task.id,
                expectedVersion: task.version,
                reason: String(form.get('reason') ?? ''),
              })
            }
          >
            {null}
          </ModuleActionForm>
        </div>
      ) : null}
      {editable && action && (!hasActionsMenu || editing) ? (
        editing ? (
          <div className="grid gap-space-3">
            <TaskForm
              planId={task.plan_id}
              task={task}
              members={members}
              meetingActions={meetingActions}
              action={action}
              onSaved={() => {
                onSaved?.('Task saved.');
                setEditing(false);
              }}
            />
            <Button variant="secondary" onClick={() => setEditing(false)}>
              {t('Close')}
            </Button>
          </div>
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              {t('Edit task')}
            </Button>
          </div>
        )
      ) : null}
      {deleteAction && !hasActionsMenu ? (
        removing ? (
          <ModuleActionForm
            action={deleteAction}
            submitLabel={t('Remove task')}
            confirmMessage={t(
              'Remove this task? Its history is retained and any linked meeting action stays unchanged.',
            )}
            confirmReason={{
              field: 'reason',
              label: t('Reason for removal'),
              maxLength: 300,
            }}
            onSaved={(_data, message) => {
              onSaved?.(message ?? 'Task removed. Its history is retained.');
              setRemoving(false);
            }}
            input={(form) =>
              actionTaskDeleteInputSchema.parse({
                taskId: task.id,
                expectedVersion: task.version,
                reason: String(form.get('reason') ?? ''),
              })
            }
          >
            <Button variant="secondary" onClick={() => setRemoving(false)}>
              {t('Cancel')}
            </Button>
          </ModuleActionForm>
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setRemoving(true)}>
              {t('Remove task')}
            </Button>
          </div>
        )
      ) : null}
    </li>
  );
}

export function TaskForm({
  planId,
  task,
  members,
  meetingActions,
  action,
  onSaved,
}: {
  planId: string;
  task: ActionTask | null;
  members: readonly ToolkitMemberOption[];
  meetingActions: readonly MeetingActionOption[];
  action: ModuleFormAction;
  onSaved: () => void;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [linkedActionId, setLinkedActionId] = useState(
    task?.meeting_action?.id ?? '',
  );
  const [status, setStatus] = useState<string>(task?.status ?? 'not_started');
  const ownerOptions =
    task?.owner_membership_id &&
    !members.some((member) => member.membershipId === task.owner_membership_id)
      ? [
          ...members,
          {
            membershipId: task.owner_membership_id,
            label: task.owner_name ?? t('Former member'),
            manager: false,
          },
        ]
      : members;
  const actionOptions =
    task?.meeting_action &&
    !meetingActions.some((item) => item.id === task.meeting_action?.id)
      ? [
          ...meetingActions,
          { id: task.meeting_action.id, label: task.meeting_action.title },
        ]
      : meetingActions;
  const linked = linkedActionId !== '';
  return (
    <ModuleActionForm
      action={action}
      submitLabel={task ? t('Save task') : t('Add task')}
      idempotent={task === null}
      onSaved={onSaved}
      input={(form, clientRequestId) =>
        actionTaskSaveInputSchema.parse({
          taskId: task?.id ?? null,
          planId,
          title: String(form.get('title') ?? ''),
          category: form.get('category'),
          priority: form.get('priority'),
          ownerMembershipId: String(form.get('owner') ?? ''),
          startDay: String(form.get('startDay') ?? ''),
          endDay: String(form.get('endDay') ?? ''),
          status,
          progress: String(form.get('progress') ?? ''),
          notes: String(form.get('notes') ?? ''),
          evidenceUrl: String(form.get('evidenceUrl') ?? ''),
          meetingActionItemId: linkedActionId,
          expectedVersion: task?.version ?? null,
          clientRequestId,
        })
      }
    >
      <TextInput
        id={`${id}-title`}
        name="title"
        label={t('Title')}
        maxLength={ACTION_TASK_TITLE_MAX}
        defaultValue={task?.title ?? ''}
        required
      />
      <SelectInput
        id={`${id}-category`}
        name="category"
        label={t('Category')}
        defaultValue={task?.category ?? 'governance'}
        options={ACTION_TASK_CATEGORIES.map((value) => ({
          value,
          label: t(ACTION_TASK_CATEGORY_LABELS[value]),
        }))}
      />
      <SelectInput
        id={`${id}-priority`}
        name="priority"
        label={t('Priority')}
        defaultValue={task?.priority ?? 'medium'}
        options={TOOLKIT_PRIORITIES.map((value) => ({
          value,
          label: t(PRIORITY_LABELS[value]),
        }))}
      />
      <SelectInput
        id={`${id}-owner`}
        name="owner"
        label={t('Responsible person')}
        helpText={t('Any active member. They are notified when assigned.')}
        defaultValue={task?.owner_membership_id ?? ''}
        options={[
          { value: '', label: t('Not assigned') },
          ...ownerOptions.map((member) => ({
            value: member.membershipId,
            label: member.label,
          })),
        ]}
      />
      <div className="grid gap-space-3 medium:grid-cols-2">
        <TextInput
          id={`${id}-start`}
          name="startDay"
          type="number"
          inputMode="numeric"
          min={1}
          max={ACTION_TASK_DAY_MAX}
          label={t('Start day')}
          helpText={t('Day 1 is the plan start date.')}
          defaultValue={task?.start_day ?? 1}
          required
        />
        <TextInput
          id={`${id}-end`}
          name="endDay"
          type="number"
          inputMode="numeric"
          min={1}
          max={ACTION_TASK_DAY_MAX}
          label={t('End day')}
          defaultValue={task?.end_day ?? 7}
          required
        />
      </div>
      <SelectInput
        id={`${id}-meeting-action`}
        label={t('Linked meeting action')}
        helpText={t('Optional. Linked tasks are completed from the meeting.')}
        value={linkedActionId}
        onChange={(event) => {
          setLinkedActionId(event.target.value);
          if (event.target.value !== '' && status === 'done') {
            setStatus('in_progress');
          }
        }}
        options={[
          { value: '', label: t('None') },
          ...actionOptions.map((item) => ({
            value: item.id,
            label: item.label,
          })),
        ]}
      />
      <SelectInput
        id={`${id}-status`}
        label={t('Status')}
        helpText={linked ? t(LINKED_ACTION_DONE_MESSAGE) : undefined}
        value={status}
        onChange={(event) => setStatus(event.target.value)}
        options={ACTION_TASK_STATUSES.map((value) => ({
          value,
          label: t(ACTION_TASK_STATUS_LABELS[value]),
          disabled: linked && value === 'done',
        }))}
      />
      <TextInput
        id={`${id}-progress`}
        name="progress"
        type="number"
        inputMode="numeric"
        min={0}
        max={100}
        label={t('Progress (%)')}
        defaultValue={task?.progress ?? 0}
        required
      />
      <TextAreaInput
        id={`${id}-notes`}
        name="notes"
        label={t('Notes')}
        maxLength={ACTION_PLAN_NOTES_MAX}
        defaultValue={task?.notes ?? ''}
      />
      <TextInput
        id={`${id}-evidence`}
        name="evidenceUrl"
        type="url"
        label={t('Evidence link')}
        helpText={t('Optional link to a document or photo album.')}
        maxLength={ACTION_TASK_LINK_MAX}
        defaultValue={task?.evidence_url ?? ''}
      />
    </ModuleActionForm>
  );
}
