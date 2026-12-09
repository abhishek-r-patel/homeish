// Check the published Help Centre corpus and the restricted article markup.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  getPublicHelpArticle,
  getPublicHelpSections,
  parsePublicHelpBody,
} from '@/core/help/public-articles';

vi.mock('server-only', () => ({}));

describe('public Help Centre articles', () => {
  it('lists and reads every source article without exposing Zoho IDs', async () => {
    const root = join(process.cwd(), 'docs', 'help-centre');
    const directories = await readdir(root, { withFileTypes: true });
    const sourcePaths = (
      await Promise.all(
        directories
          .filter((entry) => entry.isDirectory())
          .map(async ({ name }) =>
            (await readdir(join(root, name)))
              .filter((file) => file.endsWith('.html'))
              .map((file) => `${name}/${file.slice(0, -5)}`),
          ),
      )
    ).flat();
    const sections = await getPublicHelpSections();
    const publicPaths = sections.flatMap((section) =>
      section.articles.map(({ slug }) => `${section.slug}/${slug}`),
    );
    expect(publicPaths.toSorted()).toEqual(sourcePaths.toSorted());
    expect(publicPaths.length).toBeGreaterThan(0);
    expect(sections[0]?.articles[0]).not.toHaveProperty('articleId');
    for (const section of sections) {
      for (const article of section.articles) {
        const publicArticle = await getPublicHelpArticle(
          section.slug,
          article.slug,
        );
        expect(publicArticle, `${section.slug}/${article.slug}`).toMatchObject({
          title: article.title,
          summary: article.summary,
          sectionName: section.name,
          body: expect.arrayContaining([expect.any(Object)]),
        });
      }
    }
  });

  it('never resolves an unlisted route to a file', async () => {
    await expect(
      getPublicHelpArticle('01-getting-started', '../zoho-map.json'),
    ).resolves.toBeNull();
    await expect(
      getPublicHelpArticle('02-residents', '01-what-is-homeish'),
    ).resolves.toBeNull();
  });

  it.each([
    '<script>no</script>',
    '<p class="anything">Not allowed</p>',
    '<p><em>Misnested</p></em>',
    '<p>Unfinished <',
  ])('rejects unsupported or broken markup: %s', (body) => {
    expect(() => parsePublicHelpBody(body)).toThrow(/Help Centre article/);
  });
});
