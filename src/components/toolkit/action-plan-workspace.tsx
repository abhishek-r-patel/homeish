// Committee action-plan workspace (plans, tasks, weekly timeline, summaries) and the read-only "My tasks" view.
'use client';
import { Button } from '@/components/ui/button';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card, StatTile } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { SegmentedControl } from '@/components/ui/tabs';
import { TextInput } from '@/components/ui/text-input';
import {
  ACTION_PLAN_NAME_MAX,
  ACTION_PLAN_NOTES_MAX,
  actionPlanArchiveInputSchema,
  actionPlanSampleInputSchema,
  actionPlanSaveInputSchema,
  actionPlanSummary,
  type ActionPlan,
  type ActionPlansView,
  type MeetingActionOption,
  type ToolkitMemberOption,
} from '@/core/toolkit/action-plan-validation';
import { useState } from 'react';
import { useToolkitDates } from './shared';

import { TaskForm, TaskItem, WeeklyTimeline } from './action-plan-tasks';
import { VIEW_OPTIONS, type ActionPlanActions } from './action-plans';

export function savedPlanId(data: unknown) {
  return typeof data === 'object' &&
    data !== null &&
    'planId' in data &&
    typeof data.planId === 'string'
    ? data.planId
    : null;
}

export function ActionPlansWorkspace({
  view,
  members,
  meetingActions,
  actions,
  showArchived,
  archivedHref,
  activeHref,
}: {
  view: ActionPlansView;
  members: readonly ToolkitMemberOption[];
  meetingActions: readonly MeetingActionOption[];
  actions: ActionPlanActions;
  showArchived: boolean;
  archivedHref: string;
  activeHref: string;
}) {
  const { translate: t } = useUiTranslator();
  const [selectedId, setSelectedId] = useState<string | null>(
    view.plans.find((plan) => plan.archived_at === null)?.id ??
      view.plans[0]?.id ??
      null,
  );
  const [creating, setCreating] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const selected =
    view.plans.find((plan) => plan.id === selectedId) ?? view.plans[0] ?? null;
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Action Plans')}</h1>
        <p className="text-ink-muted">
          {t(
            'Plan committee work as dated tasks with owners, track progress week by week and spot overdue items.',
          )}
        </p>
      </header>
      {savedMessage ? <Banner tone="success">{t(savedMessage)}</Banner> : null}
      {!view.can_manage ? (
        <Banner tone="info">
          {t('Plans are read-only while the society cannot be changed.')}
        </Banner>
      ) : null}
      <div className="flex flex-wrap items-center gap-space-3">
        {view.can_manage ? (
          <Button
            variant={creating ? 'secondary' : 'primary'}
            onClick={() => setCreating((value) => !value)}
          >
            {creating ? t('Close') : t('New Plan')}
          </Button>
        ) : null}
        <a
          className="text-body text-brand underline"
          href={showArchived ? activeHref : archivedHref}
        >
          {showArchived ? t('Hide Archived Plans') : t('Show Archived Plans')}
        </a>
      </div>
      {creating && view.can_manage ? (
        <NewPlanForms
          today={view.today}
          actions={actions}
          onCreated={(planId, message) => {
            setCreating(false);
            setSavedMessage(message ?? 'Plan saved.');
            if (planId) setSelectedId(planId);
          }}
        />
      ) : null}
      {selected === null ? (
        <EmptyState
          title={t('No Action Plans Yet')}
          description={
            view.can_manage
              ? t('Create a blank plan or start from the sample plan.')
              : t('Plans appear here once the committee adds them.')
          }
        />
      ) : (
        <>
          {view.plans.length > 1 ? (
            <SelectInput
              id="action-plan-select"
              label={t('Plan')}
              value={selected.id}
              onChange={(event) => setSelectedId(event.target.value)}
              options={view.plans.map((plan) => ({
                value: plan.id,
                label: plan.archived_at
                  ? `${plan.name} · ${t('Archived')}`
                  : plan.name,
              }))}
            />
          ) : null}
          <PlanDetail
            key={selected.id}
            plan={selected}
            today={view.today}
            canManage={view.can_manage}
            canDeleteTasks={view.can_delete_tasks}
            onSaved={setSavedMessage}
            members={members}
            meetingActions={meetingActions}
            actions={actions}
          />
        </>
      )}
    </section>
  );
}

