// Issue and remove owner-scoped upload tokens after verified dispatch.
import { runFileRoute } from '../../../../core/files/http';
import { deleteUploadedFile } from './delete-operations';
import { parseFileInput } from './upload-context';
import { issueFileUpload } from './upload-operations';
import { issueSchema, pathSchema } from './upload-schemas';

export async function POST(request: Request) {
  return runFileRoute(request, '/api/files/upload-url', async (context, body) =>
    issueFileUpload(context, parseFileInput(issueSchema, body)),
  );
}

export async function DELETE(request: Request) {
  return runFileRoute(request, '/api/files/upload-url', async (context, body) =>
    deleteUploadedFile(context, parseFileInput(pathSchema, body)),
  );
}
