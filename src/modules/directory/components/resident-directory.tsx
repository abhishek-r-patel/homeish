// Browse only the resident details returned by the permission-checked directory.
'use client';

import { useRef, useState, useTransition } from 'react';
import { getDirectoryFlatsPageAction } from '../../../app/directory/actions';
import type {
  DirectoryFlat,
  DirectoryHousehold,
  DirectoryPage,
  DirectoryProtection,
} from '../schemas/validation';
import { Button } from '../../../components/ui/button';
import { EmptyState, ErrorPanel } from '../../../components/ui/feedback';
import { SearchInput } from '../../../components/ui/specialized-inputs';
import {
  Pagination,
  type PageSize,
} from '../../../components/ui/table-controls';
import { useUiTranslator } from '../../../components/ui/language';
import { formatLocalizedNumber } from '../../../core/i18n/format';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  directoryProtectionInputSchema,
  directoryObjectionInputSchema,
  directoryProtectionRenewInputSchema,
} from '../schemas/validation';
import {
  objectToDirectoryRemovalAction,
  requestDirectoryProtectionAction,
  renewDirectoryProtectionAction,
} from '@/app/directory/actions';

export type DirectoryPageRequest = {
  search: string;
  limit: number;
  offset: number;
};

export type DirectoryPageLoadResult =
  | { ok: true; data?: DirectoryPage<DirectoryFlat> }
  | { ok: false; message: string; referenceId?: string };

export type DirectoryPageLoader = (
  input: DirectoryPageRequest,
) => Promise<DirectoryPageLoadResult>;

