-- Tighten P81 reviewer independence, pending work and section-completion safeguards.

CREATE OR REPLACE FUNCTION private.committee_transfer_section_can_read(
  p_society_id uuid,
  p_transfer_id uuid,
  p_section_id uuid,
  p_responsible_membership_id uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.committee_transfer_can_read(p_society_id, p_transfer_id)
$$;

CREATE OR REPLACE FUNCTION private.committee_open_transfer_impact(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(jsonb_agg(impact.item ORDER BY impact.item ->> 'kind', impact.item ->> 'id'), '[]'::jsonb)
  FROM (
    SELECT jsonb_build_object(
      'kind', 'transfer',
      'id', transfer.id,
      'transfer_id', transfer.id,
      'version', transfer.version,
      'status', transfer.status
    ) AS item
    FROM public.committee_transfers AS transfer
    WHERE transfer.society_id = p_society_id
      AND transfer.status IN ('draft', 'circulated', 'transferred_with_exceptions')
    UNION ALL
    SELECT jsonb_build_object(
      'kind', 'pending_review',
      'id', review.id,
      'review_kind', review.kind,
      'target_id', review.target_id,
      'version', review.version,
      'status', review.status
    )
    FROM public.committee_review_requests AS review
    WHERE review.society_id = p_society_id
      AND review.kind <> 'setting_change'
      AND review.status = 'pending'
  ) AS impact
$$;

CREATE FUNCTION private.committee_review_reviewer_disallowed(
  p_review_id uuid,
  p_reviewer_id uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(EXISTS (
    SELECT 1
    FROM public.committee_review_requests AS review
    CROSS JOIN LATERAL jsonb_array_elements(review.impact_snapshot) AS impact(item)
    JOIN public.committee_transfer_parties AS party
      ON review.kind = 'setting_change'
      AND party.society_id = review.society_id
      AND impact.item ->> 'kind' = 'transfer'
      AND party.transfer_id::text = impact.item ->> 'transfer_id'
    JOIN public.memberships AS membership
      ON membership.society_id = party.society_id
      AND membership.id = party.membership_id
    WHERE review.id = p_review_id
      AND membership.user_id = p_reviewer_id
    UNION ALL
    SELECT 1
    FROM public.committee_review_requests AS review
    JOIN public.committee_transfer_gaps AS gap
      ON review.kind = 'exception_close'
      AND gap.society_id = review.society_id
      AND gap.id = review.target_id
    JOIN public.memberships AS membership
      ON membership.society_id = gap.society_id
      AND membership.id = gap.owner_membership_id
    WHERE review.id = p_review_id
      AND membership.user_id = p_reviewer_id
    UNION ALL
    SELECT 1
    FROM public.committee_review_requests AS review
    JOIN public.committee_custody_checks AS custody
      ON review.kind = 'custody'
      AND custody.society_id = review.society_id
      AND custody.id = review.target_id
    JOIN public.committee_appointments AS appointment
      ON appointment.society_id = custody.society_id
      AND appointment.id = custody.appointment_id
    JOIN public.memberships AS membership
      ON membership.society_id = appointment.society_id
      AND membership.id = appointment.holder_membership_id
    WHERE review.id = p_review_id
      AND membership.user_id = p_reviewer_id
    UNION ALL
    SELECT 1
    FROM public.committee_review_requests AS review
    JOIN public.committee_releases AS release
      ON review.kind = 'release'
      AND release.society_id = review.society_id
      AND release.id = review.target_id
    JOIN public.memberships AS membership
      ON membership.society_id = release.society_id
      AND membership.id = release.recipient_membership_id
    WHERE review.id = p_review_id
      AND membership.user_id = p_reviewer_id
    UNION ALL
    SELECT 1
    FROM public.committee_review_requests AS review
    JOIN public.committee_appointments AS appointment
      ON review.kind = 're_election'
      AND appointment.society_id = review.society_id
      AND appointment.id = review.target_id
    JOIN public.memberships AS membership
      ON membership.society_id = appointment.society_id
      AND membership.id = appointment.holder_membership_id
    WHERE review.id = p_review_id
      AND membership.user_id = p_reviewer_id
  ), false)
$$;

CREATE FUNCTION private.committee_review_reviewer_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status IN ('approved', 'rejected')
    AND OLD.status = 'pending'
    AND private.committee_review_reviewer_disallowed(NEW.id, NEW.reviewed_by)
  THEN
    RAISE EXCEPTION 'The holder or recipient cannot provide independent review.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER committee_review_reviewer_guard
  BEFORE UPDATE OF status ON public.committee_review_requests
  FOR EACH ROW EXECUTE FUNCTION private.committee_review_reviewer_guard();

CREATE FUNCTION private.committee_setting_pending_work_apply()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  affected record;
BEGIN
  IF NEW.kind <> 'setting_change'
    OR NEW.status <> 'approved'
    OR NEW.requested_value IS NOT FALSE
  THEN
    RETURN NEW;
  END IF;
  FOR affected IN
    SELECT review.*
    FROM public.committee_review_requests AS review
    WHERE review.society_id = NEW.society_id
      AND review.kind <> 'setting_change'
      AND review.status = 'pending'
      AND NEW.impact_snapshot @> jsonb_build_array(jsonb_build_object(
        'kind', 'pending_review',
        'id', review.id
      ))
    FOR UPDATE
  LOOP
    UPDATE public.committee_review_requests
    SET
      status = 'cancelled',
      reviewed_by = NEW.reviewed_by,
      reviewed_at = clock_timestamp(),
      decision_note = 'Independent review no longer required; submit the action again.',
      version = version + 1,
      updated_by = NEW.reviewed_by
    WHERE society_id = NEW.society_id AND id = affected.id;
    IF affected.kind = 'custody' THEN
      UPDATE public.committee_custody_checks
      SET
        status = 'pending',
        review_request_id = NULL,
        finding = NULL,
        recorded_at = NULL,
        recorded_by = NULL,
        version = version + 1,
        updated_by = NEW.reviewed_by
      WHERE society_id = NEW.society_id AND id = affected.target_id;
    ELSIF affected.kind = 'release' THEN
      UPDATE public.committee_releases
      SET
        status = 'preview',
        review_request_id = NULL,
        expires_at = NULL,
        version = version + 1,
        updated_by = NEW.reviewed_by
      WHERE society_id = NEW.society_id AND id = affected.target_id;
    END IF;
    INSERT INTO public.committee_review_events (
      society_id,
      review_request_id,
      action,
      before,
      after,
      changed_by,
      request_id
    ) VALUES (
      NEW.society_id,
      affected.id,
      'cancelled',
      to_jsonb(affected),
      jsonb_build_object(
        'status', 'cancelled',
        'reason', 'Independent review setting disabled'
      ),
      NEW.reviewed_by,
      NEW.client_request_id::text
    );
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER committee_setting_pending_work_apply
  AFTER UPDATE OF status ON public.committee_review_requests
  FOR EACH ROW EXECUTE FUNCTION private.committee_setting_pending_work_apply();

CREATE FUNCTION private.committee_completion_dispute_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status IN ('transferred', 'transferred_with_exceptions')
    AND OLD.status <> NEW.status
    AND EXISTS (
      SELECT 1
      FROM public.committee_transfer_replies AS reply
      JOIN public.committee_transfer_sections AS section
        ON section.society_id = reply.society_id
        AND section.id = reply.section_id
      WHERE reply.society_id = NEW.society_id
        AND reply.transfer_id = NEW.id
        AND reply.section_version = section.version
        AND reply.decision = 'disputed'
        AND NOT EXISTS (
          SELECT 1
          FROM public.committee_transfer_gaps AS gap
          WHERE gap.society_id = NEW.society_id
            AND gap.transfer_id = NEW.id
            AND gap.section_id = reply.section_id
            AND gap.reply_id = reply.id
            AND gap.status = 'open'
        )
    )
  THEN
    RAISE EXCEPTION 'Open a gap for every disputed section before completion.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER committee_completion_dispute_guard
  BEFORE UPDATE OF status ON public.committee_transfers
  FOR EACH ROW EXECUTE FUNCTION private.committee_completion_dispute_guard();
