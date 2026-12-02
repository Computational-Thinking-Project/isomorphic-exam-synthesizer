BEGIN;

-- A row opts a frozen job into lazy scheduling. The session row is always
-- locked first. active_job_id fences the existing quota and result writers.
CREATE TABLE IF NOT EXISTS public.generation_focus (
  snapshot_id uuid PRIMARY KEY REFERENCES public.generation_job_snapshots(id) ON DELETE CASCADE,
  source_position integer NOT NULL DEFAULT 1 CHECK (source_position BETWEEN 1 AND 20),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  lease_until timestamptz,
  dispatch_source_id uuid,
  dispatch_versions integer[] NOT NULL DEFAULT '{}'
);
ALTER TABLE public.generation_focus ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.generation_focus FROM PUBLIC, anon, authenticated, service_role;

-- An unsettled reservation blocks automatic replay after process death.
-- A batch shares one reservation ID across its requested variants.
CREATE TABLE IF NOT EXISTS public.generation_lazy_attempts (
  snapshot_id uuid NOT NULL REFERENCES public.generation_focus(snapshot_id) ON DELETE CASCADE,
  source_question_id uuid NOT NULL,
  version_index integer NOT NULL CHECK (version_index BETWEEN 1 AND 4),
  attempt_id uuid NOT NULL,
  job_token uuid NOT NULL,
  blocked boolean NOT NULL DEFAULT true,
  PRIMARY KEY (snapshot_id, source_question_id, version_index)
);
ALTER TABLE public.generation_lazy_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.generation_lazy_attempts FROM PUBLIC, anon, authenticated, service_role;

-- A historical initial result still counts after an authenticated Review RPC
-- replaces its candidate. Keep the original candidate and immutable payload
-- checks, and walk only same-slot links written by the Review transaction.
CREATE OR REPLACE FUNCTION public._lazy_has_current_descendant(
  p_session_id uuid, p_original public.version_questions
) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  WITH RECURSIVE candidates(id, is_current) AS (
    SELECT p_original.id, p_original.is_current
    UNION
    SELECT child.id, child.is_current
    FROM candidates parent
    JOIN public.review_logs log ON log.session_id = p_session_id
      AND log.regenerated_from_id = parent.id AND log.action_type IN ('REJECT', 'REVERT')
    JOIN public.version_questions child ON child.id = log.version_question_id
      AND child.version_id = p_original.version_id
      AND child.source_question_id = p_original.source_question_id
      AND child.canonical_question_no = p_original.canonical_question_no
  )
  SELECT EXISTS (SELECT 1 FROM candidates WHERE is_current);
$$;