export function NewPlanForms({
  today,
  actions,
  onCreated,
}: {
  today: string;
  actions: ActionPlanActions;
  onCreated: (planId: string | null, message?: string) => void;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <div className="grid min-w-0 gap-space-4 large:grid-cols-2">
      <Card title={t('Blank Plan')}>
        <ModuleActionForm
          action={actions.savePlan}
          submitLabel={t('Create Plan')}
          idempotent
          onSaved={(data, message) => onCreated(savedPlanId(data), message)}
          input={(form, clientRequestId) =>
            actionPlanSaveInputSchema.parse({
              planId: null,
              name: String(form.get('name') ?? ''),
              startOn: String(form.get('startOn') ?? ''),
              notes: String(form.get('notes') ?? ''),
              expectedVersion: null,
              clientRequestId,
            })
          }
        >
          <TextInput
            id="new-plan-name"
            name="name"
            label={t('Plan Name')}
            maxLength={ACTION_PLAN_NAME_MAX}
            required
          />
          <TextInput
            id="new-plan-start"
            name="startOn"
            type="date"
            label={t('Start Date')}
            defaultValue={today}
            required
          />
          <TextAreaInput
            id="new-plan-notes"
            name="notes"
            label={t('Notes')}
            maxLength={ACTION_PLAN_NOTES_MAX}
          />
        </ModuleActionForm>
      </Card>
      <Card title={t('From the Sample Plan')}>
        <p className="text-caption text-ink-muted">
          {t(
            'Copies a starter 90-day plan with suggested tasks. Owners stay empty until you assign them.',
          )}
        </p>
        <ModuleActionForm
          action={actions.createSamplePlan}
          submitLabel={t('Create from Sample')}
          idempotent
          onSaved={(data, message) => onCreated(savedPlanId(data), message)}
          input={(form, clientRequestId) =>
            actionPlanSampleInputSchema.parse({
              name: String(form.get('name') ?? ''),
              startOn: String(form.get('startOn') ?? ''),
              clientRequestId,
            })
          }
        >
          <TextInput
            id="sample-plan-name"
            name="name"
            label={t('Plan Name')}
            helpText={t('Leave blank to use the sample name.')}
            maxLength={ACTION_PLAN_NAME_MAX}
          />
          <TextInput
            id="sample-plan-start"
            name="startOn"
            type="date"
            label={t('Start Date')}
            defaultValue={today}
          />
        </ModuleActionForm>
      </Card>
    </div>
  );
}

