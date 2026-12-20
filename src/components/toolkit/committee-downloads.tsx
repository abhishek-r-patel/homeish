// Select, independently release and privately download P81 handover evidence.
'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import {
  committeeReleasePrepareInputSchema,
  committeeReleaseRevokeInputSchema,
  committeeReleaseStartInputSchema,
  type CommitteeTransferView,
} from '@/core/toolkit/committee-schemas';
import { z } from 'zod';
import {
  buildVerifiedCommitteeArchive,
  type CommitteeZipEntry,
} from '@/core/toolkit/committee-zip';

export interface CommitteeDownloadActions {
  prepare: ModuleFormAction;
  start: ModuleFormAction;
  revoke: ModuleFormAction;
}

export type CommitteeReceiptSummary = {
  id: string;
  receipt_number: string;
  issued_at: string;
};

export type CommitteeReleaseView = {
  id: string;
  receipt_id: string;
  status: string;
  selected_files: number;
  selected_bytes: number;
  expires_at: string | null;
  version: number;
  recipient_party_id: string;
  items: {
    id: string;
    item_kind: 'receipt_pdf' | 'index_pdf' | 'document';
    file_name: string;
    content_type: string;
    size_bytes: number;
    position: number;
  }[];
};

function uuid() {
  return crypto.randomUUID();
}

function fileName(response: Response, fallback: string) {
  const disposition = response.headers.get('content-disposition') ?? '';
  return disposition.match(/filename="([^"]+)"/)?.[1] ?? fallback;
}

async function fetchEntry(
  releaseId: string,
  item: CommitteeReleaseView['items'][number],
): Promise<CommitteeZipEntry> {
  const response = await fetch(
    `/api/committee/handover?releaseId=${encodeURIComponent(releaseId)}&itemId=${encodeURIComponent(item.id)}`,
    { cache: 'no-store' },
  );
  if (!response.ok) {
    const failure = await response.json().catch(() => null);
    const parsed = z
      .object({ error: z.object({ message: z.string() }) })
      .safeParse(failure);
    throw new Error(
      parsed.success
        ? parsed.data.error.message
        : 'The file is unavailable. Refresh the release and retry.',
    );
  }
  return {
    name: fileName(response, item.file_name),
    bytes: new Uint8Array(await response.arrayBuffer()),
  };
}

