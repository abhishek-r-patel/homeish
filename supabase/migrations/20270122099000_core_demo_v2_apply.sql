-- Remove one-off repair entry points now that demo v2 builds these records directly.
DROP FUNCTION IF EXISTS private.demo_repair_complete_uat_records(jsonb, date);
DROP FUNCTION IF EXISTS private.demo_repair_complete_uat_records_before_held_date(
  jsonb,
  date
);
DROP FUNCTION IF EXISTS private.demo_repair_operations_records(jsonb);
DROP FUNCTION IF EXISTS private.demo_repair_operations_records_before_gate_seed_fix(
  jsonb
);
