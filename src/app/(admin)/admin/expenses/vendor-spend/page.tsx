// Keep Accounts route metadata and entry point thin.
import { ExpenseVendorSpendWorkspace } from '@/modules/expense/components/vendor-spend-workspace';

export const metadata = {
  title: 'Vendor Spend | Homeish',
  robots: { index: false, follow: false },
};

export default function Page(
  props: Parameters<typeof ExpenseVendorSpendWorkspace>[0],
) {
  return <ExpenseVendorSpendWorkspace {...props} />;
}
