// Verify P69 Duty proof size, type and view input boundaries.
import { describe, expect, it } from 'vitest';
import {
  dutyProofPrepareInputSchema,
  dutyProofViewInputSchema,
} from '../../src/core/duties/schemas';

describe('Duty proof validation', () => {
  it('accepts the existing private file types within five MiB', () => {
    expect(
      dutyProofPrepareInputSchema.parse({
        occurrenceId: '4f05ab7e-17d6-4d74-8a8b-3b37304c8600',
        contentType: 'application/pdf',
        sizeBytes: 5 * 1024 * 1024,
        submissionRequestId: '4f05ab7e-17d6-4d74-8a8b-3b37304c8601',
        preparationRequestId: '4f05ab7e-17d6-4d74-8a8b-3b37304c8602',
      }),
    ).toMatchObject({ contentType: 'application/pdf' });
  });

  it.each([
    { contentType: 'text/plain' },
    { sizeBytes: 0 },
    { sizeBytes: 5 * 1024 * 1024 + 1 },
  ])('rejects an invalid prepared proof', (invalid) => {
    expect(() =>
      dutyProofPrepareInputSchema.parse({
        occurrenceId: '4f05ab7e-17d6-4d74-8a8b-3b37304c8600',
        contentType: 'image/jpeg',
        sizeBytes: 100,
        submissionRequestId: '4f05ab7e-17d6-4d74-8a8b-3b37304c8601',
        preparationRequestId: '4f05ab7e-17d6-4d74-8a8b-3b37304c8602',
        ...invalid,
      }),
    ).toThrow();
  });

  it('never accepts a proof path or arbitrary PIN in the view body', () => {
    expect(() =>
      dutyProofViewInputSchema.parse({
        fileId: '4f05ab7e-17d6-4d74-8a8b-3b37304c8600',
        pin: null,
        path: 'private/duty.pdf',
      }),
    ).toThrow();
  });
});
