// Download one verified 25-file, 25 MB society-copy part after live access checks.
import { z } from 'zod';
import { runDownloadRoute } from '../../../../core/files/download';
import { getExitRelease } from '@/core/toolkit/privacy-exit';
import { assembleExitReleasePart } from '@/core/privileged/privacy-download';

const querySchema = z
  .object({
    releaseId: z.uuid(),
    part: z.coerce.number().int().min(1).max(500),
  })
  .strict();

export async function GET(request: Request) {
  return runDownloadRoute(request, '/api/privacy/download', async () => {
    const url = new URL(request.url);
    const query = querySchema.parse({
      releaseId: url.searchParams.get('releaseId'),
      part: url.searchParams.get('part') ?? '1',
    });
    const release = await getExitRelease({ releaseId: query.releaseId });
    const body = await assembleExitReleasePart(release.manifest, query.part);
    return {
      body,
      contentType: 'application/zip',
      fileName: `society-records-${query.releaseId.slice(0, 8)}-part-${query.part}.zip`,
    };
  });
}
