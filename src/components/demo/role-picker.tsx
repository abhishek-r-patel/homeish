// Six-role picker for the connected Green Meadows and Gulmohar demos.
'use client';

import { tryAsDemoAction } from '@/app/demo-actions';
import { Button } from '@/components/ui/button';
import { Brand } from '@/components/ui/brand';
import { SiteFooter } from '@/components/website/site-footer';
import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

const societies = [
  {
    id: 'green-meadows',
    name: 'Green Meadows Residency',
    detail: 'English · every feature',
  },
  {
    id: 'gulmohar',
    name: 'Gulmohar Apartments',
    detail: 'Hindi · core features',
  },
] as const;

const roles = [
  {
    id: 'admin',
    name: 'Admin',
    detail: 'Manage the society, modules, people and reports.',
  },
  {
    id: 'committee',
    name: 'Committee member',
    detail: 'Review money, requests, notices and governance.',
  },
  {
    id: 'resident_owner',
    name: 'Resident (owner)',
    detail: 'Use the resident home, bills, household and services.',
  },
  {
    id: 'tenant',
    name: 'Tenant',
    detail: 'Try the resident view with a tenancy move history.',
  },
  {
    id: 'guard',
    name: 'Guard',
    detail: 'Handle visitors, deliveries and the gate register.',
  },
  {
    id: 'housekeeping_supervisor',
    name: 'Housekeeping supervisor',
    detail: 'Open stock and tasks, or see Housekeeping switched off.',
  },
] as const;

export function DemoRolePicker({ websiteOrigin }: { websiteOrigin: string }) {
  const router = useRouter();
  const [society, setSociety] =
    useState<(typeof societies)[number]['id']>('green-meadows');
  const [state, formAction, pending] = useActionState(tryAsDemoAction, null);
  const autoStarted = useRef(false);

  useEffect(() => {
    if (state?.ok) router.replace(state.data?.destination ?? '/home');
  }, [router, state]);

  useEffect(() => {
    if (autoStarted.current) return;
    autoStarted.current = true;
    const requestedRole = new URLSearchParams(window.location.search).get(
      'tryAs',
    );
    const role =
      requestedRole === 'resident'
        ? 'resident_owner'
        : requestedRole === 'guard' || requestedRole === 'admin'
          ? requestedRole
          : null;
    if (!role) return;
    const formData = new FormData();
    formData.set('role', role);
    formData.set('society', 'green-meadows');
    formAction(formData);
  }, [formAction]);

  return (
    <>
      <main className="mx-auto min-h-dvh max-w-content-default px-space-5 py-space-8">
        <a aria-label="Homeish website" href={websiteOrigin}>
          <Brand />
        </a>
        <header className="mt-space-8 grid gap-space-3">
          <p className="w-fit rounded-sm bg-info-tint px-space-3 py-space-2 text-caption font-semibold text-info">
            Made-up data
          </p>
          <h1 className="text-display font-bold">
            Explore Homeish with Made-up Data
          </h1>
          <p className="max-w-content-narrow text-body text-ink-muted">
            Choose a society, then open one role. Everyone shares this sandbox
            and the next reset replaces the data.
          </p>
        </header>

        <section className="mt-space-7" aria-labelledby="demo-society-heading">
          <h2 className="text-subheading" id="demo-society-heading">
            Choose Society
          </h2>
          <div
            aria-label="Demo society"
            className="mt-space-3 grid gap-space-3 medium:grid-cols-2"
            role="tablist"
          >
            {societies.map((option) => (
              <button
                aria-selected={society === option.id}
                className={`min-h-14 rounded-md border p-space-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                  society === option.id
                    ? 'border-brand bg-brand-tint'
                    : 'border-rule bg-surface hover:border-brand/40'
                }`}
                key={option.id}
                onClick={() => setSociety(option.id)}
                role="tab"
                type="button"
              >
                <span className="block text-body-strong">{option.name}</span>
                <span className="mt-space-1 block text-caption text-ink-muted">
                  {option.detail}
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="mt-space-7" aria-labelledby="demo-role-heading">
          <h2 className="text-subheading" id="demo-role-heading">
            Choose Role
          </h2>
          {state && !state.ok ? (
            <div
              className="mt-space-3 rounded-md border border-danger bg-danger-tint p-space-4 text-body text-danger"
              role="alert"
            >
              <p className="font-semibold">{state.message}</p>
              {state.referenceId ? (
                <p className="mt-space-1 text-caption">
                  Reference: {state.referenceId}
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="mt-space-4 grid gap-space-4 medium:grid-cols-2 large:grid-cols-3">
            {roles.map((role) => (
              <form action={formAction} key={role.id}>
                <input name="society" type="hidden" value={society} />
                <input name="role" type="hidden" value={role.id} />
                <Button
                  className="h-auto min-h-32 w-full justify-start whitespace-normal p-space-5 text-left"
                  disabled={pending}
                  type="submit"
                  variant="secondary"
                >
                  <span className="grid gap-space-2">
                    <span className="text-subheading">Try as {role.name}</span>
                    <span className="text-body text-ink-muted">
                      {role.detail}
                    </span>
                  </span>
                </Button>
              </form>
            ))}
          </div>
        </section>

        <p className="mt-space-7 text-caption text-ink-muted">
          Developer access uses its normal sign-in and authenticator code.{' '}
          <a
            className="text-brand underline underline-offset-2"
            href="/developer/login"
          >
            Open Developer Sign-in
          </a>
        </p>
      </main>
      <SiteFooter linkToWebsiteOrigin websiteOrigin={websiteOrigin} />
    </>
  );
}
