// Show the role-scoped moving schedule and optional creation/settings controls.
'use client';

import { Button } from '@/components/ui/button';
import { StatusChip, statusMap } from '@/components/ui/data-display';
import { DataTable } from '@/components/ui/data-table';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import {
  FilterBar,
  Pagination,
  type PageSize,
} from '@/components/ui/table-controls';
import {
  TENANCY_STATUSES,
  tenancyListSearchSchema,
  tenancyStatusSchema,
  type TenancyPage,
  type TenancyStatus,
  type TenancyWorkspace,
} from '@/modules/tenancy/schemas/moves/validation';
import { TENANCY_KIND_LABELS } from '@/modules/tenancy/server/moves/presentation';
import { useRouter } from 'next/navigation';
import { useId, useTransition } from 'react';
import { DEFAULT_TENANCY_ACTIONS, type TenancyActions } from './action-config';
import { TenancyCreateForm } from './create-move-form';
import { useTenancyPresentation } from './presentation';
import type { TenancyAudience } from './route-state';
import { TenancySettingsControl } from './settings-control';

export function TenancyWorkspaceView({
  workspace,
  page,
  status,
  audience,
  baseHref,
  actions = DEFAULT_TENANCY_ACTIONS,
  onCreated,
  onStatusChange,
  onPageChange,
  getMoveHref,
}: {
  workspace: TenancyWorkspace & { can_edit_settings?: boolean };
  page: TenancyPage;
  status: TenancyStatus | null;
  audience: TenancyAudience;
  baseHref: string;
  actions?: TenancyActions;
  onCreated?: (id: string) => void;
  onStatusChange?: (status: TenancyStatus | null) => void;
  onPageChange?: (offset: number, size: PageSize) => void;
  getMoveHref?: (id: string) => string;
}) {
  const { t, time } = useTenancyPresentation();
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const size = tenancyListSearchSchema.shape.limit.parse(page.limit);
  const canCreate =
    audience === 'management'
      ? workspace.can_manage
      : audience === 'resident' && workspace.can_create;
  const privateDetails =
    audience === 'resident' ||
    (audience === 'management' && workspace.can_manage);
  function navigate(
    nextStatus: TenancyStatus | null,
    offset: number,
    limit: PageSize,
  ) {
    const query = new URLSearchParams({ limit: String(limit) });
    if (nextStatus) query.set('status', nextStatus);
    if (offset > 0) query.set('offset', String(offset));
    startTransition(() => router.push(`${baseHref}?${query}`));
  }
  function filter(nextStatus: TenancyStatus | null) {
    if (onStatusChange) onStatusChange(nextStatus);
    else navigate(nextStatus, 0, size);
  }
  function paginate(offset: number, limit: PageSize) {
    if (onPageChange) onPageChange(offset, limit);
    else navigate(status, offset, limit);
  }
  return (
    <section
      className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]"
      id="schedule"
    >
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">
          {t(audience === 'guard' ? 'Moving Schedule' : 'Move-in / Move-out')}
        </h1>
        <p className="text-body text-ink-muted">
          {t(
            'Approval schedules a move. Only an administrator confirming the actual move changes household access.',
          )}
        </p>
      </header>
      {audience === 'guard' ||
      (audience === 'management' && !workspace.can_manage) ? (
        <Banner tone="neutral">
          {t(
            'Read-only schedule. {unitLabel}, date, time and status only; tenant identities and private documents are not included.',
            { unitLabel: workspace.unit_label },
          )}
        </Banner>
      ) : null}
      {!workspace.can_write ? (
        <Banner tone="warning">
          {t(
            'This society is read-only. You can view permitted history, but no moving details or access can be changed.',
          )}
        </Banner>
      ) : null}
      {canCreate && workspace.can_write ? (
        <TenancyCreateForm
          workspace={workspace}
          baseHref={baseHref}
          action={actions.create}
          onCreated={onCreated}
        />
      ) : null}
      <Card
        title={t('Moving Schedule')}
        description={t(
          'Times are shown in {timezone}. Latest moving dates are listed first.',
          { timezone: workspace.timezone },
        )}
      >
        <div className="grid min-w-0 gap-space-4" aria-busy={pending}>
          <FilterBar
            appliedFilters={
              status
                ? [
                    {
                      id: 'status',
                      label: t(statusMap[`tenancy.${status}`].label),
                    },
                  ]
                : []
            }
            onClearAll={() => filter(null)}
            onRemoveFilter={() => filter(null)}
          >
            <SelectInput
              id={`${id}-status`}
              label={t('Move Status')}
              value={status ?? ''}
              options={[
                { value: '', label: t('All Statuses') },
                ...TENANCY_STATUSES.map((value) => ({
                  value,
                  label: t(statusMap[`tenancy.${value}`].label),
                })),
              ]}
              onChange={(event) =>
                filter(
                  event.currentTarget.value
                    ? tenancyStatusSchema.parse(event.currentTarget.value)
                    : null,
                )
              }
            />
          </FilterBar>
          {pending ? (
            <p role="status" className="text-caption text-ink-muted">
              {t('Updating the moving schedule...')}
            </p>
          ) : null}
          {page.items.length ? (
            <DataTable
              caption={t('Moving Schedule')}
              rows={page.items}
              getRowId={(row) => row.id}
              getRowLabel={(row) =>
                `${workspace.unit_label} ${row.unit_number} ${t(TENANCY_KIND_LABELS[row.kind])}`
              }
              getRowHref={(row) =>
                privateDetails && row.can_view_details
                  ? (getMoveHref?.(row.id) ?? `${baseHref}/${row.id}`)
                  : undefined
              }
              mobilePrimary={(row) =>
                `${workspace.unit_label} ${row.unit_number}: ${t(TENANCY_KIND_LABELS[row.kind])}`
              }
              mobileSecondary={(row) =>
                t('{start} to {end}', {
                  start: time(row.starts_at, workspace.timezone),
                  end: time(row.ends_at, workspace.timezone),
                })
              }
              mobileStatus={(row) => `tenancy.${row.status}`}
              columns={[
                {
                  id: 'unit',
                  header: workspace.unit_label,
                  render: (row) => row.unit_number,
                },
                {
                  id: 'kind',
                  header: t('Move'),
                  render: (row) => t(TENANCY_KIND_LABELS[row.kind]),
                },
                {
                  id: 'start',
                  header: t('From'),
                  render: (row) => time(row.starts_at, workspace.timezone),
                },
                {
                  id: 'end',
                  header: t('To'),
                  render: (row) => time(row.ends_at, workspace.timezone),
                },
                {
                  id: 'status',
                  header: t('Status'),
                  render: (row) => (
                    <StatusChip status={`tenancy.${row.status}`} />
                  ),
                },
              ]}
            />
          ) : (
            <EmptyState
              title={t(
                page.offset > 0
                  ? 'This Page Is Empty'
                  : status
                    ? 'No Matching Move Requests'
                    : 'No Move Requests Yet',
              )}
              description={t(
                page.offset > 0
                  ? 'The schedule may have changed. Return to the first page.'
                  : status
                    ? 'No requests match this status. Clear the filter to see other requests.'
                    : canCreate
                      ? 'Create a request above when a tenant is ready to move.'
                      : 'An administrator will add approved moving requests here.',
              )}
              action={
                page.offset > 0 ? (
                  <Button variant="secondary" onClick={() => paginate(0, size)}>
                    {t('First Page')}
                  </Button>
                ) : status ? (
                  <Button variant="secondary" onClick={() => filter(null)}>
                    {t('Clear Filters')}
                  </Button>
                ) : undefined
              }
            />
          )}
          {page.items.length || page.offset === 0 ? (
            <Pagination
              total={page.total}
              page={Math.floor(page.offset / size) + 1}
              pageSize={size}
              onPageChange={(next) => paginate((next - 1) * size, size)}
              onPageSizeChange={(next) => paginate(0, next)}
            />
          ) : null}
        </div>
      </Card>
      {audience === 'management' &&
      workspace.can_manage &&
      workspace.can_write &&
      workspace.can_edit_settings !== false ? (
        <TenancySettingsControl
          key={String(workspace.police_verification_required)}
          workspace={workspace}
          action={actions.settings}
        />
      ) : null}
    </section>
  );
}
