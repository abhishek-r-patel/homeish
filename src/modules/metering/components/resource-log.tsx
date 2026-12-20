// Manage resource sources, assigned diary entries, review and operational forecasts.
'use client';
import { useId } from 'react';
import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  METERING_MEASUREMENT_MODES,
  METERING_RESOURCE_ENTRY_KINDS,
  METERING_RESOURCE_KINDS,
  METERING_RESOURCE_SOURCE_KINDS,
  METERING_RESOURCE_UNITS,
  METERING_THRESHOLD_KINDS,
  meteringResourceAssignmentInputSchema,
  meteringResourceInputSchema,
  meteringResourceLogInputSchema,
  meteringResourceReviewInputSchema,
  type MeteringResource,
  type MeteringResourceWorkspace,
} from '@/modules/metering/schemas/resources';
import { MeteringResourceForecast } from './forecast';
import type { MeteringActions } from './shared';
import {
  METERING_ACTIONS,
  meteringDisplayValue,
  useMeteringCopy,
} from './shared';

function ResourceForm({
  resource,
  actions,
}: {
  resource: MeteringResource | null;
  actions: MeteringActions;
}) {
  const { t } = useMeteringCopy();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.saveResource}
      idempotent
      submitLabel={
        resource
          ? t('Save {source}', { source: resource.label })
          : t('Add Resource Source')
      }
      input={(form, clientRequestId) =>
        meteringResourceInputSchema.parse({
          resourceId: resource?.id ?? null,
          label: String(form.get('label') ?? ''),
          site: String(form.get('site') ?? ''),
          resourceKind: form.get('resourceKind'),
          sourceKind: form.get('sourceKind'),
          unit: form.get('unit'),
          tankCapacity: String(form.get('tankCapacity') ?? '') || null,
          thresholdKind: form.get('thresholdKind'),
          thresholdValue: String(form.get('thresholdValue') ?? '') || null,
          sourceReference: String(form.get('sourceReference') ?? ''),
          active: form.get('active') === 'on',
          expectedVersion: resource?.version ?? null,
          clientRequestId,
        })
      }
    >
      <div className="grid gap-space-3 medium:grid-cols-2">
        <TextInput
          id={`${id}-label`}
          name="label"
          label={t('Source name')}
          defaultValue={resource?.label}
          required
        />
        <TextInput
          id={`${id}-site`}
          name="site"
          label={t('Site')}
          defaultValue={resource?.site}
          required
        />
        <SelectInput
          id={`${id}-kind`}
          name="resourceKind"
          label={t('Resource kind')}
          defaultValue={resource?.resource_kind}
          options={METERING_RESOURCE_KINDS.map((value) => ({
            value,
            label: value.replaceAll('_', ' '),
          }))}
          required
        />
        <SelectInput
          id={`${id}-source`}
          name="sourceKind"
          label={t('Source type')}
          defaultValue={resource?.source_kind}
          options={METERING_RESOURCE_SOURCE_KINDS.map((value) => ({
            value,
            label: value,
          }))}
          required
        />
        <SelectInput
          id={`${id}-unit`}
          name="unit"
          label={t('Unit')}
          defaultValue={resource?.unit}
          options={METERING_RESOURCE_UNITS.map((value) => ({
            value,
            label: value,
          }))}
          required
        />
        <SelectInput
          id={`${id}-threshold`}
          name="thresholdKind"
          label={t('Variance comparison')}
          defaultValue={resource?.threshold_kind ?? 'manual'}
          options={METERING_THRESHOLD_KINDS.map((value) => ({
            value,
            label: value,
          }))}
          required
        />
        <TextInput
          id={`${id}-tank`}
          name="tankCapacity"
          label={t('Known tank capacity (optional)')}
          defaultValue={resource?.tank_capacity ?? ''}
          inputMode="decimal"
        />
        <TextInput
          id={`${id}-tolerance`}
          name="thresholdValue"
          label={t('Tolerance (optional)')}
          defaultValue={resource?.threshold_value ?? ''}
          inputMode="decimal"
        />
        <TextInput
          id={`${id}-reference`}
          name="sourceReference"
          label={t('Supplier or source reference (optional)')}
          defaultValue={resource?.source_reference ?? ''}
        />
      </div>
      <label className="flex min-h-12 items-center gap-space-2 text-body">
        <input
          name="active"
          type="checkbox"
          defaultChecked={resource?.active ?? true}
        />
        {t('Active source')}
      </label>
    </ModuleActionForm>
  );
}

