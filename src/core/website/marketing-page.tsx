// Public P57 homepage: evidence-based modules, role previews and a private enquiry flow.
import Link from 'next/link';
import { RiCheckLine } from '@remixicon/react';
import { Brand } from '@/components/ui/brand';
import { Accordion } from '@/components/ui/accordion';
import { Chip } from '@/components/ui/data-display';
import { ModuleIconTile } from '@/components/ui/module-icon';
import { WebsiteEnquiryForm } from '@/components/website/enquiry-form';
import { WebsiteContactActions } from '@/components/website/contact-actions';
import { SiteFooter } from '@/components/website/site-footer';
import {
  MarketingPreviewImage,
  MarketingThemeSwitch,
} from '@/components/website/marketing-interactions';
import type { ServerActionResult } from '@/core/actions/server-action';
import type { ResolvedTheme } from '@/core/theme';
import { websiteContent as copy } from './content';
import { SocietyEntry } from './society-entry';

function DemoAction({ demoOrigin }: { demoOrigin: string }) {
  return (
    <div className="flex flex-wrap items-center gap-space-3">
      <a
        className="inline-flex min-h-12 items-center justify-center rounded-md border border-brand bg-brand px-space-4 text-body-strong text-on-brand transition hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:bg-brand-hover"
        href={demoOrigin}
      >
        {copy.demo.action}
      </a>
      {[
        ['resident', 'Try as resident'],
        ['guard', 'Try as guard'],
        ['admin', 'Try as admin'],
      ].map(([role, label]) => {
        const href = new URL('/', demoOrigin);
        href.searchParams.set('tryAs', role);
        return (
          <a
            className="inline-flex min-h-12 items-center justify-center rounded-md border border-rule-strong bg-surface px-space-4 text-body-strong text-ink transition hover:border-brand/40 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            href={href.toString()}
            key={role}
          >
            {label}
          </a>
        );
      })}
    </div>
  );
}

