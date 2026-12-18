// Change only the current person's P71A Staff push topics.
'use client';

import {
  resetStaffAlertsAction,
  setStaffAlertAction,
} from '@/app/notifications/actions';
import { useUiTranslator } from '@/components/ui/language';
import type { staffTopicsSchema } from '@/modules/staff/schemas/cover';
import type { z } from 'zod';
import { StaffActionForm } from '@/modules/staff/components/action-form';

type Topics = z.infer<typeof staffTopicsSchema>;

const labels: Record<Topics[number]['topic'], string> = {
  staff_helper_access: 'Household helper access changes',
  staff_helper_visit: 'Household helper gate entry and exit',
  staff_verification_review: 'Overdue helper verification reviews',
  staff_rota_cover: 'Rota, cover and uncovered staff periods',
  staff_attendance_review: 'Attendance discrepancies and month review',
  inspection_recheck: 'Inspection issues and rechecks',
};

export function StaffAlerts({ topics }: { topics: Topics }) {
  const { translate: t } = useUiTranslator();
  if (topics.length === 0) return null;
  return (
    <section
      aria-labelledby="staff-alerts-title"
      className="grid gap-space-3 rounded-lg border border-rule bg-surface p-space-4"
    >
      <div>
        <h2
          className="text-body-strong font-semibold text-ink"
          id="staff-alerts-title"
        >
          {t('Staff and inspection alerts · Push only')}
        </h2>
        <p className="mt-space-1 text-caption text-ink-muted">
          {t(
            'Inbox messages continue. These switches change future push delivery in this society only.',
          )}
        </p>
      </div>
      <ul className="grid gap-space-3">
        {topics.map((topic) => (
          <li key={topic.topic}>
            <StaffActionForm
              action={setStaffAlertAction}
              className="grid gap-space-3 medium:grid-cols-[1fr_auto]"
              input={(form) => ({
                topic: topic.topic,
                enabled: form.get('enabled') === 'on',
              })}
              submitLabel={t('Save {topic}', { topic: t(labels[topic.topic]) })}
              submitVariant="secondary"
            >
              <label className="flex min-h-12 items-center gap-space-3 text-body">
                <input
                  defaultChecked={topic.push_enabled}
                  name="enabled"
                  type="checkbox"
                />
                {t(labels[topic.topic])}
              </label>
            </StaffActionForm>
          </li>
        ))}
      </ul>
      <StaffActionForm
        action={resetStaffAlertsAction}
        className="inline-grid justify-items-start"
        confirmMessage={t(
          'Reset only the Staff and inspection push topics for this society to their defaults?',
        )}
        input={() => ({})}
        submitLabel={t('Reset Staff Push Defaults')}
        submitVariant="secondary"
      >
        <span className="text-caption text-ink-muted">
          {t(
            'Resident topics default on; internal workforce and inspection topics default off.',
          )}
        </span>
      </StaffActionForm>
    </section>
  );
}