function AssignmentForm({
  resource,
  workspace,
  actions,
}: {
  resource: MeteringResource;
  workspace: MeteringResourceWorkspace;
  actions: MeteringActions;
}) {
  const { t } = useMeteringCopy();
  const id = useId();
  const existing = workspace.assignments.find(
    (assignment) => assignment.resource_id === resource.id && assignment.active,
  );
  if (!workspace.workers.length) {
    return (
      <p className="text-caption text-ink-muted">
        {t('No active guard or housekeeping supervisor is available.')}
      </p>
    );
  }
  return (
    <ModuleActionForm
      action={actions.assignResource}
      idempotent
      submitLabel={t('Save Field Assignment')}
      input={(form, clientRequestId) => {
        const workerId = String(form.get('assigneeId') ?? '');
        const worker = workspace.workers.find(
          ({ id: item }) => item === workerId,
        );
        return meteringResourceAssignmentInputSchema.parse({
          resourceId: resource.id,
          assigneeId: workerId,
          scopeRole: worker?.role,
          active: true,
          expectedVersion: existing?.version ?? null,
          clientRequestId,
        });
      }}
    >
      <SelectInput
        id={`${id}-worker`}
        name="assigneeId"
        label={t('Assigned field worker')}
        defaultValue={existing?.assignee_id}
        options={workspace.workers.map((worker) => ({
          value: worker.id,
          label: `${worker.name} · ${worker.role}`,
        }))}
        required
      />
    </ModuleActionForm>
  );
}

function ResourceLogForm({
  workspace,
  actions,
}: {
  workspace: MeteringResourceWorkspace;
  actions: MeteringActions;
}) {
  const { t } = useMeteringCopy();
  const id = useId();
  const resources = workspace.resources.filter(({ active }) => active);
  if (!resources.length) return null;
  return (
    <ModuleActionForm
      action={actions.saveResourceLog}
      idempotent
      submitLabel={t('Save Resource Record')}
      input={(form, clientRequestId) =>
        meteringResourceLogInputSchema.parse({
          resourceId: String(form.get('resourceId') ?? ''),
          entryKind: form.get('entryKind'),
          measurementMode: form.get('measurementMode'),
          quantity: String(form.get('quantity') ?? ''),
          occurredAt: new Date(
            `${String(form.get('localDateTime') ?? '')}:00+05:30`,
          ).toISOString(),
          reference: String(form.get('reference') ?? ''),
          evidenceReference:
            String(form.get('evidenceReference') ?? '') || null,
          resetReason: String(form.get('resetReason') ?? ''),
          sourceReadingId: String(form.get('sourceReadingId') ?? '') || null,
          supplierReference: String(form.get('supplierReference') ?? ''),
          supersedesLogId: null,
          clientRequestId,
        })
      }
    >
      <div className="grid gap-space-3 medium:grid-cols-2">
        <SelectInput
          id={`${id}-resource`}
          name="resourceId"
          label={t('Resource source')}
          options={resources.map((resource) => ({
            value: resource.id,
            label: `${resource.site} · ${resource.label} (${resource.unit})`,
          }))}
          required
        />
        <TextInput
          id={`${id}-time`}
          name="localDateTime"
          type="datetime-local"
          label={t('Local date and time')}
          required
        />
        <SelectInput
          id={`${id}-kind`}
          name="entryKind"
          label={t('Entry kind')}
          options={METERING_RESOURCE_ENTRY_KINDS.map((value) => ({
            value,
            label: value,
          }))}
          required
        />
        <SelectInput
          id={`${id}-mode`}
          name="measurementMode"
          label={t('Measurement')}
          defaultValue="interval"
          options={METERING_MEASUREMENT_MODES.map((value) => ({
            value,
            label: value,
          }))}
          required
        />
        <TextInput
          id={`${id}-quantity`}
          name="quantity"
          label={t('Quantity')}
          inputMode="decimal"
          required
        />
        <TextInput
          id={`${id}-reference`}
          name="reference"
          label={t('Reference (optional)')}
        />
        <TextInput
          id={`${id}-evidence`}
          name="evidenceReference"
          label={t('Evidence reference')}
          helpText={
            workspace.can_manage
              ? t('Optional for an administrator; required for assigned staff.')
              : t('Required for assigned field submissions.')
          }
          required={!workspace.can_manage}
        />
        <TextInput
          id={`${id}-supplier`}
          name="supplierReference"
          label={t('Supplier reference (optional)')}
        />
        <SelectInput
          id={`${id}-reading`}
          name="sourceReadingId"
          label={t('Approved common reading (optional)')}
          options={[
            { value: '', label: t('No linked common reading') },
            ...workspace.common_readings.map((reading) => ({
              value: reading.id,
              label: `${reading.meter_label} · ${reading.reading_value} · ${reading.reading_date}`,
            })),
          ]}
        />
        <TextInput
          id={`${id}-reset`}
          name="resetReason"
          label={t('Reset reason (when cumulative value falls)')}
        />
      </div>
    </ModuleActionForm>
  );
}

