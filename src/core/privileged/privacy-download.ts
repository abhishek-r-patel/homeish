// Assemble one bounded private society-copy ZIP after a caller-authorised release lookup.
import { zipSync } from 'fflate';
import { createHash } from 'node:crypto';
import { privilegedClient } from './server-client';

const MAX_PART_FILES = 25;
const MAX_PART_BYTES = 25_000_000;

type ReleaseManifestItem = {
  itemId: string;
  sourceVersion: string;
  checksum: string;
  inclusionState: string;
  bucket: string | null;
  path: string | null;
  byteCount: string | null;
  partNumber?: number;
};

function partitionItems(items: readonly ReleaseManifestItem[]) {
  if (items.every(({ partNumber }) => partNumber !== undefined)) {
    return items;
  }
  let partNumber = 1;
  let partFiles = 0;
  let partBytes = 0;
  return items.map((item) => {
    const byteCount = Number(item.byteCount);
    if (
      !Number.isSafeInteger(byteCount) ||
      byteCount < 1 ||
      byteCount > MAX_PART_BYTES
    ) {
      throw new Error('A release source file exceeds the 25 MB limit.');
    }
    if (partFiles >= MAX_PART_FILES || partBytes + byteCount > MAX_PART_BYTES) {
      partNumber += 1;
      partFiles = 0;
      partBytes = 0;
    }
    partFiles += 1;
    partBytes += byteCount;
    return { ...item, partNumber };
  });
}

export async function assembleExitReleasePart(
  items: readonly ReleaseManifestItem[],
  partIndex: number,
) {
  const part = partitionItems(items).filter(
    ({ partNumber }) => partNumber === partIndex,
  );
  if (!part.length) {
    throw new Error('The requested release part does not exist.');
  }
  let expectedBytes = 0;
  for (const item of part) {
    if (
      !item.bucket ||
      !item.path ||
      !item.checksum ||
      item.inclusionState !== 'ready' ||
      item.byteCount === null
    ) {
      throw new Error('A release part contains an unverified item.');
    }
    expectedBytes += Number(item.byteCount);
  }
  if (expectedBytes > MAX_PART_BYTES || !Number.isSafeInteger(expectedBytes)) {
    throw new Error('The release part exceeds the 25 MB limit.');
  }
  const files: Record<string, Uint8Array> = {};
  const names = new Set<string>();
  for (const [index, item] of part.entries()) {
    const blob = await privilegedClient.storage
      .from(item.bucket!)
      .download(item.path!);
    if (blob.error) {
      throw new Error(
        'A release source file is missing. The part is incomplete.',
        {
          cause: blob.error,
        },
      );
    }
    const data = new Uint8Array(await blob.data.arrayBuffer());
    if (data.byteLength !== Number(item.byteCount)) {
      throw new Error('A release source file changed after verification.');
    }
    if (createHash('sha256').update(data).digest('hex') !== item.checksum) {
      throw new Error('A release source checksum changed after verification.');
    }
    const cleanName = item
      .path!.split('/')
      .filter(Boolean)
      .map((partName) => partName.replace(/[^A-Za-z0-9._-]/g, '_'))
      .join('-');
    const uniqueName = `${String(index + 1).padStart(2, '0')}-${cleanName}`;
    if (names.has(uniqueName)) {
      throw new Error('A release part contains duplicate output names.');
    }
    names.add(uniqueName);
    files[uniqueName] = data;
  }
  const archive = zipSync(files, { level: 6 });
  if (archive.byteLength > MAX_PART_BYTES) {
    throw new Error(
      'The finished ZIP exceeds the 25 MB limit. Repartition the release.',
    );
  }
  return archive;
}
