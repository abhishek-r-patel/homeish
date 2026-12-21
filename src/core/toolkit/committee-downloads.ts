// Load only currently authorised P81 files for one private handover release.
import 'server-only';
import { createDocumentDownloadLink } from '@/modules/document/server/files';
import { getCommitteeReleases } from './committee-operations';
import {
  getCommitteeReceipt,
  getCommitteeReleaseItem,
} from './committee-review-operations';
import {
  committeeReceiptIndexPdf,
  committeeReceiptPdf,
} from './committee-receipt';

export async function getCommitteeDownloadFile(
  releaseId: string,
  itemId: string,
  requestId: string,
) {
  const item = await getCommitteeReleaseItem(releaseId, itemId, requestId);
  if (item.item_kind === 'document') {
    if (!item.document_version_id) {
      throw new Error('The selected document version is missing.');
    }
    const link = await createDocumentDownloadLink(
      { versionId: item.document_version_id },
      requestId,
    );
    const response = await fetch(link.signedUrl, { cache: 'no-store' });
    if (!response.ok || !response.body) {
      throw new Error('The selected society Document is unavailable.');
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    return {
      body: bytes,
      contentType: item.content_type,
      fileName: item.file_name,
    };
  }

  const receipt = await getCommitteeReceipt(item.receipt_id);
  if (item.item_kind === 'receipt_pdf') {
    return {
      body: await committeeReceiptPdf(receipt),
      contentType: 'application/pdf',
      fileName: item.file_name,
    };
  }
  const releases = await getCommitteeReleases(item.transfer_id);
  const release = releases.find((entry) => entry.id === item.release_id);
  if (!release) throw new Error('The release no longer exists.');
  return {
    body: await committeeReceiptIndexPdf(
      receipt,
      release.items.map((entry) => entry.file_name),
    ),
    contentType: 'application/pdf',
    fileName: item.file_name,
  };
}
