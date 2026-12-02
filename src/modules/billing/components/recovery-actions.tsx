// Record internal recovery follow-ups without sending messages or notices.
'use client';

import { saveBillingRecoveryActionAction } from '@/app/(admin)/admin/billing/actions';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-time-inputs';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { SelectInput, type SelectOption } from '@/components/ui/select-input';
import type {
  BillingRecoveryAction,
  BillingRecoveryAdmin,
} from '@/modules/billing/schemas/recovery-validation';
import { useState, type FormEvent } from 'react';
import { ActionResult, useBillingAction } from './action-state';
import { billingDate } from './presentation';

type UnitOption = { id: string; number: string };

const ACTION_TYPES = [
  ['phone_call', 'Phone call'],
  ['in_person_discussion', 'In-person discussion'],
  ['meeting', 'Meeting'],
  ['other_internal', 'Other internal action'],
] as const;

const ACTION_OUTCOMES = [
  ['reached', 'Reached'],
  ['no_response', 'No response'],
  ['follow_up_needed', 'Follow-up needed'],
  ['resolved', 'Resolved'],
  ['other', 'Other'],
] as const;
function RecoveryActionForm({
  action,
  admins,
  today,
  units,
}: {
  action?: BillingRecoveryAction;
  admins: BillingRecoveryAdmin[];
  today: string;
  units: UnitOption[];
}) {
  const { translate: t } = useUiTranslator();
  const save = useBillingAction(saveBillingRecoveryActionAction);
  const [unitId, setUnitId] = useState(action?.unit_id ?? units[0]?.id ?? '');
  const [actionDate, setActionDate] = useState(action?.action_date ?? today);
  const [actionType, setActionType] = useState(
    action?.action_type ?? 'phone_call',
  );
  const [outcome, setOutcome] = useState(action?.outcome ?? 'follow_up_needed');
  const [nextActionDate, setNextActionDate] = useState(
    action?.next_action_date ?? today,
  );
  const [assignee, setAssignee] = useState(
    action?.assigned_admin_user_id ?? '',
  );
  const [status, setStatus] = useState(action?.status ?? 'open');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.run({
      id: action?.id ?? '',
      input: JSON.stringify({
        id: action?.id ?? null,
        unitId,
        actionDate,
        actionType,
        outcome,
        nextActionDate,
        assignedAdminUserId: assignee || null,
        status,
      }),
    });
  }

  const actionTypeOptions: SelectOption[] = ACTION_TYPES.map(
    ([value, label]) => ({
      value,
      label: t(label),
    }),
  );
  const outcomeOptions: SelectOption[] = ACTION_OUTCOMES.map(
    ([value, label]) => ({ value, label: t(label) }),
  );
  const unitOptions: SelectOption[] = units.map((unit) => ({
    value: unit.id,
    label: unit.number,
  }));
  const adminOptions: SelectOption[] = admins.map((admin) => ({
    value: admin.id,
    label: admin.name,
  }));
  if (
    action?.assigned_admin_user_id &&
    !admins.some((admin) => admin.id === action.assigned_admin_user_id)
  ) {
    adminOptions.push({
      value: action.assigned_admin_user_id,
      label: `${action.assigned_admin_name ?? t('Inactive administrator')} · ${t('inactive')}`,
      disabled: true,
    });
  }

  return (
    <form className="grid gap-space-4" onSubmit={submit}>
      <SelectInput
        id={`recovery-${action?.id ?? 'new'}-unit`}
        label={t('Unit')}
        onChange={(event) => setUnitId(event.currentTarget.value)}
        options={unitOptions}
        required
        value={unitId}
      />
      <SelectInput
        id={`recovery-${action?.id ?? 'new'}-type`}
        label={t('Action type')}
        onChange={(event) => {
          const value = ACTION_TYPES.find(
            ([option]) => option === event.currentTarget.value,
          )?.[0];
          if (value) setActionType(value);
        }}
        options={actionTypeOptions}
        required
        value={actionType}
      />
      <SelectInput
        id={`recovery-${action?.id ?? 'new'}-outcome`}
        label={t('Outcome')}
        onChange={(event) => {
          const value = ACTION_OUTCOMES.find(
            ([option]) => option === event.currentTarget.value,
          )?.[0];
          if (value) setOutcome(value);
        }}
        options={outcomeOptions}
        required
        value={outcome}
      />
      <DatePicker
        id={`recovery-${action?.id ?? 'new'}-action-date`}
        label={t('Action date')}
        onChange={setActionDate}
        required
        value={actionDate}
      />
      <DatePicker
        id={`recovery-${action?.id ?? 'new'}-next-action`}
        label={t('Next action date')}
        onChange={setNextActionDate}
        required
        value={nextActionDate}
      />
      <SelectInput
        id={`recovery-${action?.id ?? 'new'}-assignee`}
        label={t('Assigned administrator (optional)')}
        onChange={(event) => setAssignee(event.currentTarget.value)}
        options={adminOptions}
        placeholder={t('No assignee')}
        value={assignee}
      />
      <SelectInput
        id={`recovery-${action?.id ?? 'new'}-status`}
        label={t('Follow-up status')}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (value === 'open' || value === 'closed') setStatus(value);
        }}
        options={[
          { value: 'open', label: t('Open') },
          { value: 'closed', label: t('Closed') },
        ]}
        required
        value={status}
      />
      <ActionResult result={save.result} />
      <Button loading={save.pending} type="submit">
        {action ? t('Save recovery-action changes') : t('Save recovery action')}
      </Button>
    </form>
  );
}

