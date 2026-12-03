// Validate the source branch for a release pull request.
export function isAllowedReleasePath({
  baseRef,
  headRef,
  baseRepository,
  headRepository,
}) {
  if (
    !baseRef ||
    !headRef ||
    !baseRepository ||
    baseRepository !== headRepository
  ) {
    return false;
  }

  if (baseRef === 'beta') {
    return /^feature\/.+/.test(headRef) || /^feature-build-.+/.test(headRef);
  }

  return baseRef === 'main' && headRef === 'beta';
}

if (process.argv[1]?.endsWith('check-release-path.mjs')) {
  const allowed = isAllowedReleasePath({
    baseRef: process.env.RELEASE_BASE_REF ?? '',
    headRef: process.env.RELEASE_HEAD_REF ?? '',
    baseRepository: process.env.RELEASE_REPOSITORY ?? '',
    headRepository: process.env.RELEASE_HEAD_REPOSITORY ?? '',
  });

  if (!allowed) {
    console.error(
      'Release PR source is not allowed: use a same-repository feature branch for beta, or beta for main.',
    );
    process.exitCode = 1;
  } else {
    console.log('Release PR source is allowed.');
  }
}
