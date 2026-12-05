// Keep the Society budget route metadata and entry point thin.
import { ExpenseBudgetWorkspace } from '@/modules/expense/components/budget-workspace';

export const metadata = {
  title: 'Society Budget | Homeish',
  robots: { index: false, follow: false },
};

export default function Page(
  props: Parameters<typeof ExpenseBudgetWorkspace>[0],
) {
  return <ExpenseBudgetWorkspace {...props} />;
}
