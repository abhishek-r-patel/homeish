// Verify non-management roles get a deliberate no-access state on admin routes.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AdminAccessDenied } from '../../src/app/(admin)/admin-access-denied';

describe('admin route access state', () => {
  it('returns to the resident workspace without exposing admin data', () => {
    const markup = renderToStaticMarkup(
      <AdminAccessDenied locale="en" returnHref="/home" />,
    );

    expect(markup).toContain('You do not have access to this view');
    expect(markup).toContain('href="/home"');
    expect(markup).not.toContain('Something Went Wrong');
  });
});
