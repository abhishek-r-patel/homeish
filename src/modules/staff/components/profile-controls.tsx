// Render staff profiles and employment details.
'use client';

import { useUiTranslator } from '@/components/ui/language';
import { useId, useState } from 'react';
import { TextInput } from '@/components/ui/text-input';
import { StaffActionForm, type StaffFormAction } from './action-form';
import { StaffPhotoUpload } from './photo-upload';
import { saveStaffAction } from '@/app/(admin)/admin/staff/actions';
import type { StaffWorkspaceMember } from '@/modules/staff/server/operation-context';
import {
  staffEmploymentStatusSchema,
  type StaffUnit,
} from '@/modules/staff/schemas/validation';

const selectClass =
  'min-h-12 rounded-md border border-rule bg-surface px-space-3 focus-visible:outline-2 focus-visible:outline-focus';
const dateClass =
  'min-h-12 rounded-md border border-rule px-space-3 focus-visible:outline-2 focus-visible:outline-focus';

const EMPLOYMENT_TYPES = [
  ['permanent', 'Permanent'],
  ['contract', 'Contract'],
  ['daily_wage', 'Daily wage'],
  ['part_time', 'Part time'],
] as const;

const WEEKDAYS = [
  ['monday', 'Monday'],
  ['tuesday', 'Tuesday'],
  ['wednesday', 'Wednesday'],
  ['thursday', 'Thursday'],
  ['friday', 'Friday'],
  ['saturday', 'Saturday'],
  ['sunday', 'Sunday'],
] as const;

function StaffEmploymentFields({ staff }: { staff?: StaffWorkspaceMember }) {
  const { translate: t } = useUiTranslator();
  const prefix = useId();
  const [employmentStatus, setEmploymentStatus] = useState(
    staff?.employment_status ?? 'active',
  );
  return (
    <fieldset className="grid gap-space-3 rounded-md border border-rule p-space-4">
      <legend className="px-space-1 text-body-strong">{t('Employment')}</legend>
      <TextInput
        defaultValue={staff?.department ?? ''}
        id={`${prefix}-department`}
        label={t('Department (Optional)')}
        maxLength={80}
        name="department"
      />
      <TextInput
        defaultValue={staff?.designation ?? ''}
        id={`${prefix}-designation`}
        label={t('Designation (Optional)')}
        maxLength={80}
        name="designation"
      />
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-employment-type`}
      >
        {t('Employment Type')}
        <select
          className={selectClass}
          defaultValue={staff?.employment_type ?? ''}
          id={`${prefix}-employment-type`}
          name="employmentType"
        >
          <option value="">{t('Not Set')}</option>
          {EMPLOYMENT_TYPES.map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-joining-date`}
      >
        {t('Joining Date (Optional)')}
        <input
          className={dateClass}
          defaultValue={staff?.joining_date ?? ''}
          id={`${prefix}-joining-date`}
          name="joiningDate"
          type="date"
        />
      </label>
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-weekly-off`}
      >
        {t('Weekly Off')}
        <select
          className={selectClass}
          defaultValue={staff?.weekly_off ?? ''}
          id={`${prefix}-weekly-off`}
          name="weeklyOff"
        >
          <option value="">{t('Not Set')}</option>
          {WEEKDAYS.map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-employment-status`}
      >
        {t('Employment Status')}
        <select
          className={selectClass}
          id={`${prefix}-employment-status`}
          name="employmentStatus"
          onChange={(event) => {
            const next = staffEmploymentStatusSchema.safeParse(
              event.target.value,
            );
            if (next.success) setEmploymentStatus(next.data);
          }}
          value={employmentStatus}
        >
          <option value="active">{t('Active')}</option>
          <option value="on_notice">{t('On Notice')}</option>
          <option value="left">{t('Left')}</option>
        </select>
      </label>
      {employmentStatus === 'left' ? (
        <label
          className="grid gap-space-1 text-body-strong"
          htmlFor={`${prefix}-exit-date`}
        >
          {t('Exit Date')}
          <input
            className={dateClass}
            defaultValue={staff?.exit_date ?? ''}
            id={`${prefix}-exit-date`}
            name="exitDate"
            required
            type="date"
          />
        </label>
      ) : null}
    </fieldset>
  );
}

export function StaffEmploymentChips({
  staff,
}: {
  staff: Pick<StaffWorkspaceMember, 'employment_status' | 'staff_type'>;
}) {
  const { translate: t } = useUiTranslator();
  if (staff.staff_type !== 'society' || staff.employment_status === 'active') {
    return null;
  }
  const chipClass =
    'inline-flex min-h-6 items-center rounded-sm px-space-2 text-micro';
  return staff.employment_status === 'on_notice' ? (
    <span className={`${chipClass} bg-warning-tint text-warning`}>
      {t('On Notice')}
    </span>
  ) : (
    <>
      <span className={`${chipClass} bg-danger-tint text-danger`}>
        {t('Left')}
      </span>
      <span className={`${chipClass} bg-danger-tint text-danger`}>
        {t('Blocked')}
      </span>
    </>
  );
}

