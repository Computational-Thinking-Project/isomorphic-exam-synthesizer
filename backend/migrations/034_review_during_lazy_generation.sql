BEGIN;

-- Review may act on a committed candidate before the other slots are produced.
-- Keep the public Review mode wrapper and the existing full-exam readiness checks.

CREATE OR REPLACE FUNCTION public._review_assert_editable(p_session_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.exam_sessions;
BEGIN
  SELECT * INTO STRICT s FROM public.exam_sessions WHERE id=p_session_id;
  IF s.status IN ('approved','exported') OR s.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'REVIEW_LOCKED' USING ERRCODE='55000';
  END IF;
  IF s.status NOT IN ('generated','reviewed')
     AND NOT (s.status = 'generating' AND public._generation_uses_focus(s.id)) THEN
    RAISE EXCEPTION 'REVIEW_STALE' USING ERRCODE='55000';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public._review_recalculate(p_session_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE progress JSONB;
BEGIN
  progress := public._review_progress(p_session_id);
  UPDATE public.exam_sessions SET status=CASE
    WHEN status = 'generating' AND public._generation_uses_focus(id) THEN status
    WHEN (progress->>'ready')::boolean
    THEN 'reviewed'::public.session_status ELSE 'generated'::public.session_status END,
    updated_at=clock_timestamp() WHERE id=p_session_id;
  RETURN progress;
END $$;

CREATE OR REPLACE FUNCTION public.review_reserve_regeneration(
  p_session_id UUID,
  p_question_id UUID,
  p_operation_id UUID,
  p_reasons JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  s public.exam_sessions;
  q public.version_questions;
  o public.review_operations;
  snapshot JSONB;
  job public.generation_job_snapshots;
  policy JSONB;
  source_artifact JSONB;
  result JSONB;
  expiry TIMESTAMPTZ;
  canonical_reasons JSONB;
  stored_reasons JSONB;
BEGIN
  s := public._review_lock_session(p_session_id, true);
  IF p_operation_id IS NULL THEN
    RAISE EXCEPTION 'REVIEW_INVALID_PAYLOAD' USING ERRCODE = '22023';
  END IF;

  canonical_reasons := public._review_canonical_reasons(p_reasons);

  -- IDs are global receipts. Serialize their first use even across two different
  -- sessions, so concurrent rebinding returns the domain conflict, not a raw 23505.
  PERFORM pg_advisory_xact_lock(hashtextextended('review_operation:' || p_operation_id::text, 0));
  SELECT * INTO o FROM public.review_operations WHERE operation_id = p_operation_id;
  IF FOUND THEN
    IF o.session_id IS DISTINCT FROM s.id
      OR o.question_id IS DISTINCT FROM p_question_id
      OR o.actor_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'REVIEW_IDEMPOTENCY_CONFLICT' USING ERRCODE = '22023';
    END IF;

    stored_reasons := public._review_stored_reasons(o.reservation_result);
    IF stored_reasons IS DISTINCT FROM canonical_reasons THEN
      RAISE EXCEPTION 'REVIEW_IDEMPOTENCY_CONFLICT' USING ERRCODE = '22023';
    END IF;

    RETURN o.reservation_result || jsonb_build_object(
      'reasons', stored_reasons,
      'replayed', true,
      'operation_status', o.status,
      'completion_candidate', CASE WHEN o.status = 'completed' THEN o.completion_candidate END,
      'settlement', o.settlement_result
    );
  END IF;

  PERFORM public._review_assert_editable(s.id);
  SELECT q0.* INTO q
  FROM public.version_questions q0
  JOIN public.exam_versions v ON v.id = q0.version_id
  WHERE q0.id = p_question_id AND v.session_id = s.id
  FOR UPDATE OF q0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'REVIEW_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF NOT q.is_current THEN
    RAISE EXCEPTION 'REVIEW_STALE' USING ERRCODE = '55000';
  END IF;
  SELECT * INTO job FROM public.generation_job_snapshots WHERE session_id = s.id;
  IF FOUND THEN
    IF public._review_job_mode(job) = 'shuffle_only' THEN
      RAISE EXCEPTION 'ERR_MODE_SHUFFLE_ONLY' USING ERRCODE = '55006';
    END IF;
    policy := public._review_slot_policy(job, q.source_question_id);
    IF policy->>'result_kind' = 'ORIGINAL_CLONE' THEN
      RAISE EXCEPTION 'ERR_SLOT_POLICY_CLONE_ONLY' USING ERRCODE = '55006';
    END IF;
    SELECT value INTO STRICT source_artifact
    FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources')
    WHERE value->>'source_question_id' = q.source_question_id::text;
  ELSIF EXISTS (
    SELECT 1 FROM public.generation_configs
    WHERE session_id = s.id AND mapping_version IS NOT NULL AND mapping_version NOT IN ('1.0','1.1')
  ) THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: frozen job missing' USING ERRCODE = '55006';
  END IF;
  IF q.status = 'regenerating'
    OR EXISTS (SELECT 1 FROM public.review_operations WHERE session_id = s.id AND status = 'active') THEN
    RAISE EXCEPTION 'REVIEW_BUSY' USING ERRCODE = '55000';
  END IF;
  IF s.gemini_review_calls NOT BETWEEN 0 AND 29 THEN
    RAISE EXCEPTION 'REVIEW_QUOTA_EXHAUSTED' USING ERRCODE = '54000';
  END IF;

  PERFORM public._review_progress(s.id);
  -- Read only durably confirmed artifacts. No legacy/hash/blueprint fallback.
  snapshot := public._review_frozen_artifacts(s.id, q.id);
  IF policy IS NOT NULL AND (
    source_artifact->'source_revision_id' IS DISTINCT FROM snapshot->'source_revision_id'
    OR source_artifact->'blueprint_revision_id' IS DISTINCT FROM snapshot->'blueprint_revision_id'
    OR source_artifact->'canonical_blueprint' IS DISTINCT FROM snapshot->'blueprint'
    OR source_artifact->'source_fingerprint' IS DISTINCT FROM snapshot->'blueprint_source_fingerprint'
    OR NOT (public._generation_question_policy(snapshot->'blueprint')->'canonical_dimensions')
      @> (policy->'canonical_dimensions')
  ) THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: frozen job and confirmed artifacts differ' USING ERRCODE = '55006';
  END IF;
  expiry := clock_timestamp() + interval '180 seconds';
  result := jsonb_build_object(
    'session_id', s.id,
    'session_status', CASE WHEN s.status = 'generating' THEN s.status::text ELSE 'generated' END,
    'replayed', false,
    'operation_id', p_operation_id,
    'question_id', q.id,
    'expires_at', expiry,
    'max_attempts', 4,
    'reasons', canonical_reasons,
    'snapshot', snapshot,
    'operation_status', 'active'
  );
  IF policy IS NOT NULL THEN
    result := result || jsonb_build_object('variation_dimensions', policy->'canonical_dimensions');
  END IF;
  INSERT INTO public.review_operations(
    operation_id, session_id, question_id, actor_id, prior_status, snapshot, reservation_result, expires_at
  )
  VALUES(p_operation_id, s.id, q.id, auth.uid(), q.status, snapshot, result, expiry);
  UPDATE public.version_questions
  SET status = 'regenerating', updated_at = clock_timestamp()
  WHERE id = q.id;
  UPDATE public.exam_sessions
  SET status = CASE WHEN s.status = 'generating' THEN s.status ELSE 'generated'::public.session_status END,
    updated_at = clock_timestamp()
  WHERE id = s.id;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.review_complete_regeneration(p_operation_id UUID, p_candidate JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE o public.review_operations; q public.version_questions; new_id UUID; used INT;
  invalidated JSONB; progress JSONB; result JSONB; distinct_options INT;
BEGIN
  o := public._review_worker_operation(p_operation_id);
  IF o.status='completed' THEN
    IF o.completion_candidate IS DISTINCT FROM p_candidate THEN
      RAISE EXCEPTION 'REVIEW_IDEMPOTENCY_CONFLICT' USING ERRCODE='22023';
    END IF;
    RETURN o.settlement_result || jsonb_build_object('replayed',true);
  END IF;
  PERFORM public._review_assert_operation(o.operation_id,true);
  IF p_candidate IS NULL OR jsonb_typeof(p_candidate) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_candidate->'stem_latex') IS DISTINCT FROM 'string'
    OR length(btrim(p_candidate->>'stem_latex')) NOT BETWEEN 1 AND 12000
    OR jsonb_typeof(p_candidate->'solution_md') IS DISTINCT FROM 'string' OR length(btrim(p_candidate->>'solution_md'))=0
    OR jsonb_typeof(p_candidate->'correct_key') IS DISTINCT FROM 'string' OR (p_candidate->>'correct_key') !~ '^[ABCD]$'
    OR jsonb_typeof(p_candidate->'options') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_candidate->'api_calls_count') IS DISTINCT FROM 'number' OR (p_candidate->>'api_calls_count') !~ '^[0-4]$'
    OR jsonb_typeof(p_candidate->'validation_report') IS DISTINCT FROM 'object'
    OR p_candidate->'validation_report'->'is_valid' IS DISTINCT FROM 'true'::jsonb
    OR jsonb_typeof(p_candidate->'validation_report'->'math_verified') IS DISTINCT FROM 'boolean'
    OR p_candidate->'validation_report'->'requires_teacher_review' IS DISTINCT FROM 'true'::jsonb
    OR jsonb_typeof(p_candidate->'validation_report'->'warnings') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_candidate->'validation_report'->'checks') IS DISTINCT FROM 'array'
    OR (p_candidate ? 'content' AND p_candidate->'content' IS DISTINCT FROM p_candidate->'stem_latex') THEN
    RAISE EXCEPTION 'REVIEW_INVALID_PAYLOAD' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(p_candidate->'options')<>4 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_candidate->'options') x
    WHERE jsonb_typeof(x) <> 'string' OR length(btrim(x#>>'{}')) NOT BETWEEN 1 AND 4000
  ) THEN RAISE EXCEPTION 'REVIEW_INVALID_PAYLOAD' USING ERRCODE='22023'; END IF;
  SELECT count(DISTINCT lower(btrim(x))) INTO distinct_options FROM jsonb_array_elements_text(p_candidate->'options') x;
  SELECT count(*) INTO used FROM public.review_attempts WHERE operation_id=o.operation_id AND dispatch_permitted;
  IF distinct_options<>4 OR (p_candidate->>'api_calls_count')::int<>used THEN
    RAISE EXCEPTION 'REVIEW_INVALID_PAYLOAD' USING ERRCODE='22023';
  END IF;
  SELECT * INTO STRICT q FROM public.version_questions WHERE id=o.question_id FOR UPDATE;
  UPDATE public.version_questions SET is_current=false,status='rejected',updated_at=clock_timestamp() WHERE id=q.id;
  INSERT INTO public.version_questions(version_id,source_question_id,question_no,content,options,correct_key,solution_md,
    canonical_question_no,canonical_options,canonical_correct_key,canonical_solution_md,status,is_current,
    regenerated_from_id,regeneration_id,validation_report,has_warning)
  VALUES(q.version_id,q.source_question_id,q.question_no,p_candidate->>'stem_latex',p_candidate->'options',
    p_candidate->>'correct_key',p_candidate->>'solution_md',q.canonical_question_no,p_candidate->'options',
    p_candidate->>'correct_key',p_candidate->>'solution_md','pending_review',true,q.id,o.operation_id,
    p_candidate->'validation_report',NOT (p_candidate->'validation_report'->>'math_verified')::boolean
      OR jsonb_array_length(p_candidate->'validation_report'->'warnings')>0) RETURNING id INTO new_id;
  INSERT INTO public.review_logs(version_question_id,session_id,user_id,action_type,reason,api_calls_used,regenerated_from_id)
    VALUES(new_id,o.session_id,o.actor_id,'REJECT','REGENERATED',used,q.id);
  invalidated := public._review_invalidate(o.session_id);
  UPDATE public.review_operations SET status='completed',completion_candidate=p_candidate WHERE operation_id=o.operation_id;
  progress := public._review_recalculate(o.session_id);
  result := jsonb_build_object('session_id',o.session_id,'session_status',(SELECT status FROM public.exam_sessions WHERE id=o.session_id),'replayed',false,'operation_id',o.operation_id,
    'previous_question_id',q.id,'question_id',new_id,'api_calls_used',used,'invalidated_version_ids',invalidated,'progress',progress);
  UPDATE public.review_operations SET settlement_result=result WHERE operation_id=o.operation_id;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.review_recover_session(p_session_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.exam_sessions; outcomes JSONB;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'REVIEW_WORKER_REQUIRED' USING ERRCODE='42501';
  END IF;
  s := public._review_lock_session(p_session_id,false);
  IF s.status IN ('approved','exported') OR s.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'REVIEW_LOCKED' USING ERRCODE='55000';
  END IF;
  IF s.status IN ('draft','blueprinted','configured')
     OR (s.status = 'generating' AND NOT public._generation_uses_focus(s.id)) THEN
    RAISE EXCEPTION 'REVIEW_NOT_READY' USING ERRCODE='55000';
  END IF;
  IF s.status='reviewed' AND EXISTS (
    SELECT 1 FROM public.exam_versions v WHERE v.session_id=s.id
    AND (v.is_finalized OR EXISTS (SELECT 1 FROM public.answer_keys k WHERE k.version_id=v.id))
  ) THEN
    RAISE EXCEPTION 'REVIEW_POST_SHUFFLE_LOCKED' USING ERRCODE='55000';
  END IF;
  outcomes := public._review_recover_expired_locked(s.id);
  SELECT * INTO s FROM public.exam_sessions WHERE id=p_session_id;
  RETURN jsonb_build_object('session_id',s.id,'session_status',s.status,
    'recovered_count',jsonb_array_length(outcomes),'recoveries',outcomes);
END $$;

CREATE OR REPLACE FUNCTION public._review_current_snapshot_base(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  s public.exam_sessions%ROWTYPE;
  job public.generation_job_snapshots%ROWTYPE;
  conf_rec public.source_artifact_confirmations%ROWTYPE;
  v_rec RECORD;
  src RECORD;
  q_rec RECORD;
  r_rec RECORD;
  auth_prog jsonb;

  sources_json jsonb := '[]'::jsonb;
  versions_json jsonb := '[]'::jsonb;
  slots_json jsonb;
  candidate_json jsonb;
  response_without_token jsonb;

  v_norm_options jsonb;
  v_val_report jsonb;
  v_val_source text;
  v_origin text;
  v_valid_result boolean;

  n_sources int := 0;
  expected_slots int := 0;
  current_slots int := 0;
  approved_slots int := 0;
  missing_slots int := 0;
  is_read_only boolean := false;
  is_ready boolean := false;

  freshness_token text := '';
  v_code text;
  v_id uuid;
  has_post_shuffle boolean := false;

  items_canonical jsonb := '[]'::jsonb;
  computed_hash text;
  idx_seq int := 0;
BEGIN
  -- 1. Owner Authorization: Lock-free owner filtered query
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'REVIEW_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO s FROM public.exam_sessions WHERE id = p_session_id AND user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'REVIEW_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- 2. State validation & guards
  IF s.status IN ('draft', 'blueprinted', 'configured')
     OR (s.status = 'generating' AND NOT public._generation_uses_focus(s.id)) THEN
    RAISE EXCEPTION 'REVIEW_NOT_READY' USING ERRCODE = '55000';
  END IF;

  IF s.status IN ('approved', 'exported') OR s.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'REVIEW_LOCKED' USING ERRCODE = '55000';
  END IF;

  -- Check if shuffle has already been persisted
  SELECT EXISTS(
    SELECT 1 FROM public.exam_versions
    WHERE session_id = s.id AND is_finalized = true
  ) INTO has_post_shuffle;

  IF s.status = 'reviewed' AND (has_post_shuffle OR EXISTS (
    SELECT 1 FROM public.answer_keys ak
    JOIN public.exam_versions ev ON ev.id = ak.version_id
    WHERE ev.session_id = s.id
  )) THEN
    RAISE EXCEPTION 'REVIEW_POST_SHUFFLE_LOCKED' USING ERRCODE = '55000';
  END IF;

  -- 3. Load frozen generation job snapshot
  SELECT * INTO job FROM public.generation_job_snapshots WHERE session_id = s.id;
  IF job.id IS NULL OR job.snapshot_payload IS NULL THEN
    RAISE EXCEPTION 'REVIEW_NO_SNAPSHOT' USING ERRCODE = '55000';
  END IF;

  IF job.n_versions NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: invalid n_versions scope' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(job.snapshot_payload->'confirmed_sources') IS DISTINCT FROM 'array'
     OR jsonb_array_length(job.snapshot_payload->'confirmed_sources') = 0 THEN
    RAISE EXCEPTION 'REVIEW_SOURCE_MISMATCH' USING ERRCODE = '22023';
  END IF;

  n_sources := jsonb_array_length(job.snapshot_payload->'confirmed_sources');
  IF n_sources NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: invalid source count in snapshot' USING ERRCODE = '22023';
  END IF;

  -- 4. Verify confirmation existence & binding
  SELECT * INTO conf_rec FROM public.source_artifact_confirmations
  WHERE confirmation_id = job.confirmation_id AND session_id = s.id;
  IF conf_rec.confirmation_id IS NULL THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: confirmation missing or mismatched' USING ERRCODE = '22023';
  END IF;

  -- Validate frozen source revisions bound to confirmation
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') cs
    WHERE NOT EXISTS (
      SELECT 1 FROM public.source_artifact_revisions sr
      WHERE sr.confirmation_id = job.confirmation_id
        AND sr.source_question_id = (cs->>'source_question_id')::uuid
        AND sr.source_revision_id = (cs->>'source_revision_id')::uuid
    )
  ) THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: frozen source revision not bound to confirmation' USING ERRCODE = '22023';
  END IF;

  -- Validate confirmed_input presence and object type
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') cs
    WHERE cs->'confirmed_input' IS NULL OR jsonb_typeof(cs->'confirmed_input') IS DISTINCT FROM 'object'
  ) THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: missing or invalid confirmed_input in frozen sources' USING ERRCODE = '22023';
  END IF;

  -- Validate confirmed_input matches persisted revision exactly
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') cs
    JOIN public.source_artifact_revisions sr
      ON sr.confirmation_id = job.confirmation_id
     AND sr.source_question_id = (cs->>'source_question_id')::uuid
     AND sr.source_revision_id = (cs->>'source_revision_id')::uuid
    WHERE sr.confirmed_input IS DISTINCT FROM cs->'confirmed_input'
  ) THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: frozen source revision not bound or confirmed_input mismatched' USING ERRCODE = '22023';
  END IF;

  -- Verify source order correspondence if present
  IF job.source_order IS NOT NULL AND jsonb_typeof(job.source_order) = 'array' THEN
    IF (SELECT jsonb_agg((x->>'source_question_id')::text ORDER BY ord)
        FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') WITH ORDINALITY a(x, ord))
       IS DISTINCT FROM job.source_order THEN
      RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: source order mismatch' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Verify unique source IDs and sequential question numbers
  IF EXISTS (
    SELECT (x->>'source_question_id')::uuid
    FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') x
    GROUP BY (x->>'source_question_id')::uuid
    HAVING count(*) > 1
  ) OR EXISTS (
    SELECT (x->>'question_no')::int
    FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') x
    GROUP BY (x->>'question_no')::int
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: duplicate source ID or question_no in frozen sources' USING ERRCODE = '22023';
  END IF;

  -- 5. Build canonical sources list and verify canonical source hash
  FOR src IN
    SELECT
      (x->>'source_question_id')::uuid AS source_question_id,
      (x->>'question_no')::int AS question_no,
      (x->>'source_revision_id')::uuid AS source_revision_id,
      coalesce(x->'confirmed_input'->>'question_text', x->>'content', x->>'raw_content') AS content,
      coalesce(x->'confirmed_input'->'options', x->'options') AS options,
      coalesce(x->'confirmed_input'->>'correct_answer', x->>'correct_key') AS correct_key,
      nullif(coalesce(x->'confirmed_input'->>'solution', x->>'solution_md', ''), '') AS solution_md,
      x->'confirmed_input' AS confirmed_input,
      ord
    FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') WITH ORDINALITY a(x, ord)
    ORDER BY (x->>'question_no')::int, (x->>'source_question_id')::uuid
  LOOP
    idx_seq := idx_seq + 1;
    IF src.question_no IS DISTINCT FROM idx_seq THEN
      RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: non-sequential question_no in frozen sources' USING ERRCODE = '22023';
    END IF;

    IF src.confirmed_input IS NULL OR jsonb_typeof(src.confirmed_input) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: missing or invalid confirmed_input in frozen sources' USING ERRCODE = '22023';
    END IF;

    IF src.confirmed_input->>'id' IS NULL
       OR src.confirmed_input->>'question_text' IS NULL
       OR jsonb_typeof(src.confirmed_input->'options') IS DISTINCT FROM 'array'
       OR src.confirmed_input->>'correct_answer' IS NULL THEN
      RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: malformed confirmed_input fields' USING ERRCODE = '22023';
    END IF;

    -- Normalize options into 4-array [A, B, C, D]
    IF jsonb_typeof(src.options) = 'object' AND src.options ? 'A' AND src.options ? 'B' AND src.options ? 'C' AND src.options ? 'D' THEN
      v_norm_options := jsonb_build_array(src.options->'A', src.options->'B', src.options->'C', src.options->'D');
    ELSIF jsonb_typeof(src.options) = 'array' AND jsonb_array_length(src.options) = 4 THEN
      v_norm_options := src.options;
    ELSE
      RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: invalid source options' USING ERRCODE = '22023';
    END IF;

    IF src.correct_key NOT IN ('A', 'B', 'C', 'D') THEN
      RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: invalid source correct_key' USING ERRCODE = '22023';
    END IF;

    items_canonical := items_canonical || jsonb_build_array(public._generation_source_item(src.confirmed_input));

    sources_json := sources_json || jsonb_build_array(
      jsonb_build_object(
        'source_question_id', src.source_question_id,
        'question_no', src.question_no,
        'source_revision_id', src.source_revision_id,
        'content', src.content,
        'options', v_norm_options,
        'correct_key', src.correct_key,
        'solution_md', src.solution_md
      )
    );
  END LOOP;

  IF jsonb_array_length(items_canonical) <> n_sources THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: canonical items count mismatch' USING ERRCODE = '22023';
  END IF;

  computed_hash := encode(sha256(convert_to(public._generation_json(items_canonical), 'UTF8')), 'hex');
  IF computed_hash IS DISTINCT FROM job.confirmed_source_hash THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: confirmed source hash mismatch' USING ERRCODE = '22023';
  END IF;

  expected_slots := job.n_versions * n_sources;
  is_read_only := (s.status IN ('partial_generated', 'failed'));

  -- 6. Invariant candidate checks (fail-closed)
  IF EXISTS (
    SELECT q.version_id, q.source_question_id
    FROM public.version_questions q
    JOIN public.exam_versions ev ON ev.id = q.version_id
    WHERE ev.session_id = s.id AND q.is_current = true
    GROUP BY q.version_id, q.source_question_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: duplicate current candidate' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.version_questions q
    JOIN public.exam_versions ev ON ev.id = q.version_id
    WHERE ev.session_id = s.id AND q.is_current = true
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') cs
        WHERE (cs->>'source_question_id')::uuid = q.source_question_id
      )
  ) THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: foreign or orphan candidate' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.version_questions q
    JOIN public.exam_versions ev ON ev.id = q.version_id
    WHERE ev.session_id = s.id AND q.is_current = true
      AND ev.version_code NOT IN (
        SELECT (100 + i)::text FROM generate_series(1, job.n_versions) i
      )
  ) THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: current candidate in extra version outside frozen scope' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.version_questions q
    JOIN public.exam_versions ev ON ev.id = q.version_id
    JOIN jsonb_array_elements(job.snapshot_payload->'confirmed_sources') cs
      ON (cs->>'source_question_id')::uuid = q.source_question_id
    WHERE ev.session_id = s.id AND q.is_current = true
      AND q.canonical_question_no IS DISTINCT FROM (cs->>'question_no')::int
  ) THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: canonical_question_no mismatch with frozen source question_no' USING ERRCODE = '22023';
  END IF;

  -- 7. Build Version Matrix & Slots
  FOR v_rec IN
    SELECT idx AS version_index
    FROM generate_series(1, job.n_versions) AS idx
    ORDER BY idx
  LOOP
    v_code := (100 + v_rec.version_index)::text;

    SELECT id INTO v_id
    FROM public.exam_versions
    WHERE session_id = s.id AND version_code = v_code;

    slots_json := '[]'::jsonb;

    FOR src IN
      SELECT
        (x->>'source_question_id')::uuid AS source_question_id,
        (x->>'question_no')::int AS question_no,
        (x->>'source_revision_id')::uuid AS source_revision_id,
        x->>'source_fingerprint' AS source_fingerprint
      FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') x
      ORDER BY (x->>'question_no')::int, (x->>'source_question_id')::uuid
    LOOP
      candidate_json := 'null'::jsonb;

      IF v_id IS NOT NULL THEN
        SELECT * INTO q_rec
        FROM public.version_questions
        WHERE version_id = v_id
          AND source_question_id = src.source_question_id
          AND is_current = true;

        IF q_rec.id IS NOT NULL THEN
          current_slots := current_slots + 1;
          IF q_rec.status = 'approved' THEN
            approved_slots := approved_slots + 1;
          END IF;

          -- Look up target generation result by unique slot
          SELECT * INTO r_rec
          FROM public.generation_target_results
          WHERE session_id = s.id
            AND snapshot_id = job.id
            AND version_index = v_rec.version_index
            AND source_question_id = src.source_question_id;

          -- Evidence linkage check: verify candidate ID and question number
          v_valid_result := (r_rec.id IS NOT NULL
                             AND r_rec.is_success = true
                             AND r_rec.version_question_id = q_rec.id
                             AND r_rec.question_no = src.question_no);

          -- Fallback evidence validation
          IF v_valid_result AND r_rec.result_kind = 'CONFIRMED_SOURCE_FALLBACK' THEN
            IF r_rec.raw_result IS DISTINCT FROM public._generation_fallback_record(
                 job, src.source_question_id, v_rec.version_index, r_rec.request_fingerprint, r_rec.raw_result->>'last_error_code'
               ) THEN
              RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: invalid fallback generation result evidence' USING ERRCODE = '22023';
            END IF;
            IF q_rec.validation_report IS DISTINCT FROM jsonb_build_object(
                 'fallback_source', true,
                 'reason', 'GENERATION_RETRIES_EXHAUSTED',
                 'attempts', 4,
                 'validation_status', 'not_validated',
                 'source_revision_id', src.source_revision_id,
                 'source_fingerprint', src.source_fingerprint,
                 'confirmed_source_hash', job.confirmed_source_hash
               ) THEN
              RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: invalid fallback validation report' USING ERRCODE = '22023';
            END IF;
            IF q_rec.content IS DISTINCT FROM r_rec.raw_result->>'content'
               OR q_rec.canonical_options IS DISTINCT FROM r_rec.raw_result->'options'
               OR q_rec.canonical_correct_key IS DISTINCT FROM r_rec.raw_result->>'correct_key'
               OR q_rec.canonical_solution_md IS DISTINCT FROM r_rec.raw_result->>'solution_md'
               OR NOT coalesce(q_rec.has_warning, false) THEN
              RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: invalid fallback candidate content' USING ERRCODE = '22023';
            END IF;
          END IF;

          -- Read immutable canonical options
          IF jsonb_typeof(q_rec.canonical_options) = 'object'
             AND q_rec.canonical_options ? 'A' AND q_rec.canonical_options ? 'B'
             AND q_rec.canonical_options ? 'C' AND q_rec.canonical_options ? 'D' THEN
            v_norm_options := jsonb_build_array(
              q_rec.canonical_options->'A',
              q_rec.canonical_options->'B',
              q_rec.canonical_options->'C',
              q_rec.canonical_options->'D'
            );
          ELSIF jsonb_typeof(q_rec.canonical_options) = 'array' AND jsonb_array_length(q_rec.canonical_options) = 4 THEN
            v_norm_options := q_rec.canonical_options;
          ELSE
            RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: invalid candidate canonical options' USING ERRCODE = '22023';
          END IF;

          -- Validation Report & Source Precedence
          IF q_rec.validation_report IS NOT NULL
             AND jsonb_typeof(q_rec.validation_report) = 'object'
             AND q_rec.validation_report <> '{}'::jsonb THEN
            v_val_report := q_rec.validation_report;
            v_val_source := 'version_question';
          ELSIF v_valid_result
                AND r_rec.raw_result->'validation' IS NOT NULL
                AND jsonb_typeof(r_rec.raw_result->'validation') = 'object'
                AND r_rec.raw_result->'validation' <> '{}'::jsonb THEN
            v_val_report := r_rec.raw_result->'validation';
            v_val_source := 'generation_result';
          ELSE
            v_val_report := NULL;
            v_val_source := 'unavailable';
          END IF;

          -- Provenance Origin Precedence (with authoritative confirmed_source_fallback)
          IF q_rec.regenerated_from_id IS NOT NULL THEN
            v_origin := 'regenerated';
          ELSIF coalesce(q_rec.is_reverted, false) THEN
            v_origin := 'reverted';
          ELSIF v_valid_result THEN
            IF r_rec.result_kind = 'ORIGINAL_CLONE' THEN
              v_origin := 'original_clone';
            ELSIF r_rec.result_kind = 'AI_RESULT' THEN
              v_origin := 'ai_generated';
            ELSIF r_rec.result_kind = 'CONFIRMED_SOURCE_FALLBACK' THEN
              v_origin := 'confirmed_source_fallback';
            ELSE
              v_origin := 'unknown';
            END IF;
          ELSE
            v_origin := 'unknown';
          END IF;

          candidate_json := jsonb_build_object(
            'candidate_id', q_rec.id,
            'status', q_rec.status,
            'content', q_rec.content,
            'options', v_norm_options,
            'correct_key', q_rec.canonical_correct_key,
            'solution_md', nullif(coalesce(q_rec.canonical_solution_md, ''), ''),
            'has_warning', coalesce(q_rec.has_warning, false),
            'validation_report', CASE WHEN v_val_report IS NULL THEN 'null'::jsonb ELSE v_val_report END,
            'validation_source', v_val_source,
            'origin', v_origin,
            'is_reverted', coalesce(q_rec.is_reverted, false),
            'updated_at', to_char(q_rec.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
          );
        END IF;
      END IF;

      slots_json := slots_json || jsonb_build_array(
        jsonb_build_object(
          'source_question_id', src.source_question_id,
          'question_no', src.question_no,
          'candidate', candidate_json
        )
      );
    END LOOP;

    versions_json := versions_json || jsonb_build_array(
      jsonb_build_object(
        'version_index', v_rec.version_index,
        'version_code', v_code,
        'version_id', v_id,
        'slots', slots_json
      )
    );
  END LOOP;

  missing_slots := expected_slots - current_slots;

  -- 8. Authoritative review progress consensus
  BEGIN
    auth_prog := public._review_progress(s.id);
  EXCEPTION
    WHEN SQLSTATE '22023' THEN
      RAISE;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'REVIEW_PROGRESS_UNAVAILABLE' USING ERRCODE = '55000';
  END;

  IF auth_prog IS NULL
     OR (auth_prog->>'expected_slots')::int <> expected_slots
     OR (auth_prog->>'current_slots')::int <> current_slots
     OR (auth_prog->>'approved_slots')::int <> approved_slots
     OR (auth_prog->>'missing_slots')::int <> missing_slots THEN
    RAISE EXCEPTION 'REVIEW_INVARIANT_VIOLATION: progress mismatch with authoritative review state' USING ERRCODE = '22023';
  END IF;

  is_ready := coalesce((auth_prog->>'ready')::boolean, false);

  -- 9. Canonical response payload
  response_without_token := jsonb_build_object(
    'session_id', s.id,
    'session_status', s.status,
    'read_only', is_read_only,
    'confirmation_id', job.confirmation_id,
    'job_snapshot_id', job.id,
    'confirmed_source_hash', job.confirmed_source_hash,
    'progress', jsonb_build_object(
      'expected_slots', expected_slots,
      'current_slots', current_slots,
      'approved_slots', approved_slots,
      'missing_slots', missing_slots,
      'ready', is_ready
    ),
    'sources', sources_json,
    'versions', versions_json
  );

  -- 10. Deterministic Freshness Token
  freshness_token := encode(sha256(convert_to(response_without_token::text, 'UTF8')), 'hex');

  RETURN response_without_token || jsonb_build_object('freshness_token', freshness_token);
END;
$$;

REVOKE ALL ON FUNCTION public._review_current_snapshot_base(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_review_current_snapshot(p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE snapshot jsonb; job public.generation_job_snapshots; mode text; policies jsonb; versions jsonb;
  focus public.generation_focus;
BEGIN
  snapshot := public._review_current_snapshot_base(p_session_id) - 'freshness_token';
  SELECT * INTO STRICT job FROM public.generation_job_snapshots
    WHERE session_id = p_session_id AND id = (snapshot->>'job_snapshot_id')::uuid;
  mode := public._review_job_mode(job);
  IF snapshot->>'session_status' = 'generating' THEN
    SELECT * INTO focus FROM public.generation_focus WHERE snapshot_id = job.id;
  END IF;
  SELECT jsonb_object_agg(source->>'source_question_id',
    public._review_slot_policy(job, (source->>'source_question_id')::uuid)->'result_kind')
  INTO policies FROM jsonb_array_elements(snapshot->'sources') AS src(source);

  SELECT jsonb_agg(version || jsonb_build_object('slots', (
    SELECT jsonb_agg(slot || jsonb_build_object('result_kind', policies->(slot->>'source_question_id')) ||
      CASE WHEN focus.snapshot_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(
        'generation_state', CASE
          WHEN slot->'candidate' <> 'null'::jsonb THEN 'done'
          WHEN focus.lease_until > statement_timestamp()
            AND focus.dispatch_source_id::text = slot->>'source_question_id'
            AND (version->>'version_index')::int = ANY(focus.dispatch_versions) THEN 'generating'
          WHEN EXISTS (
            SELECT 1 FROM public.generation_lazy_attempts a
            WHERE a.snapshot_id = job.id AND a.source_question_id::text = slot->>'source_question_id'
              AND a.version_index = (version->>'version_index')::int AND a.blocked
          ) OR EXISTS (
            SELECT 1 FROM public.generation_target_results r
            WHERE r.snapshot_id = job.id AND r.source_question_id::text = slot->>'source_question_id'
              AND r.version_index = (version->>'version_index')::int AND NOT r.is_success
              AND NOT EXISTS (
                SELECT 1 FROM public.generation_lazy_attempts a
                WHERE a.snapshot_id = r.snapshot_id AND a.source_question_id = r.source_question_id
                  AND a.version_index = r.version_index AND NOT a.blocked
              )
          ) THEN 'failed'
          ELSE 'waiting'
        END
      ) END ORDER BY si)
    FROM jsonb_array_elements(version->'slots') WITH ORDINALITY AS s(slot, si)
  )) ORDER BY vi) INTO versions
  FROM jsonb_array_elements(snapshot->'versions') WITH ORDINALITY AS v(version, vi);

  snapshot := snapshot || jsonb_build_object('generation_mode', mode, 'versions', versions);
  IF focus.snapshot_id IS NOT NULL THEN
    snapshot := snapshot || jsonb_build_object(
      'generation_focus', public._generation_focus_json(focus, jsonb_array_length(job.source_order))
    );
  END IF;
  RETURN snapshot || jsonb_build_object('freshness_token',
    encode(sha256(convert_to(snapshot::text, 'UTF8')), 'hex'));
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
