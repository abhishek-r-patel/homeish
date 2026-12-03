// Search and page the same-society resident choices used by directory forms.
'use client';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { Pagination, type PageSize } from '@/components/ui/table-controls';
import { TextInput } from '@/components/ui/text-input';
import type { DirectoryPage, DirectoryResident } from '../schemas/validation';

export function ManagementResidentList({
  page,
  pageSize,
  pageNumber,
  search,
  searchInput,
  pending,
  hasLoadError,
  setPageSize,
  setSearch,
  setSearchInput,
  load,
}: {
  page: DirectoryPage<DirectoryResident>;
  pageSize: PageSize;
  pageNumber: number;
  search: string;
  searchInput: string;
  pending: boolean;
  hasLoadError: boolean;
  setPageSize: (size: PageSize) => void;
  setSearch: (search: string) => void;
  setSearchInput: (search: string) => void;
  load: (
    input: { search: string; limit: number; offset: number },
    pageSize: PageSize,
  ) => void;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <Card title={t('Residents')}>
      <p className="text-caption text-ink-muted">
        {t(
          'Search and page through residents to choose a household for the forms below.',
        )}
      </p>
      <form
        className="flex flex-col items-end gap-space-3 medium:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          const nextSearch = searchInput.trim();
          setSearch(nextSearch);
          load({ search: nextSearch, limit: pageSize, offset: 0 }, pageSize);
        }}
      >
        <TextInput
          id="admin-directory-search"
          label={t('Search residents by name or unit')}
          onChange={(event) => setSearchInput(event.currentTarget.value)}
          value={searchInput}
        />
        <Button disabled={pending} loading={pending} type="submit">
          {t('Search')}
        </Button>
      </form>
      {page.items.length ? (
        <ul className="grid gap-space-3">
          {page.items.map((resident, index) => (
            <li
              className="grid gap-space-1 rounded-md border border-rule p-space-4"
              key={`${resident.membership_id}-${index}`}
            >
              <p className="text-body-strong">
                {resident.full_name || t('Resident')}
              </p>
              <p className="text-caption text-ink-muted">
                {resident.unit_number ?? t('Unit not shared')}
                {resident.phone ? ` · ${resident.phone}` : ''}
              </p>
            </li>
          ))}
        </ul>
      ) : hasLoadError ? null : (
        <EmptyState
          description={t('Try another name or unit number.')}
          title={t('No residents found')}
        />
      )}
      {page.total > 10 ? (
        <Pagination
          onPageChange={(next) =>
            load(
              {
                search,
                limit: pageSize,
                offset: (next - 1) * pageSize,
              },
              pageSize,
            )
          }
          onPageSizeChange={(next) => {
            setPageSize(next);
            load({ search, limit: next, offset: 0 }, next);
          }}
          page={pageNumber}
          pageSize={pageSize}
          total={page.total}
        />
      ) : null}
    </Card>
  );
}
