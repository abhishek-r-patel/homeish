// Public homepage "Problems Homeish Solves" list; each card has its own before/after comparison divider.
'use client';

import { RiArrowLeftRightLine } from '@remixicon/react';
import { useState } from 'react';
import { ModuleIconTile } from '@/components/ui/module-icon';
import type { ModuleKey } from '@/core/modules/module-types';
import { formatPosition } from './marketing-gallery';

export type ProblemItem = {
  after: string;
  before: string;
  moduleKey: ModuleKey;
};

export type ProblemLabels = {
  after: string;
  before: string;
  compare: string;
  hint: string;
};

// Before sits on the left and With Homeish on the right; the divider starts between them.
const START_DIVIDER = 50;

function ProblemComparison({
  item,
  label,
  labels,
}: {
  item: ProblemItem;
  label: string;
  labels: ProblemLabels;
}) {
  const [divider, setDivider] = useState(START_DIVIDER);

  const valueText =
    divider >= 100
      ? labels.before
      : divider <= 0
        ? labels.after
        : `${labels.before} ${divider}%, ${labels.after} ${100 - divider}%`;

  return (
    <li className="relative rounded-lg shadow-card has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
      <div className="relative overflow-hidden rounded-lg border border-rule">
        <div className="flex min-h-36 items-center justify-end bg-surface p-space-5">
          <div className="grid w-1/2 justify-items-end gap-space-2 pl-space-5 text-right">
            <div className="flex items-center gap-space-3">
              <p className="text-caption font-semibold uppercase tracking-wide text-brand">
                {labels.after}
              </p>
              <ModuleIconTile moduleKey={item.moduleKey} />
            </div>
            <p className="font-semibold">{item.after}</p>
          </div>
        </div>
        <div
          className="absolute inset-0 flex items-center bg-surface-sunken p-space-5"
          style={{ clipPath: `inset(0 ${100 - divider}% 0 0)` }}
        >
          <div className="grid w-1/2 gap-space-2 pr-space-5">
            <p className="text-caption font-semibold uppercase tracking-wide text-ink-muted">
              {labels.before}
            </p>
            <p className="text-ink-muted line-through">{item.before}</p>
          </div>
        </div>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-brand"
        style={{ left: `${divider}%` }}
      >
        <span className="absolute top-1/2 left-1/2 grid size-10 -translate-1/2 place-items-center rounded-full border border-rule bg-surface text-ink shadow-overlay">
          <RiArrowLeftRightLine className="size-5" />
        </span>
      </div>
      <input
        aria-label={label}
        aria-valuetext={valueText}
        className="absolute inset-0 size-full cursor-ew-resize touch-pan-y opacity-0"
        max={100}
        min={0}
        onChange={(event) => setDivider(Number(event.target.value))}
        step={5}
        type="range"
        value={divider}
      />
    </li>
  );
}

export function MarketingProblemSlider({
  items,
  labels,
}: {
  items: readonly ProblemItem[];
  labels: ProblemLabels;
}) {
  return (
    <>
      <p className="mt-space-4 text-caption text-ink-muted">{labels.hint}</p>
      <ul className="mt-space-4 grid gap-space-4">
        {items.map((item, index) => (
          <ProblemComparison
            item={item}
            key={item.before}
            label={formatPosition(labels.compare, index + 1, items.length)}
            labels={labels}
          />
        ))}
      </ul>
    </>
  );
}
