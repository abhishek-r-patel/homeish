// Load the authorized charge and unit choices for the bill generator.
import { BillingGenerator } from '@/modules/billing/components/generator';
import { getBillingGeneratorOptions } from '@/modules/billing/server/operations';

export const metadata = {
  title: 'Generate bills | Homeish',
  robots: { index: false, follow: false },
};

export default async function BillingGeneratePage() {
  const options = await getBillingGeneratorOptions();
  return <BillingGenerator {...options} />;
}