export function PlanDetail({
  plan,
  today,
  canManage,
  canDeleteTasks,
  onSaved,
  members,
  meetingActions,
  actions,
}: {
  plan: ActionPlan;
  today: string;
  canManage: boolean;
  canDeleteTasks: boolean;
  onSaved: (message: string) => void;
  members: readonly ToolkitMemberOption[];
  meetingActions: readonly MeetingActionOption[];
  actions: ActionPlanActions;
}) {
  const { translate: t } = useUiTranslator();
  const dates = useToolkitDates();
  const [mode, setMode] = useState<string>('tasks');
  const [editingPlan, setEditingPlan] = useState(false);
  const [addingTask, setAddingTask] = useState(false);
  const archived = plan.archived_at !== null;
  const editable = canManage && !archived;
  const summary = actionPlanSummary(plan.tasks, today);
  return (
    <article className="grid min-w-0 gap-space-4" aria-label={plan.name}>
      <div className="grid gap-space-1">
        <h2 className="text-heading font-semibold">{plan.name}</h2>
        <p className="text-caption text-ink-muted">
          {t('Starts {date}', { date: dates.date(plan.start_on) })}
          {plan.updated_by_name && plan.updated_at
            ? ` · ${t('Last updated by {name} on {date}', {
                name: plan.updated_by_name,
                date: dates.date(plan.updated_at.slice(0, 10)),
              })}`
            : ''}
        </p>
        {plan.notes ? (
          <p className="whitespace-pre-line">{plan.notes}</p>
        ) : null}
      </div>
      {archived ? (
        <Banner tone="neutral">
          {t('This plan is archived. Restore it to change its tasks.')}
        </Banner>
      ) : null}
      {canManage && plan.version !== undefined ? (
        <div className="flex flex-wrap items-start gap-space-3">
          {editable ? (
            <Button
              variant="secondary"
              onClick={() => setEditingPlan((value) => !value)}
            >
              {editingPlan ? t('Close') : t('Edit Plan')}
            </Button>
          ) : null}
          <ModuleActionForm
            action={actions.setPlanArchived}
            submitLabel={archived ? t('Unarchive') : t('Archive')}
            confirmMessage={
              archived
                ? t('Restore this plan?')
                : t('Archive this plan? Its tasks stay saved but read-only.')
            }
            confirmVariant={archived ? 'primary' : 'destructive'}
            input={() =>
              actionPlanArchiveInputSchema.parse({
                planId: plan.id,
                archived: !archived,
                expectedVersion: plan.version,
              })
            }
          >
            {null}
          </ModuleActionForm>
        </div>
      ) : null}
      {editingPlan && editable ? (
        <Card title={t('Edit Plan')}>
          <ModuleActionForm
            action={actions.savePlan}
            submitLabel={t('Save Plan')}
            onSaved={(_data, message) => {
              onSaved(message ?? 'Plan saved.');
              setEditingPlan(false);
            }}
            input={(form) =>
              actionPlanSaveInputSchema.parse({
                planId: plan.id,
                name: String(form.get('name') ?? ''),
                startOn: String(form.get('startOn') ?? ''),
                notes: String(form.get('notes') ?? ''),
                expectedVersion: plan.version ?? null,
                clientRequestId: null,
              })
            }
          >
            <TextInput
              id={`plan-${plan.id}-name`}
              name="name"
              label={t('Plan Name')}
              maxLength={ACTION_PLAN_NAME_MAX}
              defaultValue={plan.name}
              required
            />
            <TextInput
              id={`plan-${plan.id}-start`}
              name="startOn"
              type="date"
              label={t('Start Date')}
              helpText={t('Task dates move with the start date.')}
              defaultValue={plan.start_on}
              required
            />
            <TextAreaInput
              id={`plan-${plan.id}-notes`}
              name="notes"
              label={t('Notes')}
              maxLength={ACTION_PLAN_NOTES_MAX}
              defaultValue={plan.notes ?? ''}
            />
          </ModuleActionForm>
        </Card>
      ) : null}
      <div className="grid min-w-0 gap-space-3 medium:grid-cols-2 large:grid-cols-4">
        <StatTile label={t('Total')} value={summary.total} />
        <StatTile label={t('Completed')} value={summary.completed} />
        <StatTile label={t('In Progress')} value={summary.inProgress} />
        <StatTile label={t('Overdue')} value={summary.overdue} />
        <StatTile
          label={t('High Priority Open')}
          value={summary.highPriorityOpen}
        />
        <StatTile
          label={t('Overall Progress')}
          value={`${summary.progressPercent}%`}
        />
        <StatTile
          label={t('Due in Next 7 Days')}
          value={summary.nextSevenDays}
        />
      </div>
      {editable ? (
        <div>
          <Button
            variant={addingTask ? 'secondary' : 'primary'}
            onClick={() => setAddingTask((value) => !value)}
          >
            {addingTask ? t('Close') : t('Add Task')}
          </Button>
        </div>
      ) : null}
      {addingTask && editable ? (
        <Card title={t('Add Task')}>
          <TaskForm
            planId={plan.id}
            task={null}
            members={members}
            meetingActions={meetingActions}
            action={actions.saveTask}
            onSaved={() => {
              onSaved('Task saved.');
              setAddingTask(false);
            }}
          />
        </Card>
      ) : null}
      <SegmentedControl
        label={t('Task View')}
        value={mode}
        onChange={setMode}
        options={VIEW_OPTIONS}
      />
      {plan.tasks.length === 0 ? (
        <EmptyState
          title={t('No Tasks in This Plan')}
          description={
            editable
              ? t('Add the first task to start tracking progress.')
              : t('Tasks appear here once they are added.')
          }
        />
      ) : mode === 'timeline' ? (
        <WeeklyTimeline plan={plan} />
      ) : (
        <ul className="grid min-w-0 gap-space-3">
          {plan.tasks.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              editable={editable}
              members={members}
              meetingActions={meetingActions}
              action={actions.saveTask}
              deleteAction={
                canDeleteTasks && editable ? actions.deleteTask : undefined
              }
              onSaved={onSaved}
            />
          ))}
        </ul>
      )}
    </article>
  );
}
