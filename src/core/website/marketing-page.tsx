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
import {
  MarketingEnlargeView,
  MarketingScreenGallery,
} from '@/components/website/marketing-gallery';
import { MarketingProblemSlider } from '@/components/website/marketing-problems';
import { MarketingPlans } from '@/components/website/marketing-plans';
import type { ServerActionResult } from '@/core/actions/server-action';
import type { ResolvedTheme } from '@/core/theme';
import { websiteContent as copy } from './content';
import { SocietyEntry } from './society-entry';

function DemoAction({
  demoOrigin,
  describedBy,
}: {
  demoOrigin: string;
  describedBy?: string;
}) {
  return (
    <a
      aria-describedby={describedBy}
      className="inline-flex min-h-12 items-center justify-center rounded-md border border-brand bg-brand px-space-4 text-body-strong text-on-brand transition hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:bg-brand-hover"
      href={demoOrigin}
    >
      {copy.demo.action}
    </a>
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
  const heroPreview = copy.heroPreview;
  return (
    <>
      <a
        className="sr-only z-30 rounded-md bg-surface p-space-4 text-brand focus:not-sr-only focus:fixed focus:top-space-4 focus:left-space-4"
        href="#main"
      >
        {copy.labels.skip}
      </a>
      <header className="top-0 z-20 border-b border-rule bg-surface/90 shadow-card backdrop-blur-xl xl:sticky">
        <div className="mx-auto flex max-w-content-marketing flex-wrap items-center justify-between gap-x-space-4 gap-y-space-1 px-space-4 py-space-2 medium:px-space-5">
          <div className="flex items-center gap-space-3">
            <Link className="inline-flex min-h-12 items-center" href="/">
              <Brand subtitle={copy.tagline} />
            </Link>
            {isBeta ? <Chip tone="warning">Beta</Chip> : null}
          </div>
          <nav
            aria-label={copy.labels.navigation}
            className="flex flex-wrap gap-x-space-4 medium:gap-x-space-5"
          >
            {copy.navigation.map((item) => (
              <a
                className="inline-flex min-h-12 min-w-12 items-center"
                href={item.href}
                key={item.href}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <nav
            aria-label={copy.labels.societyNavigation}
            className="flex flex-wrap items-center gap-x-space-2 text-brand medium:gap-x-space-5"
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
      <main
        className="marketing-page-main xl:[&_:focus]:scroll-mt-24 xl:[&>section[id]]:scroll-mt-space-8"
        id="main"
        tabIndex={-1}
      >
        <section
          aria-labelledby="intro-title"
          className="mx-auto grid max-w-content-marketing gap-space-7 px-space-5 py-space-6 medium:py-space-8 expanded:grid-cols-2"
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
            <div className="mt-space-6 flex flex-wrap items-center gap-space-3">
              <DemoAction
                demoOrigin={demoOrigin}
                describedBy="demo-description"
              />
              <WebsiteContactActions settingsAction={contactSettingsAction} />
            </div>
            <p
              className="mt-space-3 text-caption text-ink-muted"
              id="demo-description"
            >
              {copy.demo.description}
            </p>
          </div>
          {/* Laptop view across the top; the phone view overlaps its lower right and the caption fills the space beside it, so the card stays full at the text column's height. */}
          <figure className="grid min-w-0 grid-cols-2 content-center gap-x-space-5 rounded-lg border border-rule bg-surface p-space-5 shadow-float">
            <div className="col-span-2 overflow-hidden rounded-md border border-rule">
              <MarketingEnlargeView
                alt={heroPreview.admin.alt}
                closeLabel={copy.gallery.close}
                description={heroPreview.admin.description}
                enlargeLabel={copy.gallery.enlarge}
                iconAtStart
                image={heroPreview.admin.image}
                initialTheme={initialTheme}
                title={heroPreview.admin.title}
              >
                <MarketingPreviewImage
                  alt={heroPreview.admin.alt}
                  dark={heroPreview.admin.image.dark}
                  eager
                  initialTheme={initialTheme}
                  light={heroPreview.admin.image.light}
                  sizes="(min-width: 1200px) 510px, (min-width: 1024px) 45vw, 90vw"
                />
              </MarketingEnlargeView>
            </div>
            <div className="col-start-2 row-start-2 -mt-space-8 overflow-hidden rounded-lg border border-rule shadow-float">
              <MarketingEnlargeView
                alt={heroPreview.resident.alt}
                closeLabel={copy.gallery.close}
                description={heroPreview.resident.description}
                enlargeLabel={copy.gallery.enlarge}
                image={heroPreview.resident.image}
                initialTheme={initialTheme}
                narrow
                title={heroPreview.resident.title}
              >
                <MarketingPreviewImage
                  alt={heroPreview.resident.alt}
                  dark={heroPreview.resident.image.dark}
                  eager
                  initialTheme={initialTheme}
                  light={heroPreview.resident.image.light}
                  sizes="(min-width: 1200px) 250px, (min-width: 1024px) 22vw, 45vw"
                />
              </MarketingEnlargeView>
            </div>
            <figcaption className="col-start-1 row-start-2 pt-space-5">
              <p className="text-caption font-semibold text-ink-muted">
                {copy.labels.screenshot}
              </p>
              <p className="mt-space-3 text-body-strong">{copy.heroCaption}</p>
            </figcaption>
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
          <MarketingProblemSlider
            items={copy.problems}
            labels={copy.problemLabels}
          />
        </section>
        <section
          aria-labelledby="features-title"
          className="mx-auto max-w-content-marketing scroll-mt-space-5 px-space-4 py-space-6 medium:px-space-5 medium:py-space-8"
          id="features"
        >
          <h2 className="text-display font-bold" id="features-title">
            {copy.featuresTitle}
          </h2>
          <p className="mt-space-4 max-w-content-default text-ink-muted">
            {copy.featuresDescription}
          </p>
          <div className="mt-space-6 rounded-lg border border-rule bg-surface p-space-5">
            <h3 className="text-heading font-semibold">{copy.sharedTitle}</h3>
            <div className="mt-space-3 grid gap-space-4 text-ink-muted expanded:grid-cols-2">
              <p>{copy.sharedDescription}</p>
              <p>{copy.optionalDescription}</p>
            </div>
          </div>
          <div className="mt-space-6 grid gap-space-6">
            {copy.moduleGroups.map((group) => (
              <article key={group.name}>
                <h3 className="text-heading font-semibold">{group.name}</h3>
                <ul className="mt-space-3 grid items-start gap-space-3 text-body expanded:grid-cols-2">
                  {group.modules.map((module) => (
                    <li key={module.key}>
                      <Accordion
                        title={
                          <span className="flex items-start gap-space-2 medium:gap-space-3">
                            <ModuleIconTile moduleKey={module.key} size="sm" />
                            <span className="grid gap-space-1">
                              <span>{module.name}</span>
                              <span className="text-body text-ink-muted">
                                {module.benefit}
                              </span>
                            </span>
                          </span>
                        }
                      >
                        <p>{module.detail}</p>
                        <p className="mt-space-3 text-body-strong">
                          {copy.includedFromLabel}: {module.includedFrom}
                        </p>
                      </Accordion>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
        <section
          aria-labelledby="workflows-title"
          className="mx-auto max-w-content-marketing px-space-5 pb-space-8"
        >
          <h2 className="text-display font-bold" id="workflows-title">
            {copy.workflowsTitle}
          </h2>
          <div className="mt-space-6 grid gap-space-6 expanded:grid-cols-3">
            {copy.workflows.map((example) => (
              <article
                className="border-t border-rule pt-space-4"
                key={example.title}
              >
                <h3 className="text-heading font-semibold">{example.title}</h3>
                <p className="mt-space-3 text-ink-muted">
                  {example.description}
                </p>
                <p className="mt-space-4 text-body-strong">
                  {copy.requiresLabel}: {example.requires}
                </p>
              </article>
            ))}
          </div>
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
            <p className="mt-space-4 max-w-content-default text-ink-muted">
              {copy.peopleDescription}
            </p>
            <MarketingScreenGallery
              groups={copy.previewGroups}
              initialTheme={initialTheme}
              labels={copy.gallery}
            />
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
                className="flex gap-space-4 rounded-lg border border-rule bg-surface p-space-5 shadow-card"
                key={moment.time}
              >
                <ModuleIconTile moduleKey={moment.moduleKey} />
                <div>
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
        <MarketingPlans
          addOns={copy.addOns}
          addOnsTitle={copy.addOnsTitle}
          audienceLabel={copy.planAudienceLabel}
          comparison={copy.planComparison}
          comparisonTitle={copy.planComparisonTitle}
          description={copy.plansDescription}
          plans={copy.plans}
          title={copy.plansTitle}
        />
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
