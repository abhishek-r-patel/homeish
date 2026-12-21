// Build permission-filtered source choices for P81 handover inventory and releases.
import 'server-only';
import { AppError } from '../errors';
import {
  getDocumentWorkspace,
  listDocuments,
} from '@/modules/document/server/operations';
import { getMeetingActionOptions, getToolkitMemberOptions } from './operations';

export interface CommitteeDocumentOption {
  id: string;
  versionId: string;
  title: string;
  fileName: string;
  contentType: 'application/pdf' | 'image/jpeg' | 'image/png';
  sizeBytes: number;
  versionNumber: number;
  folderName: string | null;
}

async function optional<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof AppError && error.code !== 'INTERNAL_ERROR')
      return null;
    throw error;
  }
}

export async function getCommitteeSourceOptions() {
  const [members, meetingActions, workspace] = await Promise.all([
    getToolkitMemberOptions(),
    optional(getMeetingActionOptions),
    optional(getDocumentWorkspace),
  ]);
  const documents: CommitteeDocumentOption[] = [];
  if (workspace) {
    const folders = workspace.folders.filter(
      (folder) => folder.archived_at === null,
    );
    const lists = await Promise.all(
      folders.map((folder) =>
        optional(() =>
          listDocuments({
            folderId: folder.id,
            unitId: null,
            includeArchived: false,
            limit: 100,
            offset: 0,
          }),
        ),
      ),
    );
    for (const [index, list] of lists.entries()) {
      if (!list) continue;
      const folderName = folders[index]?.name ?? null;
      for (const document of list.items) {
        if (
          document.archived_at !== null ||
          !document.current_version ||
          document.current_version.archived_at !== null
        ) {
          continue;
        }
        documents.push({
          id: document.id,
          versionId: document.current_version.id,
          title: document.title,
          fileName: document.current_version.file_name,
          contentType: document.current_version.content_type,
          sizeBytes: document.current_version.size_bytes,
          versionNumber: document.current_version.version_number,
          folderName,
        });
      }
    }
  }
  return {
    members,
    meetingActions: meetingActions ?? [],
    documents: documents.sort(
      (left, right) =>
        left.title.localeCompare(right.title) ||
        left.versionNumber - right.versionNumber,
    ),
  };
}
