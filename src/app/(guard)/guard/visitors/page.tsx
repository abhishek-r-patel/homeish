// Keep the role route thin and delegate the domain screen to its module.
import { GuardVisitorsScreen } from '@/modules/visitor/components/guard-screen';

export const metadata = {
  title: 'Visitors at the gate | Homeish',
  robots: { index: false, follow: false },
};

export default async function Page() {
  return <GuardVisitorsScreen />;
}
