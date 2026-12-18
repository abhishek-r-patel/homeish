-- P71A compare signed staff actuals with agency checks without financial writes.
ALTER TABLE public.vendor_contracts
  ADD COLUMN attendance_comparison_basis text NOT NULL DEFAULT 'worker_day',
  ADD CONSTRAINT vendor_contracts_attendance_basis_check
    CHECK (attendance_comparison_basis IN ('worker_day', 'attended_shift'));

ALTER TABLE public.staff_shift_patterns
  ADD COLUMN vendor_contract_id uuid,
  ADD CONSTRAINT staff_shift_patterns_vendor_contract_fkey
    FOREIGN KEY (society_id, vendor_contract_id)
    REFERENCES public.vendor_contracts (society_id, id) ON DELETE RESTRICT;
ALTER TABLE public.staff_shifts
  ADD COLUMN vendor_contract_id uuid,
  ADD CONSTRAINT staff_shifts_vendor_contract_fkey
    FOREIGN KEY (society_id, vendor_contract_id)
    REFERENCES public.vendor_contracts (society_id, id) ON DELETE RESTRICT;

CREATE INDEX staff_shift_patterns_society_contract_idx
  ON public.staff_shift_patterns (society_id, vendor_contract_id, active);
CREATE INDEX staff_shifts_society_contract_start_idx
  ON public.staff_shifts (society_id, vendor_contract_id, original_date);

CREATE OR REPLACE FUNCTION public.vendor_attendance_basis_save(
  p_society_id uuid,
  p_contract_id uuid,
  p_basis text,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'vendor')
    OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Vendor and Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  IF p_basis NOT IN ('worker_day', 'attended_shift')
  THEN RAISE EXCEPTION 'Choose a valid comparison basis.' USING ERRCODE = '22023'; END IF;
  UPDATE public.vendor_contracts
  SET attendance_comparison_basis = p_basis, version = version + 1,
    updated_at = now(), updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_contract_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'The vendor contract was not found.' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'vendor.attendance_basis.save', 'vendor_contract',
    p_contract_id::text, jsonb_build_object('comparison_basis', p_basis), p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.vendor_attendance_basis_save(uuid, uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vendor_attendance_basis_save(uuid, uuid, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.vendor_attendance_compare(
  p_society_id uuid,
  p_contract_id uuid,
  p_month date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  contract_row public.vendor_contracts;
  target_month date := date_trunc('month', p_month)::date;
  month_end date := (date_trunc('month', p_month)::date + interval '1 month')::date;
  worker_days integer := 0;
  attended_shifts integer := 0;
  known_hours numeric := 0;
  unknown_hours integer := 0;
  check_row record;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'vendor')
    OR NOT private.module_enabled(p_society_id, 'staff')
  THEN RAISE EXCEPTION 'Vendor and Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO contract_row
  FROM public.vendor_contracts
  WHERE society_id = p_society_id AND id = p_contract_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'The vendor contract was not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT count(DISTINCT (line.staff_id, line.start_date))::integer,
    count(*) FILTER (WHERE line.status = 'present')::integer,
    COALESCE(sum(line.actual_minutes), 0)::numeric / 60,
    count(*) FILTER (WHERE line.status = 'present' AND line.actual_minutes IS NULL)::integer
  INTO worker_days, attended_shifts, known_hours, unknown_hours
  FROM public.staff_statement_lines AS line
  JOIN public.staff_month_versions AS version
    ON version.society_id = line.society_id AND version.id = line.month_version_id
  JOIN public.staff_shifts AS shift
    ON shift.society_id = line.society_id AND shift.id = line.shift_id
  WHERE line.society_id = p_society_id
    AND line.start_date >= target_month AND line.start_date < month_end
    AND line.status = 'present'
    AND version.status = 'signed'
    AND shift.vendor_contract_id = p_contract_id;
  SELECT agency_check.id, agency_check.actual_days
  INTO check_row
  FROM public.vendor_staff_day_checks AS agency_check
  WHERE agency_check.society_id = p_society_id
    AND agency_check.contract_id = p_contract_id
    AND agency_check.month = target_month
  ORDER BY agency_check.version DESC LIMIT 1;
  RETURN jsonb_build_object(
    'contract_id', p_contract_id,
    'contract_scope', contract_row.scope,
    'month', target_month,
    'comparison_basis', contract_row.attendance_comparison_basis,
    'worker_days', worker_days,
    'attended_shifts', attended_shifts,
    'selected_actual', CASE WHEN contract_row.attendance_comparison_basis = 'worker_day'
      THEN worker_days ELSE attended_shifts END,
    'known_actual_hours', known_hours,
    'unknown_hour_shifts', unknown_hours,
    'agency_check_id', check_row.id,
    'agency_actual_days', check_row.actual_days,
    'comparison_only', true
  );
END;
$$;
REVOKE ALL ON FUNCTION public.vendor_attendance_compare(uuid, uuid, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vendor_attendance_compare(uuid, uuid, date)
  TO authenticated;

CREATE OR REPLACE FUNCTION private.vendor_contract_json(
  target public.vendor_contracts
)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', target.id,
    'vendor_id', target.vendor_id,
    'scope', target.scope,
    'start_date', target.start_date,
    'end_date', target.end_date,
    'annual_value_paise', target.annual_value_paise,
    'payment_frequency', target.payment_frequency,
    'auto_renew', target.auto_renew,
    'notice_days', target.notice_days,
    'document_path', target.document_path,
    'default_sanctioned_days', target.default_sanctioned_days,
    'deduction_per_day_paise', target.deduction_per_day_paise,
    'predecessor_id', target.predecessor_id,
    'terminated_on', target.terminated_on,
    'termination_reason', target.termination_reason,
    'attendance_comparison_basis', target.attendance_comparison_basis
  )
$$;
REVOKE ALL ON FUNCTION private.vendor_contract_json(public.vendor_contracts)
  FROM PUBLIC, anon, authenticated, service_role;
