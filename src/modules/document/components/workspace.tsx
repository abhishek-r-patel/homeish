// Present society folders, unit documents, tenancy NOCs and admin history in one document workspace.
'use client';
import { ModuleDisabledPage } from '@/core/modules/module-disabled-page';
import {
  DOCUMENT_FOLDER_AUDIENCE_HELP,
  DOCUMENT_FOLDER_AUDIENCE_LABELS,
  documentUnitLabel,
  formatDocumentFileSize,
} from '@/modules/document/server/presentation';
import type {
  DocumentDetail,
  DocumentList,
  DocumentWorkspace,
} from '@/modules/document/schemas/document-validation';
import type {
  DocumentGovernanceRecord,
  DocumentPublishedHouseRule,
} from '@/modules/document/schemas/governance-validation';
import { TenancyDocumentLink } from '@/modules/tenancy/components/documents';
import { Button } from '@/components/ui/button';
import { SelectInput } from '@/components/ui/select-input';
import {
  Banner,
  EmptyState,
  ErrorPanel,
  Skeleton,
} from '@/components/ui/feedback';
import { DEFAULT_DOCUMENT_ACTIONS, type DocumentActions } from './files';
import { DocumentDetailPanel, DocumentRow } from './document-list-panels';
import { useDocumentPresentation } from './presentation';
import {
  type GovernanceActions,
  type GovernanceHistory,
  type GovernanceSelection,
} from './governance';
import type { DocumentGovernanceSource } from '@/modules/document/schemas/governance-validation';
import type { OfficialCaseWorkspace } from '@/modules/document/schemas/official-cases-validation';
import { DocumentWorkspaceExtensions } from './workspace-extensions';
import { DocumentWorkspaceManagement } from './workspace-management';

export type DocumentMode = 'resident' | 'management';
export type DocumentRouteStateKind =
  'loading' | 'disabled' | 'denied' | 'not_found' | 'error';
export type DocumentSelection = {
  folder?: string;
  unit?: string;
  document?: string;
  archived: boolean;
  offset: number;
};

export const DOCUMENT_PAGE_SIZE = 25;
const linkClass =
  'inline-flex min-h-12 items-center text-brand underline focus-visible:outline-2 focus-visible:outline-focus';

export function documentHref(
  baseHref: string,
  selection: Partial<DocumentSelection>,
): string {
  const params = new URLSearchParams();
  if (selection.folder) params.set('folder', selection.folder);
  if (selection.unit) params.set('unit', selection.unit);
  if (selection.document) params.set('document', selection.document);
  if (selection.archived) params.set('archived', '1');
  if (selection.offset) params.set('offset', String(selection.offset));
  const query = params.toString();
  return query ? `${baseHref}?${query}` : baseHref;
}

export function DocumentRouteState({
  kind,
  returnHref = '/',
  retryHref,
  referenceId,
  message,
}: {
  kind: DocumentRouteStateKind;
  returnHref?: string;
  retryHref?: string;
  referenceId?: string;
  message?: string;
}) {
  const { t, translateFeedback } = useDocumentPresentation();
  if (kind === 'disabled') {
    return (
      <ModuleDisabledPage
        embedded
        moduleKey="document"
        returnHref={returnHref}
      />
    );
  }
  const copy = {
    loading: { title: 'Loading documents', message: 'Loading folders.' },
    denied: {
      title: 'Document access is restricted',
      message:
        'You do not have access to this view. Return to your workspace or ask an administrator to review your access.',
    },
    not_found: {
      title: 'Document unavailable',
      message:
        'This folder, unit or document is unavailable or you no longer have permission to view it.',
    },
    error: {
      title: 'Could not load documents',
      message: 'Nothing was changed. Retry to load the current documents.',
    },
  }[kind];
  return (
    <section className="grid min-w-0 gap-space-4">
      <h1 className="text-title font-semibold">{t('Documents')}</h1>
      {kind === 'loading' ? (
        <Skeleton label={t(copy.title)} rows={5} />
      ) : (
        <ErrorPanel
          title={t(copy.title)}
          message={message ? translateFeedback(message) : t(copy.message)}
          referenceId={referenceId}
          action={
            <div className="flex flex-wrap gap-space-3">
              {retryHref ? (
                <a href={retryHref} className={linkClass}>
                  {t('Retry')}
                </a>
              ) : null}
              <a href={returnHref} className={linkClass}>
                {t('Back to workspace')}
              </a>
            </div>
          }
        />
      )}
    </section>
  );
}

