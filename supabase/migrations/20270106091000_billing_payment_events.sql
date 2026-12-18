-- P76B: one immutable identity for one actual receipt of funds.
CREATE TABLE public.billing_payment_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  original_payment_id uuid NOT NULL,
  mode text NOT NULL CHECK (mode IN ('upi', 'cash', 'cheque', 'bank_transfer')),
  reference text,
  amount_paise bigint NOT NULL CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  occurred_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT billing_payment_events_payment_fkey
    FOREIGN KEY (society_id, original_payment_id)
    REFERENCES public.billing_payments (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_payment_events_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT billing_payment_events_original_payment_key
    UNIQUE (society_id, original_payment_id),
  CONSTRAINT billing_payment_events_reference_check
    CHECK (
      (mode = 'cash' AND reference IS NULL)
      OR (mode <> 'cash' AND reference IS NOT NULL
        AND reference = upper(reference)
        AND reference ~ '^[A-Z0-9]{6,30}$')
    )
);

CREATE UNIQUE INDEX billing_payment_events_reference_key
  ON public.billing_payment_events (society_id, mode, reference)
  WHERE reference IS NOT NULL;
CREATE INDEX billing_payment_events_society_date_idx
  ON public.billing_payment_events (society_id, occurred_on DESC);

ALTER TABLE public.billing_payment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_payment_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY billing_payment_events_no_direct_access
  ON public.billing_payment_events FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER billing_payment_events_append_only
  BEFORE UPDATE OR DELETE ON public.billing_payment_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER billing_payment_events_no_truncate
  BEFORE TRUNCATE ON public.billing_payment_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

INSERT INTO public.billing_payment_events (
  society_id, original_payment_id, mode, reference, amount_paise,
  occurred_on, created_at, created_by
)
SELECT payment.society_id, payment.id, payment.mode, payment.reference,
  payment.amount_paise, payment.paid_on, payment.created_at,
  payment.confirmed_by
FROM public.billing_payments payment
WHERE payment.status = 'confirmed';

CREATE FUNCTION private.billing_payment_reserve_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status <> 'confirmed' OR OLD.status = 'confirmed' THEN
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
CREATE TRIGGER billing_payment_event_reserve
  AFTER UPDATE OF status ON public.billing_payments
  FOR EACH ROW EXECUTE FUNCTION private.billing_payment_reserve_event();

-- Existing UPI uniqueness remains for ordinary writers. Correction RPCs explicitly
-- bind replacements to the already reserved event inside one transaction.
