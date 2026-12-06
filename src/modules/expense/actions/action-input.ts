// Parse the single JSON input envelope used by Expense Server Actions.
import { ValidationError } from '@/core/errors';

export function parseExpenseActionInput(form: FormData): unknown {
  const raw = form.get('input');
  if (typeof raw !== 'string')
    throw new ValidationError({ form: 'Missing account details.' });
  try {
    return JSON.parse(raw);
  } catch {
    throw new ValidationError({ form: 'Invalid account details.' });
  }
}
