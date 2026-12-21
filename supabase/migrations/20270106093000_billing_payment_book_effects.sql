-- P76B: coordinate only evidenced Accounts effects and block inferred postings.
CREATE OR REPLACE FUNCTION private.billing_payment_reserve_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status <> 'confirmed' OR OLD.status = 'confirmed'
    OR coalesce(current_setting('homeish.billing_reference_replay', true), '') = 'on'
  THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.billing_payment_events (
    society_id, original_payment_id, mode, reference, amount_paise,
    occurred_on, created_by
  ) VALUES (
    NEW.society_id, NEW.id, NEW.mode, NEW.reference, NEW.amount_paise,
    NEW.paid_on, coalesce(NEW.confirmed_by, auth.uid())
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.billing_payment_reserve_event()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.expense_post_billing_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  income_account public.expense_accounts;
  income_account_id uuid;
  entry_day date;
BEGIN
  IF NEW.status <> 'confirmed'
    OR (TG_OP = 'UPDATE' AND OLD.status = 'confirmed')
    OR coalesce(current_setting('homeish.billing_skip_expense_post', true), '') = 'on'
    OR NOT private.module_enabled(NEW.society_id, 'expense')
  THEN
    RETURN NEW;
  END IF;
  SELECT (settings ->> 'billing_income_account_id')::uuid INTO income_account_id
  FROM public.module_configs
  WHERE society_id = NEW.society_id AND module_key = 'expense';
  IF income_account_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO income_account
  FROM public.expense_accounts
  WHERE society_id = NEW.society_id AND id = income_account_id AND active;
  IF NOT FOUND THEN RETURN NEW; END IF;
  PERFORM private.expense_lock_books(NEW.society_id);
  entry_day := CASE
    WHEN NEW.paid_on >= income_account.opening_on
      AND NOT private.expense_month_closed(NEW.society_id, NEW.paid_on)
      THEN NEW.paid_on
    ELSE private.housekeeping_local_date(NEW.society_id)
  END;
  IF entry_day < income_account.opening_on
    OR private.expense_month_closed(NEW.society_id, entry_day)
  THEN RETURN NEW; END IF;
  INSERT INTO public.expense_book_entries (
    society_id, account_id, entry_date, direction, amount_paise, source,
    billing_payment_id, counterparty, reference, created_by
  ) VALUES (
    NEW.society_id, income_account.id, entry_day, 'in', NEW.amount_paise,
    'billing_payment', NEW.id, 'Maintenance collection', left(NEW.receipt_no, 120),
    NEW.confirmed_by
  ) ON CONFLICT (society_id, billing_payment_id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.expense_post_billing_payment()
  FROM PUBLIC, anon, authenticated, service_role;

