ALTER TABLE public.error_logs
  ADD COLUMN problem_label text;

ALTER TABLE public.error_logs
  ADD CONSTRAINT error_logs_problem_label_check
  CHECK (
    problem_label IS NULL
    OR char_length(problem_label) BETWEEN 1 AND 100
  );

CREATE INDEX error_logs_problem_label_created_at_idx
  ON public.error_logs (problem_label, created_at DESC);
