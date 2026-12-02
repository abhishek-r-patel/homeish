// Accessible data tables, sorting, filters and exact-total pagination.
'use client';

import {
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import type { ReactNode } from 'react';
import { useMemo } from 'react';
import type { ProductStatus } from './data-display';
import { StatusChip } from './data-display';
import { useUiTranslator } from './language';

type SortHeaderProps = {
  direction: SortDirection | null;
  label: string;
  onSort: (direction: SortDirection) => void;
};

type DataTableProps<Row> = {
  caption: string;
  columns: readonly DataTableColumn<Row>[];
  bulkActions?: ReactNode;
  getRowId: (row: Row) => string;
  getRowLabel: (row: Row) => string;
  getRowHref?: (row: Row) => string | undefined;
  mobilePrimary: (row: Row) => ReactNode;
  mobileSecondary?: (row: Row) => ReactNode;
  mobileStatus?: (row: Row) => ProductStatus | undefined;
  onSelectRow?: (id: string, selected: boolean) => void;
  onSort?: (key: string, direction: SortDirection) => void;
  rows: readonly Row[];
  scrollable?: boolean;
  selectedIds?: readonly string[];
  sort?: { direction: SortDirection; key: string };
};

export type SortDirection = 'asc' | 'desc';

export function SortHeader({ direction, label, onSort }: SortHeaderProps) {
  const { translate } = useUiTranslator();
  const nextDirection = direction === 'asc' ? 'desc' : 'asc';
  const sortDirection = translate(
    nextDirection === 'asc' ? 'ascending' : 'descending',
  );
  const icon = direction === 'asc' ? '↑' : direction === 'desc' ? '↓' : '↕';

  return (
    <button
      aria-label={translate('Sort by {label} {direction}', {
        label,
        direction: sortDirection,
      })}
      className="inline-flex min-h-12 items-center gap-space-2 font-semibold text-ink hover:text-brand"
      onClick={() => onSort(nextDirection)}
      type="button"
    >
      {label}
      <span aria-hidden="true">{icon}</span>
    </button>
  );
}

export type DataTableColumn<Row> = {
  align?: 'left' | 'right';
  header: string;
  id: string;
  render: (row: Row) => ReactNode;
  sortKey?: string;
};

export function DataTable<Row>({
  caption,
  columns,
  bulkActions,
  getRowHref,
  getRowId,
  getRowLabel,
  mobilePrimary,
  mobileSecondary,
  mobileStatus,
  onSelectRow,
  onSort,
  rows,
  scrollable = false,
  selectedIds = [],
  sort,
}: DataTableProps<Row>) {
  const { translate } = useUiTranslator();
  const tableColumns = useMemo<ColumnDef<Row, ReactNode>[]>(() => {
    return columns.map((column) => ({
      accessorFn: () => null,
      cell: (cell) => column.render(cell.row.original),
      enableSorting: Boolean(column.sortKey && onSort),
      header: column.header,
      id: column.sortKey ?? column.id,
    }));
  }, [columns, onSort]);
  const sorting = useMemo<SortingState>(
    () => (sort ? [{ id: sort.key, desc: sort.direction === 'desc' }] : []),
    [sort],
  );
  const data = useMemo(() => [...rows], [rows]);
  const table = useReactTable({
    columns: tableColumns,
    data,
    getCoreRowModel: getCoreRowModel(),
    getRowId,
    manualSorting: true,
    state: { sorting },
  });
  const selected = new Set(selectedIds);
  const selectionEnabled = onSelectRow !== undefined;
  const wrapperProps = scrollable
    ? {
        'aria-label': caption,
        role: 'region' as const,
        tabIndex: 0,
      }
    : {};

  return (
    <div className="grid gap-space-4">
      {selectionEnabled && selectedIds.length > 0 && bulkActions ? (
        <div
          aria-label={translate('Bulk actions')}
          className="flex flex-col gap-space-3 rounded-md border border-brand bg-brand-tint p-space-3 medium:flex-row medium:items-center medium:justify-between"
          role="region"
        >
          <p className="text-body-strong">
            {translate('{count} selected', { count: selectedIds.length })}
          </p>
          <div className="flex flex-wrap gap-space-2">{bulkActions}</div>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <p className="text-body text-ink-muted" role="status">
          {translate('No results.')}
        </p>
      ) : null}
      <div
        {...wrapperProps}
        className={`hidden overflow-x-auto medium:block ${scrollable ? 'rounded-lg border border-rule shadow-card' : ''}`}
      >
        <table className="min-w-full border-collapse text-left">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-surface-sunken text-subheading">
            <tr>
              {selectionEnabled ? (
                <th scope="col">
                  <span className="sr-only">{translate('Select row')}</span>
                </th>
              ) : null}
              {columns.map((column, index) => {
                const sortKey = column.sortKey;
                const direction =
                  sortKey && sort?.key === sortKey ? sort.direction : null;
                const ariaSort =
                  direction === 'asc'
                    ? 'ascending'
                    : direction === 'desc'
                      ? 'descending'
                      : 'none';
                return (
                  <th
                    aria-sort={column.sortKey ? ariaSort : undefined}
                    className={`border-b border-rule px-space-4 py-space-2 ${column.align === 'right' ? 'text-right' : 'text-left'} ${scrollable && index === 0 ? 'sticky left-0 z-10 bg-surface-sunken' : ''}`}
                    key={column.id}
                    scope="col"
                  >
                    {sortKey && onSort ? (
                      <SortHeader
                        direction={direction}
                        label={column.header}
                        onSort={(nextDirection) =>
                          onSort(sortKey, nextDirection)
                        }
                      />
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {table.getRowModel().rows.map((tableRow) => {
              const row = tableRow.original;
              const id = getRowId(row);
              const isSelected = selected.has(id);
              return (
                <tr
                  className={`border-b border-rule hover:bg-brand-tint ${isSelected ? 'bg-brand-tint' : ''}`}
                  key={id}
                >
                  {selectionEnabled ? (
                    <td className="px-space-2 py-space-1">
                      <input
                        aria-label={translate('Select {label}', {
                          label: getRowLabel(row),
                        })}
                        checked={isSelected}
                        className="size-6 accent-brand"
                        onChange={(event) =>
                          onSelectRow?.(id, event.currentTarget.checked)
                        }
                        type="checkbox"
                      />
                    </td>
                  ) : null}
                  {columns.map((column, index) => {
                    const content = column.render(row);
                    const href = index === 0 ? getRowHref?.(row) : undefined;
                    return (
                      <td
                        className={`px-space-4 py-space-3 ${column.align === 'right' ? 'text-right tabular-nums' : 'text-left'} ${scrollable && index === 0 ? `sticky left-0 z-10 ${isSelected ? 'bg-brand-tint' : 'bg-surface'}` : ''} ${isSelected && index === 0 ? 'border-l-4 border-brand' : ''}`}
                        key={column.id}
                      >
                        {href ? (
                          <a
                            className="underline-offset-4 hover:underline focus-visible:underline"
                            href={href}
                          >
                            {content}
                          </a>
                        ) : (
                          content
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="grid medium:hidden">
        {rows.map((row) => {
          const id = getRowId(row);
          const isSelected = selected.has(id);
          const href = getRowHref?.(row);
          const status = mobileStatus?.(row);
          const content = (
            <span className="flex min-w-0 flex-1 items-start justify-between gap-space-3">
              <span className="min-w-0">
                <span className="block text-body-strong">
                  {mobilePrimary(row)}
                </span>
                {mobileSecondary ? (
                  <span className="mt-space-1 block text-caption text-ink-muted">
                    {mobileSecondary(row)}
                  </span>
                ) : null}
              </span>
              {status ? <StatusChip status={status} /> : null}
            </span>
          );
          return (
            <li
              className={`flex min-h-14 items-center gap-space-3 border-b border-rule px-space-3 py-space-2 ${isSelected ? 'border-l-4 border-brand bg-brand-tint' : 'border-l-4 border-transparent'}`}
              key={id}
            >
              {selectionEnabled ? (
                <input
                  aria-label={translate('Select {label}', {
                    label: getRowLabel(row),
                  })}
                  checked={isSelected}
                  className="size-6 shrink-0 accent-brand"
                  onChange={(event) =>
                    onSelectRow?.(id, event.currentTarget.checked)
                  }
                  type="checkbox"
                />
              ) : null}
              {href ? (
                <a className="flex min-w-0 flex-1 items-center" href={href}>
                  {content}
                  <span
                    aria-hidden="true"
                    className="ml-space-2 text-ink-muted"
                  >
                    ›
                  </span>
                </a>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