function RecoveryActionRow({
  action,
  admins,
  canManage,
  today,
  units,
}: {
  action: BillingRecoveryAction;
  admins: BillingRecoveryAdmin[];
  canManage: boolean;
  today: string;
  units: UnitOption[];
}) {
  const { locale, translate: t } = useUiTranslator();
  const followUpLabel: Record<
    BillingRecoveryAction['follow_up_state'],
    string
  > = {
    closed: 'Closed',
    overdue: 'Overdue',
    due_soon: 'Due Soon',
    scheduled: 'Scheduled',
  };
  const actionLabel =
    ACTION_TYPES.find(([value]) => value === action.action_type)?.[1] ??
    'Other internal action';
  const outcomeLabel =
    ACTION_OUTCOMES.find(([value]) => value === action.outcome)?.[1] ?? 'Other';
  return (
    <Card
      description={t('{type} · {outcome}', {
        type: t(actionLabel),
        outcome: t(outcomeLabel),
      })}
      title={`${action.unit_number} · ${billingDate(action.action_date, locale)}`}
    >
      <div className="grid gap-space-3">
        <p className="text-body">
          {t('Next action: {date} · {status}', {
            date: billingDate(action.next_action_date, locale),
            status: t(followUpLabel[action.follow_up_state]),
          })}
        </p>
        {action.assigned_admin_name ? (
          <p className="text-body text-ink-muted">
            {t('Assigned to: {name}', { name: action.assigned_admin_name })}
          </p>
        ) : null}
        {canManage ? (
          <details className="border-t border-rule pt-space-3">
            <summary className="min-h-12 cursor-pointer py-space-3 text-body-strong">
              {t('Edit recovery action')}
            </summary>
            <RecoveryActionForm
              action={action}
              admins={admins}
              today={today}
              units={units}
            />
          </details>
        ) : null}
      </div>
    </Card>
  );
}

export function RecoveryActionsPanel({
  actions,
  admins,
  canManage,
  today,
  units,
}: {
  actions: BillingRecoveryAction[];
  admins: BillingRecoveryAdmin[];
  canManage: boolean;
  today: string;
  units: UnitOption[];
}) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <div className="grid gap-space-5">
      {canManage ? (
        <Card
          description={t(
            'These internal records do not send messages or represent legal service.',
          )}
          title={t('Record recovery action')}
        >
          {units.length ? (
            <RecoveryActionForm admins={admins} today={today} units={units} />
          ) : (
            <p className="text-body text-ink-muted">
              {t('There are no active units available.')}
            </p>
          )}
        </Card>
      ) : null}
      <Card title={t('Recovery follow-ups')}>
        {actions.length ? (
          <div className="grid gap-space-4">
            {actions.map((action) => (
              <RecoveryActionRow
                action={action}
                admins={admins}
                canManage={canManage}
                key={action.id}
                today={today}
                units={units}
              />
            ))}
          </div>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No recovery actions have been recorded.')}
          </p>
        )}
      </Card>
      <p className="text-caption text-ink-muted">
        {t('Today: {date}', { date: billingDate(today, locale) })}
      </p>
    </div>
  );
}