REVOKE ALL ON FUNCTION public._lazy_has_current_descendant(uuid, public.version_questions)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public._generation_committed(p_session_id uuid, p_snapshot_id uuid)
RETURNS SETOF public.generation_target_results
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT r.* FROM public.generation_target_results r
  JOIN public.generation_job_snapshots j ON j.id = r.snapshot_id AND j.session_id = r.session_id
  JOIN public.version_questions q ON q.id = r.version_question_id
  JOIN public.exam_versions v ON v.id = q.version_id AND v.session_id = r.session_id AND v.version_code = (100 + r.version_index)::text
  CROSS JOIN LATERAL jsonb_array_elements(j.snapshot_payload->'confirmed_sources') src
  CROSS JOIN LATERAL (SELECT CASE r.result_kind
    WHEN 'ORIGINAL_CLONE' THEN
      jsonb_build_object('question_text', r.raw_result->'content', 'options', r.raw_result->'options',
        'correct_key', r.raw_result->'correct_key', 'solution_md', r.raw_result->'solution_md', 'has_warning', false)
    WHEN 'CONFIRMED_SOURCE_FALLBACK' THEN
      jsonb_build_object('question_text', r.raw_result->'content', 'options', r.raw_result->'options',
        'correct_key', r.raw_result->'correct_key', 'solution_md', r.raw_result->'solution_md', 'has_warning', true)
    ELSE r.raw_result->'candidate' END c) payload
  LEFT JOIN public.generation_focus f ON f.snapshot_id = j.id
  WHERE r.session_id = p_session_id AND r.snapshot_id = p_snapshot_id AND r.is_success
  AND (q.is_current OR (f.snapshot_id IS NOT NULL AND public._lazy_has_current_descendant(r.session_id, q)))
  AND r.version_index BETWEEN 1 AND j.n_versions AND src->>'source_question_id' = r.source_question_id::text
  AND r.question_no = (src->>'question_no')::int AND q.source_question_id = r.source_question_id
  AND q.question_no = r.question_no AND q.canonical_question_no = r.question_no
  AND q.content IS NOT DISTINCT FROM payload.c->>'question_text'
  AND q.options IS NOT DISTINCT FROM payload.c->'options' AND q.canonical_options IS NOT DISTINCT FROM q.options
  AND q.correct_key IS NOT DISTINCT FROM payload.c->>'correct_key' AND q.canonical_correct_key IS NOT DISTINCT FROM q.correct_key
  AND q.solution_md IS NOT DISTINCT FROM payload.c->>'solution_md' AND q.canonical_solution_md IS NOT DISTINCT FROM q.solution_md
  AND q.has_warning IS NOT DISTINCT FROM (payload.c->>'has_warning')::boolean
  AND (
    -- Original Clone branch
    (public._generation_is_clone(j,r.source_question_id) AND r.result_kind = 'ORIGINAL_CLONE'
     AND r.error_code IS NULL AND r.attempts = 0 AND r.clone_fingerprint IS NOT NULL AND r.request_fingerprint IS NULL)
    OR
    -- AI job branch
    (NOT public._generation_is_clone(j,r.source_question_id) AND (
      (r.result_kind = 'AI_RESULT' AND r.error_code IS NULL AND r.clone_fingerprint IS NULL AND r.request_fingerprint IS NOT NULL)
      OR
      (r.result_kind = 'CONFIRMED_SOURCE_FALLBACK'
       AND r.error_code = 'GENERATION_RETRIES_EXHAUSTED' AND r.attempts = 4
       AND r.clone_fingerprint IS NULL AND r.request_fingerprint IS NOT NULL
       AND (q.status IN ('pending_review', 'approved') OR f.snapshot_id IS NOT NULL)
       AND q.validation_report = jsonb_build_object(
         'fallback_source', true,
         'reason', 'GENERATION_RETRIES_EXHAUSTED',
         'attempts', 4,
         'validation_status', 'not_validated',
         'source_revision_id', (src->>'source_revision_id')::uuid,
         'source_fingerprint', src->>'source_fingerprint',
         'confirmed_source_hash', j.confirmed_source_hash
       )
       AND r.raw_result = public._generation_fallback_record(j, r.source_question_id, r.version_index, r.request_fingerprint, r.raw_result->>'last_error_code')
      )
    ))
  );
$$;

CREATE OR REPLACE FUNCTION public._generation_focus_json(
  p_focus public.generation_focus, p_size integer
) RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT jsonb_build_object(
    'snapshot_id', p_focus.snapshot_id, 'source_position', p_focus.source_position,
    'revision', p_focus.revision, 'window_end', least(p_focus.source_position + 3, p_size),
    'lease_active', coalesce(p_focus.lease_until > statement_timestamp(), false)
  );
$$;

CREATE OR REPLACE FUNCTION public.start_lazy_generation(p_session_id uuid, p_owner_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.exam_sessions; j public.generation_job_snapshots; f public.generation_focus; claim jsonb;
BEGIN
  IF public.current_role() <> 'service_role' THEN
    RAISE EXCEPTION 'Worker only' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO STRICT s FROM public.exam_sessions WHERE id = p_session_id FOR UPDATE;
  IF p_owner_id IS DISTINCT FROM s.user_id THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO j FROM public.generation_job_snapshots WHERE session_id = s.id;
  IF j.id IS NOT NULL THEN
    SELECT * INTO f FROM public.generation_focus WHERE snapshot_id = j.id;
    IF FOUND AND s.status = 'generating' AND s.approved_at IS NULL THEN
      RETURN public._generation_focus_json(f, jsonb_array_length(j.source_order));
    END IF;
    RETURN NULL;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.generation_configs WHERE session_id = s.id AND generation_mode = 'shuffle_only'
  ) OR NOT EXISTS (SELECT 1 FROM public.source_artifact_confirmations WHERE session_id = s.id) THEN
    RETURN NULL;
  END IF;
  claim := public.claim_generation_job(s.id, false);
  SELECT * INTO STRICT j FROM public.generation_job_snapshots WHERE id = (claim->>'snapshot_id')::uuid;
  IF public._generation_job_mode(j) <> 'ai_generation' THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: lazy generation requires AI mode' USING ERRCODE = '55006';
  END IF;
  INSERT INTO public.generation_focus (snapshot_id) VALUES (j.id) RETURNING * INTO f;
  RETURN public._generation_focus_json(f, jsonb_array_length(j.source_order));
