// Accessible data tables, sorting, filters and exact-total pagination.
'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import type { ReactNode } from 'react';

import { Button } from './button';

import { Dialog } from './dialog';

import { SearchInput } from './specialized-inputs';

import { SelectInput } from './select-input';

import { useUiTranslator } from './language';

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
          label={translate('Rows per Page')}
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
          aria-label={translate('First Page')}
          disabled={page <= 1}
          onClick={() => onPageChange(1)}
          variant="secondary"
        >
          {translate('First')}
        </Button>
        <Button
          aria-label={translate('Previous Page')}
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          variant="secondary"
        >
          {translate('Previous')}
        </Button>
        <Button
          aria-label={translate('Next Page')}
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          variant="secondary"
        >
          {translate('Next')}
        </Button>
        <Button
          aria-label={translate('Last Page')}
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
            {translate('Clear All')}
          </Button>
        </div>
      ) : (
        <Button disabled onClick={onClearAll} variant="tertiary">
          {translate('Clear All')}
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
              {translate('Apply Filters')}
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
              {translate('Apply Filters')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
