-- EXT-02 follow-up (PR #112) for databases that already applied 028 -> 028b -> 028c -> 029 -> 029b
-- as of #112 at 5c3cf44 (target DB, Q05 on #114). Apply after 029b. Number 029c is tentative until
-- the final order with EXT-04 is agreed. Forward-only and re-runnable: it only replaces two
-- functions with the same signatures, owner settings, REVOKE and GRANT as before.
--   1. confirm_shuffle_only_copies (028b): F01 fail closed on an absent, null, non-array or
--      out-of-range frozen source; F02 an already confirmed replay is read-only.
--   2. reuse_session_source (028c): EXT-04 Reuse decisions on #114 (30/11): MVP 'original' without
--      a job snapshot, no capacity block at draft creation, next_step from the draft's evidence.
-- 029/029b do not redefine either function.
BEGIN;

-- Shuffle-only confirmation (028b) with F01/F02; otherwise unchanged.
CREATE OR REPLACE FUNCTION public.confirm_shuffle_only_copies(p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  s public.exam_sessions;
  job public.generation_job_snapshots;
  n_sources int; expected int; currents int; committed int; approved_before int;
  progress jsonb; prior_status public.session_status; changed uuid[]; replay boolean;
BEGIN
  -- Same parent-first session lock as Review, claim and shuffle.
  SELECT * INTO s FROM public.exam_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
  END IF;
  IF public.current_role() <> 'service_role'
     AND (auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM s.user_id) THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;
  prior_status := s.status;
  IF s.status IN ('approved', 'exported') OR s.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'REVIEW_LOCKED' USING ERRCODE = '55000';
  END IF;
  SELECT * INTO job FROM public.generation_job_snapshots WHERE session_id = s.id;
  IF job.id IS NULL OR public._generation_job_mode(job) <> 'shuffle_only' THEN
    RAISE EXCEPTION 'ERR_MODE_NOT_SHUFFLE_ONLY' USING ERRCODE = '55006';
  END IF;
  IF s.status NOT IN ('generated', 'reviewed') THEN
    RAISE EXCEPTION 'ERR_SHUFFLE_ONLY_NOT_READY: session is %', s.status USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.review_operations WHERE session_id = s.id AND status = 'active') THEN
    RAISE EXCEPTION 'REVIEW_BUSY' USING ERRCODE = '55000';
  END IF;

  -- F01: an absent, null or non-array frozen source must not turn the checks below into NULL.
  IF jsonb_typeof(job.snapshot_payload->'confirmed_sources') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'ERR_SHUFFLE_ONLY_NOT_READY: frozen source missing' USING ERRCODE = '55000';
  END IF;
  n_sources := jsonb_array_length(job.snapshot_payload->'confirmed_sources');
  IF n_sources NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'ERR_SHUFFLE_ONLY_NOT_READY: frozen source must have 1-20 questions' USING ERRCODE = '55000';
  END IF;
  expected := job.n_versions * n_sources;
  SELECT count(*), count(*) FILTER (WHERE q.status = 'approved') INTO currents, approved_before
  FROM public.exam_versions v JOIN public.version_questions q ON q.version_id = v.id AND q.is_current
  WHERE v.session_id = s.id;
  IF currents <> expected OR EXISTS (
    SELECT 1 FROM public.exam_versions v JOIN public.version_questions q ON q.version_id = v.id AND q.is_current
    WHERE v.session_id = s.id AND q.status NOT IN ('pending_review', 'approved')
  ) THEN
    RAISE EXCEPTION 'ERR_SHUFFLE_ONLY_NOT_READY: current candidates incomplete' USING ERRCODE = '55000';
  END IF;

  -- _generation_committed already binds each ledger row to its current candidate and
  -- checks content, options, key and solution (placeholder included) against the frozen
  -- source. Every slot must be one such ORIGINAL_CLONE row with a 64-hex fingerprint.
  SELECT count(DISTINCT (r.version_index, r.source_question_id)) INTO committed
  FROM public._generation_committed(s.id, job.id) r
  JOIN public.version_questions q ON q.id = r.version_question_id AND q.is_current
  WHERE r.result_kind = 'ORIGINAL_CLONE'
    AND r.clone_fingerprint ~ '^[0-9a-f]{64}$'
    AND public._generation_is_clone(job, r.source_question_id);
  IF committed <> expected OR EXISTS (
    SELECT 1 FROM public.generation_target_results r
    WHERE r.session_id = s.id AND r.is_success AND r.result_kind <> 'ORIGINAL_CLONE'
  ) THEN
    RAISE EXCEPTION 'ERR_SHUFFLE_ONLY_NOT_READY: copies do not match the frozen source' USING ERRCODE = '55000';
  END IF;

  -- F02: an already confirmed session replays read-only (no write, no updated_at change).
  replay := prior_status = 'reviewed' AND approved_before = expected;
  IF replay THEN
    progress := public._review_progress(s.id);
    IF (progress->>'ready')::boolean IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'ERR_SHUFFLE_ONLY_NOT_READY: review progress not ready' USING ERRCODE = '55000';
    END IF;
    RETURN jsonb_build_object('success', true, 'session_id', s.id, 'session_status', s.status,
      'generation_mode', 'shuffle_only', 'confirmed_slots', expected,
      'replayed', true, 'progress', progress);
  END IF;

  WITH approved AS (
    UPDATE public.version_questions q SET status = 'approved', updated_at = clock_timestamp()
    FROM public.exam_versions v
    WHERE v.id = q.version_id AND v.session_id = s.id AND q.is_current AND q.status <> 'approved'
    RETURNING q.id
  ) SELECT coalesce(array_agg(id), '{}') INTO changed FROM approved;
  -- Audit like a manual Accept, but only with a verified actor: review_logs forbids a NULL
  -- actor for new rows and has no system-actor marker, so the worker path writes no row.
  IF public.current_role() <> 'service_role' AND auth.uid() IS NOT NULL THEN
    INSERT INTO public.review_logs(version_question_id, session_id, user_id, action_type, reason)
    SELECT id, s.id, auth.uid(), 'ACCEPT'::public.review_action_type, 'SHUFFLE_ONLY_CONFIRM' FROM unnest(changed) id;
  END IF;
  progress := public._review_recalculate(s.id);
  IF (progress->>'ready')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ERR_SHUFFLE_ONLY_NOT_READY: review progress not ready' USING ERRCODE = '55000';
  END IF;
  SELECT * INTO s FROM public.exam_sessions WHERE id = s.id;
  RETURN jsonb_build_object('success', true, 'session_id', s.id, 'session_status', s.status,
    'generation_mode', 'shuffle_only', 'confirmed_slots', expected,
    'replayed', false,
    'progress', progress);
END $$;
REVOKE ALL ON FUNCTION public.confirm_shuffle_only_copies(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_shuffle_only_copies(uuid) TO authenticated, service_role;

-- Reuse (028c) with the EXT-04 decisions: 'original' of an approved MVP round without a job
-- snapshot copies its own intact source_questions (else ERR_SOURCE_NOT_READY); a full Bank item
-- does not block the draft (capacity is checked at save config, claim and Approve); next_step is
-- 'stage2_config' when the draft's source snapshot is ready, else 'confirm_source'.
CREATE OR REPLACE FUNCTION public.reuse_session_source(
  p_source_session_id uuid,
  p_source_type text,
  p_source_version_id uuid,
  p_generation_mode text,
  p_idempotency_key text,
  p_bank_item_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  src_session public.exam_sessions;
  job public.generation_job_snapshots;
  v public.exam_versions;
  prior public.ext02_reuse_receipts;
  uid uuid := auth.uid();
  fp text; questions jsonb; q jsonb; new_id uuid; n int; result jsonb; source_order jsonb; next_step text;
  has_bank boolean; bank record; source_id uuid := p_source_session_id;
  placeholder constant text := 'Không có lời giải cho câu hỏi này.';
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;
  IF p_idempotency_key IS NULL OR length(p_idempotency_key) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'ERR_REUSE_INVALID: idempotency key required' USING ERRCODE = '22023';
  END IF;
  IF p_source_type IS NULL OR p_source_type NOT IN ('original', 'version')
     OR (p_source_type = 'version') IS DISTINCT FROM (p_source_version_id IS NOT NULL)
     OR (p_source_session_id IS NULL AND p_bank_item_id IS NULL)
     OR p_generation_mode IS NULL OR p_generation_mode NOT IN ('ai_generation', 'shuffle_only') THEN
    RAISE EXCEPTION 'ERR_REUSE_INVALID: invalid source or mode' USING ERRCODE = '22023';
  END IF;
  fp := encode(sha256(convert_to(jsonb_build_object(
    'source_session_id', p_source_session_id, 'source_type', p_source_type,
    'source_version_id', p_source_version_id, 'generation_mode', p_generation_mode,
    'bank_item_id', p_bank_item_id)::text, 'UTF8')), 'hex');

  -- Serialize the first use of a key, then replay or reject a different payload.
  PERFORM pg_advisory_xact_lock(hashtextextended('ext02_reuse:' || uid::text || ':' || p_idempotency_key, 0));
  SELECT * INTO prior FROM public.ext02_reuse_receipts
    WHERE user_id = uid AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF prior.request_fingerprint IS DISTINCT FROM fp THEN
      RAISE EXCEPTION 'ERR_IDEMPOTENCY_CONFLICT' USING ERRCODE = '22023';
    END IF;
    RETURN prior.result || jsonb_build_object('replayed', true);
  END IF;

  -- EXT-04 objects are optional at run time; the branches below are only executed when present.
  has_bank := to_regclass('public.exam_bank_items') IS NOT NULL
    AND to_regclass('public.exam_bank_rounds') IS NOT NULL
    AND to_regclass('public.exam_bank_version_codes') IS NOT NULL
    AND to_regclass('public.exam_bank_drafts') IS NOT NULL;
  IF p_bank_item_id IS NOT NULL THEN
    IF NOT has_bank THEN
      RAISE EXCEPTION 'ERR_BANK_UNAVAILABLE' USING ERRCODE = '55000';
    END IF;
    SELECT b.id, b.first_session_id INTO bank FROM public.exam_bank_items b
      WHERE b.id = p_bank_item_id AND b.owner_id = uid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ERR_BANK_ITEM_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;
    IF p_source_type = 'original' THEN
      source_id := bank.first_session_id;
    ELSE
      SELECT c.session_id INTO source_id FROM public.exam_bank_version_codes c
        WHERE c.version_id = p_source_version_id AND c.bank_item_id = bank.id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Version not found' USING ERRCODE = 'P0002';
      END IF;
    END IF;
    IF p_source_session_id IS NOT NULL AND p_source_session_id IS DISTINCT FROM source_id THEN
      RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  -- Owner only; a foreign session is reported as not found.
  SELECT * INTO src_session FROM public.exam_sessions WHERE id = source_id FOR SHARE;
  IF NOT FOUND OR src_session.user_id IS DISTINCT FROM uid THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
  END IF;
  IF src_session.status NOT IN ('approved', 'exported') OR src_session.approved_at IS NULL THEN
    RAISE EXCEPTION 'ERR_SOURCE_NOT_APPROVED' USING ERRCODE = '55000';
  END IF;

  IF p_source_type = 'original' THEN
    SELECT * INTO job FROM public.generation_job_snapshots WHERE session_id = src_session.id;
  END IF;
  IF p_source_type = 'original' AND job.id IS NULL THEN
    -- MVP round without a job snapshot: copy its own source only if every row is intact.
    IF EXISTS (SELECT 1 FROM public.source_questions s0 WHERE s0.session_id = src_session.id
         AND (btrim(s0.raw_content) = '' OR btrim(s0.correct_key) = '' OR s0.has_security_warning OR s0.has_missing_answer
           OR jsonb_typeof(s0.options) NOT IN ('array', 'object') OR s0.options IN ('[]', '{}')))
       OR (SELECT count(*) <> count(DISTINCT question_no) OR min(question_no) <> 1
             OR max(question_no) <> count(*)
           FROM public.source_questions WHERE session_id = src_session.id) IS NOT FALSE THEN
      RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: legacy source is incomplete' USING ERRCODE = '22023';
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'content', s0.raw_content, 'options', s0.options, 'correct_key', s0.correct_key,
        'solution_md', CASE WHEN s0.solution_md IS NULL OR btrim(s0.solution_md) = ''
          OR s0.solution_md = placeholder THEN NULL ELSE s0.solution_md END,
        'from_question_no', s0.question_no) ORDER BY s0.question_no), '[]'::jsonb),
      coalesce(jsonb_agg(s0.question_no ORDER BY s0.question_no), '[]'::jsonb)
      INTO questions, source_order
    FROM public.source_questions s0 WHERE s0.session_id = src_session.id;
  ELSIF p_source_type = 'original' THEN
    IF jsonb_typeof(job.snapshot_payload->'confirmed_sources') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: no frozen confirmed source' USING ERRCODE = '22023';
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'content', x->'confirmed_input'->>'question_text', 'options', x->'confirmed_input'->'options',
        'correct_key', x->'confirmed_input'->>'correct_answer',
        'solution_md', nullif(btrim(coalesce(x->'confirmed_input'->>'solution', '')), ''),
        'from_question_no', (x->>'question_no')::int) ORDER BY ord), '[]'::jsonb),
      coalesce(jsonb_agg((x->>'question_no')::int ORDER BY ord), '[]'::jsonb)
      INTO questions, source_order
    FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') WITH ORDINALITY a(x, ord);
  ELSE
    SELECT * INTO v FROM public.exam_versions
      WHERE id = p_source_version_id AND session_id = src_session.id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Version not found' USING ERRCODE = 'P0002';
    END IF;
    IF NOT v.is_finalized THEN
      RAISE EXCEPTION 'ERR_SOURCE_NOT_APPROVED: version not finalized' USING ERRCODE = '55000';
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'content', q0.content, 'options', q0.options, 'correct_key', q0.correct_key,
        'solution_md', CASE WHEN q0.solution_md IS NULL OR btrim(q0.solution_md) = ''
          OR q0.solution_md = placeholder THEN NULL ELSE q0.solution_md END,
        'from_question_no', q0.question_no) ORDER BY q0.question_no), '[]'::jsonb),
      coalesce(jsonb_agg(q0.canonical_question_no ORDER BY q0.question_no), '[]'::jsonb)
      INTO questions, source_order
    FROM public.version_questions q0 WHERE q0.version_id = v.id AND q0.is_current;
  END IF;
  n := jsonb_array_length(questions);
  IF n IS NULL OR n NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: source must have 1-20 questions' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.exam_sessions(user_id, title, subject, grade)
  VALUES (uid, src_session.title, src_session.subject, src_session.grade)
  RETURNING id INTO new_id;
  FOR q IN SELECT value FROM jsonb_array_elements(questions) WITH ORDINALITY a(value, ord) ORDER BY ord LOOP
    INSERT INTO public.source_questions(session_id, question_no, raw_content, options, correct_key, solution_md)
    VALUES (new_id, (SELECT count(*) + 1 FROM public.source_questions WHERE session_id = new_id),
      q->>'content', q->'options', q->>'correct_key', q->>'solution_md');
  END LOOP;

  next_step := CASE WHEN (public.get_generation_source_snapshot(new_id)->>'ready')::boolean IS TRUE
    THEN 'stage2_config' ELSE 'confirm_source' END;
  result := jsonb_build_object('success', true, 'replayed', false, 'session_id', new_id,
    'status', 'draft', 'next_step', next_step, 'generation_mode', p_generation_mode,
    'question_count', n,
    'source', jsonb_build_object('source_type', p_source_type, 'source_session_id', src_session.id,
      'source_version_id', p_source_version_id, 'new_source_order', source_order));

  -- Link the draft to the source round's Bank item (also for session-addressed requests).
  IF has_bank THEN
    SELECT b.id, b.metadata INTO bank FROM public.exam_bank_rounds r
      JOIN public.exam_bank_items b ON b.id = r.bank_item_id AND b.owner_id = r.owner_id
      WHERE r.session_id = src_session.id AND r.owner_id = uid;
    IF FOUND THEN
      IF p_bank_item_id IS NOT NULL AND bank.id IS DISTINCT FROM p_bank_item_id THEN
        RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
      END IF;
      INSERT INTO public.exam_bank_drafts(session_id, owner_id, metadata, source_type,
        source_bank_item_id, source_session_id, source_version_id)
      VALUES (new_id, uid, bank.metadata, p_source_type, bank.id, src_session.id, p_source_version_id);
      result := jsonb_set(result, '{source,bank_item_id}', to_jsonb(bank.id));
    ELSIF p_bank_item_id IS NOT NULL THEN
      RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  INSERT INTO public.ext02_reuse_receipts(user_id, idempotency_key, request_fingerprint,
    source_session_id, new_session_id, generation_mode, result)
  VALUES (uid, p_idempotency_key, fp, src_session.id, new_id, p_generation_mode, result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.reuse_session_source(uuid, text, uuid, text, text, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.reuse_session_source(uuid, text, uuid, text, text, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
