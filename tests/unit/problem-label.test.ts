// Verify diagnostic problem labels are stable and safe for logs.
import { describe, expect, it } from 'vitest';
import {
  normalizeProblemLabel,
  problemLabelFromRoute,
} from '../../src/core/logging/problem-label';

describe('problem labels', () => {
  it('derives readable stable labels from operation routes', () => {
    expect(problemLabelFromRoute('visitor.preApproval.recordShare')).toBe(
      'VISITOR_PRE_APPROVAL_RECORD_SHARE_FAILED',
    );
    expect(problemLabelFromRoute('/api/private?token=secret')).toBe(
      'API_PRIVATE_FAILED',
    );
  });

  it('normalizes explicit labels and supplies a safe fallback', () => {
    expect(normalizeProblemLabel('visitor pass-share.audit failed')).toBe(
      'VISITOR_PASS_SHARE_AUDIT_FAILED',
    );
    expect(normalizeProblemLabel('---')).toBe('APPLICATION_FAILED');
  });
});