END;
$$;

CREATE OR REPLACE FUNCTION public.set_generation_focus(
  p_session_id uuid, p_snapshot_id uuid, p_source_position integer, p_expected_revision integer,
  p_retry boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.exam_sessions; j public.generation_job_snapshots; f public.generation_focus;
  size integer; target uuid;
BEGIN
  SELECT * INTO STRICT s FROM public.exam_sessions WHERE id = p_session_id FOR UPDATE;
  IF auth.uid() IS DISTINCT FROM s.user_id THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO j FROM public.generation_job_snapshots WHERE session_id = s.id;
  IF j.id IS NULL OR j.id IS DISTINCT FROM p_snapshot_id OR s.status NOT IN ('generating', 'generated', 'reviewed')
     OR s.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: focus does not match an open job' USING ERRCODE = '55006';
  END IF;
  SELECT * INTO STRICT f FROM public.generation_focus WHERE snapshot_id = j.id;
  size := jsonb_array_length(j.source_order);
  IF p_source_position IS NULL OR p_source_position NOT BETWEEN 1 AND size
     OR p_expected_revision IS NULL OR p_expected_revision < 0 THEN
    RAISE EXCEPTION 'ERR_INVALID_GENERATION_FOCUS' USING ERRCODE = '22023';
  END IF;
  -- The last batch can finish between the user's click and this transaction.
  IF s.status IN ('generated', 'reviewed') THEN
    RETURN public._generation_focus_json(f, size)
      || jsonb_build_object('conflict', false, 'generation_complete', true);
  END IF;
  IF p_expected_revision IS DISTINCT FROM f.revision THEN
    RETURN public._generation_focus_json(f, size) || jsonb_build_object('conflict', true);
  END IF;
  IF p_retry THEN
    target := (j.snapshot_payload->'confirmed_sources'->(p_source_position - 1)->>'source_question_id')::uuid;
    IF p_source_position <> f.source_position THEN
      RAISE EXCEPTION 'ERR_INVALID_GENERATION_FOCUS' USING ERRCODE = '22023';
    END IF;
    IF f.lease_until > clock_timestamp() AND f.dispatch_source_id = target THEN
      RETURN public._generation_focus_json(f, size) || jsonb_build_object('conflict', false);
    END IF;
    INSERT INTO public.generation_lazy_attempts (
      snapshot_id, source_question_id, version_index, attempt_id, job_token, blocked
    )
    SELECT j.id, target, r.version_index, gen_random_uuid(), r.job_token, false
    FROM public.generation_target_results r
    WHERE r.snapshot_id = j.id AND r.source_question_id = target AND NOT r.is_success
    ON CONFLICT (snapshot_id, source_question_id, version_index) DO NOTHING;
    UPDATE public.generation_lazy_attempts a SET blocked = false
    WHERE a.snapshot_id = j.id AND a.source_question_id = target
      AND NOT EXISTS (
        SELECT 1 FROM public.generation_target_results r
        WHERE r.snapshot_id = j.id AND r.source_question_id = target
          AND r.version_index = a.version_index AND r.is_success
      );
  END IF;
  IF p_retry OR p_source_position <> f.source_position THEN
    UPDATE public.generation_focus SET source_position = p_source_position, revision = revision + 1
    WHERE snapshot_id = j.id RETURNING * INTO f;
  END IF;
  RETURN public._generation_focus_json(f, size) || jsonb_build_object('conflict', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_generation_focus(p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.exam_sessions; j public.generation_job_snapshots; f public.generation_focus;
BEGIN
  SELECT * INTO STRICT s FROM public.exam_sessions WHERE id = p_session_id FOR SHARE;
  IF public.current_role() <> 'service_role' AND auth.uid() IS DISTINCT FROM s.user_id THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO j FROM public.generation_job_snapshots WHERE session_id = s.id;
  SELECT * INTO f FROM public.generation_focus WHERE snapshot_id = j.id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN public._generation_focus_json(f, jsonb_array_length(j.source_order));
END;
$$;

CREATE OR REPLACE FUNCTION public.acquire_lazy_generation(p_session_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.exam_sessions; f public.generation_focus; token uuid;
BEGIN
  IF public.current_role() <> 'service_role' THEN
    RAISE EXCEPTION 'Worker only' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO STRICT s FROM public.exam_sessions WHERE id = p_session_id FOR UPDATE;
  SELECT focus.* INTO f FROM public.generation_focus focus
  JOIN public.generation_job_snapshots j ON j.id = focus.snapshot_id WHERE j.session_id = s.id;
  IF NOT FOUND OR s.status <> 'generating' OR s.approved_at IS NOT NULL
     OR f.lease_until > clock_timestamp() THEN
    RETURN NULL;
  END IF;
  token := gen_random_uuid();
  UPDATE public.exam_sessions SET active_job_id = token WHERE id = s.id;
  UPDATE public.generation_focus SET lease_until = clock_timestamp() + interval '11 minutes',
    dispatch_source_id = NULL, dispatch_versions = '{}'
  WHERE snapshot_id = f.snapshot_id;
  RETURN token;
END;
$$;

CREATE OR REPLACE FUNCTION public.load_lazy_generation(p_session_id uuid, p_job_token uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.exam_sessions; j public.generation_job_snapshots; f public.generation_focus; loaded jsonb;
BEGIN
  SELECT * INTO STRICT s FROM public.exam_sessions WHERE id = p_session_id FOR SHARE;
  IF public.current_role() <> 'service_role' AND auth.uid() IS DISTINCT FROM s.user_id THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO j FROM public.generation_job_snapshots WHERE session_id = s.id;
  SELECT * INTO f FROM public.generation_focus WHERE snapshot_id = j.id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF p_job_token IS NOT NULL AND (
    public.current_role() <> 'service_role' OR s.active_job_id IS DISTINCT FROM p_job_token
    OR f.lease_until IS NULL OR f.lease_until <= clock_timestamp()
  ) THEN
    RAISE EXCEPTION 'Fencing token mismatch' USING ERRCODE = '55006';
  END IF;
  loaded := public.load_generation_completed_results(s.id);
  RETURN loaded || jsonb_build_object(
    'focus', public._generation_focus_json(f, jsonb_array_length(j.source_order)),
    'dispatched_source_id', CASE WHEN f.lease_until > statement_timestamp() THEN f.dispatch_source_id END,
    'dispatched_versions', CASE WHEN f.lease_until > statement_timestamp() THEN f.dispatch_versions ELSE '{}' END,
    'attempt_slots', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'source_id', a.source_question_id, 'version_index', a.version_index, 'blocked', a.blocked
      )) FROM public.generation_lazy_attempts a WHERE a.snapshot_id = j.id
    ), '[]'::jsonb),
    'session_status', s.status, 'gemini_call_count', s.gemini_call_count
  );
END;
$$;

-- The window is rechecked under the same lock as focus changes. Distinguish
-- an idle window from an interrupted job and fence expired workers.
CREATE OR REPLACE FUNCTION public.next_lazy_generation_source(p_session_id uuid, p_job_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.exam_sessions; j public.generation_job_snapshots; f public.generation_focus;
  next_source uuid; next_versions integer[];
BEGIN
  IF public.current_role() <> 'service_role' THEN
    RAISE EXCEPTION 'Worker only' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO STRICT s FROM public.exam_sessions WHERE id = p_session_id FOR UPDATE;
  SELECT * INTO STRICT j FROM public.generation_job_snapshots WHERE session_id = s.id;
  SELECT * INTO STRICT f FROM public.generation_focus WHERE snapshot_id = j.id;
  IF s.status <> 'generating' OR p_job_token IS NULL OR s.active_job_id IS DISTINCT FROM p_job_token
     OR f.lease_until IS NULL OR f.lease_until <= clock_timestamp() THEN
    RAISE EXCEPTION 'Fencing token mismatch' USING ERRCODE = '55006';
  END IF;

  SELECT (src->>'source_question_id')::uuid, array_agg(ver ORDER BY ver)
  INTO next_source, next_versions
  FROM jsonb_array_elements(j.snapshot_payload->'confirmed_sources') WITH ORDINALITY AS sources(src, position)
  CROSS JOIN generate_series(1, j.n_versions) AS ver
  WHERE position BETWEEN f.source_position AND f.source_position + 3
    AND NOT EXISTS (
      SELECT 1 FROM public.generation_target_results r
      WHERE r.snapshot_id = j.id AND r.source_question_id = (src->>'source_question_id')::uuid
        AND r.version_index = ver
        AND (r.is_success OR NOT EXISTS (
          SELECT 1 FROM public.generation_lazy_attempts retry
          WHERE retry.snapshot_id = r.snapshot_id AND retry.source_question_id = r.source_question_id
            AND retry.version_index = r.version_index AND NOT retry.blocked
        ))
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.generation_lazy_attempts a
      WHERE a.snapshot_id = j.id AND a.source_question_id = (src->>'source_question_id')::uuid
        AND a.version_index = ver AND a.blocked
    )
  GROUP BY position, src ORDER BY position LIMIT 1;

  IF next_source IS NULL THEN
    UPDATE public.generation_focus SET lease_until = NULL, dispatch_source_id = NULL, dispatch_versions = '{}'
    WHERE snapshot_id = j.id;
    IF (SELECT count(*) FROM public._generation_committed(s.id, j.id))
       = j.n_versions * jsonb_array_length(j.source_order) THEN
      UPDATE public.exam_sessions SET
        status = CASE WHEN (public._review_progress(s.id)->>'ready')::boolean
          THEN 'reviewed'::public.session_status ELSE 'generated'::public.session_status END,
        active_job_id = NULL
      WHERE id = s.id AND approved_at IS NULL;
    ELSE
      -- The existing CHECK requires a token while generating. Rotate it so
      -- no released worker can write during idle time.
      UPDATE public.exam_sessions SET active_job_id = gen_random_uuid() WHERE id = s.id;
    END IF;
    RETURN NULL;
  END IF;
  UPDATE public.generation_focus SET dispatch_source_id = next_source, dispatch_versions = next_versions
  WHERE snapshot_id = j.id;
  RETURN jsonb_build_object('source_question_id', next_source, 'version_indices', next_versions);
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_lazy_generation_call(
  p_session_id uuid, p_job_token uuid, p_source_id uuid, p_versions integer[]
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.exam_sessions; j public.generation_job_snapshots; f public.generation_focus;
  attempt uuid := gen_random_uuid(); quota jsonb;
BEGIN
  IF public.current_role() <> 'service_role' THEN
    RAISE EXCEPTION 'Worker only' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO STRICT s FROM public.exam_sessions WHERE id = p_session_id FOR UPDATE;
  SELECT * INTO STRICT j FROM public.generation_job_snapshots WHERE session_id = s.id;
  SELECT * INTO STRICT f FROM public.generation_focus WHERE snapshot_id = j.id;
  IF s.active_job_id IS DISTINCT FROM p_job_token OR p_job_token IS NULL
     OR f.lease_until IS NULL OR f.lease_until <= clock_timestamp()
     OR f.dispatch_source_id IS DISTINCT FROM p_source_id
     OR coalesce(cardinality(p_versions), 0) = 0 OR NOT p_versions <@ f.dispatch_versions
     OR public._generation_is_clone(j, p_source_id)
     OR EXISTS (
       SELECT 1 FROM public.generation_target_results r
       WHERE r.snapshot_id = j.id AND r.source_question_id = p_source_id
         AND r.version_index = ANY(p_versions) AND r.is_success
     ) THEN
    RAISE EXCEPTION 'Fencing token or dispatch mismatch' USING ERRCODE = '55006';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(j.snapshot_payload->'confirmed_sources') WITH ORDINALITY AS src(value, position)
    WHERE src.position BETWEEN f.source_position AND f.source_position + 3
      AND src.value->>'source_question_id' = p_source_id::text
  ) THEN
    RETURN NULL;
  END IF;
  quota := public.reserve_generation_quota(s.id, 1, p_job_token);
  INSERT INTO public.generation_lazy_attempts (snapshot_id, source_question_id, version_index, attempt_id, job_token)
  SELECT j.id, p_source_id, ver, attempt, p_job_token FROM unnest(p_versions) AS ver
  ON CONFLICT (snapshot_id, source_question_id, version_index) DO UPDATE
  SET attempt_id = EXCLUDED.attempt_id, job_token = EXCLUDED.job_token, blocked = true;
  RETURN quota || jsonb_build_object('attempt_id', attempt);
END;
$$;

CREATE OR REPLACE FUNCTION public.release_lazy_generation(p_session_id uuid, p_job_token uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.exam_sessions;
BEGIN
  IF public.current_role() <> 'service_role' THEN
    RAISE EXCEPTION 'Worker only' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO STRICT s FROM public.exam_sessions WHERE id = p_session_id FOR UPDATE;
  IF p_job_token IS NULL OR s.active_job_id IS DISTINCT FROM p_job_token THEN
    RETURN;
  END IF;
  UPDATE public.generation_focus f SET lease_until = NULL, dispatch_source_id = NULL, dispatch_versions = '{}'
  FROM public.generation_job_snapshots j WHERE j.session_id = s.id AND f.snapshot_id = j.id;
  IF FOUND THEN
    UPDATE public.exam_sessions SET active_job_id = gen_random_uuid() WHERE id = s.id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public._assert_lazy_writer(
  p_session_id uuid, p_job_token uuid, p_source_id uuid, p_version integer
) RETURNS public.generation_focus
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.exam_sessions; f public.generation_focus;
BEGIN
  IF public.current_role() <> 'service_role' THEN
    RAISE EXCEPTION 'Worker only' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO STRICT s FROM public.exam_sessions WHERE id = p_session_id FOR UPDATE;
  SELECT focus.* INTO STRICT f FROM public.generation_focus focus
  JOIN public.generation_job_snapshots j ON j.id = focus.snapshot_id WHERE j.session_id = s.id;
  IF s.status <> 'generating' OR s.approved_at IS NOT NULL
     OR p_job_token IS NULL OR s.active_job_id IS DISTINCT FROM p_job_token
     OR f.lease_until IS NULL OR f.lease_until <= clock_timestamp()
     OR p_source_id IS NULL OR f.dispatch_source_id IS DISTINCT FROM p_source_id
     OR p_version IS NULL OR NOT p_version = ANY(f.dispatch_versions) THEN
    RAISE EXCEPTION 'Fencing token or dispatch mismatch' USING ERRCODE = '55006';
  END IF;
  RETURN f;
END;
$$;

CREATE OR REPLACE FUNCTION public.persist_lazy_generation_result(
  p_session_id uuid, p_job_token uuid, p_version_index integer, p_source_question_id uuid,
  p_question_no integer, p_is_success boolean, p_error_code text, p_attempts integer,
  p_seed integer, p_request_fingerprint text, p_raw_result jsonb, p_content text,
  p_options jsonb, p_correct_key text, p_solution_md text, p_has_warning boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE f public.generation_focus; receipt jsonb;
BEGIN
  f := public._assert_lazy_writer(p_session_id, p_job_token, p_source_question_id, p_version_index);
  receipt := public.persist_generation_result(
    p_session_id, p_job_token, p_version_index, p_source_question_id, p_question_no,
    p_is_success, p_error_code, p_attempts, p_seed, p_request_fingerprint, p_raw_result,
    p_content, p_options, p_correct_key, p_solution_md, p_has_warning
  );
  UPDATE public.generation_lazy_attempts SET blocked = NOT p_is_success
  WHERE snapshot_id = f.snapshot_id AND source_question_id = p_source_question_id
    AND version_index = p_version_index;
  RETURN receipt;
END;
$$;

CREATE OR REPLACE FUNCTION public.persist_lazy_generation_clone(
  p_session_id uuid, p_job_token uuid, p_clone_record jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE f public.generation_focus; source_id uuid := (p_clone_record->>'source_question_id')::uuid;
BEGIN
  f := public._assert_lazy_writer(p_session_id, p_job_token, source_id, (p_clone_record->>'version_index')::int);
  IF NOT EXISTS (
    SELECT 1 FROM public.generation_job_snapshots j
    CROSS JOIN LATERAL jsonb_array_elements(j.snapshot_payload->'confirmed_sources') WITH ORDINALITY AS src(value, position)
    WHERE j.id = f.snapshot_id AND src.position BETWEEN f.source_position AND f.source_position + 3
      AND src.value->>'source_question_id' = source_id::text
  ) THEN
    RETURN jsonb_build_object('deferred', true);
  END IF;
  RETURN public.persist_generation_clone(p_session_id, p_job_token, p_clone_record);
END;
$$;

REVOKE ALL ON FUNCTION public._generation_focus_json(public.generation_focus, integer),
  public.start_lazy_generation(uuid, uuid), public.set_generation_focus(uuid, uuid, integer, integer, boolean),
  public.get_generation_focus(uuid),
  public.acquire_lazy_generation(uuid), public.next_lazy_generation_source(uuid, uuid),
  public.load_lazy_generation(uuid, uuid),
  public.reserve_lazy_generation_call(uuid, uuid, uuid, integer[]),
  public.release_lazy_generation(uuid, uuid), public._assert_lazy_writer(uuid, uuid, uuid, integer),
  public.persist_lazy_generation_result(uuid, uuid, integer, uuid, integer, boolean, text, integer,
    integer, text, jsonb, text, jsonb, text, text, boolean),
  public.persist_lazy_generation_clone(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_generation_focus(uuid, uuid, integer, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_generation_focus(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.load_lazy_generation(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.start_lazy_generation(uuid, uuid), public.acquire_lazy_generation(uuid),
  public.next_lazy_generation_source(uuid, uuid),
  public.reserve_lazy_generation_call(uuid, uuid, uuid, integer[]),
  public.release_lazy_generation(uuid, uuid),
  public.persist_lazy_generation_result(uuid, uuid, integer, uuid, integer, boolean, text, integer,
    integer, text, jsonb, text, jsonb, text, text, boolean),
  public.persist_lazy_generation_clone(uuid, uuid, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';

CREATE OR REPLACE FUNCTION public._generation_uses_focus(p_session_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.generation_job_snapshots j
    JOIN public.generation_focus f ON f.snapshot_id = j.id
    WHERE j.session_id = p_session_id
  );
$$;
REVOKE ALL ON FUNCTION public._generation_uses_focus(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Lazy leases recover when the client wakes the stored window. The legacy
-- scanner must not fail a lazy session, including one waiting idle for a read.

CREATE OR REPLACE FUNCTION public.list_stale_generation_jobs(
  p_cutoff_seconds integer DEFAULT 720,
  p_limit integer DEFAULT 50,
  p_after_activity_at timestamptz DEFAULT NULL,
  p_after_session_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_scan_as_of timestamptz := clock_timestamp();
  v_cutoff_bound timestamptz;
  v_items jsonb := '[]'::jsonb;
  v_next_cursor jsonb := NULL;
  v_has_more boolean := FALSE;
  v_count int := 0;
  r record;
BEGIN
  IF public.current_role() != 'service_role' THEN
    RAISE EXCEPTION 'list_stale_generation_jobs is restricted to service_role' USING ERRCODE = '42501';
  END IF;

  IF p_cutoff_seconds IS NULL OR p_cutoff_seconds <= 0 THEN
    RAISE EXCEPTION 'p_cutoff_seconds must be positive (got %)', p_cutoff_seconds USING ERRCODE = '22023';
  END IF;

  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
    RAISE EXCEPTION 'p_limit must be between 1 and 100 (got %)', p_limit USING ERRCODE = '22023';
  END IF;

  IF (p_after_activity_at IS NULL AND p_after_session_id IS NOT NULL)
     OR (p_after_activity_at IS NOT NULL AND p_after_session_id IS NULL) THEN
    RAISE EXCEPTION 'Cursor components must be both provided or both NULL' USING ERRCODE = '22023';
  END IF;

  v_cutoff_bound := v_scan_as_of - make_interval(secs => p_cutoff_seconds);

  FOR r IN
    SELECT id AS session_id, active_job_id, generation_last_activity_at
    FROM public.exam_sessions
    WHERE status = 'generating'
      AND NOT public._generation_uses_focus(exam_sessions.id)
      AND active_job_id IS NOT NULL
      AND generation_last_activity_at IS NOT NULL
      AND generation_last_activity_at < v_cutoff_bound
      AND (
        p_after_activity_at IS NULL
        OR (generation_last_activity_at > p_after_activity_at)
        OR (generation_last_activity_at = p_after_activity_at AND id > p_after_session_id)
      )
    ORDER BY generation_last_activity_at ASC, id ASC
    LIMIT (p_limit + 1)
  LOOP
    v_count := v_count + 1;
    IF v_count <= p_limit THEN
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'session_id', r.session_id,
        'job_token', r.active_job_id,
        'last_activity_at', r.generation_last_activity_at
      ));
    ELSE
      v_has_more := TRUE;
    END IF;
  END LOOP;

  IF v_has_more THEN
    v_next_cursor := jsonb_build_object(
      'last_activity_at', (v_items->(p_limit - 1))->>'last_activity_at',
      'session_id', (v_items->(p_limit - 1))->>'session_id'
    );
  END IF;

  RETURN jsonb_build_object(
    'scan_as_of', v_scan_as_of,
    'cutoff_seconds', p_cutoff_seconds,
    'items', v_items,
    'next_cursor', v_next_cursor,
    'has_more', v_has_more
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_stale_generation_job_if_current(
  p_session_id uuid,
  p_expected_job_token uuid,
  p_cutoff_seconds integer DEFAULT 720
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_status public.session_status;
  v_active_job_id uuid;
  v_activity_at timestamptz;
  v_cutoff_bound timestamptz;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF public.current_role() != 'service_role' THEN
    RAISE EXCEPTION 'fail_stale_generation_job_if_current is restricted to service_role' USING ERRCODE = '42501';
  END IF;

  IF p_session_id IS NULL THEN
    RAISE EXCEPTION 'p_session_id cannot be NULL' USING ERRCODE = '22023';
  END IF;

  IF p_expected_job_token IS NULL THEN
    RAISE EXCEPTION 'p_expected_job_token cannot be NULL' USING ERRCODE = '22023';
  END IF;

  IF p_cutoff_seconds IS NULL OR p_cutoff_seconds <= 0 THEN
    RAISE EXCEPTION 'p_cutoff_seconds must be positive (got %)', p_cutoff_seconds USING ERRCODE = '22023';
  END IF;

  v_cutoff_bound := v_now - make_interval(secs => p_cutoff_seconds);

  SELECT status, active_job_id, coalesce(generation_last_activity_at, updated_at)
    INTO v_status, v_active_job_id, v_activity_at
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found: %', p_session_id USING ERRCODE = 'P0002';
  END IF;

  -- Fencing token, status, and timeout verification
  IF NOT public._generation_uses_focus(p_session_id) AND v_status = 'generating'
     AND v_active_job_id IS NOT DISTINCT FROM p_expected_job_token
     AND v_activity_at < v_cutoff_bound THEN

    UPDATE public.exam_sessions
    SET status = 'failed',
        active_job_id = NULL,
        generation_error_code = 'ERR_GENERATION_INTERRUPTED',
        updated_at = v_now
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
      'session_id', p_session_id,
      'recovered', true,
      'previous_job_id', v_active_job_id,
      'status', 'failed',
      'error_code', 'ERR_GENERATION_INTERRUPTED'
    );
  END IF;

  -- Condition not met: job finished, retried with new token, or has recent activity
  RETURN jsonb_build_object(
    'session_id', p_session_id,
    'recovered', false,
    'current_status', v_status::text,
    'current_job_id', v_active_job_id,
    'reason', CASE
      WHEN public._generation_uses_focus(p_session_id) OR v_status != 'generating' THEN 'status_not_generating'
      WHEN v_active_job_id IS DISTINCT FROM p_expected_job_token THEN 'token_mismatch'
      ELSE 'activity_not_stale'
    END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_stale_generation_job(
  p_session_id UUID,
  p_cutoff_seconds INT DEFAULT 720
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_current_status public.session_status;
  v_activity_at TIMESTAMPTZ;
  v_old_job_id UUID;
  v_recovered BOOLEAN := FALSE;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF p_cutoff_seconds IS NULL OR p_cutoff_seconds <= 0 THEN
    RAISE EXCEPTION 'p_cutoff_seconds must be positive (got %)', p_cutoff_seconds
      USING ERRCODE = '22023';
  END IF;

  IF public.current_role() != 'service_role' THEN
    RAISE EXCEPTION 'fail_stale_generation_job is restricted to service_role'
      USING ERRCODE = '42501';
  END IF;

  SELECT status, coalesce(generation_last_activity_at, updated_at), active_job_id
    INTO v_current_status, v_activity_at, v_old_job_id
  FROM public.exam_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found: %', p_session_id USING ERRCODE = 'P0002';
  END IF;

  IF NOT public._generation_uses_focus(p_session_id) AND v_current_status = 'generating'
     AND v_activity_at < (v_now - make_interval(secs => p_cutoff_seconds)) THEN
    UPDATE public.exam_sessions
    SET status = 'failed',
        active_job_id = NULL,
        generation_error_code = 'ERR_GENERATION_INTERRUPTED',
        updated_at = v_now
    WHERE id = p_session_id;
    v_recovered := TRUE;
  END IF;

  RETURN jsonb_build_object(
    'session_id', p_session_id,
    'stale_job_recovered', v_recovered,
    'old_active_job_id', v_old_job_id,
    'current_status', CASE WHEN v_recovered THEN 'failed' ELSE v_current_status::text END
  );
END;
$$;

COMMIT;
