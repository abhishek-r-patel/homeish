// Let administrators manage patrol checkpoints, schedules and incidents and review missed rounds; committee members read only.
'use client';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  patrolIncidentCloseInputSchema,
  patrolIncidentNoteInputSchema,
  type PatrolAdminWorkspace,
} from '@/modules/patrol/schemas/validation';
import {
  PATROL_CATEGORY_LABELS,
  formatPatrolCode,
} from '@/modules/patrol/server/presentation';
import {
  computePatrolRounds,
  currentPatrolRounds,
  missedPatrolCheckpoints,
} from '@/modules/patrol/server/rounds';
import { useId, useMemo } from 'react';
import { CheckpointForm, ScheduleForm, summaryClass } from './admin-forms';
import { PatrolPhotoRetention } from './admin-settings';
import {
  PatrolHandoverItem,
  PatrolIncidentItem,
  PatrolRoundItem,
} from './records';
import {
  PATROL_ACTIONS,
  PatrolQuickAction,
  formatClockTime,
  formatInterval,
  formatPatrolClock,
  formatPatrolTime,
  type PatrolActions,
} from './shared';

const HOUR = 3_600_000;
const MISSED_HOURS = 48;

export function PatrolAdminView({
  workspace,
  actions = PATROL_ACTIONS,
  fileRequest,
}: {
  workspace: PatrolAdminWorkspace & { can_edit_settings?: boolean };
  actions?: PatrolActions;
  fileRequest?: typeof fetch;
}) {
  const { locale, translate: t } = useUiTranslator();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  const id = useId();
  const timeZone = workspace.timezone;
  const manage = workspace.can_manage;
  const now = useMemo(
    () => new Date(workspace.generated_at),
    [workspace.generated_at],
  );
  const names = useMemo(
    () =>
      new Map(
        workspace.checkpoints.map((checkpoint) => [
          checkpoint.id,
          checkpoint.name,
        ]),
      ),
    [workspace.checkpoints],
  );
  const active = workspace.checkpoints.filter(
    (checkpoint) => checkpoint.active,
  );
  const inactive = workspace.checkpoints.filter(
    (checkpoint) => !checkpoint.active,
  );
  const rounds = useMemo(() => {
    const horizon = now.getTime() - MISSED_HOURS * HOUR;
    return computePatrolRounds({
      timeZone,
      schedules: workspace.schedules,
      scans: workspace.scans,
      activeCheckpointIds: new Set(
        workspace.checkpoints
          .filter((checkpoint) => checkpoint.active)
          .map((checkpoint) => checkpoint.id),
      ),
      now,
      from: new Date(horizon),
      until: now,
    }).filter((round) => round.start.getTime() >= horizon);
  }, [
    timeZone,
    workspace.schedules,
    workspace.scans,
    workspace.checkpoints,
    now,
  ]);
  const missed = missedPatrolCheckpoints(rounds);
  const current = currentPatrolRounds(rounds, now);
  const openIncidents = workspace.incidents.filter(
    (incident) => incident.status === 'open',
  );

  return (
    <section className="grid min-w-0 gap-space-5">
      <h1 className="text-title font-semibold">{t('Guard patrol')}</h1>
      {manage ? null : (
        <Banner tone="neutral" title={t('View only')}>
          {t(
            'Only administrators can change checkpoints, schedules, incidents and settings.',
          )}
        </Banner>
      )}

      <Card
        title={t('Missed checkpoints')}
        description={t(
          'Checkpoints not scanned within their round and grace period in the last {hours} hours.',
          { hours: number(MISSED_HOURS) },
        )}
      >
        {missed.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t(
              workspace.schedules.some((schedule) => schedule.active)
                ? 'No missed checkpoints.'
                : 'No active schedule. Add a schedule to track rounds.',
            )}
          </p>
        ) : (
          <ul className="grid gap-space-2">
            {missed.map((item) => (
              <li
                key={`${item.scheduleId}-${item.checkpointId}-${item.windowStart.toISOString()}`}
                className="text-caption"
              >
                <span className="text-body-strong text-danger">
                  {names.get(item.checkpointId) ?? t('Checkpoint')}
                </span>{' '}
                ·{' '}
                {t('{name} round from {start}, due by {deadline}', {
                  name: item.scheduleName,
                  start: formatPatrolTime(item.windowStart, timeZone, locale),
                  deadline: formatPatrolClock(item.deadline, timeZone, locale),
                })}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {current.length > 0 ? (
        <Card title={t('Rounds in progress')}>
          <ul className="grid gap-space-3">
            {current.map((round) => (
              <PatrolRoundItem
                key={`${round.scheduleId}-${round.start.toISOString()}`}
                round={round}
                checkpointNames={names}
                timeZone={timeZone}
              />
            ))}
          </ul>
        </Card>
      ) : null}

      <Card
        title={t('Incidents')}
        description={t(
          '{count} open. Guards report incidents from the patrol screen.',
          { count: number(openIncidents.length) },
        )}
      >
        {workspace.incidents.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('No incidents reported.')}
          </p>
        ) : (
          <ul className="grid gap-space-3">
            {workspace.incidents.map((incident) => (
              <PatrolIncidentItem
                key={incident.id}
                incident={incident}
                timeZone={timeZone}
                request={fileRequest}
              >
                {manage && incident.status === 'open' ? (
                  <div className="grid gap-space-3">
                    <details className="grid gap-space-2">
                      <summary className={summaryClass}>
                        {t('Add a follow-up note')}
                      </summary>
                      <ModuleActionForm
                        action={actions.addIncidentNote}
                        submitLabel={t('Add note')}
                        input={(form) =>
                          patrolIncidentNoteInputSchema.parse({
                            incidentId: incident.id,
                            body: String(form.get('body') ?? ''),
                          })
                        }
                      >
                        <TextAreaInput
                          id={`${id}-note-${incident.id}`}
                          name="body"
                          label={t('Follow-up note')}
                          required
                          maxLength={1000}
                        />
                      </ModuleActionForm>
                    </details>
                    <details className="grid gap-space-2">
                      <summary className={summaryClass}>
                        {t('Close {category} incident', {
                          category: t(
                            PATROL_CATEGORY_LABELS[incident.category],
                          ).toLowerCase(),
                        })}
                      </summary>
                      <ModuleActionForm
                        action={actions.closeIncident}
                        submitLabel={t('Close incident')}
                        input={(form) =>
                          patrolIncidentCloseInputSchema.parse({
                            incidentId: incident.id,
                            resolution: String(form.get('resolution') ?? ''),
                          })
                        }
                      >
                        <TextAreaInput
                          id={`${id}-resolution-${incident.id}`}
                          name="resolution"
                          label={t('Resolution')}
                          helpText={t(
                            'What was done. The reporting guard is told.',
                          )}
                          required
                          maxLength={1000}
                        />
                      </ModuleActionForm>
                    </details>
                  </div>
                ) : null}
              </PatrolIncidentItem>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title={t('Checkpoints')}
        description={t(
          '{count} active. Each has a QR sticker and a typed code for phones that cannot scan.',
          { count: number(active.length) },
        )}
      >
        <div className="grid gap-space-4">
          {manage && active.length > 0 ? (
            <a
              href="/admin/patrol/print"
              className="inline-flex min-h-12 items-center text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
            >
              {t('Print the QR sheet (A4)')}
            </a>
          ) : null}
          {manage && active.length > 0 ? (
            <p className="text-caption text-ink-muted">
              {t('The printed checkpoint sheet is in English.')}
            </p>
          ) : null}
          {workspace.checkpoints.length === 0 ? (
            <p className="text-body text-ink-muted">
              {t('No checkpoints yet.')}
            </p>
          ) : (
            <ul className="grid gap-space-3">
              {[...active, ...inactive].map((checkpoint) => (
                <li
                  key={checkpoint.id}
                  className="grid min-w-0 gap-space-3 rounded-md border border-rule p-space-4"
                >
                  <div className="grid gap-space-1">
                    <p className="text-body-strong break-words">
                      {checkpoint.name}
                      {checkpoint.active ? '' : ` ${t('(turned off)')}`}
                    </p>
                    <p className="text-caption text-ink-muted">
                      {t('Code')}{' '}
                      <span className="font-mono text-ink">
                        {formatPatrolCode(checkpoint.code)}
                      </span>
                      {checkpoint.location_note
                        ? ` · ${checkpoint.location_note}`
                        : ''}
                    </p>
                  </div>
                  {manage ? (
                    <div className="grid gap-space-3">
                      <details className="grid gap-space-2">
                        <summary className={summaryClass}>
                          {t('Edit {name}', { name: checkpoint.name })}
                        </summary>
                        <CheckpointForm
                          checkpoint={checkpoint}
                          actions={actions}
                        />
                      </details>
                      <PatrolQuickAction
                        action={actions.setCheckpointActive}
                        input={{
                          checkpointId: checkpoint.id,
                          active: !checkpoint.active,
                          expectedVersion: checkpoint.version,
                        }}
                        label={t(
                          checkpoint.active
                            ? 'Turn off {name}'
                            : 'Turn on {name}',
                          { name: checkpoint.name },
                        )}
                        confirmMessage={
                          checkpoint.active
                            ? t(
                                'Turn off this checkpoint? Guards can no longer scan it and rounds skip it until you turn it back on.',
                              )
                            : undefined
                        }
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {manage ? (
            <details className="grid gap-space-2">
              <summary className={summaryClass}>
                {t('Add a checkpoint')}
              </summary>
              <CheckpointForm checkpoint={null} actions={actions} />
            </details>
          ) : null}
        </div>
      </Card>

      <Card
        title={t('Schedules')}
        description={t(
          'Each round needs every included checkpoint scanned once.',
        )}
      >
        <div className="grid gap-space-4">
          {workspace.schedules.length === 0 ? (
            <p className="text-body text-ink-muted">{t('No schedules yet.')}</p>
          ) : (
            <ul className="grid gap-space-3">
              {workspace.schedules.map((schedule) => (
                <li
                  key={schedule.id}
                  className="grid min-w-0 gap-space-3 rounded-md border border-rule p-space-4"
                >
                  <div className="grid gap-space-1">
                    <p className="text-body-strong break-words">
                      {schedule.name}
                      {schedule.active ? '' : ` ${t('(turned off)')}`}
                    </p>
                    <p className="text-caption text-ink-muted">
                      {t(
                        '{start} to {end}, a round {interval}, grace {grace} minutes',
                        {
                          start: formatClockTime(schedule.shift_start, locale),
                          end: formatClockTime(schedule.shift_end, locale),
                          interval: formatInterval(
                            schedule.interval_minutes,
                            locale,
                          ),
                          grace: number(schedule.grace_minutes),
                        },
                      )}
                    </p>
                    <p className="text-caption">
                      {schedule.checkpoints
                        .map((link) => names.get(link.checkpoint_id))
                        .filter(Boolean)
                        .join(', ') || t('No checkpoints')}
                    </p>
                  </div>
                  {manage ? (
                    <div className="grid gap-space-3">
                      <details className="grid gap-space-2">
                        <summary className={summaryClass}>
                          {t('Edit {name}', { name: schedule.name })}
                        </summary>
                        <ScheduleForm
                          schedule={schedule}
                          checkpoints={active}
                          actions={actions}
                        />
                      </details>
                      <PatrolQuickAction
                        action={actions.setScheduleActive}
                        input={{
                          scheduleId: schedule.id,
                          active: !schedule.active,
                          expectedVersion: schedule.version,
                        }}
                        label={t(
                          schedule.active
                            ? 'Turn off {name}'
                            : 'Turn on {name}',
                          { name: schedule.name },
                        )}
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {manage ? (
            <details className="grid gap-space-2">
              <summary className={summaryClass}>{t('Add a schedule')}</summary>
              <ScheduleForm
                schedule={null}
                checkpoints={active}
                actions={actions}
              />
            </details>
          ) : null}
        </div>
      </Card>

      <Card
        title={t('Recent scans')}
        description={t('Who scanned what in the last {hours} hours.', {
          hours: number(MISSED_HOURS),
        })}
      >
        {workspace.scans.length === 0 ? (
          <p className="text-body text-ink-muted">{t('No scans.')}</p>
        ) : (
          <ul className="grid gap-space-2">
            {workspace.scans.slice(0, 50).map((scan) => (
              <li key={scan.id} className="text-caption">
                <span className="text-body-strong">
                  {names.get(scan.checkpoint_id) ?? t('Checkpoint')}
                </span>{' '}
                · {formatPatrolTime(scan.scanned_at, timeZone, locale)} ·{' '}
                {scan.scanned_by_name}
                {scan.method === 'typed' ? ` · ${t('typed code')}` : ''}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t('Shift handover notes')} description={t('Last 7 days.')}>
        {workspace.handover_notes.length === 0 ? (
          <p className="text-body text-ink-muted">{t('No recent notes.')}</p>
        ) : (
          <ul className="grid gap-space-3">
            {workspace.handover_notes.map((note) => (
              <PatrolHandoverItem
                key={note.id}
                note={{ ...note, is_mine: false }}
                timeZone={timeZone}
              />
            ))}
          </ul>
        )}
      </Card>

      <PatrolPhotoRetention
        actions={actions}
        canManage={manage}
        workspace={workspace}
      />
    </section>
  );
}