function StaffProfileFields({
  staff,
  units,
}: {
  staff?: StaffWorkspaceMember;
  units: readonly StaffUnit[];
}) {
  const { translate: t } = useUiTranslator();
  const prefix = useId();
  const [staffType, setStaffType] = useState(staff?.staff_type ?? 'domestic');
  const selectedUnits =
    staff?.unit_links
      .filter(({ status }) => status === 'active')
      .map(({ unit_id }) => unit_id) ?? [];
  return (
    <>
      <input name="staffId" type="hidden" value={staff?.id ?? ''} />
      {staff ? (
        <input name="staffType" type="hidden" value={staffType} />
      ) : (
        <label
          className="grid gap-space-1 text-body-strong"
          htmlFor={`${prefix}-type`}
        >
          {t('Staff Type')}
          <select
            className="min-h-12 rounded-md border border-rule bg-surface px-space-3 focus-visible:outline-2 focus-visible:outline-focus"
            id={`${prefix}-type`}
            name="staffType"
            onChange={(event) =>
              setStaffType(
                event.target.value === 'society' ? 'society' : 'domestic',
              )
            }
            value={staffType}
          >
            <option value="domestic">{t('Domestic Staff')}</option>
            <option value="society">{t('Society Staff')}</option>
          </select>
        </label>
      )}
      <TextInput
        defaultValue={staff?.full_name ?? ''}
        id={`${prefix}-name`}
        label={t('Full Name')}
        maxLength={120}
        name="fullName"
        required
      />
      <TextInput
        defaultValue={staff?.phone ?? ''}
        id={`${prefix}-phone`}
        inputMode="tel"
        label={t('Phone Number')}
        name="phone"
        required
        type="tel"
      />
      <TextInput
        defaultValue={staff?.job_role ?? ''}
        id={`${prefix}-role`}
        label={t('Role (for Example, Cook or Electrician)')}
        maxLength={80}
        name="jobRole"
        required
      />
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-id-type`}
      >
        {t('ID Proof Type (Optional; Do Not Enter a Document Number)')}
        <select
          className="min-h-12 rounded-md border border-rule bg-surface px-space-3 focus-visible:outline-2 focus-visible:outline-focus"
          defaultValue={staff?.id_type ?? ''}
          id={`${prefix}-id-type`}
          name="idType"
        >
          <option value="">{t('Not Provided')}</option>
          <option value="aadhaar">{t('Aadhaar')}</option>
          <option value="pan">{t('PAN')}</option>
          <option value="voter_id">{t('Voter ID')}</option>
          <option value="passport">{t('Passport')}</option>
          <option value="other">{t('Other')}</option>
        </select>
      </label>
      <TextInput
        defaultValue={staff?.id_last_four ?? ''}
        id={`${prefix}-id-last-four`}
        label={t('Last Four Characters Only')}
        maxLength={4}
        name="idLastFour"
      />
      <label className="flex min-h-12 items-center gap-space-2 text-body">
        <input
          defaultChecked={staff?.police_verified ?? false}
          name="policeVerified"
          type="checkbox"
        />
        {t('Police Verification Checked')}
      </label>
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-status`}
      >
        {t('Society Status')}
        <select
          className="min-h-12 rounded-md border border-rule bg-surface px-space-3 focus-visible:outline-2 focus-visible:outline-focus"
          defaultValue={staff?.status ?? 'active'}
          id={`${prefix}-status`}
          name="status"
        >
          <option value="active">{t('Active')}</option>
          <option value="blocked">{t('Blocked Society-wide')}</option>
        </select>
      </label>
      {staffType === 'society' ? <StaffEmploymentFields staff={staff} /> : null}
      <StaffPhotoUpload
        initialPath={staff?.photo_path}
        required={!staff?.photo_path}
      />
      <fieldset className="grid gap-space-2">
        <legend className="text-body-strong">
          {t('Linked Units (Domestic Staff)')}
        </legend>
        {units.length ? (
          <div className="grid gap-space-2 sm:grid-cols-2">
            {units.map((unit) => (
              <label
                className="flex min-h-12 items-center gap-space-2 text-body"
                key={unit.id}
              >
                <input
                  defaultChecked={selectedUnits.includes(unit.id)}
                  name="unitIds"
                  type="checkbox"
                  value={unit.id}
                />
                {unit.label}
              </label>
            ))}
          </div>
        ) : (
          <p className="text-caption text-ink-muted">
            {t('Add an active unit before linking domestic staff.')}
          </p>
        )}
      </fieldset>
    </>
  );
}

export function StaffAdminProfileForm({
  staff,
  units,
  action = saveStaffAction,
}: {
  staff?: StaffWorkspaceMember;
  units: readonly StaffUnit[];
  action?: StaffFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <StaffActionForm
      action={action}
      input={(formData) => {
        const type = String(formData.get('staffType'));
        return {
          staffId: String(formData.get('staffId') || '') || null,
          staffType: type,
          fullName: formData.get('fullName'),
          phone: formData.get('phone'),
          photoPath: formData.get('photoPath') || null,
          idType: formData.get('idType') || null,
          idLastFour: formData.get('idLastFour') || null,
          jobRole: formData.get('jobRole'),
          policeVerified: formData.get('policeVerified') === 'on',
          status: formData.get('status'),
          unitIds:
            type === 'society' ? [] : formData.getAll('unitIds').map(String),
          ...(type === 'society'
            ? {
                department: formData.get('department') || null,
                designation: formData.get('designation') || null,
                employmentType: formData.get('employmentType') || null,
                joiningDate: formData.get('joiningDate') || null,
                weeklyOff: formData.get('weeklyOff') || null,
                employmentStatus: formData.get('employmentStatus') ?? 'active',
                exitDate: formData.get('exitDate') || null,
              }
            : {}),
        };
      }}
      submitLabel={staff ? t('Save Staff Details') : t('Add Staff')}
      submitVariant={staff?.status === 'blocked' ? 'destructive' : 'primary'}
    >
      <StaffProfileFields staff={staff} units={units} />
    </StaffActionForm>
  );
}
