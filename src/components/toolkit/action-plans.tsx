// Committee action-plan workspace (plans, tasks, weekly timeline, summaries) and the read-only "My tasks" view.
'use client';

import { TaskItem } from './action-plan-tasks';

import { EmptyState } from '@/components/ui/feedback';

import { useUiTranslator } from '@/components/ui/language';

import { type ModuleFormAction } from '@/components/ui/module-action-form';

import { type ActionPlansView } from '@/core/toolkit/action-plan-validation';

export type ActionPlanActions = {
  savePlan: ModuleFormAction;
  setPlanArchived: ModuleFormAction;
  createSamplePlan: ModuleFormAction;
  saveTask: ModuleFormAction;
  deleteTask?: ModuleFormAction;
};

export const VIEW_OPTIONS = [
  { id: 'tasks', label: 'Tasks' },
  { id: 'timeline', label: 'Weekly timeline' },
] as const;

export function MyTasksView({ view }: { view: ActionPlansView }) {
  const { translate: t } = useUiTranslator();
  const plans = view.plans.filter((plan) => plan.tasks.length > 0);
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('My tasks')}</h1>
        <p className="text-ink-muted">
          {t(
            'Committee action-plan tasks assigned to you. Ask a committee member to update their status.',
          )}
        </p>
      </header>
      {plans.length === 0 ? (
        <EmptyState
          title={t('No tasks assigned to you')}
          description={t(
            'When the committee assigns you an action-plan task, it appears here.',
          )}
        />
      ) : (
        plans.map((plan) => (
          <section
            key={plan.id}
            className="grid min-w-0 gap-space-3"
            aria-label={plan.name}
          >
            <h2 className="text-heading font-semibold">{plan.name}</h2>
            <ul className="grid min-w-0 gap-space-3">
              {plan.tasks.map((task) => (
                <TaskItem
                  key={task.id}
                  task={task}
                  editable={false}
                  members={[]}
                  meetingActions={[]}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </section>
  );
}
