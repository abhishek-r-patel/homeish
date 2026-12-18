// Manage staff profiles, resident submissions, registration rules and shifts.
import { BulkImportControl } from '@/components/home/bulk-import';
import { FeatureTabs } from '@/components/home/feature-tabs';
import { Banner } from '@/components/ui/feedback';
import { Avatar } from '@/components/ui/identity-display';
import { Card } from '@/components/ui/record-display';
import { getFeatureTabs } from '@/core/home/feature-tabs';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import {
  SocietyStaffShiftCard,
  StaffApprovalForm,
  StaffApprovalSetting,
} from '@/modules/staff/components/management-controls';
import { StaffNotesPanel } from '@/modules/staff/components/notes-controls';
import {
  StaffAdminProfileForm,
  StaffEmploymentChips,
} from '@/modules/staff/components/profile-controls';
import { getSocietyStaffAttendance } from '@/modules/staff/server/attendance-operations';
import {
  getStaffSettings,
  getStaffWorkspace,
} from '@/modules/staff/server/management-operations';
import {
  StaffCoverSettings,
  StaffVerificationReviewForm,
} from '@/modules/staff/components/cover-settings';
import { WeeklyRota } from '@/modules/staff/components/weekly-rota';
import { ShiftRegister } from '@/modules/staff/components/shift-register';
import { CoverageWorkspace } from '@/modules/staff/components/coverage';
import { MonthReview } from '@/modules/staff/components/month-review';
import {
  getStaffCoverWorkspace,
  readStaffCoverage,
} from '@/modules/staff/server/schedule';
import {
  getStaffMonthReview,
  getStaffShiftRegister,
} from '@/modules/staff/server/statements';

export const metadata = {
  title: 'Staff Management | Homeish',
  robots: { index: false, follow: false },
};

function localDate(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone,
    year: 'numeric',
  }).formatToParts(new Date());
  const part = (type: 'year' | 'month' | 'day') =>
    parts.find((value) => value.type === type)?.value;
  const year = part('year');
  const month = part('month');
  const day = part('day');
  if (!year || !month || !day) {
    throw new Error('Could not determine today in the society timezone.');
  }
  return `${year}-${month}-${day}`;
}

export default async function AdminStaffPage() {
  const locale = await getRequestLocale();
  const t = (source: string) => translateMessage(locale, source);
  const workspace = await getStaffWorkspace();
  const cover = await getStaffCoverWorkspace();
  const coverageThrough = new Date(`${cover.weekStart}T00:00:00Z`);
  coverageThrough.setUTCDate(coverageThrough.getUTCDate() + 6);
  const today = localDate(workspace.timezone);
  if (!workspace.canManage) {
    return (
      <CommitteeStaffView
        today={today}
        workspace={workspace}
        staffSummary={{
          shiftCount: cover.preview.shifts.length,
          month: await getStaffMonthReview(
            `${yearPart(today)}-${monthPart(today)}-01`,
          ),
        }}
      />
    );
  }
  const settings = await getStaffSettings();
  const [year, month] = today.split('-');
  const monthStart = `${year}-${month}-01`;
  const shifts = await getSocietyStaffAttendance(monthStart);
  const [shiftRegister, coverage, monthReview] = await Promise.all([
    getStaffShiftRegister(cover.weekStart),
    readStaffCoverage(
      cover.weekStart,
      coverageThrough.toISOString().slice(0, 10),
    ),
    getStaffMonthReview(monthStart),
  ]);
  const pendingLinks = workspace.staff.flatMap((staff) =>
    staff.unit_links
      .filter(({ status }) => status === 'pending')
      .map((link) => ({ staff, link })),
  );
  const featureTabs = await getFeatureTabs('people');
  return (
    <section className="grid gap-space-5">
      <FeatureTabs items={featureTabs} />
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Staff Management')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Maintain staff profiles, review resident registrations and record society staff shifts.',
          )}
        </p>
      </header>

      <Card
        description={t(
          'Domestic staff can be linked to one or more units. Society staff are managed at the community level.',
        )}
        title={t('Add Staff')}
      >
        <StaffAdminProfileForm units={workspace.units} />
      </Card>
      <Card
        title={t('Import Staff from CSV')}
        description={t(
          'Preview every row, then save all staff records together or save none.',
        )}
      >
        <BulkImportControl kind="staff" />
      </Card>

      <Card title={t('Resident Registration Approvals')}>
        {pendingLinks.length ? (
          <ul className="grid gap-space-3">
            {pendingLinks.map(({ staff, link }) => (
              <li
                className="grid gap-space-3 rounded-md border border-rule p-space-4"
                key={link.id}
              >
                <Avatar
                  name={staff.full_name}
                  photoUrl={staff.photoUrl ?? undefined}
                />
                <p className="text-caption text-ink-muted">
                  {staff.job_role} · {link.unit_label} · {staff.phone}
                </p>
                <p className="text-caption text-ink-muted">
                  {staff.id_type
                    ? `${staff.id_type}, ending ${staff.id_last_four}`
                    : t('No ID proof details submitted')}
                  {staff.police_verified
                    ? ' · Police verification checked'
                    : ''}
                </p>
                <div className="flex flex-wrap gap-space-3">
                  <StaffApprovalForm
                    decision="active"
                    label={t('Approve Unit Link')}
                    linkId={link.id}
                  />
                  <StaffApprovalForm
                    decision="rejected"
                    label={t('Reject Unit Link')}
                    linkId={link.id}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('There are no registrations waiting for review.')}
          </p>
        )}
      </Card>

      <Card title={t('Staff Directory')}>
        {workspace.staff.length ? (
          <div className="grid gap-space-4">
            {workspace.staff.map((staff) => (
              <details
                className="rounded-md border border-rule p-space-4"
                key={staff.id}
              >
                <summary className="min-h-12 cursor-pointer content-center rounded-sm focus-visible:outline-2 focus-visible:outline-focus">
                  <span className="inline-flex items-center gap-space-3">
                    <Avatar
                      name={staff.full_name}
                      photoUrl={staff.photoUrl ?? undefined}
                    />
                    <span className="text-caption text-ink-muted">
                      {staff.staff_type === 'society'
                        ? t('Society Staff')
                        : t('Domestic staff')}{' '}
                      · {staff.status}
                    </span>
                    <StaffEmploymentChips staff={staff} />
                  </span>
                </summary>
                <div className="mt-space-4 grid gap-space-5">
                  <StaffAdminProfileForm
                    staff={staff}
                    units={workspace.units}
                  />
                  {staff.staff_type === 'society' ? (
                    <>
                      <SocietyStaffShiftCard
                        attendance={shifts.filter(
                          ({ staff_id }) => staff_id === staff.id,
                        )}
                        staff={staff}
                        today={today}
                      />
                      <StaffNotesPanel
                        canManage
                        notes={workspace.notesByStaffId[staff.id] ?? []}
                        staffId={staff.id}
                        staffName={staff.full_name}
                        today={today}
                      />
                    </>
                  ) : null}
                  {staff.staff_type === 'domestic' ? (
                    <div className="grid gap-space-2">
                      <h2 className="text-body-strong">
                        {t('Verification Review')}
                      </h2>
                      <StaffVerificationReviewForm
                        staffId={staff.id}
                        today={today}
                      />
                    </div>
                  ) : null}
                </div>
              </details>
            ))}
          </div>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No staff have been registered yet.')}
          </p>
        )}
      </Card>

      {settings.canManage ? (
        <Card title={t('Registration Settings')}>
          <StaffApprovalSetting
            residentApprovalRequired={settings.residentApprovalRequired}
          />
        </Card>
      ) : null}
      <StaffCoverSettings workspace={cover} />
      <WeeklyRota preview={cover.preview} workspace={cover} />
      <CoverageWorkspace
        coverage={coverage}
        preview={cover.preview}
        workspace={cover}
        timeZone={cover.timeZone}
      />
      <ShiftRegister
        canCorrect={cover.can_manage}
        shifts={shiftRegister}
        timeZone={cover.timeZone}
      />
      <MonthReview review={monthReview} />
    </section>
  );
}

