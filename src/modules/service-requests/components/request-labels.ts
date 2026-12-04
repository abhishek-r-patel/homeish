// Share request intake labels with both server and client components.
import type { ServiceRequestIntakeSource } from '@/modules/service-requests/schemas/validation';

export const INTAKE_SOURCE_LABELS = {
  walk_in: 'Walk-in',
  phone: 'Phone',
  whatsapp: 'WhatsApp',
  email: 'Email',
  helpdesk_app: 'Helpdesk app',
  daily_rounds: 'Daily rounds',
} as const satisfies Record<ServiceRequestIntakeSource, string>;
