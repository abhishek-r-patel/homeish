// Edit P71A Staff delegation and cover settings without granting profile access.
'use client';

import {
  saveStaffCoverSettingsAction,
  saveStaffTeamAction,
  saveStaffAreaAction,
  saveStaffVerificationReviewAction,
  resolveStaffGateErrorAction,
  saveStaffDelegationAction,
  linkStaffAccountAction,
} from '@/app/(admin)/admin/staff/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type { staffCoverWorkspaceSchema } from '@/modules/staff/schemas/cover';
import type { z } from 'zod';
import { StaffActionForm } from './action-form';

type Workspace = z.infer<typeof staffCoverWorkspaceSchema>;

export function StaffVerificationReviewForm({
  staffId,
  today,
}: {
  staffId: string;
  today: string;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <StaffActionForm
      action={saveStaffVerificationReviewAction}
      className="grid gap-space-3 medium:grid-cols-2"
      input={(form) => ({
        staffId,
        reviewedOn: form.get('reviewedOn'),
        nextReviewOn: form.get('nextReviewOn') || null,
        note: form.get('note') || null,
      })}
      submitLabel={t('Save Verification Review')}
      submitVariant="secondary"
    >
      <label className="grid gap-space-1 text-caption">
        {t('Reviewed on')}
        <input
          className="min-h-12 rounded-md border border-rule px-space-3"
          defaultValue={today}
          max={today}
          name="reviewedOn"
          required
          type="date"
        />
      </label>
      <label className="grid gap-space-1 text-caption">
        {t('Next review (Optional)')}
        <input
          className="min-h-12 rounded-md border border-rule px-space-3"
          min={today}
          name="nextReviewOn"
          type="date"
        />
      </label>
      <label className="grid gap-space-1 text-caption medium:col-span-2">
        {t('Private review note (Optional)')}
        <input
          className="min-h-12 rounded-md border border-rule px-space-3"
          maxLength={500}
          name="note"
        />
      </label>
    </StaffActionForm>
  );
}

