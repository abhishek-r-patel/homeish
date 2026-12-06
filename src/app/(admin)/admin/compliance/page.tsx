// Manage or read the factual society compliance register.
import { ComplianceWorkspaceView } from '@/modules/compliance/components/workspace';
import { getComplianceWorkspace } from '@/modules/compliance/server/operations';

export const metadata = {
  title: 'Compliance Register | Homeish',
  robots: { index: false, follow: false },
};

export default async function CompliancePage() {
  return <ComplianceWorkspaceView workspace={await getComplianceWorkspace()} />;
}
