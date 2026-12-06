// Shared Recharts cards and a Homeish ring for P62's accessible report views.
'use client';

import { animate, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

type TrendPoint = { amount: number; label: string };

export function TrendChart({
  label,
  points,
  value,
}: {
  label: string;
  points: readonly TrendPoint[];
  value: (amount: number) => string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <div aria-label={label} className="h-44 w-full" role="img">
      <ResponsiveContainer height="100%" width="100%">
        <AreaChart accessibilityLayer data={points}>
          <CartesianGrid
            stroke="var(--color-rule)"
            strokeDasharray="4 4"
            vertical={false}
          />
          <XAxis
            axisLine={false}
            dataKey="label"
            tick={{ fill: 'var(--color-ink-muted)', fontSize: 12 }}
            tickLine={false}
          />
          <YAxis hide />
          <Tooltip
            formatter={(amount) => value(Number(amount))}
            labelStyle={{ color: 'var(--color-ink)' }}
            contentStyle={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-rule)',
              borderRadius: 'var(--radius-sm)',
            }}
          />
          <Area
            dataKey="amount"
            fill="var(--color-brand-tint)"
            isAnimationActive={!reduceMotion}
            name={label}
            stroke="var(--color-brand)"
            strokeWidth={3}
            type="monotone"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

type ComparisonPoint = {
  billed: number;
  collected: number;
  label: string;
};

export function ComparisonChart({
  billedLabel,
  collectedLabel,
  label,
  points,
  value,
}: {
  billedLabel: string;
  collectedLabel: string;
  label: string;
  points: readonly ComparisonPoint[];
  value: (amount: number) => string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <div aria-label={label} className="h-64 w-full" role="img">
      <ResponsiveContainer height="100%" width="100%">
        <BarChart accessibilityLayer data={points}>
          <CartesianGrid
            stroke="var(--color-rule)"
            strokeDasharray="4 4"
            vertical={false}
          />
          <XAxis
            axisLine={false}
            dataKey="label"
            tick={{ fill: 'var(--color-ink-muted)', fontSize: 12 }}
            tickLine={false}
          />
          <YAxis hide />
          <Tooltip
            formatter={(amount) => value(Number(amount))}
            labelStyle={{ color: 'var(--color-ink)' }}
            contentStyle={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-rule)',
              borderRadius: 'var(--radius-sm)',
            }}
          />
          <Bar
            dataKey="billed"
            fill="var(--color-rule-strong)"
            isAnimationActive={!reduceMotion}
            name={billedLabel}
            radius={[8, 8, 0, 0]}
          />
          <Bar
            dataKey="collected"
            fill="var(--color-brand)"
            isAnimationActive={!reduceMotion}
            name={collectedLabel}
            radius={[8, 8, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CollectionRing({
  label,
  percent,
  unavailable,
}: {
  label: string;
  percent: number | null;
  unavailable: string;
}) {
  const reduceMotion = useReducedMotion();
  const [displayedPercent, setDisplayedPercent] = useState(percent ?? 0);
  useEffect(() => {
    if (percent === null) return;
    const controls = animate(reduceMotion ? percent : 0, percent, {
      duration: reduceMotion ? 0 : 0.35,
      ease: 'easeOut',
      onUpdate: setDisplayedPercent,
    });
    return () => controls.stop();
  }, [percent, reduceMotion]);
  const displayed =
    percent === null ? unavailable : `${Math.round(displayedPercent)}%`;
  const progress = Math.min(Math.max(displayedPercent, 0), 100);
  return (
    <div
      aria-label={`${label}: ${displayed}`}
      className="relative size-40"
      role="img"
    >
      <svg aria-hidden="true" className="-rotate-90" viewBox="0 0 120 120">
        <circle
          className="text-rule"
          cx="60"
          cy="60"
          fill="none"
          r="48"
          stroke="currentColor"
          strokeWidth="12"
        />
        <circle
          className="text-brand motion-reduce:transition-none"
          cx="60"
          cy="60"
          fill="none"
          pathLength="100"
          r="48"
          stroke="currentColor"
          strokeDasharray={`${progress} 100`}
          strokeLinecap="round"
          strokeWidth="12"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-title font-bold tabular-nums">
        {displayed}
      </span>
    </div>
  );
}