function saveBytes(bytes: Uint8Array, name: string, contentType: string) {
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: contentType }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function CommitteeDownloads({
  transfer,
  receipts,
  releases,
  actions,
}: {
  transfer: CommitteeTransferView;
  receipts: CommitteeReceiptSummary[];
  releases: CommitteeReleaseView[];
  actions: CommitteeDownloadActions;
}) {
  const { translate: t } = useUiTranslator();
  const [archivePending, setArchivePending] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const documentItems = transfer.sections.flatMap((section) =>
    section.items.filter(
      (item) =>
        item.source_kind === 'document' && item.availability === 'available',
    ),
  );

  async function download(
    release: CommitteeReleaseView,
    selectedIds: readonly string[],
  ) {
    setArchivePending(true);
    setArchiveError(null);
    try {
      const selected = release.items.filter((item) =>
        selectedIds.includes(item.id),
      );
      const entries = await Promise.all(
        selected.map((item) => fetchEntry(release.id, item)),
      );
      if (entries.length === 1) {
        saveBytes(
          entries[0]!.bytes,
          entries[0]!.name,
          selected[0]!.content_type,
        );
      } else {
        const archive = await buildVerifiedCommitteeArchive(entries);
        saveBytes(archive, 'committee-handover.zip', 'application/zip');
      }
    } catch (error) {
      setArchiveError(
        error instanceof Error
          ? error.message
          : 'The selected handover files could not be downloaded.',
      );
    } finally {
      setArchivePending(false);
    }
  }

  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Private Evidence Release')}
        description={t(
          'The recipient and every source are checked again at download. Copies cannot be recalled.',
        )}
      >
        {transfer.can_manage && receipts.length ? (
          <ModuleActionForm
            action={actions.prepare}
            submitLabel={t('Prepare Private Release')}
            input={(form) =>
              committeeReleasePrepareInputSchema.parse({
                transferId: transfer.id,
                receiptId: String(form.get('receiptId') ?? ''),
                recipientPartyId: String(form.get('recipientPartyId') ?? ''),
                selectedInventoryIds: form.getAll('inventoryIds').map(String),
                includeReceipt: form.get('includeReceipt') === 'true',
                includeIndex: form.get('includeIndex') === 'true',
                clientRequestId: uuid(),
              })
            }
          >
            <SelectInput
              id="committee-release-receipt"
              label={t('Receipt')}
              name="receiptId"
              options={receipts.map((receipt) => ({
                value: receipt.id,
                label: `${receipt.receipt_number} · ${receipt.issued_at.slice(0, 10)}`,
              }))}
              required
            />
            <SelectInput
              id="committee-release-recipient"
              label={t('Incoming or continuing recipient')}
              name="recipientPartyId"
              options={transfer.parties
                .filter((party) => party.party_role !== 'outgoing')
                .map((party) => ({
                  value: party.id,
                  label: `${party.post_name} · ${party.member_name}`,
                }))}
              required
            />
            <label className="inline-flex min-h-11 items-center gap-space-2">
              <input
                defaultChecked
                name="includeReceipt"
                type="checkbox"
                value="true"
              />
              {t('Include receipt PDF')}
            </label>
            <label className="inline-flex min-h-11 items-center gap-space-2">
              <input
                defaultChecked
                name="includeIndex"
                type="checkbox"
                value="true"
              />
              {t('Include evidence index')}
            </label>
            <fieldset className="grid gap-space-2">
              <legend className="text-body-strong">
                {t('Accessible society Documents')}
              </legend>
              {documentItems.length ? (
                documentItems.map((item) => (
                  <label
                    className="inline-flex min-h-11 items-center gap-space-2"
                    key={item.id}
                  >
                    <input
                      name="inventoryIds"
                      type="checkbox"
                      value={item.id}
                    />
                    {item.safe_title}
                  </label>
                ))
              ) : (
                <p className="text-caption text-ink-muted">
                  {t('No Document originals are indexed as available.')}
                </p>
              )}
            </fieldset>
          </ModuleActionForm>
        ) : (
          <p className="text-caption text-ink-muted">
            {t('Issue a handover receipt before preparing a release.')}
          </p>
        )}
      </Card>

      {archiveError ? <Banner tone="danger">{archiveError}</Banner> : null}

      <div className="grid gap-space-3">
        {releases.map((release) => {
          const active = release.status === 'released';
          return (
            <Card
              description={`${release.selected_files} files · ${release.selected_bytes.toLocaleString()} selected bytes`}
              key={release.id}
              title={`${t('Release')} · ${release.status}`}
            >
              <div className="grid gap-space-3">
                {release.expires_at ? (
                  <p className="text-caption text-ink-muted">
                    {t('Expires')}: {release.expires_at}
                  </p>
                ) : null}
                {active ? (
                  <div className="grid gap-space-2">
                    {release.items.map((item) => (
                      <Button
                        disabled={archivePending}
                        key={item.id}
                        onClick={() => download(release, [item.id])}
                        type="button"
                        variant="secondary"
                      >
                        {t('Download')} {item.file_name}
                      </Button>
                    ))}
                    {release.items.length > 1 ? (
                      <Button
                        disabled={archivePending}
                        loading={archivePending}
                        onClick={() =>
                          download(
                            release,
                            release.items.map((item) => item.id),
                          )
                        }
                        type="button"
                      >
                        {t('Download verified ZIP')}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                {transfer.can_manage && release.status === 'preview' ? (
                  <ModuleActionForm
                    action={actions.start}
                    submitLabel={t('Release Evidence')}
                    input={(form) =>
                      committeeReleaseStartInputSchema.parse({
                        releaseId: release.id,
                        reason: String(form.get('reason') ?? ''),
                        expectedVersion: release.version,
                        clientRequestId: uuid(),
                      })
                    }
                  >
                    <TextInput
                      id={`committee-release-start-reason-${release.id}`}
                      label={t('Release purpose')}
                      maxLength={500}
                      minLength={5}
                      name="reason"
                      required
                    />
                  </ModuleActionForm>
                ) : null}
                {transfer.can_manage &&
                ['preview', 'pending_review', 'released'].includes(
                  release.status,
                ) ? (
                  <ModuleActionForm
                    action={actions.revoke}
                    confirmMessage={t(
                      'Revoking stops future downloads. Previously saved copies cannot be recalled.',
                    )}
                    submitLabel={t('Revoke Release')}
                    input={(form) =>
                      committeeReleaseRevokeInputSchema.parse({
                        releaseId: release.id,
                        expectedVersion: release.version,
                        reason: String(form.get('reason') ?? ''),
                      })
                    }
                  >
                    <TextInput
                      id={`committee-release-revoke-reason-${release.id}`}
                      label={t('Revocation reason')}
                      maxLength={500}
                      minLength={5}
                      name="reason"
                      required
                    />
                  </ModuleActionForm>
                ) : null}
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
