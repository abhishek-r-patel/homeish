// Render one public article without treating its source markup as browser HTML.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createElement, type ReactNode } from 'react';
import {
  getPublicHelpArticle,
  type PublicHelpNode,
} from '@/core/help/public-articles';

type ArticlePageProps = {
  params: Promise<{ section: string; article: string }>;
};

export async function generateMetadata({
  params,
}: ArticlePageProps): Promise<Metadata> {
  const { section, article } = await params;
  const entry = await getPublicHelpArticle(section, article);
  if (!entry) notFound();
  return {
    title: `${entry.title} | Homeish Help Centre`,
    description: entry.summary,
    alternates: { canonical: `/help-centre/${section}/${article}` },
  };
}

const articleStyles: Partial<
  Record<Exclude<PublicHelpNode, string>['tag'], string>
> = {
  h2: 'mt-space-6 text-title font-semibold',
  h3: 'mt-space-4 text-subheading font-semibold',
  p: 'mt-space-3',
  ol: 'mt-space-3 list-decimal space-y-space-2 pl-space-5',
  ul: 'mt-space-3 list-disc space-y-space-2 pl-space-5',
  th: 'border border-rule bg-surface-sunken p-space-2 text-left font-semibold',
  td: 'border border-rule p-space-2 align-top',
  table: 'w-full border-collapse text-body',
};

function renderBody(nodes: PublicHelpNode[]): ReactNode {
  return nodes.map((node, index) => {
    if (typeof node === 'string') return node;
    const table = node.tag === 'table';
    const element = createElement(
      node.tag,
      {
        key: index,
        className: articleStyles[node.tag],
        ...(node.tag === 'th' ? { scope: 'col' } : {}),
      },
      renderBody(node.children),
    );
    return table ? (
      <div
        aria-label="Article table"
        className="mt-space-3 max-w-full overflow-x-auto"
        key={index}
        role="region"
        tabIndex={0}
      >
        {element}
      </div>
    ) : (
      element
    );
  });
}

export default async function HelpArticlePage({ params }: ArticlePageProps) {
  const { section, article } = await params;
  const entry = await getPublicHelpArticle(section, article);
  if (!entry) notFound();
  return (
    <main className="mx-auto max-w-content-default px-space-5 py-space-8">
      <a
        className="inline-flex min-h-12 items-center text-brand underline underline-offset-4"
        href={`/help-centre#${section}`}
      >
        Back to {entry.sectionName}
      </a>
      <article className="break-words text-body">
        <h1 className="text-display font-bold">{entry.title}</h1>
        <p className="mt-space-3 text-ink-muted">{entry.summary}</p>
        {renderBody(entry.body)}
      </article>
    </main>
  );
}
