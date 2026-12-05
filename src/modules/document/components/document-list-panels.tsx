// Render document rows and the audited version-history panel.
'use client';
import { Card } from '@/components/ui/record-display';
import type {
  DocumentDetail,
  DocumentItem,
  DocumentWorkspace,
} from '@/modules/document/schemas/document-validation';
import {
  DOCUMENT_UNIT_AUDIENCE_LABELS,
  documentFileKind,
  formatDocumentFileSize,
} from '@/modules/document/server/presentation';
import {
  DocumentArchiveForm,
  DocumentDetailsForm,
  DocumentVersionArchiveForm,
  DocumentVersionForm,
} from './admin';
import { documentHref, type DocumentSelection } from './document-links';
import { DocumentDownloadButton, type DocumentActions } from './files';
import { DocumentFormDialog } from './form-dialog';
import { useDocumentPresentation } from './presentation';
import type { DocumentMode } from './workspace';

const linkClass =
  'inline-flex min-h-12 items-center text-brand underline focus-visible:outline-2 focus-visible:outline-focus';

export function DocumentMeta({ document }: { document: DocumentItem }) {
  const { t, date } = useDocumentPresentation();
  const current = document.current_version;
  return (
    <p className="text-caption text-ink-muted">
      {current
        ? t('{kind} · {size} · Version {number} · Updated {date}', {
            kind: t(documentFileKind(current.content_type)),
            size: formatDocumentFileSize(current.size_bytes),
            number: current.version_number,
            date: date(current.created_at),
          })
        : t('No active file')}
      {document.unit_audience
        ? ` · ${t(DOCUMENT_UNIT_AUDIENCE_LABELS[document.unit_audience])}`
        : ''}
      {document.archived_at ? t(' · Archived') : ''}
    </p>
  );
}

export function DocumentRow({
  document,
  mode,
  baseHref,
  selection,
  actions,
}: {
  document: DocumentItem;
  mode: DocumentMode;
  baseHref: string;
  selection: DocumentSelection;
  actions: DocumentActions;
}) {
  const { t } = useDocumentPresentation();
  return (
    <li className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-4">
      <h3 className="text-body-strong break-words">{document.title}</h3>
      {document.description ? (
        <p className="text-body break-words">{document.description}</p>
      ) : null}
      <DocumentMeta document={document} />
      <div className="flex flex-wrap items-start gap-space-3">
        {document.current_version ? (
          <DocumentDownloadButton
            versionId={document.current_version.id}
            label={document.title}
            download={actions.download}
          />
        ) : null}
        {mode === 'management' ? (
          <a
            href={documentHref(baseHref, {
              ...selection,
              document: document.id,
            })}
            className={linkClass}
          >
            {t('Versions and details: {title}', { title: document.title })}
          </a>
        ) : null}
      </div>
    </li>
  );
}

export function DocumentDetailPanel({
  detail,
  workspace,
  baseHref,
  selection,
  actions,
  request,
}: {
  detail: DocumentDetail;
  workspace: DocumentWorkspace;
  baseHref: string;
  selection: DocumentSelection;
  actions: DocumentActions;
  request?: typeof fetch;
}) {
  const { t, date } = useDocumentPresentation();
  const { document, versions } = detail;
  const canEdit = workspace.can_manage && workspace.writable;
  const activeVersions = versions.filter((version) => !version.archived_at);
  return (
    <Card
      title={t('Version history: {title}', { title: document.title })}
      description={t(
        'Every version is kept. Residents see only the latest active version.',
      )}
    >
      <div className="grid gap-space-4">
        <ol className="grid gap-space-3">
          {versions.map((version) => (
            <li
              key={version.id}
              className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-4"
            >
              <p className="text-body-strong">
                {t('Version {number}', { number: version.version_number })}
                {version.id === document.current_version?.id
                  ? t(' (current)')
                  : ''}
                {version.archived_at ? t(' (archived)') : ''}
              </p>
              <p className="text-caption text-ink-muted break-words">
                {version.file_name} ·{' '}
                {t(documentFileKind(version.content_type))} ·{' '}
                {formatDocumentFileSize(version.size_bytes)} ·{' '}
                {t('Uploaded {date}', { date: date(version.created_at) })}
              </p>
              {version.note ? (
                <p className="text-body break-words">{version.note}</p>
              ) : null}
              <div className="flex flex-wrap items-start gap-space-3">
                <DocumentDownloadButton
                  versionId={version.id}
                  label={t('version {number}', {
                    number: version.version_number,
                  })}
                  download={actions.download}
                />
                {canEdit &&
                (version.archived_at || activeVersions.length > 1) ? (
                  <DocumentVersionArchiveForm
                    document={document}
                    version={version}
                    action={actions.setVersionArchived}
                  />
                ) : null}
              </div>
            </li>
          ))}
        </ol>
        {canEdit ? (
          <div className="grid gap-space-4">
            <div className="grid gap-space-3 medium:grid-cols-2">
              <DocumentFormDialog
                actionLabel={t('Publish a new version')}
                title={t('Publish a new version')}
                triggerVariant="primary"
              >
                {({ onSaved, onDirtyChange, onPendingChange }) => (
                  <DocumentVersionForm
                    document={document}
                    actions={actions}
                    request={request}
                    onDirtyChange={onDirtyChange}
                    onPendingChange={onPendingChange}
                    onSaved={onSaved}
                  />
                )}
              </DocumentFormDialog>
              <DocumentFormDialog
                actionLabel={t('Edit details')}
                title={t('Edit details for {title}', { title: document.title })}
              >
                {({ onSaved, onDirtyChange, onPendingChange }) => (
                  <DocumentDetailsForm
                    document={document}
                    action={actions.update}
                    onDirtyChange={onDirtyChange}
                    onPendingChange={onPendingChange}
                    onSaved={onSaved}
                  />
                )}
              </DocumentFormDialog>
            </div>
            <DocumentArchiveForm
              document={document}
              action={actions.setArchived}
            />
          </div>
        ) : null}
        <a
          href={documentHref(baseHref, { ...selection, document: undefined })}
          className={linkClass}
        >
          {t('Close version history')}
        </a>
      </div>
    </Card>
  );
}
