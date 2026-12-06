// Render the writable document publishing and folder-management panels.
'use client';

import { Card } from '@/components/ui/record-display';
import type { DocumentWorkspace } from '@/modules/document/schemas/document-validation';
import {
  DocumentFolderArchiveForm,
  DocumentFolderForm,
  DocumentPublishForm,
} from './admin';
import type { DocumentActions } from './files';
import type { DocumentSelection } from './document-links';
import { DocumentFormDialog } from './form-dialog';
import { useDocumentPresentation } from './presentation';

export function DocumentWorkspaceManagement({
  workspace,
  selection,
  actions,
  request,
}: {
  workspace: DocumentWorkspace;
  selection: DocumentSelection;
  actions: DocumentActions;
  request?: typeof fetch;
}) {
  const { t } = useDocumentPresentation();
  return (
    <>
      <Card
        title={t('Publish a Document')}
        description={t(
          'Residents in the audience are notified when you publish.',
        )}
      >
        <DocumentFormDialog
          actionLabel={t('Publish Document')}
          description={t(
            'Residents in the audience are notified when you publish.',
          )}
          title={t('Publish Document')}
          triggerVariant="primary"
        >
          {({ onSaved, onDirtyChange, onPendingChange }) => (
            <DocumentPublishForm
              key={`${selection.folder ?? ''}${selection.unit ?? ''}`}
              workspace={workspace}
              folderId={selection.folder ?? null}
              unitId={selection.unit ?? null}
              actions={actions}
              request={request}
              onDirtyChange={onDirtyChange}
              onPendingChange={onPendingChange}
              onSaved={onSaved}
            />
          )}
        </DocumentFormDialog>
      </Card>
      <Card
        title={t('Manage Folders')}
        description={t(
          "Folders are archived, never deleted. Documents follow their folder's audience.",
        )}
      >
        <div className="grid gap-space-5">
          <DocumentFormDialog
            actionLabel={t('Add Folder')}
            title={t('Add Folder')}
          >
            {({ onSaved, onDirtyChange, onPendingChange }) => (
              <DocumentFolderForm
                folder={null}
                action={actions.saveFolder}
                onDirtyChange={onDirtyChange}
                onPendingChange={onPendingChange}
                onSaved={onSaved}
              />
            )}
          </DocumentFormDialog>
          {workspace.folders.map((folder) => (
            <section
              key={`${folder.id}-${folder.version}`}
              aria-label={t('Folder {name}', { name: folder.name })}
              className="grid gap-space-3 rounded-md border border-rule p-space-4"
            >
              <h3 className="text-body-strong break-words">
                {folder.name}
                {folder.archived_at ? t(' (archived)') : ''}
              </h3>
              {folder.archived_at ? null : (
                <DocumentFormDialog
                  actionLabel={t('Edit {name}', { name: folder.name })}
                  title={t('Edit Folder {name}', { name: folder.name })}
                >
                  {({ onSaved, onDirtyChange, onPendingChange }) => (
                    <DocumentFolderForm
                      folder={folder}
                      action={actions.saveFolder}
                      onDirtyChange={onDirtyChange}
                      onPendingChange={onPendingChange}
                      onSaved={onSaved}
                    />
                  )}
                </DocumentFormDialog>
              )}
              <DocumentFolderArchiveForm
                folder={folder}
                action={actions.setFolderArchived}
              />
            </section>
          ))}
        </div>
      </Card>
    </>
  );
}
