// Accessible forms and confirmations for the developer console.
'use client';

import {
  resetQuickActionDefaultsAction,
  updateQuickActionDefaultsAction,
} from '@/app/developer/quick-action-actions';
import { Button } from '@/components/ui/button';
import { type DeveloperActionResult } from '@/core/developer/schemas';
import { QUICK_ACTIONS, type QuickActionKey } from '@/core/home/quick-actions';
import type { SocietyRole } from '@/core/permissions';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState, useTransition } from 'react';

import { ActionMessage } from './console-shared';

const QUICK_ACTION_ROLES = [
  'admin',
  'committee',
  'resident',
  'guard',
  'hk_supervisor',
] as const satisfies readonly SocietyRole[];

export function QuickActionDefaultsControls({
  societyId,
  defaults,
  overrides,
}: {
  societyId: string;
  defaults: readonly { role: string; actionKeys: string[] }[];
  overrides: readonly { role: string; actionKeys: string[] }[];
}) {
  const [scope, setScope] = useState<'all' | 'society'>('society');
  return (
    <div className="grid gap-space-4">
      <label className="grid gap-space-1 text-body-strong">
        Applies To
        <select
          className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body text-ink"
          onChange={(event) =>
            setScope(event.currentTarget.value as 'all' | 'society')
          }

          value={scope}
        >
          <option value="society">This Society</option>
          <option value="all">All Societies</option>
        </select>
      </label>
      {QUICK_ACTION_ROLES.map((role) => {
        const globalKeys =
          defaults.find((item) => item.role === role)?.actionKeys ?? [];
        const overrideKeys =
          overrides.find((item) => item.role === role)?.actionKeys ?? null;
        return (
          <QuickActionRoleEditor
            initialKeys={
              scope === 'all' ? globalKeys : (overrideKeys ?? globalKeys)
            }
            key={`${scope}-${role}`}
            role={role}
            scope={scope}
            showReset={scope === 'society' && overrideKeys !== null}
            societyId={societyId}
          />
        );
      })}
    </div>
  );
}

export function QuickActionRoleEditor({
  initialKeys,
  role,
  scope,
  showReset,
  societyId,
}: {
  initialKeys: string[];
  role: SocietyRole;
  scope: 'all' | 'society';
  showReset: boolean;
  societyId: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const roleActions = QUICK_ACTIONS.filter(
    (action) => action.permissions[role],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set('societyId', scope === 'all' ? 'all' : societyId);
    formData.set('role', role);
    setState(null);
    startTransition(async () => {
      const result = await updateQuickActionDefaultsAction(formData);
      setState(result);
      if (result.ok) router.refresh();
    });
  }

  function reset() {
    const formData = new FormData();
    formData.set('societyId', societyId);
    formData.set('role', role);
    setState(null);
    startTransition(async () => {
      const result = await resetQuickActionDefaultsAction(formData);
      setState(result);
      if (result.ok) router.refresh();
    });
  }

  return (
    <form
      className="grid gap-space-3 rounded-md border border-rule p-space-4"
      onSubmit={submit}
    >
      <h3 className="text-body-strong capitalize">
        {role.replaceAll('_', ' ')}
      </h3>
      <div className="grid gap-space-2 medium:grid-cols-2">
        {roleActions.map((action) => (
          <label
            className="flex min-h-11 items-center gap-space-2 rounded-md border border-rule px-space-3 text-body"
            key={action.key}
          >
            <input
              defaultChecked={initialKeys.includes(
                action.key as QuickActionKey,
              )}
              name="actionKey"
              type="checkbox"
              value={action.key}
            />
            {action.label}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-space-2">
        <Button disabled={pending} loading={pending} type="submit">
          Save Defaults
        </Button>
        {showReset ? (
          <Button
            disabled={pending}
            onClick={reset}
            type="button"
            variant="secondary"
          >
            Reset to All Societies
          </Button>
        ) : null}
      </div>
      {state ? <ActionMessage state={state} /> : null}
    </form>
  );
}
