// Rise app-page content into place without fading text or moving staff workflows.
'use client';

import { MotionConfig, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { isGateSurface } from '@/core/theme';

export function PageEntrance({
  children,
  disabled = false,
  pageKey,
}: {
  children: ReactNode;
  disabled?: boolean;
  pageKey: string;
}) {
  if (disabled) return children;
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        animate={{ y: 0, scale: 1 }}
        initial={{ y: 14, scale: 0.985 }}
        key={pageKey}
        transition={{ type: 'spring', stiffness: 260, damping: 26 }}
      >
        {children}
      </motion.div>
    </MotionConfig>
  );
}

export function RouteEntrance({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <PageEntrance disabled={isGateSurface(pathname)} pageKey={pathname}>
      {children}
    </PageEntrance>
  );
}
