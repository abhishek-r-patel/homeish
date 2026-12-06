// Schedule and confirmed manual reset controls for one demo deployment.
'use client';

import {
  resetDemoNowAction,
  saveDemoScheduleAction,
} from '@/app/developer/demo-actions';
import { Button } from '@/components/ui/button';
import { SwitchInput } from '@/components/ui/choice-controls';
import { Chip } from '@/components/ui/data-display';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Card } from '@/components/ui/record-display';
import type { DeveloperActionResult } from '@/core/developer/schemas';
import type { DemoSettings } from '@/core/demo/reset';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ActionMessage } from './console-shared';

const weekdays = [
  ['1', 'Monday'],
  ['2', 'Tuesday'],
  ['3', 'Wednesday'],
  ['4', 'Thursday'],
  ['5', 'Friday'],
  ['6', 'Saturday'],
  ['7', 'Sunday'],
] as const;

export function DeveloperDemoDataCard({
  demoName,
  resetAction = resetDemoNowAction,
  saveAction = saveDemoScheduleAction,
  settings,
}: {
  demoName: 'Beta demo' | 'Public demo';
  resetAction?: () => Promise<DeveloperActionResult>;
  saveAction?: (formData: FormData) => Promise<DeveloperActionResult>;
  settings: DemoSettings;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(settings.scheduleEnabled);
  const [selected, setSelected] = useState(
    new Set(settings.scheduleWeekdays.map(String)),
  );
  const [state, setState] = useState<DeveloperActionResult | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function saveSchedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set('enabled', String(enabled));
    for (const weekday of selected) formData.append('weekday', weekday);
    setState(null);
    startTransition(async () => {
      const result = await saveAction(formData);
      setState(result);
      if (result.ok) router.refresh();
    });
  }

  function resetNow() {
    setState(null);
    startTransition(async () => {
      const result = await resetAction();
      setState(result);
      if (result.ok) {
        setConfirmOpen(false);
        router.refresh();
      }
    });
  }

  return (
    <Card
      description="Synthetic data only. Real societies are never included."
      title={`${demoName} data`}
    >
      <div className="grid gap-space-5">
        <form className="grid gap-space-4" onSubmit={saveSchedule}>
          <SwitchInput
            checked={enabled}
            disabled={pending}
            id="demo-reset-enabled"
            label="Reset on Schedule"
            onChange={(event) => setEnabled(event.currentTarget.checked)}
          />
          <fieldset className="grid gap-space-2">
            <legend className="text-body-strong">Weekdays</legend>
            <div className="flex flex-wrap gap-x-space-4 gap-y-space-2">
              {weekdays.map(([value, label]) => (
                <label
                  className="inline-flex min-h-12 items-center gap-space-2 text-body"
                  key={value}
                >
                  <input
                    checked={selected.has(value)}
                    disabled={pending}
                    name="weekday"
                    onChange={(event) => {
                      const checked = event.currentTarget.checked;
                      setSelected((current) => {
                        const next = new Set(current);
                        if (checked) next.add(value);
                        else next.delete(value);
                        return next;
                      });
                    }}
                    type="checkbox"
                    value={value}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-caption text-ink-muted">
            Runs at about 5:00 AM IST. Vercel may start it up to one hour late.
          </p>
          <Button
            disabled={pending || selected.size === 0}
            loading={pending && !confirmOpen}
            type="submit"
          >
            Save Schedule
          </Button>
        </form>

        <div className="grid gap-space-2 border-t border-rule pt-space-4">
          <div className="flex flex-wrap items-center gap-space-2">
            <span className="text-body-strong">Last run</span>
            {settings.lastRunResult ? (
              <Chip
                tone={
                  settings.lastRunResult === 'succeeded'
                    ? 'success'
                    : settings.lastRunResult === 'failed'
                      ? 'danger'
                      : 'neutral'
                }
              >
                {settings.lastRunResult}
              </Chip>
            ) : (
              <Chip tone="neutral">Not Run</Chip>
            )}
          </div>
          <p className="text-caption text-ink-muted">
            {settings.lastRunAt
              ? `${new Intl.DateTimeFormat('en', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'Asia/Kolkata',
                }).format(new Date(settings.lastRunAt))} · ${
                  settings.lastRunMessage ?? ''
                }`
              : 'No demo reset has completed in this database yet.'}
          </p>
          <Button
            disabled={pending}
            onClick={() => setConfirmOpen(true)}
            variant="secondary"
          >
            Reset Now
          </Button>
        </div>
        {state ? <ActionMessage state={state} /> : null}
      </div>

      <ConfirmDialog
        actionLabel="Reset Demo Data"
        description="This deletes every demo record and file and signs out everyone using the demo. Real societies are not affected."
        error={state && !state.ok ? state.message : undefined}
        id="demo-reset-now"
        loading={pending}
        onConfirm={resetNow}
        onOpenChange={setConfirmOpen}
        open={confirmOpen}
        title={`Reset ${demoName.toLowerCase()} data now?`}
      />
    </Card>
  );
}
