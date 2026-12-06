// Public homepage screen gallery: role switch, paced slideshow and enlarge-on-click previews.
'use client';

import type { StaticImageData } from 'next/image';
import {
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiPauseLine,
  RiPlayLine,
  RiZoomInLine,
} from '@remixicon/react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import type { ResolvedTheme } from '@/core/theme';
import { MarketingPreviewImage } from './marketing-interactions';

const AUTO_ADVANCE_MS = 6000;

type PreviewImage = { dark: StaticImageData; light: StaticImageData };

export type GallerySlide = {
  alt: string;
  description: string;
  frame: 'desktop' | 'phone';
  image: PreviewImage;
  title: string;
};

export type GalleryGroup = {
  description?: string;
  key: string;
  label: string;
  slides: readonly GallerySlide[];
};

export type GalleryLabels = {
  close: string;
  enlarge: string;
  goTo: string;
  label: string;
  next: string;
  pause: string;
  play: string;
  position: string;
  previous: string;
  roleLabel: string;
};

export function formatPosition(
  template: string,
  current: number,
  total: number,
) {
  return template
    .replace('{current}', String(current))
    .replace('{total}', String(total));
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// shortcut: the shared Button forces a 120px minimum on icon-only buttons, which overflows phones; switch to Button once that is fixed.
export function GalleryControl({
  disabled = false,
  icon,
  label,
  onClick,
  playback = false,
}: {
  disabled?: boolean;
  icon: ReactNode;
  label: string;
  onClick: () => void;
  playback?: boolean;
}) {
  return (
    <button
      aria-label={label}
      className="inline-flex size-12 shrink-0 items-center justify-center rounded-md border border-rule-strong bg-surface text-ink transition-colors duration-motion-fast ease-out hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60"
      data-gallery-playback={playback ? '' : undefined}
      disabled={disabled}
      onClick={onClick}
      title={label}
      type="button"
    >
      {icon}
    </button>
  );
}

export function MarketingEnlargeView({
  alt,
  children,
  closeLabel,
  description,
  enlargeLabel,
  iconAtStart = false,
  image,
  initialTheme,
  narrow = false,
  title,
}: {
  alt: string;
  children: ReactNode;
  closeLabel: string;
  description: string;
  enlargeLabel: string;
  /** Use when another image overlaps this one's bottom-right corner. */
  iconAtStart?: boolean;
  image: PreviewImage;
  initialTheme: ResolvedTheme;
  narrow?: boolean;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    <>
      <button
        aria-haspopup="dialog"
        aria-label={`${enlargeLabel} ${title}`}
        className="group relative block w-full cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        onClick={() => setOpen(true)}
        type="button"
      >
        {children}
        <span
          aria-hidden="true"
          className={`absolute bottom-space-3 ${iconAtStart ? 'left-space-3' : 'right-space-3'} inline-flex size-10 items-center justify-center rounded-full border border-rule bg-surface text-ink shadow-overlay transition duration-motion-fast ease-out group-hover:bg-surface-sunken`}
        >
          <RiZoomInLine className="size-5" />
        </span>
      </button>
      <Dialog
        description={description}
        id={`enlarge-${id}`}
        onOpenChange={setOpen}
        open={open}
        size="wide"
        title={title}
      >
        <MarketingPreviewImage
          alt={alt}
          className={`rounded-md border border-rule ${narrow ? 'mx-auto max-w-sm' : ''}`}
          dark={image.dark}
          eager
          initialTheme={initialTheme}
          light={image.light}
          sizes={narrow ? '384px' : '(min-width: 1024px) 920px, 100vw'}
        />
        <div className="mt-space-4 flex justify-end">
          <Button onClick={() => setOpen(false)} variant="secondary">
            {closeLabel}
          </Button>
        </div>
      </Dialog>
    </>
  );
}

export function MarketingScreenGallery({
  groups,
  initialTheme = 'light',
  labels,
}: {
  groups: readonly GalleryGroup[];
  initialTheme?: ResolvedTheme;
  labels: GalleryLabels;
}) {
  const [groupIndex, setGroupIndex] = useState(0);
  const [slideIndex, setSlideIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const group = groups[groupIndex] ?? groups[0];
  const total = group.slides.length;

  useEffect(() => {
    if (!prefersReducedMotion()) queueMicrotask(() => setPlaying(true));
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry?.isIntersecting ?? false),
      { threshold: 0.5 },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  function scrollToSlide(index: number) {
    const track = trackRef.current;
    if (!track) return;
    track.scrollTo({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      left: index * track.clientWidth,
    });
  }

  useEffect(() => {
    if (!playing || !visible) return;
    const timer = window.setInterval(() => {
      const track = trackRef.current;
      if (!track) return;
      const current = Math.round(track.scrollLeft / track.clientWidth);
      scrollToSlide((current + 1) % total);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [playing, total, visible]);

  function stopOnInteraction(event: { target: EventTarget }) {
    if (
      event.target instanceof Element &&
      event.target.closest('[data-gallery-playback]')
    ) {
      return;
    }
    setPlaying(false);
  }

  function selectGroup(index: number) {
    setGroupIndex(index);
    setSlideIndex(0);
    trackRef.current?.scrollTo({ left: 0 });
  }

  function syncFromScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    setSlideIndex(
      Math.min(total - 1, Math.round(track.scrollLeft / track.clientWidth)),
    );
  }

  const position = formatPosition(labels.position, slideIndex + 1, total);

  return (
    <div
      aria-label={labels.label}
      aria-roledescription="carousel"
      className="mt-space-7 grid min-w-0 grid-cols-1 gap-space-5"
      onFocusCapture={stopOnInteraction}
      onKeyDownCapture={stopOnInteraction}
      onPointerDownCapture={stopOnInteraction}
      onWheelCapture={stopOnInteraction}
      ref={rootRef}
      role="region"
    >
      <div className="flex flex-wrap items-center justify-between gap-space-4">
        <div
          aria-label={labels.roleLabel}
          className="scrollbar-hidden flex max-w-full min-w-0 gap-space-2 overflow-x-auto rounded-md border border-rule bg-surface p-space-1"
          role="group"
        >
          {groups.map((item, index) => (
            <button
              aria-pressed={index === groupIndex}
              className={`min-h-12 shrink-0 rounded-sm px-space-4 text-body-strong whitespace-nowrap transition duration-motion-fast ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                index === groupIndex
                  ? 'bg-brand text-on-brand'
                  : 'text-ink hover:bg-surface-sunken'
              }`}
              key={item.key}
              onClick={() => selectGroup(index)}
              type="button"
            >
              {item.label}
            </button>
          ))}
        </div>
        {total > 1 ? (
          <div className="flex items-center gap-space-2">
            <span
              aria-live={playing ? 'off' : 'polite'}
              className="min-w-16 text-center text-caption font-semibold text-ink-muted"
            >
              {position}
            </span>
            <GalleryControl
              disabled={slideIndex === 0}
              icon={<RiArrowLeftSLine aria-hidden="true" className="size-6" />}
              label={labels.previous}
              onClick={() => scrollToSlide(slideIndex - 1)}
            />
            <GalleryControl
              disabled={slideIndex === total - 1}
              icon={<RiArrowRightSLine aria-hidden="true" className="size-6" />}
              label={labels.next}
              onClick={() => scrollToSlide(slideIndex + 1)}
            />
            <GalleryControl
              icon={
                playing ? (
                  <RiPauseLine aria-hidden="true" className="size-6" />
                ) : (
                  <RiPlayLine aria-hidden="true" className="size-6" />
                )
              }
              label={playing ? labels.pause : labels.play}
              onClick={() => setPlaying((value) => !value)}
              playback
            />
          </div>
        ) : null}
      </div>
      {group.description ? (
        <p className="text-ink-muted">{group.description}</p>
      ) : null}
      <div
        className="scrollbar-hidden flex min-w-0 snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-lg border border-rule bg-surface"
        onScroll={syncFromScroll}
        ref={trackRef}
      >
        {group.slides.map((slide, index) => (
          <div
            aria-label={formatPosition(labels.position, index + 1, total)}
            aria-roledescription="slide"
            className="w-full shrink-0 snap-start p-space-5 expanded:p-space-7"
            data-gallery-slide={index}
            key={`${group.key}-${slide.title}`}
            role="group"
          >
            <figure className="grid items-center gap-space-5 expanded:grid-cols-3 expanded:gap-space-7">
              <div
                className={`expanded:col-span-2 ${slide.frame === 'phone' ? 'mx-auto w-full max-w-xs' : ''}`}
              >
                <MarketingEnlargeView
                  alt={slide.alt}
                  closeLabel={labels.close}
                  description={slide.description}
                  enlargeLabel={labels.enlarge}
                  image={slide.image}
                  initialTheme={initialTheme}
                  narrow={slide.frame === 'phone'}
                  title={slide.title}
                >
                  <MarketingPreviewImage
                    alt={slide.alt}
                    className="rounded-md border border-rule"
                    dark={slide.image.dark}
                    initialTheme={initialTheme}
                    light={slide.image.light}
                    sizes={
                      slide.frame === 'phone'
                        ? '320px'
                        : '(min-width: 1200px) 720px, 100vw'
                    }
                  />
                </MarketingEnlargeView>
              </div>
              <figcaption>
                <h3 className="text-heading font-semibold">{slide.title}</h3>
                <p className="mt-space-3 text-ink-muted">{slide.description}</p>
              </figcaption>
            </figure>
          </div>
        ))}
      </div>
      {total > 1 ? (
        <div className="flex justify-center gap-space-1">
          {group.slides.map((slide, index) => (
            <button
              aria-current={index === slideIndex ? 'true' : undefined}
              aria-label={formatPosition(labels.goTo, index + 1, total)}
              className="group grid size-8 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              key={`${group.key}-dot-${slide.title}`}
              onClick={() => scrollToSlide(index)}
              type="button"
            >
              <span
                aria-hidden="true"
                className={`size-3 rounded-full transition-colors duration-motion-fast ease-out ${
                  index === slideIndex
                    ? 'border-2 border-brand bg-surface'
                    : 'bg-rule-strong group-hover:bg-ink-muted'
                }`}
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
