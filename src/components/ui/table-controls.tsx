// Accessible data tables, sorting, filters and exact-total pagination.
'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ReactNode } from 'react';
import {
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import { Button } from './button';
import { Dialog } from './dialog';
import type { ProductStatus } from './data-display';
import { StatusChip } from './data-display';
import { SearchInput } from './specialized-inputs';
import { SelectInput } from './select-input';
import { useUiTranslator } from './language';

export type SortDirection = 'asc' | 'desc';

type SortHeaderProps = {
  direction: SortDirection | null;
  label: string;
  onSort: (direction: SortDirection) => void;
};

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

export type PageSize = 10 | 25 | 50 | 100;

type PaginationProps = {
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: PageSize) => void;
  page: number;
  pageSize: PageSize;
  total: number;
};

const pageSizeOptions: readonly PageSize[] = [10, 25, 50, 100];

function isPageSize(value: number): value is PageSize {
  return pageSizeOptions.some((pageSize) => pageSize === value);
}

export function Pagination({
  onPageChange,
  onPageSizeChange,
  page,
  pageSize,
  total,
}: PaginationProps) {
  const { translate } = useUiTranslator();
  const id = useId();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <nav
      aria-label={translate('Pagination')}
      className="flex flex-col gap-space-3 border-t border-rule py-space-4 expanded:flex-row expanded:items-center expanded:justify-between"
    >
      <p className="text-caption text-ink-muted" aria-live="polite">
        {translate('Page {page} of {totalPages} · {total} results', {
          page,
          totalPages,
          total,
        })}
      </p>
      <div className="flex flex-wrap items-end gap-space-2">
        <SelectInput
          className="min-w-28"
          id={`page-size-${id}`}
          label={translate('Rows per page')}
          onChange={(event) => {
            const value = Number(event.currentTarget.value);
            if (isPageSize(value)) {
              onPageSizeChange(value);
            }
          }}
          options={pageSizeOptions.map((value) => ({
            label: String(value),
            value: String(value),
          }))}
          value={String(pageSize)}
        />
        <Button
          aria-label={translate('First page')}
          disabled={page <= 1}
          onClick={() => onPageChange(1)}
          variant="secondary"
        >
          {translate('First')}
        </Button>
        <Button
          aria-label={translate('Previous page')}
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          variant="secondary"
        >
          {translate('Previous')}
        </Button>
        <Button
          aria-label={translate('Next page')}
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          variant="secondary"
        >
          {translate('Next')}
        </Button>
        <Button
          aria-label={translate('Last page')}
          disabled={page >= totalPages}
          onClick={() => onPageChange(totalPages)}
          variant="secondary"
        >
          {translate('Last')}
        </Button>
      </div>
    </nav>
  );
}

export type AppliedFilter = {
  id: string;
  label: string;
};

type FilterBarSearchProps =
  | {
      onSearchChange: (value: string) => void;
      searchLabel: string;
      searchValue: string;
    }
  | {
      onSearchChange?: never;
      searchLabel?: never;
      searchValue?: never;
    };

type FilterBarProps = FilterBarSearchProps & {
  appliedFilters: readonly AppliedFilter[];
  children: ReactNode;
  onClearAll: () => void;
  onRemoveFilter: (id: string) => void;
};

