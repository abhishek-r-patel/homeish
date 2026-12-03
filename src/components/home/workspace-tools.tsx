// Accessible P55 search and quick-create controls for the shared top bar.
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { RiArrowRightLine, RiSearchLine } from '@remixicon/react';
import { searchWorkspaceAction } from '../../app/workspace-actions';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/feedback';
import { SearchInput } from '../ui/specialized-inputs';
import { useUiTranslator } from '../ui/language';
import type { WorkspaceSearchResult } from '../../core/home/workspace-discovery';
import type { ModuleKey } from '../../core/modules';
import type { ServerActionResult } from '../../core/actions/server-action';

export type WorkspaceQuickAction = {
  key: string;
  href: string;
  label: string;
  moduleKey: ModuleKey;
};

type WorkspaceSearchItem = {
  href: string;
  label?: string;
  record_id?: string;
  subtitle?: string;
  title?: string;
};

export function WorkspaceTools({
  createOpen,
  onCreateOpenChange,
  quickActions,
  quickJumpEnabled = false,
  searchAction = searchWorkspaceAction,
}: {
  createOpen: boolean;
  onCreateOpenChange: (open: boolean) => void;
  quickActions: readonly WorkspaceQuickAction[];
  quickJumpEnabled?: boolean;
  searchAction?: (
    input: unknown,
  ) => Promise<ServerActionResult<WorkspaceSearchResult>>;
}) {
  const { translate: t } = useUiTranslator();
  const router = useRouter();
  const id = useId();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WorkspaceSearchResult | null>(null);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const [activeIndex, setActiveIndex] = useState(0);
  const latestSearch = useRef(0);

  function openSearch() {
    setSearchOpen(true);
    setError('');
  }

  const runSearch = useCallback(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setError(t('Enter at least 2 characters.'));
      return;
    }
    setError('');
    const searchId = latestSearch.current + 1;
    latestSearch.current = searchId;
    startTransition(async () => {
      const result = await searchAction(trimmed);
      if (searchId !== latestSearch.current) {
        return;
      }
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (result.data) {
        setResults(result.data);
        setActiveIndex(0);
      }
    });
  }, [query, searchAction, t]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    runSearch();
  }

  useEffect(() => {
    if (!quickJumpEnabled) return;
    function shortcut(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
        setError('');
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [quickJumpEnabled]);

  useEffect(() => {
    if (!quickJumpEnabled || !searchOpen || query.trim().length < 2) {
      return;
    }
    const timer = window.setTimeout(runSearch, 180);
    return () => window.clearTimeout(timer);
  }, [query, quickJumpEnabled, runSearch, searchOpen]);

  const groups: { items: readonly WorkspaceSearchItem[]; label: string }[] =
    results
      ? [
          { label: t('Pages'), items: results.pages },
          { label: t('Actions'), items: results.actions },
          {
            label: t('People'),
            items: results.records.filter((item) => item.kind === 'person'),
          },
          {
            label: quickJumpEnabled ? t('Units') : t('Flats'),
            items: results.records.filter((item) => item.kind === 'flat'),
          },
          ...(quickJumpEnabled
            ? []
            : [
                {
                  label: t('Vehicles'),
                  items: results.records.filter(
                    (item) => item.kind === 'vehicle',
                  ),
                },
              ]),
        ]
      : [];
  const flatItems = groups.flatMap((group) => group.items);

  function chooseFromKeyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (!quickJumpEnabled || !results) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) =>
        Math.min(index + 1, Math.max(0, flatItems.length - 1)),
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && flatItems[activeIndex]) {
      event.preventDefault();
      setSearchOpen(false);
      router.push(flatItems[activeIndex].href);
    }
  }

  return (
    <>
      <button
        aria-keyshortcuts={quickJumpEnabled ? 'Control+K Meta+K' : undefined}
        aria-label={t('Search Homeish')}
        className="flex min-h-12 min-w-10 items-center justify-center gap-space-2 rounded-md border border-rule-strong bg-surface px-space-2 text-body text-ink-muted focus-visible:outline-2 focus-visible:outline-focus expanded:min-w-12 expanded:px-space-3"
        onClick={openSearch}
        type="button"
      >
        <RiSearchLine aria-hidden="true" className="size-5" />
        <span className="hidden expanded:inline">{t('Search')}</span>
      </button>
      <button
        aria-label={t('Quick create')}
        aria-haspopup="dialog"
        className="hidden min-h-12 min-w-10 items-center justify-center rounded-md bg-brand px-space-2 text-title text-on-brand focus-visible:outline-2 focus-visible:outline-focus expanded:flex expanded:min-w-12 expanded:px-space-3"
        onClick={() => onCreateOpenChange(true)}
        type="button"
      >
        <span aria-hidden="true">+</span>
      </button>
      <Dialog
        className={
          quickJumpEnabled
            ? '!max-h-dvh !max-w-content-default min-h-[70dvh] medium:min-h-0'
            : '!max-w-content-default'
        }
        description={t(
          'Search pages and actions. People, flats and vehicles appear only when your role may open them.',
        )}
        id={`${id}-search-dialog`}
        onOpenChange={setSearchOpen}
        open={searchOpen}
        title={quickJumpEnabled ? t('Quick jump') : t('Search Homeish')}
      >
        <form className="grid gap-space-4" onSubmit={submit}>
          <SearchInput
            autoFocus
            aria-activedescendant={
              quickJumpEnabled && results && flatItems[activeIndex]
                ? `${id}-result-${activeIndex}`
                : undefined
            }
            id={`${id}-search`}
            label={t('Pages, actions or records')}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={chooseFromKeyboard}
            onClear={() => {
              setQuery('');
              setResults(null);
            }}
            placeholder={t('Search by name, page or number')}
            value={query}
          />
          {error ? (
            <p className="text-caption text-danger" role="alert">
              {error}
            </p>
          ) : null}
          {results ? (
            <div className="grid gap-space-5" aria-busy={pending}>
              {groups.some((group) => group.items.length) ? (
                groups.map((group) => {
                  const groupOffset = groups
                    .slice(0, groups.indexOf(group))
                    .reduce(
                      (count, previous) => count + previous.items.length,
                      0,
                    );
                  return group.items.length ? (
                    <section className="grid gap-space-2" key={group.label}>
                      <h3 className="text-micro font-semibold uppercase tracking-wide text-ink-muted">
                        {group.label}
                      </h3>
                      <ul className="grid gap-space-2">
                        {group.items.map((item, index) => (
                          <li
                            key={`${group.label}-${item.record_id ?? item.href}`}
                          >
                            <Link
                              aria-current={
                                quickJumpEnabled &&
                                groupOffset + index === activeIndex
                                  ? 'true'
                                  : undefined
                              }
                              className={`flex min-h-14 items-center justify-between gap-space-3 rounded-md border px-space-4 text-body-strong focus-visible:outline-2 focus-visible:outline-focus ${quickJumpEnabled && groupOffset + index === activeIndex ? 'border-brand bg-brand-tint' : 'border-rule hover:bg-surface-sunken'}`}
                              href={item.href}
                              id={`${id}-result-${groupOffset + index}`}
                              onClick={() => setSearchOpen(false)}
                              onMouseEnter={() =>
                                quickJumpEnabled &&
                                setActiveIndex(groupOffset + index)
                              }
                            >
                              <span className="grid gap-space-1">
                                <span>
                                  {' '}
                                  {item.title ??
                                    (item.label ? t(item.label) : null)}
                                </span>
                                {item.subtitle ? (
                                  <span className="text-caption font-normal text-ink-muted">
                                    {item.subtitle}
                                  </span>
                                ) : null}
                              </span>
                              <RiArrowRightLine
                                aria-hidden="true"
                                className="size-5"
                              />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : null;
                })
              ) : (
                <EmptyState
                  description={t('Try a shorter page, action or record name.')}
                  title={t('No results')}
                />
              )}
            </div>
          ) : null}
        </form>
      </Dialog>
      <Dialog
        description={t(
          'Every action shown here is available for your role and enabled modules.',
        )}
        id={`${id}-create-dialog`}
        onOpenChange={onCreateOpenChange}
        open={createOpen}
        title={t('Quick create')}
      >
        {quickActions.length ? (
          <ul className="grid gap-space-2">
            {quickActions.map((action) => (
              <li key={action.key}>
                <Link
                  className="flex min-h-14 items-center justify-between gap-space-3 rounded-md border border-rule px-space-4 text-body-strong hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-focus"
                  href={action.href}
                  onClick={() => onCreateOpenChange(false)}
                >
                  <span>{t(action.label)}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            description={t(
              'No create actions are available for your current role and modules.',
            )}
            title={t('No quick-create actions')}
          />
        )}
      </Dialog>
    </>
  );
}