export function StaffCoverSettings({ workspace }: { workspace: Workspace }) {
  const { translate: t } = useUiTranslator();
  if (!workspace.can_manage) return null;
  return (
    <Card
      description={t(
        'Delegation changes team work access only. It never grants profile, note, payment or configuration access.',
      )}
      title={t('Staff Cover Settings')}
    >
      <div className="grid gap-space-5">
        {workspace.gate_queries.length ? (
          <section className="grid gap-space-3">
            <h2 className="text-body-strong">{t('Open Gate Entry Reports')}</h2>
            {workspace.gate_queries.map((query) => (
              <StaffActionForm
                action={resolveStaffGateErrorAction}
                className="grid gap-space-3 rounded-md border border-rule p-space-3 medium:grid-cols-[1fr_auto]"
                input={(form) => ({
                  queryId: query.id,
                  resolutionNote: form.get('resolutionNote'),
                })}
                key={query.id}
                submitLabel={t('Resolve Gate Entry Report')}
              >
                <div>
                  <p className="text-body-strong">
                    {query.staff_name} · {query.unit_label}
                  </p>
                  <p className="text-caption text-ink-muted">{query.reason}</p>
                </div>
                <input
                  aria-label={t('Resolution note')}
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  maxLength={500}
                  name="resolutionNote"
                  required
                />
              </StaffActionForm>
            ))}
          </section>
        ) : null}
        <StaffActionForm
          action={saveStaffCoverSettingsAction}
          className="grid gap-space-3"
          input={(form) => ({
            delegationEnabled: form.get('delegationEnabled') === 'on',
            managerTitle: form.get('managerTitle'),
            publicationPolicy: form.get('publicationPolicy'),
            strictOverdueClearance: form.get('strictOverdueClearance') === 'on',
          })}
          submitLabel={t('Save Cover Settings')}
          submitVariant="secondary"
        >
          <label className="flex min-h-12 items-center gap-space-3 text-body">
            <input
              defaultChecked={workspace.settings.delegation_enabled}
              name="delegationEnabled"
              type="checkbox"
            />
            {t('Allow explicitly delegated supervisors to prepare Staff work')}
          </label>
          <label className="grid gap-space-1 text-caption">
            {t('All-team manager label')}
            <input
              className="min-h-12 rounded-md border border-rule px-space-3"
              defaultValue={workspace.settings.manager_title}
              maxLength={80}
              name="managerTitle"
              required
            />
          </label>
          <label className="grid gap-space-1 text-caption">
            {t('Who can publish planned weeks, leave, rest and cover?')}
            <select
              className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
              defaultValue={workspace.settings.publication_policy}
              name="publicationPolicy"
            >
              <option value="manager">
                {t('Administrators and all-team managers')}
              </option>
              <option value="team">
                {t('Administrators and selected-team supervisors')}
              </option>
              <option value="admin">{t('Administrators only')}</option>
            </select>
          </label>
          <label className="flex min-h-12 items-center gap-space-3 text-body">
            <input
              defaultChecked={workspace.settings.strict_overdue_clearance}
              name="strictOverdueClearance"
              type="checkbox"
            />
            {t(
              'Require updated admin clearance for overdue helper verification',
            )}
          </label>
        </StaffActionForm>
        <details className="rounded-md border border-rule p-space-4">
          <summary className="min-h-12 cursor-pointer content-center text-body-strong">
            {t('Teams')}
          </summary>
          <div className="mt-space-3 grid gap-space-3">
            {workspace.teams.map((team) => (
              <StaffActionForm
                action={saveStaffTeamAction}
                className="grid gap-space-3 medium:grid-cols-[1fr_auto_auto]"
                input={(form) => ({
                  teamId: team.id,
                  name: form.get('name'),
                  active: form.get('active') === 'on',
                })}
                key={team.id}
                submitLabel={t('Save Team')}
                submitVariant="secondary"
              >
                <input
                  aria-label={t('Team name')}
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  defaultValue={team.name}
                  maxLength={80}
                  name="name"
                />
                <label className="flex min-h-12 items-center gap-space-2 text-caption">
                  <input
                    defaultChecked={team.active}
                    name="active"
                    type="checkbox"
                  />
                  {t('Active')}
                </label>
              </StaffActionForm>
            ))}
            <StaffActionForm
              action={saveStaffTeamAction}
              className="grid gap-space-3 medium:grid-cols-[1fr_auto]"
              input={(form) => ({
                teamId: null,
                name: form.get('name'),
                active: true,
              })}
              submitLabel={t('Add Team')}
            >
              <input
                aria-label={t('New team name')}
                className="min-h-12 rounded-md border border-rule px-space-3"
                maxLength={80}
                name="name"
                required
              />
            </StaffActionForm>
          </div>
        </details>
        <details className="rounded-md border border-rule p-space-4">
          <summary className="min-h-12 cursor-pointer content-center text-body-strong">
            {t('Work Areas')}
          </summary>
          <div className="mt-space-3 grid gap-space-3">
            {workspace.areas.map((area) => (
              <StaffActionForm
                action={saveStaffAreaAction}
                className="grid gap-space-3 medium:grid-cols-[1fr_auto_auto]"
                input={(form) => ({
                  areaId: area.id,
                  label: form.get('label'),
                  active: form.get('active') === 'on',
                })}
                key={area.id}
                submitLabel={t('Save Work Area')}
                submitVariant="secondary"
              >
                <input
                  aria-label={t('Work area label')}
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  defaultValue={area.label}
                  maxLength={80}
                  name="label"
                />
                <label className="flex min-h-12 items-center gap-space-2 text-caption">
                  <input
                    defaultChecked={area.active}
                    name="active"
                    type="checkbox"
                  />
                  {t('Active')}
                </label>
              </StaffActionForm>
            ))}
            <StaffActionForm
              action={saveStaffAreaAction}
              className="grid gap-space-3 medium:grid-cols-[1fr_auto]"
              input={(form) => ({
                areaId: null,
                label: form.get('label'),
                active: true,
              })}
              submitLabel={t('Add Work Area')}
            >
              <input
                aria-label={t('New work area label')}
                className="min-h-12 rounded-md border border-rule px-space-3"
                maxLength={80}
                name="label"
                required
              />
            </StaffActionForm>
          </div>
        </details>
        <details className="rounded-md border border-rule p-space-4">
          <summary className="min-h-12 cursor-pointer content-center text-body-strong">
            {t('Explicit Staff Account Links')}
          </summary>
          <div className="mt-space-3 grid gap-space-4">
            {workspace.staff.map((staff) => (
              <StaffActionForm
                action={linkStaffAccountAction}
                className="grid gap-space-3 medium:grid-cols-[1fr_auto_auto]"
                input={(form) => ({
                  staffId: staff.id,
                  userId: form.get('userId'),
                  active: form.get('active') === 'on',
                })}
                key={staff.id}
                submitLabel={t('Save Link for {name}', { name: staff.name })}
                submitVariant="secondary"
              >
                <label className="grid gap-space-1 text-caption">
                  {t('Account for {name}', { name: staff.name })}
                  <select
                    className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                    name="userId"
                    required
                  >
                    {workspace.accounts.map((account) => (
                      <option key={account.user_id} value={account.user_id}>
                        {account.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-h-12 items-center gap-space-2 text-caption">
                  <input defaultChecked name="active" type="checkbox" />
                  {t('Active link')}
                </label>
              </StaffActionForm>
            ))}
          </div>
        </details>
        <details className="rounded-md border border-rule p-space-4">
          <summary className="min-h-12 cursor-pointer content-center text-body-strong">
            {t('Supervisor Delegation')}
          </summary>
          <div className="mt-space-3 grid gap-space-4">
            {workspace.supervisors.map((supervisor) => {
              const current = workspace.delegations.find(
                (item) => item.membership_id === supervisor.membership_id,
              );
              return (
                <StaffActionForm
                  action={saveStaffDelegationAction}
                  className="grid gap-space-3 rounded-md border border-rule p-space-3"
                  input={(form) => ({
                    membershipId: supervisor.membership_id,
                    scope: form.get('scope'),
                    title: form.get('title'),
                    teamIds:
                      form.get('scope') === 'all' ? [] : form.getAll('teamIds'),
                    active: form.get('active') === 'on',
                  })}
                  key={supervisor.membership_id}
                  submitLabel={t('Save Scope for {name}', {
                    name: supervisor.name,
                  })}
                  submitVariant="secondary"
                >
                  <p className="text-body-strong">{supervisor.name}</p>
                  <label className="flex min-h-12 items-center gap-space-2 text-body">
                    <input
                      defaultChecked={current?.active ?? true}
                      name="active"
                      type="checkbox"
                    />
                    {t('Active delegation')}
                  </label>
                  <label className="grid gap-space-1 text-caption">
                    {t('Scope')}
                    <select
                      className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                      defaultValue={current?.scope ?? 'selected'}
                      name="scope"
                    >
                      <option value="all">{t('All Teams')}</option>
                      <option value="selected">{t('Selected Teams')}</option>
                    </select>
                  </label>
                  <label className="grid gap-space-1 text-caption">
                    {t('Manager label')}
                    <input
                      className="min-h-12 rounded-md border border-rule px-space-3"
                      defaultValue={
                        current?.title ?? workspace.settings.manager_title
                      }
                      maxLength={80}
                      name="title"
                    />
                  </label>
                  <fieldset className="grid gap-space-2">
                    <legend className="text-caption font-semibold">
                      {t('Selected team scope')}
                    </legend>
                    {workspace.teams.map((team) => (
                      <label
                        className="flex min-h-11 items-center gap-space-2 text-caption"
                        key={team.id}
                      >
                        <input
                          defaultChecked={current?.team_ids.includes(team.id)}
                          name="teamIds"
                          type="checkbox"
                          value={team.id}
                        />
                        {team.name}
                      </label>
                    ))}
                  </fieldset>
                </StaffActionForm>
              );
            })}
          </div>
        </details>
      </div>
    </Card>
  );
}
