// Keep the role route thin and delegate the domain screen to its module.
import { GuardDeliveriesScreen } from '@/modules/delivery/components/guard-screen';

export const metadata = {
  title: 'Deliveries at the gate | Homeish',
  robots: { index: false, follow: false },
};

export default async function Page() {
  return <GuardDeliveriesScreen />;
}
