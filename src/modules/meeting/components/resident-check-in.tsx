// Render unit-level resident self check-in state and its form action.
'use client';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { meetingSelfCheckinInputSchema } from '@/modules/meeting/schemas/input-validation';
import type { MeetingMemberDetail } from '@/modules/meeting/schemas/validation';
import { MEETING_MODE_LABELS } from './shared';
export function SelfCheckIn({
  detail,
  action,
}: {
  detail: MeetingMemberDetail;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const { meeting, myUnits } = detail;
  if (meeting.status !== 'scheduled' || myUnits.length === 0) return null;
  return (
    <Card
      title={t('Attendance')}
      description={t(
        meeting.checkinOpen
          ? 'Check-in is open. Check in each home you are attending for.'
          : 'Check-in opens close to the start time, when the administrator opens it.',
      )}
    >
      <ul className="grid gap-space-3">
        {myUnits.map((unit) => (
          <li key={unit.unitId} className="grid min-w-0 gap-space-2">
            <p className="text-body-strong break-words">
              {t('Unit {label}', { label: unit.label })}
            </p>
            {unit.present ? (
              <p role="status" className="text-body text-success">
                {t('Present')}
                {unit.mode ? ` · ${t(MEETING_MODE_LABELS[unit.mode])}` : ''}
              </p>
            ) : meeting.checkinOpen && unit.canCheckIn ? (
              <ModuleActionForm
                action={action}
                submitLabel={t('Check In Unit {label}', { label: unit.label })}
                input={() =>
                  meetingSelfCheckinInputSchema.parse({
                    meetingId: meeting.id,
                    unitId: unit.unitId,
                  })
                }
              >
                <p className="text-caption text-ink-muted">
                  {t('This marks your home as present at the meeting.')}
                </p>
              </ModuleActionForm>
            ) : (
              <p className="text-body text-ink-muted">
                {t(
                  meeting.checkinOpen
                    ? 'Only an owner or tenant can check this home in.'
                    : 'Not checked in yet.',
                )}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
