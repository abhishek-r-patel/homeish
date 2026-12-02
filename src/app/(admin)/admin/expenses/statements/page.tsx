// Keep Accounts route metadata and entry point thin.
import { ExpenseStatementsWorkspace } from '@/modules/expense/components/statements-workspace';

export const metadata = {
  title: 'Accounts statements | Homeish',
  robots: { index: false, follow: false },
};

export default function Page(
  props: Parameters<typeof ExpenseStatementsWorkspace>[0],
) {
  return <ExpenseStatementsWorkspace {...props} />;
}
