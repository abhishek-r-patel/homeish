// Keep Accounts route metadata and entry point thin.
import { ExpenseSavingsWorkspace } from '@/modules/expense/components/savings-workspace';

export const metadata = {
  title: 'Savings | Homeish',
  robots: { index: false, follow: false },
};

export default function Page(
  props: Parameters<typeof ExpenseSavingsWorkspace>[0],
) {
  return <ExpenseSavingsWorkspace {...props} />;
}
