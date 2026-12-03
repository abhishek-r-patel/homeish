// Keep Accounts route metadata and entry point thin.
import { ExpenseAuditWorkspace } from '@/modules/expense/components/audit-workspace';

export const metadata = {
  title: 'Accounts audit tracker | Homeish',
  robots: { index: false, follow: false },
};

export default function Page(
  props: Parameters<typeof ExpenseAuditWorkspace>[0],
) {
  return <ExpenseAuditWorkspace {...props} />;
}
