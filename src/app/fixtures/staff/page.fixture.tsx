// Exercise staff registration, administration and gate controls with synthetic data.
'use client';

import { useState } from 'react';
import {
  StaffAdminProfileForm,
  StaffEmploymentChips,
} from '@/modules/staff/components/profile-controls';
import {
  StaffApprovalForm,
  StaffApprovalSetting,
  SocietyStaffShiftForm,
} from '@/modules/staff/components/management-controls';
import { StaffNotesPanel } from '@/modules/staff/components/notes-controls';
import type { StaffFormAction } from '@/modules/staff/components/action-form';
import { GateStaffList } from '@/modules/staff/components/gate-controls';
import { DomesticStaffRegistrationForm } from '@/modules/staff/components/resident-controls';
import { Banner } from '@/components/ui/feedback';
import { publicEnvironment } from '@/core/config/public-env';
import type {
  GateStaffWorkspaceMember,
  StaffWorkspaceMember,
} from '@/modules/staff/server/operation-context';
import type { StaffNote, StaffUnit } from '@/modules/staff/schemas/validation';
import { HouseholdHelperHistory } from '@/modules/staff/components/visit-month';
import { WeeklyRota } from '@/modules/staff/components/weekly-rota';
import { ShiftRegister } from '@/modules/staff/components/shift-register';
import { MonthReview } from '@/modules/staff/components/month-review';
import { StaffAlerts } from '@/components/notifications/staff-alerts';
import {
  LanguageContext,
  type LanguageContextValue,
} from '@/components/language-context';
import { translateMessage } from '@/core/i18n/messages';

const societyId = '4a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const residentId = '8a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const unitId = '9a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const staffId = '6a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const linkId = '7a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const attendanceId = '5a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const noteId = '3a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const today = new Date().toISOString().slice(0, 10);
const units: StaffUnit[] = [{ id: unitId, label: 'A · A-101' }];

const societyStaff: StaffWorkspaceMember = {
  id: staffId,
  staff_code: 'AB12CD34EF',
  staff_type: 'society',
  full_name: 'Fixture Society Staff',
  phone: '+911234567890',
  photo_path: `${societyId}/${residentId}/staff/${staffId}.jpg`,
  id_type: 'other',
  id_last_four: '1234',
  job_role: 'Maintenance',
  police_verified: false,
  status: 'active',
  created_by: residentId,
  department: 'Maintenance',
  designation: 'Electrician',
  employment_type: 'permanent',
  joining_date: '2024-04-01',
  weekly_off: 'sunday',
  employment_status: 'on_notice',
  exit_date: null,
  unit_links: [],
  photoUrl: null,
};

const initialNote: StaffNote = {
  id: noteId,
  staff_id: staffId,
  note_date: '2026-11-01',
  category: 'appreciation',
  rating: 4,
  note: 'Fixed the lobby lights quickly.',
  action: null,
  follow_up_date: null,
  status: 'closed',
  recorded_by: 'Fixture Admin',
  created_at: '2026-11-01T10:00:00.000000+00:00',
  updated_at: '2026-11-01T10:00:00.000000+00:00',
  can_edit: true,
};

const coverWorkspace = {
  can_manage: true,
  can_plan: true,
  settings: {
    delegation_enabled: true,
    manager_title: 'Facility Manager',
    publication_policy: 'team' as const,
    strict_overdue_clearance: false,
  },
  teams: [{ id: staffId, name: 'General', active: true }],
  areas: [],
  delegations: [],
  supervisors: [],
  accounts: [],
  staff: [
    {
      id: staffId,
      staff_code: 'AB12CD34EF',
      name: 'Fixture Society Staff',
      employment_status: 'active' as const,
      team_id: staffId,
      team_name: 'General',
    },
  ],
  cover_proposals: [],
  gate_queries: [],
};
const weekPreview = {
  week_start: today,
  cutover_date: '2027-01-01',
  shifts: [
    {
      id: attendanceId,
      staff_id: staffId,
      staff_name: 'Fixture Society Staff',
      team_id: staffId,
      team_name: 'General',
      area_id: null,
      area: 'Lobby',
      source: 'pattern' as const,
      original_date: today,
      starts_at: `${today}T08:00:00+05:30`,
      ends_at: `${today}T16:00:00+05:30`,
      state: 'planned' as const,
      rota_version_id: null,
      added_reason: null,
    },
  ],
};
const monthReview = {
  month: `${today.slice(0, 7)}-01`,
  version: null,
  total_shifts: 1,
  present_shifts: 0,
  missing_shifts: [
    {
      shift_id: attendanceId,
      staff_id: staffId,
      staff_name: 'Fixture Society Staff',
      starts_at: `${today}T08:00:00+05:30`,
      ends_at: `${today}T16:00:00+05:30`,
    },
  ],
  open_disputes: [],
  outstanding_rest: [],
  unconfigured_dates: [],
  can_sign: false,
  month_ended: false,
};
const hindi: LanguageContextValue = {
  locale: 'hi',
  hindiAvailable: true,
  pending: false,
  changeLocale: async () => ({ status: 'saved' }),
  translate: (source, values) => translateMessage('hi', source, values),
};