async function CommitteeStaffView({
  workspace,
  today,
  staffSummary,
}: {
  workspace: Awaited<ReturnType<typeof getStaffWorkspace>>;
  today: string;
  staffSummary: {
    shiftCount: number;
    month: Awaited<ReturnType<typeof getStaffMonthReview>>;
  };
}) {
  const locale = await getRequestLocale();
  const t = (source: string) => translateMessage(locale, source);
  const societyStaff = workspace.staff.filter(
    ({ staff_type }) => staff_type === 'society',
  );
  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Society Staff')}</h1>
        <Banner title={t('View Only')} tone="info">
          {t('Committee members can read notes but cannot change them.')}
        </Banner>
      </header>
      <Card title={t('Staff Attendance Summary')}>
        <p className="text-body-strong">
          {staffSummary.shiftCount} {t('planned shifts')} ·{' '}
          {staffSummary.month.present_shifts} {t('present')} ·{' '}
          {staffSummary.month.total_shifts - staffSummary.month.present_shifts}{' '}
          {t('not present or unknown')}
        </p>
      </Card>
      {societyStaff.length ? (
        <div className="grid gap-space-4">
          {societyStaff.map((staff) => (
            <details
              className="rounded-md border border-rule p-space-4"
              key={staff.id}
            >
              <summary className="min-h-12 cursor-pointer content-center rounded-sm focus-visible:outline-2 focus-visible:outline-focus">
                <span className="inline-flex flex-wrap items-center gap-space-3">
                  <Avatar name={staff.full_name} />
                  <span className="text-caption text-ink-muted">
                    {staff.job_role} · {staff.status}
                  </span>
                  <StaffEmploymentChips staff={staff} />
                </span>
              </summary>
              <div className="mt-space-4">
                <StaffNotesPanel
                  canManage={false}
                  notes={workspace.notesByStaffId[staff.id] ?? []}
                  staffId={staff.id}
                  staffName={staff.full_name}
                  today={today}
                />
              </div>
            </details>
          ))}
        </div>
      ) : (
        <p className="text-body text-ink-muted">
          {t('No society staff have been added yet.')}
        </p>
      )}
    </section>
  );
}

function yearPart(value: string) {
  return value.slice(0, 4);
}

function monthPart(value: string) {
  return value.slice(5, 7);
}