export function MarketingPage({
  demoOrigin,
  websiteOrigin,
  isBeta = false,
  enquiryAction,
  contactSettingsAction,
  initialTheme = 'light',
}: {
  demoOrigin: string;
  websiteOrigin: string;
  isBeta?: boolean;
  enquiryAction?: (formData: FormData) => Promise<ServerActionResult>;
  contactSettingsAction?: () => Promise<
    ServerActionResult<{
      contactEmail: string | null;
      enquiryHourlyLimit: number;
    }>
  >;
  initialTheme?: ResolvedTheme;
}) {
  const paymentPreview = copy.heroPreview;
  return (
    <>
      <a
        className="sr-only z-10 rounded-md bg-surface p-space-4 text-brand focus:not-sr-only focus:fixed focus:top-space-4 focus:left-space-4"
        href="#main"
      >
        {copy.labels.skip}
      </a>
      <header className="sticky top-0 z-20 border-b border-rule bg-surface/90 shadow-card backdrop-blur-xl">
        <div className="mx-auto flex max-w-content-marketing flex-wrap items-center justify-between gap-space-5 px-space-5 py-space-5">
          <div className="flex items-center gap-space-3">
            <Link
              aria-label={copy.labels.home}
              className="inline-flex min-h-12 items-center"
              href="/"
            >
              <Brand />
            </Link>
            {isBeta ? <Chip tone="warning">Beta</Chip> : null}
          </div>
          <nav
            aria-label={copy.labels.navigation}
            className="flex flex-wrap gap-x-space-5 gap-y-space-2"
          >
            {copy.navigation.map((item) => (
              <a
                className="inline-flex min-h-12 items-center"
                href={item.href}
                key={item.href}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <nav
            aria-label={copy.labels.societyNavigation}
            className="flex flex-wrap items-center gap-space-5 text-brand"
          >
            <a
              className="inline-flex min-h-12 items-center underline underline-offset-4"
              href="#your-society"
            >
              {copy.labels.society}
            </a>
            <Link className="inline-flex min-h-12 items-center" href="/login">
              {copy.labels.signIn}
            </Link>
            <MarketingThemeSwitch initialTheme={initialTheme} />
          </nav>
        </div>
      </header>
      <main className="marketing-page-main" id="main" tabIndex={-1}>
        <section
          aria-labelledby="intro-title"
          className="mx-auto grid max-w-content-marketing items-center gap-space-7 px-space-5 py-space-8 expanded:grid-cols-2"
        >
          <div className="min-w-0">
            <p className="mb-space-5 text-caption font-semibold uppercase tracking-widest text-ink-muted">
              {copy.eyebrow}
            </p>
            <h1
              className="text-marketing-display font-bold text-balance"
              id="intro-title"
            >
              {copy.headline}
            </h1>
            <p className="mt-space-5 text-heading text-ink-muted">
              {copy.introduction}
            </p>
            <ul className="holo-surface mt-space-6 grid gap-space-3 rounded-lg p-space-5 medium:grid-cols-2">
              {copy.facts.map((fact) => (
                <li
                  className="relative z-10 flex min-h-12 items-center gap-space-2 border-b border-on-holo/20 py-space-2 last:border-b-0"
                  key={fact}
                >
                  <RiCheckLine aria-hidden="true" className="size-5 shrink-0" />
                  {fact}
                </li>
              ))}
            </ul>
            <div className="mt-space-6 flex flex-wrap items-start gap-space-5">
              <DemoAction demoOrigin={demoOrigin} />
              <WebsiteContactActions settingsAction={contactSettingsAction} />
            </div>
            <p className="mt-space-4 text-caption text-ink-muted">
              {copy.demo.description}
            </p>
            <p className="mt-space-5 border-t border-rule pt-space-4 text-caption text-ink-muted">
              {copy.availability}
            </p>
          </div>
          <figure className="min-w-0 overflow-hidden rounded-lg border border-rule bg-surface shadow-float">
            <figcaption className="border-b border-rule p-space-5">
              <p className="text-caption font-semibold text-ink-muted">
                {copy.labels.screenshot}
              </p>
              <p className="mt-space-3 text-body-strong">{copy.heroCaption}</p>
            </figcaption>
            <MarketingPreviewImage
              alt={paymentPreview.alt}
              dark={paymentPreview.image.dark}
              eager
              initialTheme={initialTheme}
              light={paymentPreview.image.light}
              sizes="(min-width: 1200px) 552px, (min-width: 1024px) 50vw, 100vw"
            />
          </figure>
        </section>
        <section
          aria-labelledby="boundaries-title"
          className="border-y border-rule bg-surface"
        >
          <div className="mx-auto max-w-content-marketing px-space-5 py-space-7">
            <h2 className="text-title font-semibold" id="boundaries-title">
              {copy.boundariesTitle}
            </h2>
            <div className="mt-space-6 grid gap-space-6 expanded:grid-cols-3">
              {copy.boundaries.map((item) => (
                <article
                  className="border-t border-rule pt-space-4"
                  key={item.name}
                >
                  <h3 className="text-heading font-semibold">{item.name}</h3>
                  <p className="mt-space-3 text-ink-muted">
                    {item.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section
          aria-labelledby="problems-title"
          className="mx-auto max-w-content-default px-space-5 py-space-8"
        >
          <h2 className="text-display font-bold" id="problems-title">
            {copy.problemsTitle}
          </h2>
          <p className="mt-space-4 text-ink-muted">
            {copy.problemsDescription}
          </p>
          <ul className="mt-space-6 grid gap-space-4">
            {copy.problems.map((item) => (
              <li
                className="grid gap-space-4 rounded-lg border border-rule bg-surface p-space-5 shadow-card medium:grid-cols-2"
                key={item.before}
              >
                <div>
                  <p className="text-caption font-semibold uppercase tracking-wide text-ink-muted">
                    Before
                  </p>
                  <p className="mt-space-2 text-ink-muted line-through">
                    {item.before}
                  </p>
                </div>
                <div className="border-t border-rule pt-space-4 medium:border-l medium:border-t-0 medium:pl-space-5 medium:pt-0">
                  <p className="text-caption font-semibold uppercase tracking-wide text-brand">
                    With Homeish
                  </p>
                  <p className="mt-space-2">{item.after}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section
          aria-labelledby="features-title"
          className="mx-auto max-w-content-marketing scroll-mt-space-5 px-space-5 py-space-8"
          id="features"
        >
          <p className="text-caption font-semibold text-ink-muted">
            {copy.testingLabel}
          </p>
          <h2 className="mt-space-3 text-display font-bold" id="features-title">
            {copy.featuresTitle}
          </h2>
          <p className="mt-space-4 max-w-content-default text-ink-muted">
            {copy.featuresDescription}
          </p>
          <div className="mt-space-7 grid gap-space-6 expanded:grid-cols-2">
            {copy.moduleGroups.map((group) => (
              <article
                className="rounded-lg border border-rule bg-surface p-space-5 shadow-card transition duration-motion-base ease-out hover:-translate-y-0.5 hover:border-brand/40"
                key={group.name}
              >
                <h3 className="text-heading font-semibold">{group.name}</h3>
                <ul className="mt-space-4 grid gap-space-2 text-body">
                  {group.modules.map((module) => (
                    <li
                      className="flex items-center gap-space-3 border-t border-rule pt-space-2"
                      key={module.key}
                    >
                      <ModuleIconTile moduleKey={module.key} size="sm" />
                      {module.name}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
          <section
            aria-labelledby="next-title"
            className="mt-space-8 rounded-lg border border-rule bg-surface-sunken p-space-5 shadow-card"
          >
            <h3 className="text-heading font-semibold" id="next-title">
              {copy.nextTitle}
            </h3>
            <p className="mt-space-2 text-ink-muted">{copy.nextDescription}</p>
            <div className="mt-space-4 grid gap-space-4 medium:grid-cols-2">
              {copy.next.map((item) => (
                <div
                  className="border-t border-rule pt-space-3"
                  key={item.name}
                >
                  <p className="font-semibold">{item.name}</p>
                  <p className="mt-space-1 text-caption text-ink-muted">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </section>
        <section
          aria-labelledby="people-title"
          className="scroll-mt-space-5 border-y border-rule bg-surface"
          id="roles"
        >
          <div className="mx-auto max-w-content-marketing px-space-5 py-space-8">
            <h2 className="text-display font-bold" id="people-title">
              {copy.peopleTitle}
            </h2>
            <p className="mt-space-4 text-ink-muted">
              {copy.peopleDescription}
            </p>
            <div className="mt-space-7 grid gap-space-6 medium:grid-cols-2 expanded:grid-cols-3">
              {copy.people.map((person) => (
                <article
                  className="overflow-hidden rounded-lg border border-rule bg-paper shadow-card transition duration-motion-base ease-out hover:-translate-y-0.5"
                  key={person.name}
                >
                  <MarketingPreviewImage
                    alt={person.alt}
                    className="border-b border-rule"
                    dark={person.image.dark}
                    initialTheme={initialTheme}
                    light={person.image.light}
                    sizes="(min-width: 1200px) 368px, (min-width: 600px) 50vw, 100vw"
                  />
                  <div className="p-space-5">
                    <p className="text-caption font-semibold text-ink-muted">
                      {copy.labels.screenshot}
                    </p>
                    <h3 className="mt-space-2 text-heading font-semibold">
                      {person.name}
                    </h3>
                    <p className="mt-space-3 text-ink-muted">
                      {person.description}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section
          aria-labelledby="day-title"
          className="mx-auto max-w-content-marketing scroll-mt-space-5 px-space-5 py-space-8"
        >
          <h2 className="text-display font-bold" id="day-title">
            {copy.dayTitle}
          </h2>
          <p className="mt-space-4 text-ink-muted">{copy.dayDescription}</p>
          <ol className="mt-space-7 grid gap-space-6 expanded:grid-cols-2">
            {copy.day.map((moment) => (
              <li
                className="overflow-hidden rounded-lg border border-rule bg-surface shadow-card transition duration-motion-base ease-out hover:-translate-y-0.5"
                key={moment.time}
              >
                <MarketingPreviewImage
                  alt={moment.alt}
                  className="border-b border-rule"
                  dark={moment.image.dark}
                  initialTheme={initialTheme}
                  light={moment.image.light}
                  sizes="(min-width: 1200px) 552px, (min-width: 1024px) 50vw, 100vw"
                />
                <div className="p-space-5">
                  <p className="text-caption font-semibold text-brand">
                    {moment.time}
                  </p>
                  <h3 className="mt-space-2 text-heading font-semibold">
                    {moment.title}
                  </h3>
                  <p className="mt-space-3 text-ink-muted">
                    {moment.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section
          aria-labelledby="previews-title"
          className="scroll-mt-space-5"
          id="product-preview"
        >
          <div className="mx-auto max-w-content-marketing px-space-5 py-space-8">
            <p className="text-caption font-semibold text-ink-muted">
              {copy.labels.screenshot}
            </p>
            <h2
              className="mt-space-3 text-display font-bold"
              id="previews-title"
            >
              {copy.previewsTitle}
            </h2>
            <p className="mt-space-4 max-w-content-default text-ink-muted">
              {copy.previewsDescription}
            </p>
            <div className="mt-space-7 grid items-start gap-space-6 expanded:grid-cols-3">
              {copy.previews.map((preview) => (
                <figure
                  className="min-w-0 overflow-hidden rounded-lg border border-rule bg-paper shadow-card transition duration-motion-base ease-out hover:-translate-y-0.5"
                  key={preview.title}
                >
                  <MarketingPreviewImage
                    alt={preview.alt}
                    className="border-b border-rule"
                    dark={preview.image.dark}
                    initialTheme={initialTheme}
                    light={preview.image.light}
                    sizes="(min-width: 1200px) 368px, (min-width: 768px) 50vw, 100vw"
                  />
                  <figcaption className="p-space-5">
                    <h3 className="text-heading font-semibold">
                      {preview.title}
                    </h3>
                    <p className="mt-space-3 text-ink-muted">
                      {preview.description}
                    </p>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
        <section
          aria-labelledby="steps-title"
          className="scroll-mt-space-5 border-y border-rule bg-surface"
          id="how-it-works"
        >
          <div className="mx-auto max-w-content-marketing px-space-5 py-space-8">
            <h2 className="text-display font-bold" id="steps-title">
              {copy.stepsTitle}
            </h2>
            <p className="mt-space-4 text-ink-muted">{copy.stepsDescription}</p>
            <ol className="mt-space-7 grid gap-space-6 expanded:grid-cols-3">
              {copy.steps.map((step, index) => (
                <li className="border-t border-rule pt-space-5" key={step.name}>
                  <p
                    aria-hidden="true"
                    className="font-mono text-caption text-ink-muted"
                  >
                    0{index + 1}
                  </p>
                  <h3 className="mt-space-3 text-heading font-semibold">
                    {step.name}
                  </h3>
                  <p className="mt-space-3 text-ink-muted">
                    {step.description}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section
          aria-labelledby="right-for-you-title"
          className="mx-auto max-w-content-default px-space-5 py-space-8"
        >
          <h2 className="text-display font-bold" id="right-for-you-title">
            {copy.rightForYouTitle}
          </h2>
          <ul className="mt-space-6 grid gap-space-3">
            {copy.rightForYou.map((item) => (
              <li
                className="rounded-md border border-rule bg-surface p-space-4"
                key={item}
              >
                {item}
              </li>
            ))}
          </ul>
        </section>
        <section
          aria-labelledby="society-title"
          className="mx-auto grid max-w-content-marketing scroll-mt-space-5 gap-space-6 border-y border-rule px-space-5 py-space-8 expanded:grid-cols-2"
          id="your-society"
        >
          <div>
            <h2 className="text-display font-bold" id="society-title">
              {copy.societyTitle}
            </h2>
            <p className="mt-space-4 text-ink-muted">
              {copy.societyDescription}
            </p>
          </div>
          <SocietyEntry websiteOrigin={websiteOrigin} />
        </section>
        <section
          aria-labelledby="questions-title"
          className="border-b border-rule bg-surface"
        >
          <div className="mx-auto max-w-content-default px-space-5 py-space-8">
            <h2 className="text-display font-bold" id="questions-title">
              {copy.questionsTitle}
            </h2>
            <div className="mt-space-6 grid gap-space-3">
              {copy.questions.map((item) => (
                <Accordion key={item.question} title={item.question}>
                  <p className="text-ink-muted">{item.answer}</p>
                </Accordion>
              ))}
            </div>
          </div>
        </section>
        <section
          aria-labelledby="enquiry-title"
          className="mx-auto grid max-w-content-default scroll-mt-space-5 gap-space-6 px-space-5 py-space-8"
          id="enquiry"
        >
          <header className="max-w-content-narrow">
            <h2 className="text-display font-bold" id="enquiry-title">
              {copy.enquiryTitle}
            </h2>
            <p className="mt-space-4 text-ink-muted">
              {copy.enquiryDescription}
            </p>
          </header>
          <WebsiteEnquiryForm submitAction={enquiryAction} />
        </section>
        <section
          aria-labelledby="closing-title"
          className="border-y border-rule bg-surface"
        >
          <div className="mx-auto grid max-w-content-marketing items-center gap-space-6 px-space-5 py-space-8 expanded:grid-cols-2">
            <div>
              <h2 className="text-display font-bold" id="closing-title">
                {copy.closingTitle}
              </h2>
              <p className="mt-space-4 text-ink-muted">
                {copy.closingDescription}
              </p>
            </div>
            <DemoAction demoOrigin={demoOrigin} />
          </div>
        </section>
      </main>
      <SiteFooter
        demoHref={demoOrigin}
        linkToWebsiteOrigin={isBeta}
        websiteOrigin={websiteOrigin}
        showSignIn={!isBeta}
      />
    </>
  );
}