export function DocumentWorkspaceView({
  workspace,
  list,
  detail,
  selection,
  mode,
  baseHref,
  actions = DEFAULT_DOCUMENT_ACTIONS,
  request,
  governance,
  publishedRules = [],
  officialCases,
}: {
  workspace: DocumentWorkspace;
  list: DocumentList | null;
  detail: DocumentDetail | null;
  selection: DocumentSelection;
  mode: DocumentMode;
  baseHref: string;
  actions?: DocumentActions;
  request?: typeof fetch;
  governance?: {
    records: { total: number; items: DocumentGovernanceRecord[] };
    detail: DocumentGovernanceRecord | null;
    history: GovernanceHistory | null;
    sources: { total: number; items: DocumentGovernanceSource[] };
    decisionSources: DocumentGovernanceSource[];
    selection: GovernanceSelection;
    settings: { expiryRemindersEnabled: boolean };
    canEditSettings?: boolean;
    tenancyEnabled: boolean;
    meetingEnabled: boolean;
    actions?: GovernanceActions;
  };
  publishedRules?: DocumentPublishedHouseRule[];
  officialCases?: OfficialCaseWorkspace | null;
}) {
  const { t, date } = useDocumentPresentation();
  const management = mode === 'management';
  const canEdit = management && workspace.can_manage && workspace.writable;
  const folders = management
    ? workspace.folders
    : workspace.folders.filter((folder) => !folder.archived_at);
  const nextOffset = selection.offset + DOCUMENT_PAGE_SIZE;
  const previousOffset = Math.max(0, selection.offset - DOCUMENT_PAGE_SIZE);
  return (
    <section className="grid min-w-0 gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Documents')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            management
              ? 'Society folders and unit documents. Every download is recorded.'
              : 'Society documents and documents issued to your unit. Links are private and expire after five minutes.',
          )}
        </p>
      </header>
      {management && !workspace.can_manage ? (
        <Banner title={t('Read-only view')}>
          {t(
            'Committee members can view every document. Only administrators can publish, edit or archive.',
          )}
        </Banner>
      ) : null}
      {management && workspace.can_manage && !workspace.writable ? (
        <Banner title={t('Changes are paused')} tone="warning">
          {t('This society is read-only. Documents can still be viewed.')}
        </Banner>
      ) : null}
      <div className="grid min-w-0 gap-space-5 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <nav
          aria-label={t('Document folders')}
          className="grid content-start gap-space-4"
        >
          <div className="grid gap-space-2">
            <h2 className="text-subheading">{t('Society folders')}</h2>
            {folders.length === 0 ? (
              <p className="text-body text-ink-muted">
                {t('No folders to show.')}
              </p>
            ) : (
              <ul className="grid gap-space-1">
                {folders.map((folder) => (
                  <li key={folder.id}>
                    <a
                      href={documentHref(baseHref, { folder: folder.id })}
                      aria-current={
                        selection.folder === folder.id ? 'page' : undefined
                      }
                      className={`${linkClass} break-words`}
                    >
                      {folder.name} ({folder.document_count})
                      {folder.archived_at ? t(' · archived') : ''}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="grid gap-space-2">
            <h2 className="text-subheading">
              {t(management ? 'Unit documents' : 'My unit')}
            </h2>
            {workspace.units.length === 0 ? (
              <p className="text-body text-ink-muted">
                {t(
                  management
                    ? 'No active units.'
                    : 'You are not linked to a unit.',
                )}
              </p>
            ) : workspace.units.length <= 12 ? (
              <ul className="grid gap-space-1">
                {workspace.units.map((unit) => (
                  <li key={unit.id}>
                    <a
                      href={documentHref(baseHref, { unit: unit.id })}
                      aria-current={
                        selection.unit === unit.id ? 'page' : undefined
                      }
                      className={linkClass}
                    >
                      {documentUnitLabel(unit)}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <form method="get" action={baseHref} className="grid gap-space-2">
                <SelectInput
                  id="document-unit-picker"
                  name="unit"
                  label={t('Unit')}
                  defaultValue={selection.unit ?? ''}
                  placeholder={t('Choose a unit')}
                  options={workspace.units.map((unit) => ({
                    value: unit.id,
                    label: documentUnitLabel(unit),
                  }))}
                />
                <Button type="submit" variant="secondary">
                  {t('Show unit documents')}
                </Button>
              </form>
            )}
          </div>
        </nav>
        <div className="grid min-w-0 content-start gap-space-5">
          {detail ? (
            <DocumentDetailPanel
              detail={detail}
              workspace={workspace}
              baseHref={baseHref}
              selection={selection}
              actions={actions}
              request={request}
            />
          ) : null}
          {list ? (
            <section
              aria-labelledby="document-list-title"
              className="grid gap-space-3"
            >
              <h2 id="document-list-title" className="text-heading break-words">
                {list.folder
                  ? list.folder.name
                  : list.unit
                    ? t('Unit {unit}', { unit: documentUnitLabel(list.unit) })
                    : t('Documents')}
              </h2>
              {list.folder ? (
                <p className="text-caption text-ink-muted">
                  {t(DOCUMENT_FOLDER_AUDIENCE_LABELS[list.folder.audience])}:{' '}
                  {t(DOCUMENT_FOLDER_AUDIENCE_HELP[list.folder.audience])}
                </p>
              ) : null}
              {management ? (
                <a
                  href={documentHref(baseHref, {
                    folder: selection.folder,
                    unit: selection.unit,
                    archived: !selection.archived,
                  })}
                  className={linkClass}
                >
                  {t(
                    selection.archived
                      ? 'Hide archived documents'
                      : 'Show archived documents',
                  )}
                </a>
              ) : null}
              {list.items.length === 0 ? (
                <EmptyState
                  title={t('No documents yet')}
                  description={t(
                    canEdit
                      ? 'Publish a document below to share it with this audience.'
                      : 'Documents shared here will appear in this list.',
                  )}
                />
              ) : (
                <ul className="grid gap-space-3">
                  {list.items.map((document) => (
                    <DocumentRow
                      key={document.id}
                      document={document}
                      mode={mode}
                      baseHref={baseHref}
                      selection={selection}
                      actions={actions}
                    />
                  ))}
                </ul>
              )}
              {list.total > DOCUMENT_PAGE_SIZE ? (
                <nav
                  aria-label={t('Document pages')}
                  className="flex flex-wrap gap-space-4"
                >
                  {selection.offset > 0 ? (
                    <a
                      href={documentHref(baseHref, {
                        ...selection,
                        document: undefined,
                        offset: previousOffset,
                      })}
                      className={linkClass}
                    >
                      {t('Previous page')}
                    </a>
                  ) : null}
                  {nextOffset < list.total ? (
                    <a
                      href={documentHref(baseHref, {
                        ...selection,
                        document: undefined,
                        offset: nextOffset,
                      })}
                      className={linkClass}
                    >
                      {t('Next page')}
                    </a>
                  ) : null}
                </nav>
              ) : null}
              {list.unit && list.tenancy_nocs.length > 0 ? (
                <section
                  aria-labelledby="document-noc-title"
                  className="grid gap-space-3"
                >
                  <h3 id="document-noc-title" className="text-subheading">
                    {t('Move-out NOCs')}
                  </h3>
                  <p className="text-caption text-ink-muted">
                    {t('Issued through Move-in / Move-out. Read-only here.')}
                  </p>
                  <ul className="grid gap-space-3">
                    {list.tenancy_nocs.map((noc) => (
                      <li
                        key={noc.id}
                        className="grid gap-space-2 rounded-md border border-rule p-space-4"
                      >
                        <p className="text-caption text-ink-muted">
                          {t('Issued {date}', { date: date(noc.created_at) })} ·{' '}
                          {formatDocumentFileSize(noc.size_bytes)}
                        </p>
                        <TenancyDocumentLink
                          path={noc.path}
                          label={t('move-out NOC of {date}', {
                            date: date(noc.created_at),
                          })}
                          request={request}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </section>
          ) : (
            <EmptyState
              title={t('Choose a folder or unit')}
              description={t(
                'Pick a society folder or a unit to see its documents.',
              )}
            />
          )}
          {canEdit ? (
            <DocumentWorkspaceManagement
              workspace={workspace}
              selection={selection}
              actions={actions}
              request={request}
            />
          ) : null}
        </div>
      </div>
      <DocumentWorkspaceExtensions
        workspace={workspace}
        management={management}
        baseHref={baseHref}
        governance={governance}
        officialCases={officialCases}
        publishedRules={publishedRules}
      />
      <p className="text-caption text-ink-muted">
        {t(
          'NOCs and other generated documents remain in English. Document titles and content are shown as uploaded.',
        )}
      </p>
    </section>
  );
}
