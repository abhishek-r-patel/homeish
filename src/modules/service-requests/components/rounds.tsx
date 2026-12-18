// Phone-first daily common-area checklist shared by guards, supervisors and admins.
'use client';

import {
  recordServiceRequestInspectionRecheckAction,
  recordServiceRequestRoundCheckAction,
  saveServiceRequestInspectionPointAction,
} from '@/app/(resident)/requests/actions';
import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type {
  ServiceRequestIntakeOptions,
  ServiceRequestRoundsToday,
  ServiceRequestUnresolvedInspection,
} from '@/modules/service-requests/schemas/report-validation';
import { useState } from 'react';
import {
  ServiceRequestActionForm,
  type RequestFormAction,
} from './action-form';
import { PRIORITY_OPTIONS } from './priority-field';

const fieldClass =
  'min-h-12 w-full min-w-0 rounded-md border border-rule-strong bg-surface px-space-3 text-body focus-visible:outline-2 focus-visible:outline-focus';

type Point = ServiceRequestRoundsToday['points'][number];

function timeOf(value: string) {
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value));
}

function IssueForm({
  action,
  options,
  point,
}: {
  action: RequestFormAction;
  options: ServiceRequestIntakeOptions;
  point: Point;
}) {
  const { translate: t } = useUiTranslator();
  const [clientRequestId] = useState(() => crypto.randomUUID());
  const [follow, setFollow] = useState<'none' | 'raise' | 'link'>('raise');
  const [issueAction, setIssueAction] = useState<'new' | 'same'>(
    point.open_issues.length > 0 ? 'same' : 'new',
  );
  return (
    <ServiceRequestActionForm
      action={action}
      buttonSize="guard"
      buttonVariant="destructive"
      input={(formData) => ({
        pointId: point.id,
        result: 'issue',
        note: String(formData.get('note') ?? '').trim() || null,
        action: follow,
        categoryId:
          follow === 'raise'
            ? String(formData.get('categoryId') ?? '') || null
            : null,
        priority:
          follow === 'raise'
            ? String(formData.get('priority') ?? 'medium')
            : null,
        linkRequestId:
          follow === 'link'
            ? String(formData.get('linkRequestId') ?? '') || null
            : null,
        clientRequestId,
        issueAction,
        rootIssueId:
          issueAction === 'same'
            ? String(formData.get('rootIssueId') ?? '') || null
            : null,
      })}
      submitLabel={t('Record Issue')}
    >
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`round-note-${point.id}`}
      >
        {t('What Is Wrong?')}
        <textarea
          className={fieldClass}
          id={`round-note-${point.id}`}
          maxLength={500}
          name="note"
          required
        />
      </label>
      {point.open_issues.length > 0 ? (
        <fieldset className="grid gap-space-2 border-0 p-0">
          <legend className="text-body-strong">{t('Issue Identity')}</legend>
          <label className="flex min-h-12 items-center gap-space-2">
            <input
              checked={issueAction === 'same'}
              name={`issue-action-${point.id}`}
              onChange={() => setIssueAction('same')}
              type="radio"
              value="same"
            />
            {t('Same Unresolved Issue')}
          </label>
          <label className="flex min-h-12 items-center gap-space-2">
            <input
              checked={issueAction === 'new'}
              name={`issue-action-${point.id}`}
              onChange={() => setIssueAction('new')}
              type="radio"
              value="new"
            />
            {t('New Issue')}
          </label>
          {issueAction === 'same' ? (
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor={`round-root-${point.id}`}
            >
              {t('Unresolved Issue')}
              <select
                className={fieldClass}
                id={`round-root-${point.id}`}
                name="rootIssueId"
                required
              >
                {point.open_issues.map((issue) => (
                  <option key={issue.id} value={issue.id}>
                    {issue.check_date} · {issue.note}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </fieldset>
      ) : null}
      <fieldset className="grid min-w-0 gap-space-2 border-0 p-0">
        <legend className="text-body-strong">{t('Next Step')}</legend>
        {(
          [
            ['raise', 'Raise a request'],
            ['link', 'Link an open request'],
            ['none', 'Only record the issue'],
          ] as const
        ).map(([value, label]) => (
          <label className="flex min-h-12 items-center gap-space-2" key={value}>
            <input
              checked={follow === value}
              name={`follow-${point.id}`}
              onChange={() => setFollow(value)}
              type="radio"
              value={value}
            />
            {t(label)}
          </label>
        ))}
      </fieldset>
      {follow === 'raise' ? (
        <>
          <label
            className="grid gap-space-1 text-body-strong"
            htmlFor={`round-category-${point.id}`}
          >
            {t('Category')}
            <select
              className={fieldClass}
              id={`round-category-${point.id}`}
              name="categoryId"
              required
            >
              <option value="">{t('Choose a Category')}</option>
              {options.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label
            className="grid gap-space-1 text-body-strong"
            htmlFor={`round-priority-${point.id}`}
          >
            {t('Priority')}
            <select
              className={fieldClass}
              defaultValue="medium"
              id={`round-priority-${point.id}`}
              name="priority"
            >
              {PRIORITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(option.label)}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : null}
      {follow === 'link' ? (
        <label
          className="grid gap-space-1 text-body-strong"
          htmlFor={`round-link-${point.id}`}
        >
          {t('Open common-area request')}
          <select
            className={fieldClass}
            id={`round-link-${point.id}`}
            name="linkRequestId"
            required
          >
            <option value="">{t('Choose a Request')}</option>
            {options.open_common_requests.map((request) => (
              <option key={request.id} value={request.id}>
                {request.category} · {request.summary}
              </option>
            ))}
          </select>
          {options.open_common_requests.length === 0 ? (
            <span className="text-caption text-ink-muted">
              {t('There is no open common-area request to link.')}
            </span>
          ) : null}
        </label>
      ) : null}
    </ServiceRequestActionForm>
  );
}

function PointRow({
  action,
  options,
  point,
}: {
  action: RequestFormAction;
  options: ServiceRequestIntakeOptions;
  point: Point;
}) {
  const { translate: t } = useUiTranslator();
  const [okRequestId] = useState(() => crypto.randomUUID());
  const [reporting, setReporting] = useState(false);
  return (
    <li className="grid min-w-0 gap-space-3 rounded-md border border-rule bg-surface p-space-4">
      <div className="grid gap-space-1">
        <p className="text-subheading font-semibold">{point.name}</p>
        {point.area_label ? (
          <p className="text-caption text-ink-muted">{point.area_label}</p>
        ) : null}
        {point.location_note ? (
          <p className="text-caption text-ink-muted">{point.location_note}</p>
        ) : null}
        {point.expected_time ? (
          <p className="text-caption text-ink-muted">
            {t('Expected by {time}', {
              time: point.expected_time.slice(0, 5),
            })}
          </p>
        ) : null}
      </div>
      {point.missed ? (
        <p className="text-body-strong text-danger">{t('Missed Check Time')}</p>
      ) : null}
      {point.check ? (
        <p
          className={`text-body-strong ${point.check.result === 'ok' ? 'text-success' : 'text-danger'}`}
        >
          {point.check.result === 'ok' ? t('OK') : t('Issue')}
          {' · '}
          {t('{name} at {time}', {
            name: point.check.checked_by_name ?? t('Member'),
            time: timeOf(point.check.created_at),
          })}
          {point.check.note ? (
            <span className="block text-body font-normal text-ink">
              {point.check.note}
            </span>
          ) : null}
        </p>
      ) : reporting ? (
        <div className="grid gap-space-3">
          <IssueForm action={action} options={options} point={point} />
          <Button
            key="cancel-inspection"
            onClick={() => setReporting(false)}
            size="guard"
            variant="secondary"
          >
            {t('Cancel')}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-space-3">
          <ServiceRequestActionForm
            action={action}
            buttonSize="guard"
            buttonVariant="success"
            className="grid"
            input={() => ({
              pointId: point.id,
              result: 'ok',
              note: null,
              action: 'none',
              categoryId: null,
              priority: null,
              linkRequestId: null,
              clientRequestId: okRequestId,
              issueAction: 'new',
              rootIssueId: null,
            })}
            submitLabel={t('OK')}
          >
            {null}
          </ServiceRequestActionForm>
          <Button
            key="report-inspection"
            onClick={() => setReporting(true)}
            size="guard"
            variant="destructive"
          >
            {t('Issue')}
          </Button>
        </div>
      )}
    </li>
  );
}

export function ServiceRequestRoundsChecklist({
  action = recordServiceRequestRoundCheckAction,
  options,
  today,
}: {
  action?: RequestFormAction;
  options: ServiceRequestIntakeOptions;
  today: ServiceRequestRoundsToday;
}) {
  const { translate: t } = useUiTranslator();
  const points = today.points.filter((point) => point.active);
  const done = points.filter((point) => point.check).length;
  return (
    <section className="grid min-w-0 gap-space-4">
      <p className="text-body text-ink-muted">
        {t('{done} of {total} points checked today', {
          done,
          total: points.length,
        })}
      </p>
      {points.length === 0 ? (
        <Card title={t('No Check Points Yet')}>
          <p className="text-body text-ink-muted">
            {t('An admin adds the points to check each day.')}
          </p>
        </Card>
      ) : (
        <ul className="grid gap-space-3">
          {points.map((point) => (
            <PointRow
              action={action}
              key={point.id}
              options={options}
              point={point}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function PointForm({
  action,
  point,
  areas,
}: {
  action: RequestFormAction;
  point?: Point;
  areas: ServiceRequestRoundsToday['areas'];
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ServiceRequestActionForm
      action={action}
      input={(formData) => ({
        id: point?.id ?? null,
        name: String(formData.get('name') ?? ''),
        locationNote: String(formData.get('locationNote') ?? '').trim() || null,
        sortOrder: Number(formData.get('sortOrder') ?? 0),
        active: formData.has('active'),
        areaId: String(formData.get('areaId') ?? '') || null,
        expectedTime: String(formData.get('expectedTime') ?? '') || null,
        selfRecheckAllowed: formData.has('selfRecheckAllowed'),
        expectedVersion: point?.version ?? null,
      })}
      submitLabel={point ? t('Save Point') : t('Add Point')}
    >
      <label className="grid min-w-0 gap-space-1 text-body-strong">
        {t('Zone (Optional)')}
        <select
          className={fieldClass}
          defaultValue={point?.area_id ?? ''}
          name="areaId"
        >
          <option value="">{t('No Zone')}</option>
          {areas.map((area) => (
            <option key={area.id} value={area.id}>
              {area.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid min-w-0 gap-space-1 text-body-strong">
        {t('Expected Time (Optional)')}
        <input
          className={fieldClass}
          defaultValue={point?.expected_time?.slice(0, 5) ?? ''}
          name="expectedTime"
          type="time"
        />
      </label>
      <label className="grid min-w-0 gap-space-1 text-body-strong">
        {t('Name')}
        <input
          className={fieldClass}
          defaultValue={point?.name ?? ''}
          maxLength={120}
          name="name"
          required
        />
      </label>
      <label className="grid min-w-0 gap-space-1 text-body-strong">
        {t('Where to Find It (Optional)')}
        <input
          className={fieldClass}
          defaultValue={point?.location_note ?? ''}
          maxLength={200}
          name="locationNote"
        />
      </label>
      <label className="grid min-w-0 gap-space-1 text-body-strong">
        {t('Display Order')}
        <input
          className={fieldClass}
          defaultValue={point?.sort_order ?? 0}
          max={9999}
          min={0}
          name="sortOrder"
          required
          type="number"
        />
      </label>
      <label className="flex min-h-12 items-center gap-space-2">
        <input
          defaultChecked={point?.active ?? true}
          name="active"
          type="checkbox"
        />
        {t('Active')}
      </label>
      <label className="flex min-h-12 items-center gap-space-2">
        <input
          defaultChecked={point?.self_recheck_allowed ?? false}
          name="selfRecheckAllowed"
          type="checkbox"
        />
        {t('Allow self-recheck for this point')}
      </label>
    </ServiceRequestActionForm>
  );
}

export function ServiceRequestInspectionPointManager({
  action = saveServiceRequestInspectionPointAction,
  points,
  areas = [],
}: {
  action?: RequestFormAction;
  points: Point[];
  areas?: ServiceRequestRoundsToday['areas'];
}) {
  const { translate: t } = useUiTranslator();
  return (
    <div className="grid gap-space-4">
      <Card className="min-w-0" title={t('Add a Check Point')}>
        <PointForm action={action} areas={areas} />
      </Card>
      {points.map((point) => (
        <Card className="min-w-0" key={point.id} title={point.name}>
          <PointForm action={action} areas={areas} point={point} />
        </Card>
      ))}
    </div>
  );
}

export function ServiceRequestInspectionRechecks({
  action = recordServiceRequestInspectionRecheckAction,
  inspections,
}: {
  action?: RequestFormAction;
  inspections: ServiceRequestUnresolvedInspection[];
}) {
  const { translate: t } = useUiTranslator();
  return (
    <section className="grid gap-space-3" id="awaiting-recheck">
      <header className="grid gap-space-1">
        <h2 className="text-heading font-semibold">{t('Awaiting Recheck')}</h2>
        <p className="text-caption text-ink-muted">
          {t(
            'A routine OK is not a repair check. Keep every attempt in history.',
          )}
        </p>
      </header>
      {inspections.length === 0 ? (
        <Card title={t('No Rechecks Waiting')}>
          <p className="text-body text-ink-muted">
            {t('New failed inspections will appear here.')}
          </p>
        </Card>
      ) : (
        inspections.map((inspection) => (
          <Card
            key={inspection.issue_id}
            title={t(
              inspection.status === 'open'
                ? '{point} · Recheck'
                : '{point} · Recheck History',
              { point: inspection.point_name },
            )}
          >
            <div className="grid gap-space-4">
              <div className="grid gap-space-1 text-caption text-ink-muted">
                {inspection.area_label ? (
                  <span>{inspection.area_label}</span>
                ) : null}
                <span>
                  {inspection.check_date} · {inspection.observations}{' '}
                  {t('daily observations')}
                </span>
                {inspection.note ? <span>{inspection.note}</span> : null}
                {inspection.pending_recheck ? (
                  <span>
                    {inspection.pending_recheck.duty_occurrence_id
                      ? t('Submitted work')
                      : t('Independent follow-up')}
                    {inspection.pending_recheck.due_at
                      ? ` · ${t('Due')} ${inspection.pending_recheck.due_at}`
                      : ''}
                  </span>
                ) : (
                  <span>{t('Fix work, then record a recheck')}</span>
                )}
              </div>
              {inspection.status === 'open'
                ? (['pass', 'fail'] as const).map((result) => (
                    <ServiceRequestActionForm
                      action={action}
                      key={result}
                      input={(form) => ({
                        issueId: inspection.issue_id,
                        recheckId: inspection.pending_recheck?.id ?? null,
                        result,
                        fixerDescription:
                          String(form.get('fixerDescription') ?? '').trim() ||
                          null,
                        reason: String(form.get('reason') ?? ''),
                        independenceConfirmed:
                          form.get('independenceConfirmed') === 'true',
                        clientRequestId: crypto.randomUUID(),
                      })}
                      submitLabel={t(
                        result === 'pass' ? 'Pass Recheck' : 'Fail Recheck',
                      )}
                      buttonVariant={
                        result === 'pass' ? 'success' : 'destructive'
                      }
                    >
                      {!inspection.pending_recheck?.duty_occurrence_id ? (
                        <label className="grid gap-space-1 text-body-strong">
                          {t('Who fixed it?')}
                          <input
                            className={fieldClass}
                            maxLength={200}
                            name="fixerDescription"
                            required
                          />
                        </label>
                      ) : null}
                      <label className="grid gap-space-1 text-body-strong">
                        {t(
                          result === 'pass'
                            ? 'Pass Reason'
                            : 'Why It Still Fails',
                        )}
                        <textarea
                          className={fieldClass}
                          maxLength={500}
                          name="reason"
                          required
                        />
                      </label>
                      {!inspection.self_recheck_allowed ? (
                        <label className="flex min-h-12 items-center gap-space-2">
                          <input
                            name="independenceConfirmed"
                            required
                            type="checkbox"
                            value="true"
                          />
                          {t('I did not perform this repair')}
                        </label>
                      ) : (
                        <input
                          name="independenceConfirmed"
                          type="hidden"
                          value="true"
                        />
                      )}
                    </ServiceRequestActionForm>
                  ))
                : null}
              {inspection.rechecks.length > 0 ? (
                <ol className="grid gap-space-2 border-t border-rule pt-space-3">
                  {inspection.rechecks.map((recheck) => (
                    <li
                      className="text-caption text-ink-muted"
                      key={recheck.id}
                    >
                      {recheck.sequence} · {t(recheck.result)}
                      {recheck.checked_at ? ` · ${recheck.checked_at}` : ''}
                      {recheck.reason ? ` · ${recheck.reason}` : ''}
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
          </Card>
        ))
      )}
    </section>
  );
}
