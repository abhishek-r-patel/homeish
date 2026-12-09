// Public homepage plans section (D-105): cumulative plans by feature, no prices, plus add-ons.
import { RiAddLine, RiCheckLine } from '@remixicon/react';
import { Accordion } from '@/components/ui/accordion';
import { ModuleIconTile } from '@/components/ui/module-icon';
import type { ModuleKey } from '@/core/modules/module-types';

export type MarketingPlan = {
  audience: string;
  focus: string;
  includes: string | null;
  key: string;
  modules: readonly { key: ModuleKey; name: string }[];
  name: string;
  story: string;
};

export type MarketingPlanComparisonRow = {
  inPlans: readonly boolean[];
  key: ModuleKey;
  name: string;
};

export function MarketingPlans({
  addOns,
  addOnsTitle,
  audienceLabel,
  comparison,
  comparisonTitle,
  description,
  plans,
  title,
}: {
  addOns: readonly string[];
  addOnsTitle: string;
  audienceLabel: string;
  comparison: readonly MarketingPlanComparisonRow[];
  comparisonTitle: string;
  description: string;
  plans: readonly MarketingPlan[];
  title: string;
}) {
  return (
    <section
      aria-labelledby="plans-title"
      className="mx-auto max-w-content-marketing scroll-mt-space-5 px-space-5 py-space-8"
      id="plans"
    >
      <h2 className="text-display font-bold" id="plans-title">
        {title}
      </h2>
      <p className="mt-space-4 max-w-content-default text-ink-muted">
        {description}
      </p>
      <div className="mt-space-7 grid gap-space-6 expanded:grid-cols-3">
        {plans.map((plan) => (
          <article
            className="rounded-lg border border-rule bg-surface p-space-5 shadow-card"
            key={plan.key}
          >
            <h3 className="text-heading font-semibold">{plan.name}</h3>
            <p className="mt-space-2 text-caption font-semibold text-brand">
              {plan.focus}
            </p>
            <p className="mt-space-4 text-body">{plan.story}</p>
            <p className="mt-space-2 text-ink-muted">
              <span className="font-semibold text-ink">{audienceLabel}:</span>{' '}
              {plan.audience}
            </p>
            {plan.includes ? (
              <p className="mt-space-4 text-ink-muted">{plan.includes}</p>
            ) : null}
            <ul className="mt-space-4 grid gap-space-2 text-body">
              {plan.modules.map((module) => (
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
        <article className="rounded-lg border border-dashed border-rule bg-surface-sunken p-space-5">
          <h3 className="text-heading font-semibold">{addOnsTitle}</h3>
          <ul className="mt-space-4 grid gap-space-2 text-body">
            {addOns.map((addOn) => (
              <li
                className="flex items-center gap-space-3 border-t border-rule pt-space-2"
                key={addOn}
              >
                <RiAddLine aria-hidden="true" className="size-5 text-brand" />
                {addOn}
              </li>
            ))}
          </ul>
        </article>
      </div>
      <div className="mt-space-6">
        <Accordion title={comparisonTitle}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-body">
              <thead>
                <tr className="border-b border-rule">
                  <th className="p-space-3" scope="col">
                    Feature
                  </th>
                  {plans.map((plan) => (
                    <th
                      className="p-space-3 text-center"
                      key={plan.key}
                      scope="col"
                    >
                      {plan.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparison.map((row) => (
                  <tr
                    className="border-b border-rule last:border-0"
                    key={row.key}
                  >
                    <th className="p-space-3 font-normal" scope="row">
                      {row.name}
                    </th>
                    {row.inPlans.map((included, index) => (
                      <td
                        className="p-space-3 text-center"
                        key={plans[index]?.key}
                      >
                        {included ? (
                          <RiCheckLine
                            aria-hidden="true"
                            className="inline size-5 text-brand"
                          />
                        ) : (
                          <span aria-hidden="true" className="text-ink-muted">
                            –
                          </span>
                        )}
                        <span className="sr-only">
                          {included ? 'Included' : 'Not included'}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Accordion>
      </div>
    </section>
  );
}
