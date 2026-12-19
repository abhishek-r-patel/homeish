-- Reject null late-fee types after the P76D settings validator extension.
CREATE OR REPLACE FUNCTION private.billing_settings_valid(p_settings jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  item record;
  fee jsonb := p_settings->'late_fee';
  reminders jsonb := p_settings->'reminders';
BEGIN
  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RETURN false;
  END IF;
  FOR item IN SELECT key, value FROM jsonb_each(p_settings) LOOP
    IF item.key = 'due_day_of_month' THEN
      IF NOT (
        (jsonb_typeof(item.value) = 'number'
          AND item.value::text ~ '^[0-9]+$'
          AND item.value::numeric BETWEEN 1 AND 31)
        OR item.value = '"last_day"'::jsonb
      ) THEN RETURN false; END IF;
    ELSIF item.key = 'rounding' THEN
      IF item.value NOT IN ('"rupee"'::jsonb, '"paise"'::jsonb) THEN
        RETURN false;
      END IF;
    ELSIF item.key IN ('grace_days', 'pending_confirmation_alert_days') THEN
      IF jsonb_typeof(item.value) <> 'number'
        OR item.value::text !~ '^[0-9]+$'
        OR item.value::numeric > 2147483647
        OR (
          item.key = 'pending_confirmation_alert_days'
          AND item.value::numeric < 1
        )
      THEN RETURN false; END IF;
    ELSIF item.key IN (
      'bill_email_on_publish', 'correction_committee_alert',
      'waiver_committee_approval'
    ) THEN
      IF jsonb_typeof(item.value) <> 'boolean' THEN RETURN false; END IF;
    ELSIF item.key NOT IN ('late_fee', 'reminders') THEN
      RETURN false;
    END IF;
  END LOOP;
  IF fee IS NOT NULL AND fee <> 'null'::jsonb THEN
    IF jsonb_typeof(fee) <> 'object'
      OR NOT (fee ?& ARRAY['type', 'value'])
      OR EXISTS (
        SELECT 1 FROM jsonb_object_keys(fee) AS property(key)
        WHERE key NOT IN ('type', 'value')
      )
      OR fee->>'type' IS NULL
      OR fee->>'type' NOT IN ('flat', 'percent')
      OR jsonb_typeof(fee->'value') <> 'number'
      OR (fee->>'value')::numeric <= 0
    THEN RETURN false; END IF;
    IF fee->>'type' = 'flat' AND (
      (fee->>'value') !~ '^[0-9]+$'
      OR (fee->>'value')::numeric > 9007199254740991
    ) THEN RETURN false; END IF;
    IF fee->>'type' = 'percent' AND (
      (fee->>'value')::numeric > 100
      OR (fee->>'value')::numeric * 100 <> trunc((fee->>'value')::numeric * 100)
    ) THEN RETURN false; END IF;
  END IF;
  IF reminders IS NOT NULL THEN
    IF jsonb_typeof(reminders) <> 'object'
      OR NOT (
        reminders ?& ARRAY['before_due_days', 'on_due', 'overdue_every_days']
      )
      OR EXISTS (
        SELECT 1 FROM jsonb_object_keys(reminders) AS property(key)
        WHERE key NOT IN ('before_due_days', 'on_due', 'overdue_every_days')
      )
      OR jsonb_typeof(reminders->'on_due') <> 'boolean'
    THEN RETURN false; END IF;
    FOR item IN
      SELECT key, value FROM jsonb_each(reminders) WHERE key <> 'on_due'
    LOOP
      IF jsonb_typeof(item.value) <> 'number'
        OR item.value::text !~ '^[0-9]+$'
        OR item.value::numeric > 2147483647
        OR (item.key = 'overdue_every_days' AND item.value::numeric < 1)
      THEN RETURN false; END IF;
    END LOOP;
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION private.billing_settings_valid(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.billing_settings_valid(jsonb)
  TO authenticated, service_role;