function readInput(formData: FormData) {
  const value = formData.get('input');
  if (typeof value !== 'string') throw new Error('Missing fixture form input.');
  return JSON.parse(value) as Record<string, unknown>;
}

function fixtureAction(
  message: string,
  handle: (input: Record<string, unknown>) => void = () => {},
): StaffFormAction {
  return async (formData) => {
    handle(readInput(formData));
    return { ok: true, message, data: null };
  };
}

export default function StaffFixturePage() {
  const [submitted, setSubmitted] = useState(false);
  const [approved, setApproved] = useState(false);
  const [inside, setInside] = useState(false);
  const [shiftStatus, setShiftStatus] = useState('not recorded');
  const [employment, setEmployment] = useState('not saved');
  const [notes, setNotes] = useState<StaffNote[]>([initialNote]);

  const gateStaff: GateStaffWorkspaceMember = {
    id: staffId,
    staff_code: 'AB12CD34EF',
    full_name: 'Fixture Domestic Staff',
    photo_path: null,
    job_role: 'Cook',
    status: 'active',
    open_attendance_id: inside ? attendanceId : null,
    blocked_today: false,
    inside,
    entry_allowed: true,
    outside_usual_hours: false,
    clearance_required: false,
    photoUrl: null,
  };

  return (
    <main
      className="mx-auto grid min-h-dvh w-full max-w-content-default gap-space-5 px-space-4 py-space-6 text-ink"
      data-storage-origin={
        new URL(publicEnvironment.NEXT_PUBLIC_SUPABASE_URL).origin
      }
    >
      <Banner title="Synthetic staff fixture" tone="info">
        Development-only in-memory data. Actions are simulated; no staff or
        attendance records are written to a database. Reload to reset.
      </Banner>
      <h1 className="text-title font-semibold">Staff workflows</h1>

      <section aria-label="Resident registration" className="grid gap-space-4">
        <h2 className="text-heading font-semibold">Resident registration</h2>
        <DomesticStaffRegistrationForm
          action={fixtureAction(
            'Staff registration submitted for administrator review.',
            () => setSubmitted(true),
          )}
          societyId={societyId}
          units={units}
        />
      </section>

      {submitted ? (
        <section aria-label="Administrator review" className="grid gap-space-4">
          <h2 className="text-heading font-semibold">Administrator review</h2>
          {approved ? (
            <p role="status">Resident registration approved.</p>
          ) : (
            <StaffApprovalForm
              action={fixtureAction('Registration approved.', () =>
                setApproved(true),
              )}
              decision="active"
              label="Approve Unit Link"
              linkId={linkId}
            />
          )}
        </section>
      ) : null}

      <section
        aria-label="Administrator management"
        className="grid gap-space-4"
      >
        <h2 className="text-heading font-semibold">Administrator management</h2>
        <StaffEmploymentChips staff={societyStaff} />
        <StaffAdminProfileForm
          action={fixtureAction('Staff profile saved.', (input) =>
            setEmployment(
              `${String(input.employmentStatus)} ${String(input.exitDate)}`,
            ),
          )}
          staff={societyStaff}
          units={units}
        />
        <p role="status">Employment saved: {employment}</p>
        <StaffNotesPanel
          canManage
          deleteAction={fixtureAction('Staff note deleted.', (input) =>
            setNotes((current) =>
              current.filter(({ id }) => id !== input.noteId),
            ),
          )}
          notes={notes}
          saveAction={fixtureAction('Staff note saved.', (input) =>
            setNotes((current) => [
              {
                ...initialNote,
                id: crypto.randomUUID(),
                note: String(input.note),
                category: 'training_needed',
                rating: null,
                status: 'open',
              },
              ...current,
            ]),
          )}
          staffId={staffId}
          staffName={societyStaff.full_name}
          today={today}
        />
        <StaffApprovalSetting
          action={fixtureAction('Approval setting saved.')}
          residentApprovalRequired
        />
        <SocietyStaffShiftForm
          action={fixtureAction('Shift attendance saved.', (input) =>
            setShiftStatus(String(input.status)),
          )}
          attendanceDate={today}
          staffId={staffId}
          staffName={societyStaff.full_name}
        />
        <p role="status">Shift status: {shiftStatus}</p>
      </section>

      <section aria-label="Committee View" className="grid gap-space-4">
        <h2 className="text-heading font-semibold">Committee View</h2>
        <StaffNotesPanel
          canManage={false}
          notes={[{ ...initialNote, can_edit: false }]}
          staffId={staffId}
          staffName="Fixture Gardener"
          today={today}
        />
      </section>

      <section aria-label="Guard gate controls" className="grid gap-space-4">
        <h2 className="text-heading font-semibold">Guard gate controls</h2>
        <GateStaffList
          checkInAction={fixtureAction('Staff entry recorded.', () =>
            setInside(true),
          )}
          checkOutAction={fixtureAction('Staff exit recorded.', () =>
            setInside(false),
          )}
          staff={[{ ...gateStaff, unitId }]}
        />
      </section>

      <section aria-label="P71A household helpers" className="grid gap-space-4">
        <h2 className="text-heading font-semibold">P71A household helpers</h2>
        <HouseholdHelperHistory
          month={{
            month: `${today.slice(0, 7)}-01`,
            visits: [
              {
                id: attendanceId,
                entry_at: `${today}T08:00:00+05:30`,
                exit_at: null,
                guard_in: 'Fixture Guard',
                guard_out: null,
              },
            ],
            service_days: [],
          }}
          period={{
            id: linkId,
            staff_id: staffId,
            staff_name: 'Fixture Household Helper',
            staff_phone: '+911234567890',
            link_id: linkId,
            unit_id: unitId,
            unit_label: 'A · A-101',
            arrangement: 'regular',
            start_date: today,
            end_date: null,
            weekdays: [1, 2, 3, 4, 5],
            starts_at: '08:00:00',
            ends_at: '16:00:00',
            status: 'active',
            version: 1,
          }}
          preview={{
            month: `${today.slice(0, 7)}-01`,
            version: 'fixture-preview',
            days: [
              {
                date: today,
                entry_count: 1,
                already_recorded: false,
                recorded_status: null,
              },
            ],
          }}
          today={today}
        />
      </section>

      <section aria-label="P71A workforce" className="grid gap-space-4">
        <h2 className="text-heading font-semibold">P71A workforce</h2>
        <WeeklyRota preview={weekPreview} workspace={coverWorkspace} />
        <ShiftRegister
          canCorrect
          shifts={[
            {
              shift_id: attendanceId,
              staff_id: staffId,
              staff_name: 'Fixture Society Staff',
              team_id: staffId,
              team_name: 'General',
              area: 'Lobby',
              starts_at: `${today}T08:00:00+05:30`,
              ends_at: `${today}T16:00:00+05:30`,
              original_date: today,
              mark_id: null,
              status: null,
              actual_started_at: null,
              actual_finished_at: null,
              dispute_state: 'none',
              self_correction: false,
            },
          ]}
          timeZone="Asia/Kolkata"
        />
        <MonthReview review={monthReview} />
      </section>

      <section aria-label="P71A Hindi alerts" className="grid gap-space-4">
        <LanguageContext.Provider value={hindi}>
          <StaffAlerts
            topics={[
              { topic: 'staff_helper_visit', push_enabled: true },
              {
                topic: 'staff_attendance_review',
                push_enabled: false,
              },
            ]}
          />
        </LanguageContext.Provider>
      </section>
    </main>
  );
}
