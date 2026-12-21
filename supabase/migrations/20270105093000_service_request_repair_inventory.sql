-- P75A: link repair stock decisions to the existing append-only inventory ledger.
ALTER TABLE public.housekeeping_transactions
  ADD CONSTRAINT housekeeping_transactions_society_id_id_key
  UNIQUE (society_id, id);

CREATE TABLE public.repair_stock_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  original_issue_transaction_id uuid,
  link_kind text NOT NULL CHECK (link_kind IN ('issue', 'return', 'adjustment')),
  note text,
  linked_at timestamptz NOT NULL DEFAULT now(),
  linked_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT repair_stock_links_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_stock_links_transaction_fkey
    FOREIGN KEY (society_id, transaction_id)
    REFERENCES public.housekeeping_transactions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_stock_links_original_fkey
    FOREIGN KEY (society_id, original_issue_transaction_id)
    REFERENCES public.housekeeping_transactions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_stock_links_transaction_key
    UNIQUE (society_id, transaction_id),
  CONSTRAINT repair_stock_links_retry_key
    UNIQUE (society_id, linked_by, client_request_id),
  CONSTRAINT repair_stock_links_return_check CHECK (
    (link_kind = 'return' AND original_issue_transaction_id IS NOT NULL)
    OR (link_kind <> 'return' AND original_issue_transaction_id IS NULL)
  ),
  CONSTRAINT repair_stock_links_note_check
    CHECK (
      note IS NULL OR (
        note = btrim(note) AND char_length(note) BETWEEN 2 AND 500
      )
    )
);

CREATE INDEX repair_stock_links_repair_idx
  ON public.repair_stock_links (society_id, repair_id, linked_at);
CREATE INDEX repair_stock_links_original_idx
  ON public.repair_stock_links (society_id, original_issue_transaction_id)
  WHERE original_issue_transaction_id IS NOT NULL;

CREATE TABLE public.repair_cost_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('labour', 'contractor_parts')),
  description text NOT NULL,
  amount_paise bigint CHECK (amount_paise >= 0),
  evidence_reference text,
  effective_date date NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT repair_cost_evidence_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_cost_evidence_retry_key
    UNIQUE (society_id, recorded_by, client_request_id),
  CONSTRAINT repair_cost_evidence_description_check
    CHECK (
      description = btrim(description)
      AND char_length(description) BETWEEN 2 AND 500
    ),
  CONSTRAINT repair_cost_evidence_reference_check
    CHECK (
      evidence_reference IS NULL
      OR char_length(btrim(evidence_reference)) BETWEEN 2 AND 500
    )
);

CREATE INDEX repair_cost_evidence_repair_idx
  ON public.repair_cost_evidence (society_id, repair_id, effective_date, recorded_at);

