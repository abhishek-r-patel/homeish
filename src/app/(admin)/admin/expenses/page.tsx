// Keep Accounts route metadata and entry point thin.
import { ExpenseBookWorkspace } from '@/modules/expense/components/book-workspace';

export const metadata = {
  title: 'Accounts | Homeish',
  robots: { index: false, follow: false },
};

export default function Page(
  props: Parameters<typeof ExpenseBookWorkspace>[0],
) {
  return <ExpenseBookWorkspace {...props} />;
}
