-- 044: accept exams of up to 38 questions (24 single choice, 8 true/false, 6 short answers).
--
-- The official mathematics exam has 22 questions (12/4/6) and teachers may choose other
-- counts; 38 is what the three-part answer sheet holds. The backend checks the
-- room of each part and keeps the limit of 20 for a single-choice exam.
--
-- Like 043, this patches the live definitions. Every fragment must occur the expected
-- number of times, otherwise the migration aborts and nothing changes. Safe to run twice.

BEGIN;

CREATE FUNCTION public._limit_patch(p_name text, p_old text, p_new text, p_hits int) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE target oid; def text; hits int := 0; done int := 0;
BEGIN
  -- Some names have an older overload that only calls the one with the check.
  FOR target IN SELECT oid FROM pg_catalog.pg_proc
    WHERE proname = p_name AND pronamespace = 'public'::regnamespace AND prokind = 'f' LOOP
    def := pg_get_functiondef(target);
    done := done + (length(def) - length(replace(def, p_new, ''))) / length(p_new);
    IF strpos(def, p_old) > 0 THEN
      hits := hits + (length(def) - length(replace(def, p_old, ''))) / length(p_old);
      EXECUTE replace(def, p_old, p_new);
    END IF;
  END LOOP;
  IF NOT (hits = p_hits OR (hits = 0 AND done = p_hits)) THEN
    RAISE EXCEPTION 'LIMIT_PATCH_MISMATCH: % found % times, expected %', p_name, hits, p_hits;
  END IF;
END $$;

SELECT public._limit_patch(name, 'NOT BETWEEN 1 AND 20 ', 'NOT BETWEEN 1 AND 38 ', hits)
FROM (VALUES ('confirm_source_artifacts', 1), ('get_generation_source_snapshot', 1), ('_generation_claim_010', 2),
  ('_review_current_snapshot_base', 1), ('confirm_shuffle_only_copies', 1), ('reuse_session_source', 1),
  ('apply_pdf_ingest', 1), ('save_generation_config', 1), ('replace_source_questions', 1)) AS t(name, hits);

SELECT public._limit_patch(name, 'must have 1-20 questions', 'must have 1-38 questions', hits)
FROM (VALUES ('_generation_claim_010', 2), ('confirm_shuffle_only_copies', 1), ('reuse_session_source', 1),
  ('save_generation_config', 1)) AS t(name, hits);

SELECT public._limit_patch('_generation_claim_010', '-- 1-20 questions on', '-- 1-38 questions on', 1);

DROP FUNCTION public._limit_patch(text, text, text, int);

ALTER TABLE public.pdf_ingest_receipts DROP CONSTRAINT pdf_ingest_receipts_check;
ALTER TABLE public.pdf_ingest_receipts ADD CONSTRAINT pdf_ingest_receipts_check CHECK (
  (file_sha256 IS NULL AND committed_revision IS NULL AND question_count IS NULL)
  OR (file_sha256 IS NOT NULL AND file_sha256 ~ '^[a-f0-9]{64}$' AND committed_revision IS NOT NULL
    AND question_count IS NOT NULL AND question_count BETWEEN 1 AND 38));

ALTER TABLE public.generation_focus DROP CONSTRAINT generation_focus_source_position_check;
ALTER TABLE public.generation_focus ADD CONSTRAINT generation_focus_source_position_check
  CHECK (source_position BETWEEN 1 AND 38);

COMMIT;
