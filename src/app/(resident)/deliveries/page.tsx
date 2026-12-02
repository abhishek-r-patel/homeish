// Keep the role route thin and delegate the domain screen to its module.
import { ResidentDeliveriesScreen } from '@/modules/delivery/components/resident-screen';

export const metadata = {
  title: 'Deliveries | Homeish',
  robots: { index: false, follow: false },
};

export default async function Page() {
  return <ResidentDeliveriesScreen />;
}
