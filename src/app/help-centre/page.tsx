// Browse all published Help Centre article titles and summaries by section.
import type { Metadata } from 'next';
import { getPublicHelpSections } from '@/core/help/public-articles';

export const metadata: Metadata = {
  title: 'Help Centre | Homeish',
  description:
    'Read Homeish guides for residents, staff, committee members and society admins.',
  alternates: { canonical: '/help-centre' },
};

export default async function HelpCentrePage() {
  const sections = (await getPublicHelpSections()).filter(
    ({ articles }) => articles.length,
  );
  return (
    <main className="mx-auto grid max-w-content-default gap-space-8 px-space-5 py-space-8">
      <div className="grid gap-space-3">
        <h1 className="text-display font-bold">Help Centre</h1>
        <p className="text-body text-ink-muted">
          Browse guides for using Homeish. You don&apos;t need to sign in to
          read them.
        </p>
      </div>
      {sections.length ? (
        <>
          <nav aria-label="Browse sections">
            <ul className="flex flex-wrap gap-x-space-5">
              {sections.map((section) => (
                <li key={section.slug}>
                  <a
                    className="inline-flex min-h-12 items-center text-brand underline underline-offset-4"
                    href={`#${section.slug}`}
                  >
                    {section.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          {sections.map((section) => (
            <section
              aria-labelledby={section.slug}
              className="grid gap-space-3"
              key={section.slug}
            >
              <h2 className="text-title font-semibold" id={section.slug}>
                {section.name}
              </h2>
              <p className="text-ink-muted">{section.description}</p>
              <ul className="divide-y divide-rule rounded-md border border-rule bg-surface">
                {section.articles.map((article) => (
                  <li className="px-space-4 pb-space-3" key={article.slug}>
                    <a
                      className="inline-flex min-h-12 items-center font-semibold text-brand underline underline-offset-4"
                      href={`/help-centre/${section.slug}/${article.slug}`}
                    >
                      {article.title}
                    </a>
                    <p className="text-caption text-ink-muted">
                      {article.summary}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : (
        <p>No help articles are available yet.</p>
      )}
    </main>
  );
}
