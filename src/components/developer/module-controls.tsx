// Accessible forms and confirmations for the developer console.
'use client';

import {
  setResidentModuleVisibilityAction,
  toggleModuleAction,
  updateModuleSettingAccessAction,
  updateModuleSettingsAction,
} from '@/app/developer/society-actions';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { type DeveloperActionResult } from '@/core/developer/schemas';
import { type ModuleKey } from '@/core/modules';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState, useTransition } from 'react';

import { ActionMessage } from './console-shared';

export function ModuleToggleControl({
  societyId,
  moduleKey,
  name,
  enabled,
}: {
  societyId: string;
  moduleKey: ModuleKey;
  name: string;
  enabled: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const nextEnabled = !enabled;

  function confirm() {
    const formData = new FormData();
    formData.set('societyId', societyId);
    formData.set('moduleKey', moduleKey);
    formData.set('enabled', String(nextEnabled));
    startTransition(async () => {
      const result = await toggleModuleAction(formData);
      setState(result);
      if (result.ok) {
        setOpen(false);
        router.refresh();
      }
    });
  }

  return (
    <div className="grid justify-items-start gap-space-2">
      {state ? <ActionMessage state={state} /> : null}
      <Button
        disabled={pending}
        onClick={() => setOpen(true)}
        variant={nextEnabled ? 'primary' : 'secondary'}
      >
        Turn {nextEnabled ? 'On' : 'Off'}
      </Button>
      <ConfirmDialog
        actionLabel={`Turn ${nextEnabled ? 'On' : 'Off'}`}
        description={
          nextEnabled
            ? `${name} will become available to this society.`
            : `${name} will no longer be available to members. Existing information is kept.`
        }
        id={`module-toggle-${societyId}-${moduleKey}`}
        loading={pending}
        onConfirm={confirm}
        onOpenChange={setOpen}
        open={open}
        title={`${nextEnabled ? 'Enable' : 'Disable'} ${name}?`}
        variant={nextEnabled ? 'primary' : 'destructive'}
      />
    </div>
  );
}

export function ResidentModuleVisibilityControl({
  action = setResidentModuleVisibilityAction,
  moduleKey,
  residentsVisible,
  societyId,
}: {
  action?: (formData: FormData) => Promise<DeveloperActionResult>;
  moduleKey: ModuleKey;
  residentsVisible: boolean;
  societyId: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setState(null);
    startTransition(async () => {
      const result = await action(formData);
      setState(result);
      if (result.ok) router.refresh();
    });
  }

  return (
    <form className="grid gap-space-2" onSubmit={submit}>
      <input name="societyId" type="hidden" value={societyId} />
      <input name="moduleKey" type="hidden" value={moduleKey} />
      <ActionMessage state={state} />
      <label className="flex min-h-12 items-center gap-space-3">
        <input
          defaultChecked={residentsVisible}
          name="residentsVisible"
          type="checkbox"
          value="true"
        />
        <span>Residents can see this module</span>
      </label>
      <p className="text-caption text-ink-muted">
        Current state: {residentsVisible ? 'Visible' : 'Hidden'}. Staff roles
        are not affected.
      </p>
      <Button
        disabled={pending}
        loading={pending}
        type="submit"
        variant="secondary"
      >
        Save resident visibility
      </Button>
    </form>
  );
}

export function ModuleSettingsControl({
  societyId,
  moduleKey,
  settings,
}: {
  societyId: string;
  moduleKey: ModuleKey;
  settings: unknown;
}) {
  const router = useRouter();
  const [value, setValue] = useState(JSON.stringify(settings, null, 2));
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set('societyId', societyId);
    formData.set('moduleKey', moduleKey);
    formData.set('settings', value);
    setState(null);
    startTransition(async () => {
      const result = await updateModuleSettingsAction(formData);
      setState(result);
      if (result.ok) router.refresh();
    });
  }

  return (
    <form className="grid gap-space-2" onSubmit={submit}>
      <TextAreaInput
        id={`module-settings-${societyId}-${moduleKey}`}
        label="Settings (JSON)"
        maxLength={8000}
        onChange={(event) => setValue(event.currentTarget.value)}
        rows={8}
        value={value}
      />
      {state ? <ActionMessage state={state} /> : null}
      <Button disabled={pending} loading={pending} type="submit">
        Save Settings
      </Button>
    </form>
  );
}

export function ModuleSettingAccessControl({
  societyId,
  moduleKey,
  settings,
}: {
  societyId: string;
  moduleKey: ModuleKey;
  settings: readonly {
    module_key: string;
    setting_key: string;
    admin_can_edit: boolean;
  }[];
}) {
  const router = useRouter();
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const visible = settings.filter(
    (setting) => setting.module_key === moduleKey,
  );
  if (!visible.length) return null;

  function save(settingKey: string, adminCanEdit: boolean) {
    const formData = new FormData();
    formData.set('societyId', societyId);
    formData.set('moduleKey', moduleKey);
    formData.set('settingKey', settingKey);
    formData.set('adminCanEdit', String(adminCanEdit));
    setPendingKey(settingKey);
    setState(null);
    startTransition(async () => {
      const result = await updateModuleSettingAccessAction(formData);
      setState(result);
      setPendingKey(null);
      if (result.ok) router.refresh();
    });
  }

  return (
    <div className="grid gap-space-3 border-t border-rule pt-space-4">
      <div className="grid gap-space-1">
        <h3 className="text-body-strong">Admins can edit</h3>
        <p className="text-caption text-ink-muted">
          Closed settings stay in this developer console and are refused on the
          server.
        </p>
      </div>
      {visible.map((setting) => (
        <label
          className="flex min-h-12 items-center justify-between gap-space-3 rounded-md border border-rule px-space-3"
          key={setting.setting_key}
        >
          <span className="text-body">
            {setting.setting_key.replaceAll('_', ' ')}
          </span>
          <input
            aria-label={`Allow admins to edit ${setting.setting_key}`}
            checked={setting.admin_can_edit}
            disabled={pendingKey === setting.setting_key}
            onChange={(event) =>
              save(setting.setting_key, event.currentTarget.checked)
            }
            type="checkbox"
          />
        </label>
      ))}
      {state ? <ActionMessage state={state} /> : null}
    </div>
  );
}
