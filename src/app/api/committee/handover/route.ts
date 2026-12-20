// Download one freshly authorised, non-cacheable P81 handover item.
import { z } from 'zod';
import { parseModuleInput } from '@/core/db/validated-rpc';
import { runDownloadRoute } from '@/core/files/download';
import { getCommitteeDownloadFile } from '@/core/toolkit/committee-downloads';

export const runtime = 'nodejs';

const requestSchema = z
  .object({
    releaseId: z.uuid(),
    itemId: z.uuid(),
  })
  .strict();

export async function GET(request: Request) {
  return runDownloadRoute(
    request,
    '/api/committee/handover',
    async (requestId) => {
      const url = new URL(request.url);
      const values = parseModuleInput(requestSchema, {
        releaseId: url.searchParams.get('releaseId'),
        itemId: url.searchParams.get('itemId'),
      });
      return getCommitteeDownloadFile(
        values.releaseId,
        values.itemId,
        requestId,
      );
    },
  );
}