ALTER TABLE public.repair_stock_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_cost_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.repair_stock_links, public.repair_cost_evidence
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY repair_stock_links_no_direct_access
  ON public.repair_stock_links
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY repair_cost_evidence_no_direct_access
  ON public.repair_cost_evidence
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION public.request_repair_stock_record(
  p_society_id uuid,
  p_repair_id uuid,
  p_item_id uuid,
  p_kind text,
  p_quantity numeric,
  p_effective_date date,
  p_vendor text,
  p_purpose text,
  p_cost_paise bigint,
  p_original_issue_transaction_id uuid,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  repair public.request_repairs;
  transaction_id uuid;
  transaction_row public.housekeeping_transactions;
  linked public.repair_stock_links;
  original public.housekeeping_transactions;
  link_kind text;
  returned numeric;
BEGIN
  PERFORM private.housekeeping_authorize(p_society_id, true);
  SELECT * INTO repair
  FROM public.request_repairs
  WHERE society_id = p_society_id AND id = p_repair_id
  FOR UPDATE;
  IF NOT FOUND
    OR repair.version <> p_expected_version
    OR repair.responsibility NOT IN ('society', 'contract')
  THEN
    RAISE EXCEPTION 'Stock can be linked only to current society-funded repair work.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  SELECT * INTO linked
  FROM public.repair_stock_links
  WHERE society_id = p_society_id
    AND linked_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN linked.transaction_id; END IF;
  IF (p_kind = 'in') <> (p_original_issue_transaction_id IS NOT NULL) THEN
    RAISE EXCEPTION 'A return must identify one original repair issue.'
      USING ERRCODE = '22023';
  END IF;
  IF p_original_issue_transaction_id IS NOT NULL THEN
    SELECT * INTO original
    FROM public.housekeeping_transactions
    WHERE society_id = p_society_id
      AND id = p_original_issue_transaction_id
      AND kind = 'out'
    FOR UPDATE;
    IF NOT EXISTS (
      SELECT 1 FROM public.repair_stock_links AS source
      WHERE source.society_id = p_society_id
        AND source.repair_id = repair.id
        AND source.transaction_id = original.id
        AND source.link_kind = 'issue'
    ) OR original.item_id <> p_item_id THEN
      RAISE EXCEPTION 'Return the unused stock to its original linked issue.'
        USING ERRCODE = '22023';
    END IF;
    SELECT COALESCE(sum(stock.quantity), 0) INTO returned
    FROM public.repair_stock_links AS stock_link
    JOIN public.housekeeping_transactions AS stock
      ON stock.society_id = stock_link.society_id
      AND stock.id = stock_link.transaction_id
    WHERE stock_link.society_id = p_society_id
      AND stock_link.original_issue_transaction_id = original.id
      AND stock_link.link_kind = 'return';
    IF returned + p_quantity > abs(original.quantity) THEN
      RAISE EXCEPTION 'A return cannot exceed the original issued quantity.'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  transaction_id := public.housekeeping_stock_record(
    p_society_id, p_item_id, p_kind, p_quantity, p_effective_date,
    p_vendor, p_purpose, p_cost_paise, p_client_request_id, p_request_trace
  );
  SELECT * INTO transaction_row
  FROM public.housekeeping_transactions
  WHERE society_id = p_society_id AND id = transaction_id;
  link_kind := CASE
    WHEN p_kind = 'out' THEN 'issue'
    WHEN p_kind = 'in' THEN 'return'
    ELSE 'adjustment'
  END;
  IF (link_kind = 'issue' AND transaction_row.quantity >= 0)
    OR (link_kind = 'return' AND transaction_row.quantity <= 0)
  THEN
    RAISE EXCEPTION 'Repair stock direction is invalid.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.repair_stock_links (
    society_id, repair_id, transaction_id, original_issue_transaction_id,
    link_kind, note, linked_by, client_request_id
  ) VALUES (
    p_society_id, repair.id, transaction_id, p_original_issue_transaction_id,
    link_kind, NULLIF(btrim(p_purpose), ''), auth.uid(), p_client_request_id
  );
  UPDATE public.request_repairs
  SET version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id,
    CASE WHEN link_kind = 'adjustment' THEN 'stock_adjusted' ELSE 'stock_linked' END,
    auth.uid(), repair.version + 1,
    jsonb_build_object(
      'transaction_id', transaction_id,
      'link_kind', link_kind,
      'quantity', transaction_row.quantity
    ), p_client_request_id
  );
  RETURN transaction_id;
END;
$$;

CREATE FUNCTION public.request_repair_cost_evidence_record(
  p_society_id uuid,
  p_repair_id uuid,
  p_kind text,
  p_description text,
  p_amount_paise bigint,
  p_evidence_reference text,
  p_effective_date date,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE repair public.request_repairs; saved public.repair_cost_evidence;
BEGIN
  repair := private.repair_admin_lock(p_society_id, p_repair_id);
  IF repair.version <> p_expected_version
    OR p_kind NOT IN ('labour', 'contractor_parts')
    OR p_description IS NULL OR char_length(btrim(p_description)) NOT BETWEEN 2 AND 500
    OR p_amount_paise IS NOT NULL AND p_amount_paise < 0
    OR p_effective_date IS NULL
    OR p_effective_date > private.housekeeping_local_date(p_society_id)
  THEN
    RAISE EXCEPTION 'Check the actual repair cost evidence.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  SELECT * INTO saved
  FROM public.repair_cost_evidence
  WHERE society_id = p_society_id
    AND recorded_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN saved.id; END IF;
  INSERT INTO public.repair_cost_evidence (
    society_id, repair_id, kind, description, amount_paise,
    evidence_reference, effective_date, recorded_by, client_request_id
  ) VALUES (
    p_society_id, repair.id, p_kind, btrim(p_description), p_amount_paise,
    NULLIF(btrim(p_evidence_reference), ''), p_effective_date,
    auth.uid(), p_client_request_id
  ) RETURNING * INTO saved;
  UPDATE public.request_repairs SET version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'stock_linked', auth.uid(), repair.version + 1,
    jsonb_build_object(
      'cost_evidence_id', saved.id, 'kind', saved.kind,
      'amount_known', saved.amount_paise IS NOT NULL
    ), p_client_request_id
  );
  RETURN saved.id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_repair_stock_record(
  uuid, uuid, uuid, text, numeric, date, text, text, bigint,
  uuid, integer, uuid, text
), public.request_repair_cost_evidence_record(
  uuid, uuid, text, text, bigint, text, date, integer, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.request_repair_stock_record(
  uuid, uuid, uuid, text, numeric, date, text, text, bigint,
  uuid, integer, uuid, text
), public.request_repair_cost_evidence_record(
  uuid, uuid, text, text, bigint, text, date, integer, uuid, text
) TO authenticated;
