// Keep the Society funds route metadata and entry point thin.
import { ExpenseFundsWorkspace } from '@/modules/expense/components/funds-workspace';

export const metadata = {
  title: 'Society funds | Homeish',
  robots: { index: false, follow: false },
};

export default function Page(
  props: Parameters<typeof ExpenseFundsWorkspace>[0],
) {
  return <ExpenseFundsWorkspace {...props} />;
}