export function MeteringResourceLog({
  workspace,
  actions = METERING_ACTIONS,
}: {
  workspace: MeteringResourceWorkspace;
  actions?: MeteringActions;
}) {
  const { locale, t } = useMeteringCopy();
  const pending = workspace.logs.filter(({ status }) => status === 'submitted');
  const confirmed = workspace.logs.filter(
    ({ status }) => status === 'confirmed',
  );
  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Operational Resource Diary')}
        description={t(
          'Reviewed common-resource records are separate from individual utility bills.',
        )}
      >
        {workspace.resources.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('No resource sources yet.')}
          </p>
        ) : (
          <ul className="grid gap-space-3">
            {workspace.resources.map((resource) => {
              return (
                <li
                  key={resource.id}
                  className="grid gap-space-2 rounded-md border border-rule p-space-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-space-2">
                    <div>
                      <p className="font-semibold">
                        {resource.site} · {resource.label}
                      </p>
                      <p className="text-caption text-ink-muted">
                        {resource.resource_kind.replaceAll('_', ' ')} ·{' '}
                        {resource.source_kind} · {resource.unit}
                      </p>
                    </div>
                    <span className="text-caption">
                      {t(resource.active ? 'Active' : 'Not active')}
                    </span>
                  </div>
                  <MeteringResourceForecast
                    resource={resource}
                    logs={workspace.logs}
                  />
                  {workspace.can_manage ? (
                    <details>
                      <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                        {t('Edit source or assignment')}
                      </summary>
                      <div className="grid gap-space-4 pt-space-3">
                        <ResourceForm resource={resource} actions={actions} />
                        <AssignmentForm
                          resource={resource}
                          workspace={workspace}
                          actions={actions}
                        />
                      </div>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {workspace.can_manage ? (
          <details className="pt-space-4">
            <summary className="min-h-12 cursor-pointer content-center text-brand underline">
              {t('Add Resource Source')}
            </summary>
            <div className="pt-space-3">
              <ResourceForm resource={null} actions={actions} />
            </div>
          </details>
        ) : null}
      </Card>

      <Card title={t('Record a Resource Entry')}>
        {workspace.can_manage ||
        workspace.assignments.some(({ active }) => active) ? (
          <ResourceLogForm workspace={workspace} actions={actions} />
        ) : (
          <Banner tone="neutral" title={t('No assigned source')}>
            {t('Ask an administrator to assign a resource before recording.')}
          </Banner>
        )}
      </Card>

      {workspace.can_review ? (
        <Card title={t('Resource Records to Review')}>
          {pending.length === 0 ? (
            <p className="text-body text-ink-muted">
              {t('Nothing is waiting for review.')}
            </p>
          ) : (
            <ul className="grid gap-space-3">
              {pending.map((log) => (
                <li
                  key={log.id}
                  className="rounded-md border border-rule p-space-4"
                >
                  <p className="font-semibold">
                    {log.site} · {log.resource_label}
                  </p>
                  <p className="text-body">
                    {meteringDisplayValue(log.quantity, locale)}{' '}
                    {log.resource_unit} · {log.entry_kind}
                  </p>
                  <ModuleActionForm
                    action={actions.reviewResourceLog}
                    submitLabel={t('Confirm Record')}
                    input={(_, clientRequestId) =>
                      meteringResourceReviewInputSchema.parse({
                        logId: log.id,
                        decision: 'confirm',
                        reason: null,
                        expectedVersion: log.review_version,
                        clientRequestId,
                      })
                    }
                  >
                    <p className="text-caption text-ink-muted">
                      {t('Confirm only after checking the evidence reference.')}
                    </p>
                  </ModuleActionForm>
                  <details>
                    <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                      {t('Return for correction')}
                    </summary>
                    <ModuleActionForm
                      action={actions.reviewResourceLog}
                      submitLabel={t('Return Record')}
                      input={(form, clientRequestId) =>
                        meteringResourceReviewInputSchema.parse({
                          logId: log.id,
                          decision: 'return',
                          reason: String(form.get('reason') ?? ''),
                          expectedVersion: log.review_version,
                          clientRequestId,
                        })
                      }
                    >
                      <TextAreaInput
                        id={`resource-return-${log.id}`}
                        name="reason"
                        label={t('Reason for return')}
                        required
                      />
                    </ModuleActionForm>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      <Card title={t('Reviewed Records')}>
        {confirmed.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('No confirmed resource records yet.')}
          </p>
        ) : (
          <ul className="grid gap-space-2">
            {confirmed.slice(0, 20).map((log) => (
              <li key={log.id} className="text-body">
                {log.local_date} · {log.site} · {log.resource_label} ·{' '}
                {meteringDisplayValue(log.quantity, locale)} {log.resource_unit}{' '}
                · {log.entry_kind}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