export function ResidentDirectory({
  loadResidents = getDirectoryFlatsPageAction,
  residents,
  protections = [],
  households = [],
  requestProtection = requestDirectoryProtectionAction,
  objectRemoval = objectToDirectoryRemovalAction,
  renewProtection = renewDirectoryProtectionAction,
}: {
  loadResidents?: DirectoryPageLoader;
  residents: DirectoryPage<DirectoryFlat>;
  protections?: readonly DirectoryProtection[];
  households?: readonly DirectoryHousehold[];
  requestProtection?: ModuleFormAction;
  objectRemoval?: ModuleFormAction;
  renewProtection?: ModuleFormAction;
}) {
  const { locale, translate: t, translateFeedback } = useUiTranslator();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(10);
  const [pageData, setPageData] = useState(residents);
  const [failure, setFailure] = useState<{
    message: string;
    referenceId?: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const requestVersion = useRef(0);

  function loadPage(
    nextPage: number,
    nextPageSize = pageSize,
    nextSearch = search,
  ) {
    const version = ++requestVersion.current;
    startTransition(async () => {
      const result = await loadResidents({
        search: nextSearch,
        limit: nextPageSize,
        offset: (nextPage - 1) * nextPageSize,
      });
      if (version !== requestVersion.current) return;
      if (!result.ok) {
        setPageData({
          items: [],
          total: 0,
          limit: nextPageSize,
          offset: (nextPage - 1) * nextPageSize,
        });
        setFailure({
          message: result.message,
          ...(result.referenceId ? { referenceId: result.referenceId } : {}),
        });
        return;
      }
      if (!result.data) {
        setPageData({
          items: [],
          total: 0,
          limit: nextPageSize,
          offset: (nextPage - 1) * nextPageSize,
        });
        setFailure({ message: 'The directory returned an invalid response.' });
        return;
      }
      setFailure(null);
      setPageData(result.data);
      setPage(nextPage);
      setPageSize(nextPageSize);
      setSearch(nextSearch);
    });
  }

  const pageResidents = pageData.items;
  const totalPages = Math.max(1, Math.ceil(pageData.total / pageSize));

  return (
    <section className="grid min-w-0 gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Resident Directory')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Find your neighbours by name or unit. Only details you are permitted to view appear here.',
          )}
        </p>
      </header>

      {failure ? (
        <ErrorPanel
          message={translateFeedback(failure.message)}
          referenceId={failure.referenceId}
          title={t('Could Not Load Directory Results')}
        />
      ) : null}
      <fieldset className="grid min-w-0 gap-space-5">
        <form
          className="flex flex-col items-end gap-space-2 medium:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            const nextSearch = query.trim();
            loadPage(1, pageSize, nextSearch);
          }}
        >
          <div className="w-full flex-1">
            <SearchInput
              helpText={t('Searches only the names and units visible to you.')}
              id="directory-search"
              label={t('Search by Name or Unit')}
              onChange={(event) => setQuery(event.currentTarget.value)}
              onClear={() => {
                setQuery('');
                loadPage(1, pageSize, '');
              }}
              placeholder={t('Name or unit number')}
              value={query}
            />
          </div>
          <Button disabled={isPending} loading={isPending} type="submit">
            {t('Search')}
          </Button>
        </form>
        {!failure ? (
          <>
            <p
              aria-atomic="true"
              aria-live="polite"
              className="text-caption text-ink-muted"
              role="status"
            >
              {t(
                search
                  ? pageData.total === 1
                    ? '{count} directory entry matching your search'
                    : '{count} directory entries matching your search'
                  : pageData.total === 1
                    ? '{count} directory entry available'
                    : '{count} directory entries available',
                {
                  count: formatLocalizedNumber(pageData.total, locale ?? 'en'),
                },
              )}
            </p>
            {pageData.total === 0 ? (
              <EmptyState
                description={t(
                  search
                    ? 'Try a different name or unit number, or clear your search.'
                    : 'No resident entries are available to your account yet.',
                )}
                title={t(
                  search ? 'No Matching Residents' : 'No Residents to Show',
                )}
              />
            ) : (
              <>
                <ul
                  aria-label={t('Residents')}
                  className="grid min-w-0 gap-space-3 medium:grid-cols-2"
                >
                  {pageResidents.map((flat) => (
                    <li
                      className="grid min-w-0 content-start gap-space-3 rounded-md border border-rule bg-surface p-space-4"
                      key={flat.unit_id}
                    >
                      <h2 className="break-words text-heading font-semibold">
                        {flat.unit_number}
                      </h2>
                      <p className="text-caption text-ink-muted">
                        {t(flat.occupancy_label)}
                      </p>
                      <dl className="grid min-w-0 gap-space-3">
                        <div className="grid min-w-0 gap-space-1">
                          <dt className="text-caption text-ink-muted">
                            {t('Unit')}
                          </dt>
                          <dd className="break-words text-body">
                            {flat.unit_number}
                          </dd>
                        </div>
                        <div className="grid min-w-0 gap-space-1">
                          <dt className="text-caption text-ink-muted">
                            {t('Phone')}
                          </dt>
                          <dd className="min-w-0 break-words text-body">
                            <span className="text-ink-muted">
                              {t('Not shared')}
                            </span>
                          </dd>
                        </div>
                      </dl>
                      <ul
                        aria-label={t('People in flat {unit}', {
                          unit: flat.unit_number,
                        })}
                        className="grid gap-space-2"
                      >
                        {flat.people.map((person, index) => (
                          <li
                            key={`${person.membershipId ?? 'protected'}-${index}`}
                          >
                            <span className="font-semibold">
                              {person.name ?? t('Resident')}
                            </span>{' '}
                            · {t(person.relationship)}
                          </li>
                        ))}
                        {flat.non_resident_owners.map((owner, index) => (
                          <li
                            key={`owner-${owner.membershipId ?? 'protected'}-${index}`}
                          >
                            {owner.name ?? t('Non-resident owner')} ·{' '}
                            {t('Non-resident owner')}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
                {pageData.total > 10 ? (
                  <fieldset disabled={isPending}>
                    <Pagination
                      onPageChange={(nextPage) =>
                        loadPage(nextPage, pageSize, search)
                      }
                      onPageSizeChange={(size) => {
                        loadPage(1, size, search);
                      }}
                      page={Math.min(page, totalPages)}
                      pageSize={pageSize}
                      total={pageData.total}
                    />
                  </fieldset>
                ) : null}
              </>
            )}
          </>
        ) : null}
      </fieldset>
      <section className="grid gap-space-4">
        <h2 className="text-heading font-semibold">
          {t('Directory Privacy Help')}
        </h2>
        {households.map((household) => (
          <ModuleActionForm
            key={household.unit_id}
            action={requestProtection}
            idempotent
            submitLabel={t('Protect This Flat Identity')}
            input={(form, clientRequestId) =>
              directoryProtectionInputSchema.parse({
                unitId: household.unit_id,
                scopeKind: form.get('scopeKind'),
                subjectType: form.get('scopeKind'),
                vehicleId: null,
                reasonCategory:
                  String(form.get('reasonCategory') ?? '') || null,
                clientRequestId,
              })
            }
          >
            <p className="font-semibold">{household.unit_number}</p>
            <SelectInput
              id={`directory-scope-${household.unit_id}`}
              name="scopeKind"
              label={t('Protected scope')}
              options={[
                { value: 'identity', label: t('Full identity') },
                { value: 'relationship', label: t('Relationship only') },
              ]}
              required
            />
            <SelectInput
              id={`directory-reason-${household.unit_id}`}
              name="reasonCategory"
              label={t('Reason category (optional)')}
              options={[
                { value: '', label: t('No category') },
                { value: 'privacy', label: t('Privacy') },
                { value: 'safety', label: t('Safety') },
                { value: 'accuracy', label: t('Accuracy') },
                { value: 'account', label: t('Account') },
                { value: 'other', label: t('Other') },
              ]}
            />
          </ModuleActionForm>
        ))}
        {protections.map((protection) => (
          <section key={protection.id} className="grid gap-space-2">
            <p>
              {protection.unitNumber} · {t(protection.scopeKind)} ·{' '}
              {t(protection.status)}
            </p>
            {protection.status === 'protected' ? (
              <ModuleActionForm
                action={renewProtection}
                submitLabel={t('Keep Protection for Another Year')}
                input={() =>
                  directoryProtectionRenewInputSchema.parse({
                    protectionId: protection.id,
                    expectedVersion: protection.version,
                  })
                }
              >
                <p className="text-caption text-ink-muted">
                  {t('Review due {date}', { date: protection.reviewOn })}
                </p>
              </ModuleActionForm>
            ) : null}
            {protection.status === 'removal_pending' ? (
              <ModuleActionForm
                action={objectRemoval}
                submitLabel={t('Pause Directory Removal')}
                idempotent
                input={(form, clientRequestId) =>
                  directoryObjectionInputSchema.parse({
                    protectionId: protection.id,
                    reason: String(form.get('reason') ?? ''),
                    clientRequestId,
                  })
                }
              >
                <TextAreaInput
                  id={`directory-objection-${protection.id}`}
                  name="reason"
                  label={t('Reason for private review')}
                  required
                />
              </ModuleActionForm>
            ) : null}
          </section>
        ))}
      </section>
    </section>
  );
}
