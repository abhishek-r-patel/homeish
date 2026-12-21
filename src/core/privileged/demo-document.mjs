// Upload the synthetic committee brief before either demo seed or reset can publish it.
import { createClient } from '@supabase/supabase-js';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { z } from 'zod';

const preparedDocument = z.object({
  batchId: z.string().min(1).max(120),
  path: z.string().regex(/^[\da-f-]{36}\/documents\/[\da-f-]{36}\.pdf$/),
});

export class DemoDocumentError extends Error {}

/** @type {typeof fetch} */
function fetchWithUploadTimeout(input, init) {
  const url = new URL(input instanceof Request ? input.url : input);
  if (
    init?.method !== 'POST' ||
    !url.pathname.startsWith('/storage/v1/object/')
  ) {
    return fetch(input, init);
  }
  const timeout = AbortSignal.timeout(15_000);
  return fetch(input, {
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });
}

/**
 * @param {string} url
 * @param {string} key
 * @returns {import('@supabase/supabase-js').SupabaseClient<import('../db/database.types').Database>}
 */
export function createDemoDocumentClient(url, key) {
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: fetchWithUploadTimeout },
  });
}

/**
 * @param {ReturnType<typeof createDemoDocumentClient>} client
 * @param {{ requestTrace: string, resetDay: string }} input
 * @param {boolean} reset
 * @param {(input: { requestTrace: string, resetDay: string, documentBatchId: string, reset: boolean }) => Promise<unknown>} [applyPrepared]
 */
export async function applyDemoWithDocument(
  client,
  input,
  reset,
  applyPrepared = async ({
    requestTrace,
    resetDay,
    documentBatchId,
    reset,
  }) => {
    const applied = await client.rpc('demo_apply_prepared', {
      p_reset_day: resetDay,
      p_request_trace: requestTrace,
      p_document_batch_id: documentBatchId,
      p_reset: reset,
    });
    if (applied.error || !applied.data) {
      const errorCode =
        typeof applied.error?.code === 'string' && applied.error.code
          ? ` (database error ${applied.error.code})`
          : '';
      const cancellationReason =
        applied.error?.code === '57014' && applied.error.message
          ? `: ${applied.error.message}`
          : '';
      throw new DemoDocumentError(
        `Could not finish the demo seed or reset${errorCode}${cancellationReason}.`,
        { cause: applied.error },
      );
    }
    return applied.data;
  },
) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage();
  const lines = [
    { text: 'Green Meadows Residency - Managing Committee', size: 11, font },
    {
      text: 'Committee brief: lift modernisation tender, Towers A and B',
      size: 16,
      font: bold,
    },
    {
      text: 'For committee members only. Not for circulation.',
      size: 10,
      font,
    },
    { text: '', size: 10, font },
    { text: 'Bids received', size: 12, font: bold },
    {
      text: '1. Sri Sai Lift Services - Rs 38.4 lakh, 10 weeks, 2-year warranty',
      size: 11,
      font,
    },
    {
      text: '2. Skyrise Elevator Works - Rs 41.9 lakh, 8 weeks, 3-year warranty',
      size: 11,
      font,
    },
    {
      text: '3. Deccan Lift Systems - Rs 36.7 lakh, 14 weeks, 1-year warranty',
      size: 11,
      font,
    },
    { text: '', size: 10, font },
    { text: 'Recommendation', size: 12, font: bold },
    {
      text: 'Award to Sri Sai Lift Services, funded 70% from the sinking fund and',
      size: 11,
      font,
    },
    {
      text: '30% through a one-time levy, subject to approval at the SGM.',
      size: 11,
      font,
    },
    { text: '', size: 10, font },
    {
      text: 'Prepared by the Secretary for the committee meeting.',
      size: 10,
      font,
    },
  ];
  let y = 770;
  for (const line of lines) {
    if (line.text) {
      page.drawText(line.text, { x: 48, y, size: line.size, font: line.font });
    }
    y -= line.size + 10;
  }
  const bytes = Buffer.from(await pdf.save());

  const prepared = await client
    .rpc('demo_document_prepare', { p_request_trace: input.requestTrace })
    .abortSignal(AbortSignal.timeout(5_000));
  const reservation = preparedDocument.safeParse(prepared.data);
  if (prepared.error || !reservation.success) {
    throw new DemoDocumentError('Could not prepare the demo PDF.', {
      cause: prepared.error ?? reservation.error,
    });
  }
  const { batchId, path } = reservation.data;
  const upload = await client.storage
    .from('document-files')
    .upload(path, bytes, {
      contentType: 'application/pdf',
      upsert: false,
    });
  if (upload.error || upload.data?.path !== path) {
    throw new DemoDocumentError(
      'Could not upload the demo PDF. Existing demo data was not reset.',
      { cause: upload.error },
    );
  }

  return applyPrepared({
    requestTrace: input.requestTrace,
    resetDay: input.resetDay,
    documentBatchId: batchId,
    reset,
  });
}
