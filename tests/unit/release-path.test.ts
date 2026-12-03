// Release-path rules keep beta and main promotions on the intended branch flow.
import { describe, expect, it } from 'vitest';
import { isAllowedReleasePath } from '../../scripts/check-release-path.mjs';

const sameRepository = {
  baseRepository: 'homeish/homeish',
  headRepository: 'homeish/homeish',
};

describe('release path', () => {
  it('allows feature branches into beta, including the existing naming style', () => {
    expect(
      isAllowedReleasePath({
        ...sameRepository,
        baseRef: 'beta',
        headRef: 'feature/footer-cleanup',
      }),
    ).toBe(true);
    expect(
      isAllowedReleasePath({
        ...sameRepository,
        baseRef: 'beta',
        headRef: 'feature-build-2',
      }),
    ).toBe(true);
  });

  it('allows only beta into main', () => {
    expect(
      isAllowedReleasePath({
        ...sameRepository,
        baseRef: 'main',
        headRef: 'beta',
      }),
    ).toBe(true);
    expect(
      isAllowedReleasePath({
        ...sameRepository,
        baseRef: 'main',
        headRef: 'feature/fix',
      }),
    ).toBe(false);
  });

  it('rejects forks, other targets, and invalid feature names', () => {
    expect(
      isAllowedReleasePath({
        baseRepository: 'homeish/homeish',
        headRepository: 'someone/homeish',
        baseRef: 'beta',
        headRef: 'feature/fix',
      }),
    ).toBe(false);
    expect(
      isAllowedReleasePath({
        ...sameRepository,
        baseRef: 'develop',
        headRef: 'feature/fix',
      }),
    ).toBe(false);
    expect(
      isAllowedReleasePath({
        ...sameRepository,
        baseRef: 'beta',
        headRef: 'feature/',
      }),
    ).toBe(false);
  });
});
