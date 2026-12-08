// Submit audited P65 developer retry, pause and visibility controls.
'use client';

import {
  retrySupportTicketAction,
  setSupportPausedAction,
  setSupportVisibilityAction,
} from '@/app/developer/support/actions';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';

export function DeveloperSupportControls(
  props:
    | { retryable: boolean; ticketId: string }
    | {
        paused: boolean;
        selectedSocietyId: string;
        selectedVisibility: 'private' | 'summary' | 'full' | null;
        societies: readonly { id: string; name: string }[];
      },
) {
  if ('ticketId' in props) {
    if (!props.retryable) return null;
    return (
      <ModuleActionForm
        action={retrySupportTicketAction}
        idempotent
        input={() => ({ ticketId: props.ticketId })}
        submitLabel="Retry"
        successFeedback="persistent"
      >
        <span />
      </ModuleActionForm>
    );
  }
  return (
    <div className="grid gap-space-4 medium:grid-cols-2">
      <Card title="New support tickets">
        <ModuleActionForm
          action={setSupportPausedAction}
          input={() => ({ paused: !props.paused })}
          submitLabel={
            props.paused ? 'Resume New Tickets' : 'Pause New Tickets'
          }
        >
          <p>
            {props.paused
              ? 'New support tickets are paused.'
              : 'New support tickets are available to allowed roles.'}
          </p>
        </ModuleActionForm>
      </Card>
      <Card title="Society support visibility">
        <ModuleActionForm
          action={setSupportVisibilityAction}
          input={(form) => ({
            societyId: String(form.get('societyId') ?? ''),
            visibility: String(form.get('visibility') ?? ''),
          })}
          submitDisabled={!props.selectedSocietyId || !props.selectedVisibility}
          submitLabel="Save visibility"
        >
          <input
            name="societyId"
            type="hidden"
            value={props.selectedSocietyId}
          />
          {props.selectedVisibility ? (
            <>
              <p>
                {props.societies.find(
                  (society) => society.id === props.selectedSocietyId,
                )?.name ?? 'Selected society'}
              </p>
              <SelectInput
                defaultValue={props.selectedVisibility}
                id="support-settings-visibility"
                label="Visibility"
                name="visibility"
                options={[
                  { value: 'private', label: 'Private' },
                  { value: 'summary', label: 'Summary' },
                  { value: 'full', label: 'Full' },
                ]}
                required
              />
            </>
          ) : (
            <p className="text-caption text-ink-muted">
              Choose a society in the page filter before changing visibility.
            </p>
          )}
        </ModuleActionForm>
      </Card>
    </div>
  );
}
