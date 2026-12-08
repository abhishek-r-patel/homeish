// Sign the person out on this device from an app menu, then open the sign-in page.
'use client';

import { useState, useTransition } from 'react';
import { signOutAction } from '../../app/(auth)/actions';

export function SignOutButton({
  className,
  label,
  onSignedOut,
  signInHref = '/login',
}: {
  className: string;
  label: string;
  onSignedOut?: () => void;
  signInHref?: string;
}) {
  const [message, setMessage] = useState('');
  const [isPending, startTransition] = useTransition();

  function signOut() {
    setMessage('');
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof signOutAction>>;
      try {
        result = await signOutAction();
      } catch {
        // A dropped connection rejects instead of returning a result; keep the person on this screen.
        setMessage('Could not sign out. Try again.');
        return;
      }
      if (!result.ok) {
        setMessage(result.message ?? 'Could not sign out. Try again.');
        return;
      }
      onSignedOut?.();
      // A full page load drops every cached signed-in screen from this tab.
      window.location.assign(signInHref);
    });
  }

  return (
    <>
      <button
        aria-busy={isPending || undefined}
        className={className}
        disabled={isPending}
        onClick={signOut}
        type="button"
      >
        {label}
      </button>
      {message ? (
        <p className="px-space-3 text-caption text-danger" role="alert">
          {message}
        </p>
      ) : null}
    </>
  );
}
