// Keep the Next.js route thin; the module owns the screen and data load.
import { ResidentPayScreen } from '@/modules/billing/components/resident-pay-screen';

export const metadata = {
  title: 'Pay Maintenance | Homeish',
  robots: { index: false, follow: false },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <ResidentPayScreen searchParams={searchParams} />;
}
