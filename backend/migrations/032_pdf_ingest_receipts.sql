BEGIN;

CREATE TABLE IF NOT EXISTS public.pdf_ingest_receipts (
  session_id UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  operation_id UUID NOT NULL,
  expected_revision UUID NOT NULL,
  file_sha256 TEXT,
  committed_revision UUID,
  question_count INT,
  PRIMARY KEY (session_id, operation_id),
  CHECK (
    (file_sha256 IS NULL AND committed_revision IS NULL AND question_count IS NULL)
    OR (file_sha256 IS NOT NULL AND file_sha256 ~ '^[a-f0-9]{64}$'
        AND committed_revision IS NOT NULL
        AND question_count IS NOT NULL AND question_count BETWEEN 1 AND 20)
  )
);

ALTER TABLE public.pdf_ingest_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pdf_ingest_receipts FROM PUBLIC, anon, authenticated, service_role;

-- No digest means reconcile. A digest without questions checks a replay or validates
-- the starting revision. Only a digest with questions can replace source rows.
CREATE OR REPLACE FUNCTION public.apply_pdf_ingest(
  p_session_id UUID, p_actor_id UUID, p_operation_id UUID,
  p_expected_revision UUID, p_file_sha256 TEXT, p_questions JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
SET lock_timeout = '5s'
AS $$
DECLARE
  s public.exam_sessions;
  receipt public.pdf_ingest_receipts;
  result_questions JSONB;
  inserted_count INT;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'PDF_INGEST_WORKER_REQUIRED' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.exam_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR p_actor_id IS NULL OR s.user_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'PDF_INGEST_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF p_operation_id IS NULL OR p_expected_revision IS NULL
     OR (p_file_sha256 IS NULL AND p_questions IS NOT NULL)
     OR (p_file_sha256 IS NOT NULL AND p_file_sha256 !~ '^[a-f0-9]{64}$') THEN
    RAISE EXCEPTION 'PDF_INGEST_INVALID' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO receipt FROM public.pdf_ingest_receipts
    WHERE session_id = p_session_id AND operation_id = p_operation_id;
  IF FOUND THEN
    IF receipt.expected_revision <> p_expected_revision
       OR (p_file_sha256 IS NOT NULL AND receipt.file_sha256 IS NOT NULL
           AND receipt.file_sha256 <> p_file_sha256) THEN
      RETURN jsonb_build_object('outcome', 'key_conflict');
    END IF;
    IF receipt.committed_revision IS NULL THEN
      RETURN jsonb_build_object('outcome', 'closed_without_write');
    END IF;
    IF p_file_sha256 IS NULL THEN
      RETURN jsonb_build_object('outcome', 'committed',
        'source_revision', receipt.committed_revision, 'total_questions', receipt.question_count);
    END IF;
    IF receipt.committed_revision IS DISTINCT FROM s.source_content_revision THEN
      RETURN jsonb_build_object('outcome', 'superseded');
    END IF;
    SELECT jsonb_agg(to_jsonb(q) ORDER BY q.question_no, q.id) INTO result_questions
      FROM public.source_questions q WHERE q.session_id = p_session_id;
    RETURN jsonb_build_object('outcome', 'committed', 'created', false,
      'source_revision', receipt.committed_revision, 'total_questions', receipt.question_count,
      'questions', result_questions);
  END IF;

  IF p_file_sha256 IS NULL THEN
    INSERT INTO public.pdf_ingest_receipts(session_id, operation_id, expected_revision)
      VALUES (p_session_id, p_operation_id, p_expected_revision);
    RETURN jsonb_build_object('outcome', 'closed_without_write');
  END IF;
  IF s.status IS DISTINCT FROM 'draft' OR s.approved_at IS NOT NULL
     OR s.source_content_revision IS DISTINCT FROM p_expected_revision THEN
    RETURN jsonb_build_object('outcome', 'source_changed');
  END IF;
  IF p_questions IS NULL THEN
    RETURN jsonb_build_object('outcome', 'open');
  END IF;
  IF jsonb_typeof(p_questions) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'PDF_INGEST_INVALID' USING ERRCODE = '22023';
  END IF;
  inserted_count := jsonb_array_length(p_questions);
  IF inserted_count NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'PDF_INGEST_INVALID' USING ERRCODE = '22023';
  END IF;

  PERFORM public.replace_source_questions(p_session_id, p_questions);
  SELECT source_content_revision INTO s.source_content_revision
    FROM public.exam_sessions WHERE id = p_session_id;
  INSERT INTO public.pdf_ingest_receipts(
    session_id, operation_id, expected_revision, file_sha256, committed_revision, question_count
  ) VALUES (p_session_id, p_operation_id, p_expected_revision,
    p_file_sha256, s.source_content_revision, inserted_count);
  SELECT jsonb_agg(to_jsonb(q) ORDER BY q.question_no, q.id) INTO result_questions
    FROM public.source_questions q WHERE q.session_id = p_session_id;
  RETURN jsonb_build_object('outcome', 'committed', 'created', true,
    'source_revision', s.source_content_revision, 'total_questions', inserted_count,
    'questions', result_questions);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_pdf_ingest(UUID, UUID, UUID, UUID, TEXT, JSONB)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_pdf_ingest(UUID, UUID, UUID, UUID, TEXT, JSONB)
  TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
