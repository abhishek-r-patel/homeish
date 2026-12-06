// Keep the Next.js route thin; the module owns the screen and data load.
import { ResidentBillsScreen } from '@/modules/billing/components/resident-bills-screen';

export const metadata = {
  title: 'Bills | Homeish',
  robots: { index: false, follow: false },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <ResidentBillsScreen searchParams={searchParams} />;
}
