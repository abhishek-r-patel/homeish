// Shared form layout and explicit protection for unsaved user input.
'use client';

import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ConfirmDialog } from './dialog';
import { useUiTranslator } from './language';

let bypassNextNavigation = false;

type FormLayoutProps = {
  children: ReactNode;
  className?: string;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
};

export function FormLayout({
  children,
  className = '',
  onSubmit,
}: FormLayoutProps) {
  return (
    <form
      className={`mx-auto grid w-full max-w-content-narrow gap-space-6 ${className}`}
      onSubmit={onSubmit}
    >
      {children}
    </form>
  );
}

type FormSectionProps = {
  children: ReactNode;
  description?: ReactNode;
  title: string;
};

export function FormSection({
  children,
  description,
  title,
}: FormSectionProps) {
  return (
    <fieldset className="grid gap-space-4 border-0 border-t border-rule px-0 pt-space-6">
      <legend className="text-heading font-semibold">{title}</legend>
      {description ? (
        <p className="-mt-space-3 text-caption text-ink-muted">{description}</p>
      ) : null}
      {children}
    </fieldset>
  );
}

export function UnsavedChangesPrompt({
  id = 'unsaved-changes',
  onCancel,
  onLeave,
  open,
}: {
  id?: string;
  onCancel: () => void;
  onLeave: () => void;
  open: boolean;
}) {
  const { translate } = useUiTranslator();

  return (
    <ConfirmDialog
      actionLabel={translate('Leave')}
      description={translate('Your changes will be lost.')}
      id={id}
      onConfirm={onLeave}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onCancel();
        }
      }}
      open={open}
      title={translate('Leave without saving?')}
      variant="primary"
    />
  );
}

export function useUnsavedChanges(isDirty: boolean) {
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!isDirty) {
      return;
    }

    function warnBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    if (!isDirty) return;

    function guardLink(event: MouseEvent) {
      if (
        bypassNextNavigation ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      ) {
        return;
      }
      const link = event.target.closest<HTMLAnchorElement>('a[href]');
      if (
        !link ||
        link.hasAttribute('download') ||
        (link.target && link.target !== '_self')
      ) {
        return;
      }
      const next = new URL(link.href, window.location.href);
      if (!['http:', 'https:'].includes(next.protocol)) return;
      if (
        next.origin === window.location.origin &&
        next.pathname === window.location.pathname &&
        next.search === window.location.search
      ) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      setPendingAction(() => () => link.click());
    }

    document.addEventListener('click', guardLink, true);
    return () => document.removeEventListener('click', guardLink, true);
  }, [isDirty]);

  useEffect(() => {
    if (!isDirty) return;
    const navigation = window.navigation;
    if (!navigation) return;

    function guardTraverse(event: NavigateEvent) {
      if (
        !['push', 'traverse'].includes(event.navigationType) ||
        bypassNextNavigation ||
        !event.canIntercept ||
        !event.cancelable
      ) {
        return;
      }
      event.preventDefault();
      setPendingAction(() => () => {
        if (event.destination.key) {
          void navigation.traverseTo(event.destination.key);
        }
      });
    }

    navigation.addEventListener('navigate', guardTraverse);
    return () => navigation.removeEventListener('navigate', guardTraverse);
  }, [isDirty]);

  function requestNavigation(action: () => void) {
    if (isDirty) {
      setPendingAction(() => action);
    } else {
      action();
    }
  }

  function cancelNavigation() {
    setPendingAction(null);
  }

  function confirmNavigation() {
    const action = pendingAction;
    setPendingAction(null);
    bypassNextNavigation = true;
    action?.();
    window.setTimeout(() => {
      bypassNextNavigation = false;
    }, 0);
  }

  return {
    cancelNavigation,
    confirmNavigation,
    isPromptOpen: pendingAction !== null,
    requestNavigation,
  };
}