export function FilterBar({
  appliedFilters,
  children,
  onClearAll,
  onRemoveFilter,
  onSearchChange,
  searchLabel,
  searchValue,
}: FilterBarProps) {
  const { translate } = useUiTranslator();
  const id = useId();
  const [open, setOpen] = useState(false);
  const compact = useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia('(max-width: 37.499rem)');
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    () => window.matchMedia('(max-width: 37.499rem)').matches,
    () => true,
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || compact) {
      return;
    }

    const popover = popoverRef.current;
    const trigger = triggerRef.current;
    if (!popover || !trigger) {
      return;
    }

    function updatePosition() {
      const panel = popoverRef.current;
      const anchor = triggerRef.current;
      if (!panel || !anchor) {
        return;
      }

      const anchorRect = anchor.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const margin = 8;
      const gap = 8;
      const availableBelow = Math.max(
        0,
        window.innerHeight - anchorRect.bottom - gap - margin,
      );
      const availableAbove = Math.max(0, anchorRect.top - gap - margin);
      const maxHeight = Math.min(window.innerHeight * 0.7, 512);
      const placeAbove =
        panelRect.height > availableBelow && availableAbove > availableBelow;
      const height = Math.min(
        maxHeight,
        placeAbove ? availableAbove : availableBelow,
      );
      const left = Math.min(
        Math.max(margin, anchorRect.right - panelRect.width),
        window.innerWidth - margin - panelRect.width,
      );

      panel.style.maxHeight = `${height}px`;
      const renderedHeight = panel.getBoundingClientRect().height;
      const top = placeAbove
        ? anchorRect.top - gap - renderedHeight
        : anchorRect.bottom + gap;
      panel.style.left = `${left}px`;
      panel.style.top = `${Math.max(
        margin,
        Math.min(top, window.innerHeight - margin - renderedHeight),
      )}px`;
      panel.style.visibility = 'visible';
    }

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [compact, open]);

  useEffect(() => {
    if (!open || compact) {
      return;
    }

    function dismiss(event: KeyboardEvent | PointerEvent) {
      if (
        event instanceof KeyboardEvent &&
        event.key === 'Escape' &&
        !event.defaultPrevented
      ) {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (
        event instanceof PointerEvent &&
        event.target instanceof Node &&
        !popoverRef.current?.contains(event.target) &&
        !triggerRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener('keydown', dismiss);
    document.addEventListener('pointerdown', dismiss);
    popoverRef.current
      ?.querySelector<HTMLElement>(
        'input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled)',
      )
      ?.focus();
    return () => {
      document.removeEventListener('keydown', dismiss);
      document.removeEventListener('pointerdown', dismiss);
    };
  }, [compact, open]);

  function closePopover() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div className="grid min-w-0 gap-space-3">
      <div className="flex min-w-0 flex-col gap-space-3 medium:flex-row medium:items-end">
        {onSearchChange && searchLabel ? (
          <div className="min-w-0 w-full flex-1">
            <SearchInput
              id={`list-search-${id}`}
              label={searchLabel}
              onChange={(event) => onSearchChange(event.currentTarget.value)}
              onClear={() => onSearchChange('')}
              value={searchValue}
            />
          </div>
        ) : null}
        <Button
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls={open ? `filters-${id}` : undefined}
          buttonRef={triggerRef}
          onClick={() => setOpen((currentlyOpen) => !currentlyOpen)}
          variant="secondary"
        >
          {translate('Filters')}
          {appliedFilters.length > 0 ? ` (${appliedFilters.length})` : ''}
        </Button>
      </div>
      {appliedFilters.length > 0 ? (
        <div className="flex flex-wrap items-center gap-space-2">
          {appliedFilters.map((filter) => (
            <span
              className="inline-flex min-h-12 items-center gap-space-1 rounded-sm bg-neutral-tint py-space-1 pl-space-3 pr-space-1 text-body"
              key={filter.id}
            >
              {filter.label}
              <Button
                aria-label={translate('Remove filter {label}', {
                  label: filter.label,
                })}
                iconOnly
                leadingIcon={<span aria-hidden="true">×</span>}
                onClick={() => onRemoveFilter(filter.id)}
                variant="tertiary"
              />
            </span>
          ))}
          <Button
            disabled={appliedFilters.length === 0}
            onClick={onClearAll}
            variant="tertiary"
          >
            {translate('Clear all')}
          </Button>
        </div>
      ) : (
        <Button disabled onClick={onClearAll} variant="tertiary">
          {translate('Clear all')}
        </Button>
      )}
      {compact ? (
        <Dialog
          id={`filters-${id}`}
          onOpenChange={setOpen}
          open={open}
          title={translate('Filters')}
        >
          {children}
          <div className="mt-space-4 flex justify-end">
            <Button onClick={() => setOpen(false)} variant="primary">
              {translate('Apply filters')}
            </Button>
          </div>
        </Dialog>
      ) : open ? (
        <div
          aria-labelledby={`filters-${id}-title`}
          aria-modal="false"
          className="fixed z-50 w-96 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-md border border-rule bg-surface p-space-5 text-ink shadow-overlay"
          id={`filters-${id}`}
          ref={popoverRef}
          role="dialog"
          style={{
            left: 0,
            maxHeight: 'min(70dvh, 32rem)',
            top: 0,
            visibility: 'hidden',
          }}
        >
          <header className="mb-space-4 flex items-start justify-between gap-space-3">
            <h2
              className="text-heading font-semibold"
              id={`filters-${id}-title`}
            >
              {translate('Filters')}
            </h2>
            <Button
              aria-label={translate('Close filters')}
              iconOnly
              leadingIcon={<span aria-hidden="true">×</span>}
              onClick={closePopover}
              variant="tertiary"
            />
          </header>
          {children}
          <div className="mt-space-4 flex justify-end">
            <Button onClick={closePopover} variant="primary">
              {translate('Apply filters')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
