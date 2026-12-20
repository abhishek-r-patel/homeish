-- Validate the action constraint after the replacement reaches users.
ALTER TABLE public.committee_transfer_revisions
  VALIDATE CONSTRAINT committee_transfer_revisions_action_check;
