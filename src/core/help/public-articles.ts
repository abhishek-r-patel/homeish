// Read and validate the public Help Centre from the tracked article sources.
import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cache } from 'react';
import { z } from 'zod';
import articleMap from '../../../docs/help-centre/zoho-map.json';

const articleRoot = join(process.cwd(), 'docs', 'help-centre');
const slugPattern = '[0-9]{2}-[a-z0-9]+(?:-[a-z0-9]+)*';
const manifest = z
  .object({
    sections: z.array(
      z.object({
        dir: z.string().regex(new RegExp(`^${slugPattern}$`)),
        name: z.string().trim().min(1),
        description: z.string().trim().min(1),
        articles: z.array(
          z.object({
            file: z.string().regex(new RegExp(`^${slugPattern}\\.html$`)),
          }),
        ),
      }),
    ),
  })
  .parse(articleMap);

function checkUnique(values: string[], description: string) {
  if (new Set(values).size !== values.length) {
    throw new Error(`Duplicate public Help Centre ${description}.`);
  }
}

checkUnique(
  manifest.sections.map(({ dir }) => dir),
  'sections',
);
const sections = manifest.sections.map(
  ({ dir, name, description, articles }) => {
    checkUnique(
      articles.map(({ file }) => file),
      `articles in ${dir}`,
    );
    return {
      dir,
      name,
      description,
      articles: articles.map(({ file }) => ({ file, slug: file.slice(0, -5) })),
    };
  },
);

const articleTag = z.enum([
  'h2',
  'h3',
  'p',
  'em',
  'strong',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);

export type PublicHelpNode =
  string | { tag: z.infer<typeof articleTag>; children: PublicHelpNode[] };

const structuralTags = new Set(['ol', 'ul', 'table', 'thead', 'tbody', 'tr']);

export function parsePublicHelpBody(body: string): PublicHelpNode[] {
  const root: PublicHelpNode[] = [];
  const open: Exclude<PublicHelpNode, string>[] = [];

  for (const token of body.split(/(<[^>]*>)/g)) {
    const parent = open.at(-1);
    const children = parent?.children ?? root;
    if (token.startsWith('<')) {
      const match = /^<(\/?)([a-z0-9]+)>$/.exec(token);
      const tag = articleTag.safeParse(match?.[2]);
      if (!match || !tag.success) {
        throw new Error('Unsupported public Help Centre article markup.');
      }
      if (match[1] === '/') {
        if (parent?.tag !== tag.data) {
          throw new Error('Unbalanced public Help Centre article markup.');
        }
        open.pop();
      } else {
        const node = { tag: tag.data, children: [] };
        children.push(node);
        open.push(node);
      }
    } else if (token) {
      if (token.includes('<')) {
        throw new Error('Unsupported public Help Centre article markup.');
      }
      if (!parent || structuralTags.has(parent.tag)) {
        if (token.trim()) {
          throw new Error('Unexpected text in public Help Centre article.');
        }
      } else {
        children.push(token.replaceAll('&amp;', '&'));
      }
    }
  }

  if (open.length || !root.length) {
    throw new Error('Incomplete public Help Centre article.');
  }
  return root;
}

async function readArticle(dir: string, file: string) {
  const source = await readFile(join(articleRoot, dir, file), 'utf8');
  const header =
    /^\uFEFF?<!-- title: ([^\r\n]+?) -->\r?\n<!-- summary: ([^\r\n]+?) -->\r?\n<!-- tags: [^\r\n]+? -->\r?\n/.exec(
      source,
    );
  const title = header?.[1]?.trim();
  const summary = header?.[2]?.trim();
  if (!header || !title || !summary) {
    throw new Error(
      `Invalid public Help Centre article header: ${dir}/${file}.`,
    );
  }
  return { title, summary, body: source.slice(header[0].length) };
}

export async function getPublicHelpSections() {
  return Promise.all(
    sections.map(async ({ dir, name, description, articles }) => ({
      slug: dir,
      name,
      description,
      articles: await Promise.all(
        articles.map(async ({ file, slug }) => {
          const { title, summary } = await readArticle(dir, file);
          return { slug, title, summary };
        }),
      ),
    })),
  );
}

export const getPublicHelpArticle = cache(
  async (section: string, article: string) => {
    const group = sections.find(({ dir }) => dir === section);
    const entry = group?.articles.find(({ slug }) => slug === article);
    if (!group || !entry) return null;

    const { title, summary, body } = await readArticle(group.dir, entry.file);
    return {
      title,
      summary,
      sectionName: group.name,
      body: parsePublicHelpBody(body),
    };
  },
);
