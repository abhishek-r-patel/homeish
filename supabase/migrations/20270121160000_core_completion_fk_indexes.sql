-- Add leading indexes for completion-period foreign keys.
CREATE INDEX amenity_equipment_hires_credit_idx
  ON public.amenity_equipment_hires (
    society_id, unit_id, credit_ledger_id
  );
CREATE INDEX amenity_equipment_reservations_credit_idx
  ON public.amenity_equipment_reservations (
    society_id, unit_id, credit_ledger_id
  );
CREATE INDEX amenity_equipment_reservations_unit_idx
  ON public.amenity_equipment_reservations (society_id, unit_id);
CREATE INDEX amenity_equipment_replacement_booked_by_idx
  ON public.amenity_equipment_replacement_work (booked_by);
CREATE INDEX amenity_equipment_replacement_decided_by_idx
  ON public.amenity_equipment_replacement_work (decided_by);
CREATE INDEX amenity_equipment_replacement_offered_by_idx
  ON public.amenity_equipment_replacement_work (offered_by);
CREATE INDEX amenity_equipment_replacement_updated_by_idx
  ON public.amenity_equipment_replacement_work (updated_by);
CREATE INDEX amenity_equipment_replacement_unit_idx
  ON public.amenity_equipment_replacement_work (society_id, unit_id);
CREATE INDEX amenity_equipment_replacement_original_idx
  ON public.amenity_equipment_replacement_work (
    society_id, original_equipment_id
  );
CREATE INDEX amenity_equipment_replacement_replacement_idx
  ON public.amenity_equipment_replacement_work (
    society_id, replacement_equipment_id
  );
CREATE INDEX amenity_equipment_replacement_reservation_idx
  ON public.amenity_equipment_replacement_work (
    society_id, equipment_reservation_id
  );
CREATE INDEX amenity_equipment_replacement_hire_idx
  ON public.amenity_equipment_replacement_work (
    society_id, equipment_hire_id
  );
CREATE INDEX amenity_hire_receipt_reversals_created_by_idx
  ON public.amenity_hire_receipt_reversals (created_by);
CREATE INDEX amenity_hire_receipt_reversals_entry_idx
  ON public.amenity_hire_receipt_reversals (
    society_id, expense_entry_id
  );
CREATE INDEX amenity_hire_receipt_reversals_reversal_idx
  ON public.amenity_hire_receipt_reversals (
    society_id, reversal_entry_id
  );
CREATE INDEX event_campaign_receipt_reversals_campaign_idx
  ON public.event_campaign_receipt_reversals (society_id, campaign_id);
CREATE INDEX event_campaign_receipt_reversals_created_by_idx
  ON public.event_campaign_receipt_reversals (created_by);
CREATE INDEX event_campaign_receipt_reversals_entry_idx
  ON public.event_campaign_receipt_reversals (
    society_id, expense_entry_id
  );
CREATE INDEX event_campaign_receipt_reversals_reversal_idx
  ON public.event_campaign_receipt_reversals (
    society_id, reversal_entry_id
  );
CREATE INDEX metering_resource_comparisons_log_idx
  ON public.metering_resource_comparisons (society_id, last_log_id);

