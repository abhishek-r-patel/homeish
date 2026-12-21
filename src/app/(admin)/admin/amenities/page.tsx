// Show administrator amenity definitions and committee read-only bookings.
import { AmenityWorkspace } from '@/modules/amenity/components/workspace';
export const metadata = {
  title: 'Amenities | Homeish',
  robots: { index: false, follow: false },
};
export default async function AdminAmenitiesPage({
  searchParams,
}: {
  searchParams: Promise<{
    date?: string;
    month?: string;
    accessibility?: string | string[];
  }>;
}) {
  const query = await searchParams;
  return (
    <AmenityWorkspace
      audience="management"
      accessibilityFeatures={query.accessibility}
      date={query.date}
      month={query.month}
    />
  );
}
