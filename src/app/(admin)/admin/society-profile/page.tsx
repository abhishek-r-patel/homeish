// Show the society reference profile and its advisory setup checklist to the admin and committee.
import {
  SocietyProfilePage,
  TOOLKIT_PAGE_ROBOTS,
} from '@/components/toolkit/server-pages';
export const metadata = {
  title: 'Society Profile | Homeish',
  robots: TOOLKIT_PAGE_ROBOTS,
};
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <SocietyProfilePage searchParams={searchParams} />;
}
