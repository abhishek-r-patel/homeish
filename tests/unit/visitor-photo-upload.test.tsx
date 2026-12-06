// Verify visitor-photo labels use the shared required and optional markers.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/components/ui/language', () => ({
  useUiTranslator: () => ({
    translate: (source: string) => source,
    translateFeedback: (source: string) => source,
  }),
}));
vi.mock('../../src/core/config/public-env', () => ({
  publicEnvironment: {
    NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
  },
}));

import { VisitorPhotoUpload } from '../../src/modules/visitor/components/photo-upload';

describe('visitor photo upload label', () => {
  it.each([
    { required: true, suffix: '(required)' },
    { required: false, suffix: '(optional)' },
  ])('shows the shared $suffix marker', ({ required, suffix }) => {
    const markup = renderToStaticMarkup(
      <VisitorPhotoUpload required={required} unitSelectId="visitor-unit" />,
    );

    expect(markup).toContain(`Visitor Photo ${suffix}`);
    expect(markup).toContain(
      required ? 'id="visitor-photo" required=""' : 'id="visitor-photo"',
    );
    if (!required)
      expect(markup).not.toContain('id="visitor-photo" required=""');
  });
});
