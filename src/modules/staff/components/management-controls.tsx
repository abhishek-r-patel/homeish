// Render staff approvals, registration settings and society shift controls.
'use client';

import {
  markSocietyStaffShiftAction,
  reviewStaffRegistrationAction,
  updateStaffSettingsAction,
} from '@/app/(admin)/admin/staff/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type { StaffShiftAttendance } from '@/modules/staff/schemas/validation';
import type { StaffWorkspaceMember } from '@/modules/staff/server/operation-context';
import { useId } from 'react';
import { StaffActionForm, type StaffFormAction } from './action-form';

export function StaffApprovalForm({
  linkId,
  decision,
  label,
  action = reviewStaffRegistrationAction,
}: {
  linkId: string;
  decision: 'active' | 'rejected';
  label: string;
  action?: StaffFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <StaffActionForm
      action={action}
      className="grid gap-space-2"
      input={() => ({ linkId, decision })}
      submitLabel={label}
      submitVariant={decision === 'rejected' ? 'destructive' : 'secondary'}
    >
      <span className="sr-only">{t('Registration review')}</span>
    </StaffActionForm>
  );
}

export function StaffApprovalSetting({
  residentApprovalRequired,
  action = updateStaffSettingsAction,
}: {
  residentApprovalRequired: boolean;
  action?: StaffFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <StaffActionForm
      action={action}
      input={(formData) => ({
        residentApprovalRequired: formData.get('approvalRequired') === 'on',
      })}
      submitLabel={t('Save Approval Setting')}
      submitVariant="secondary"
    >
      <label className="flex min-h-11 items-center gap-space-2 text-body">
        <input
          defaultChecked={residentApprovalRequired}
          name="approvalRequired"
          type="checkbox"
        />
        {t('Require Administrator Approval for Resident Registrations')}
      </label>
    </StaffActionForm>
  );
}

export function SocietyStaffShiftForm({
  staffId,
  staffName,
  attendanceDate,
  initialStatus = 'present',
  fixedDate = false,
  action = markSocietyStaffShiftAction,
}: {
  staffId: string;
  staffName: string;
  attendanceDate: string;
  initialStatus?: 'present' | 'absent' | 'leave';
  fixedDate?: boolean;
  action?: StaffFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const prefix = useId();
  return (
    <StaffActionForm
      action={action}
      className="grid gap-space-2 sm:grid-cols-[1fr_auto]"
      input={(formData) => ({
        staffId,
        attendanceDate: formData.get('attendanceDate'),
        status: formData.get('status'),
      })}
      submitLabel={t('Save {name} Attendance', { name: staffName })}
      submitVariant="secondary"
    >
      <label
        className="grid gap-space-1 text-caption"
        htmlFor={`${prefix}-date`}
      >
        {t('Shift date')}
        {fixedDate ? (
          <input name="attendanceDate" type="hidden" value={attendanceDate} />
        ) : null}
        <input
          className="min-h-11 rounded-md border border-rule px-space-3 focus-visible:outline-2 focus-visible:outline-focus"
          defaultValue={attendanceDate}
          disabled={fixedDate}
          id={`${prefix}-date`}
          max={fixedDate ? undefined : attendanceDate}
          name={fixedDate ? undefined : 'attendanceDate'}
          required
          type="date"
        />
      </label>
      <label
        className="grid gap-space-1 text-caption"
        htmlFor={`${prefix}-status`}
      >
        {t('Attendance')}
        <select
          className="min-h-11 rounded-md border border-rule bg-surface px-space-3 focus-visible:outline-2 focus-visible:outline-focus"
          defaultValue={initialStatus}
          id={`${prefix}-status`}
          name="status"
        >
          <option value="present">{t('Present')}</option>
          <option value="absent">{t('Absent')}</option>
          <option value="leave">{t('Leave')}</option>
        </select>
      </label>
    </StaffActionForm>
  );
}

export function SocietyStaffShiftCard({
  staff,
  attendance,
  today,
}: {
  staff: StaffWorkspaceMember;
  attendance: readonly StaffShiftAttendance[];
  today: string;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <Card
      description={staff.job_role}
      title={`${staff.full_name} · ${t(staff.status === 'blocked' ? 'Blocked' : 'Active')}`}
    >
      <div className="grid gap-space-3">
        {attendance.length ? (
          attendance.map((record) => (
            <SocietyStaffShiftForm
              attendanceDate={record.attendance_date}
              fixedDate
              initialStatus={record.status}
              key={record.attendance_date}
              staffId={staff.id}
              staffName={staff.full_name}
            />
          ))
        ) : (
          <p className="text-caption text-ink-muted">
            {t('No shift attendance is recorded for this month.')}
          </p>
        )}
        {!attendance.some(
          ({ attendance_date }) => attendance_date === today,
        ) ? (
          <SocietyStaffShiftForm
            attendanceDate={today}
            staffId={staff.id}
            staffName={staff.full_name}
          />
        ) : null}
      </div>
    </Card>
  );
}
