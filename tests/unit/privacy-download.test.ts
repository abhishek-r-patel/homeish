// Verify bounded society-copy parts reject changed, missing and oversized files.
import { createHash } from 'node:crypto';
import { randomBytes } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const download = vi.hoisted(() => vi.fn());

vi.mock('../../src/core/privileged/server-client', () => ({
  privilegedClient: {
    storage: {
      from: vi.fn(() => ({ download })),
    },
  },
}));

import { assembleExitReleasePart } from '../../src/core/privileged/privacy-download';

const item = (index: number, data = new Uint8Array([index])) => ({
  itemId: `7f0b1c2d-3e4f-4a5b-8c6d-${String(index).padStart(12, '0')}`,
  sourceVersion: `v${index}`,
  checksum: createHash('sha256').update(data).digest('hex'),
  inclusionState: 'ready',
  bucket: 'document-files',
  path: `society/file-${index}.txt`,
  byteCount: String(data.byteLength),
});

beforeEach(() => {
  download.mockReset();
  download.mockImplementation(async (path: string) => ({
    data: new Blob([new Uint8Array([Number(path.match(/\d+/)?.[0] ?? 0)])]),
    error: null,
  }));
});

describe('privacy download parts', () => {
  it('splits 26 files into a 25-file part and a one-file part', async () => {
    const manifest = Array.from({ length: 26 }, (_, index) => item(index));

    await assembleExitReleasePart(manifest, 1);
    expect(download).toHaveBeenCalledTimes(25);
    download.mockClear();
    await assembleExitReleasePart(manifest, 2);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('rejects a source that is missing or changed after inventory', async () => {
    const source = item(1);
    download.mockResolvedValueOnce({ data: null, error: new Error('missing') });
    await expect(assembleExitReleasePart([source], 1)).rejects.toThrow(
      'source file is missing',
    );

    download.mockResolvedValueOnce({
      data: new Blob([new Uint8Array([2])]),
      error: null,
    });
    await expect(assembleExitReleasePart([source], 1)).rejects.toThrow(
      'checksum changed',
    );
  });

  it('rejects a part over 25 MB before reading storage', async () => {
    const source = { ...item(1), byteCount: '25000001' };
    await expect(assembleExitReleasePart([source], 1)).rejects.toThrow('25 MB');
    expect(download).not.toHaveBeenCalled();
  });

  it('partitions by 25 source bytes as well as 25 files', async () => {
    const data = new Uint8Array(13_000_000).fill(7);
    const checksum = createHash('sha256').update(data).digest('hex');
    const large = { ...item(1), byteCount: '13000000', checksum };
    const second = { ...item(2), byteCount: '13000000', checksum };
    download.mockResolvedValue({ data: new Blob([data]), error: null });
    const manifest = [large, second];

    await assembleExitReleasePart(manifest, 1);
    expect(download).toHaveBeenCalledTimes(1);
    download.mockClear();
    await assembleExitReleasePart(manifest, 2);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('rejects ZIP overhead that pushes the finished part over 25 MB', async () => {
    const data = randomBytes(25_000_000);
    const source = {
      ...item(1),
      checksum: createHash('sha256').update(data).digest('hex'),
      byteCount: '25000000',
    };
    download.mockResolvedValue({
      data: new Blob([data]),
      error: null,
    });

    await expect(assembleExitReleasePart([source], 1)).rejects.toThrow(
      'finished ZIP exceeds the 25 MB limit',
    );
  });
});
