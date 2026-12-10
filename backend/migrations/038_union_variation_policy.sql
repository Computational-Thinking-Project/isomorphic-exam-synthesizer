-- New jobs: B union {values, context}, mapping 1.3. Historical 1.0-1.2 stay frozen.
-- Dimension permission NEVER overrides invariants, forbidden changes, limits or constraints.
-- No data rewrite, AI call or regeneration of existing jobs. Deploy with matching backend.
BEGIN;
CREATE OR REPLACE FUNCTION public._generation_job_mode(p_job public.generation_job_snapshots)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF p_job.mapping_version IN ('1.0','1.1') THEN
    RETURN 'ai_generation';
  END IF;
  IF p_job.mapping_version IS NULL OR p_job.mapping_version NOT IN ('1.2','1.3')
     OR p_job.generation_mode IS NULL
     OR p_job.generation_mode NOT IN ('ai_generation','shuffle_only')
     OR p_job.snapshot_payload->>'generation_mode' IS DISTINCT FROM p_job.generation_mode THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: unknown or inconsistent generation mode' USING ERRCODE='55006';
  END IF;
  RETURN p_job.generation_mode;
END $$;

CREATE OR REPLACE FUNCTION public._generation_profile_policy(p_version text, p_mode text, p_blueprint jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE validated jsonb; dims jsonb;
BEGIN
  -- Validate the original evidence first, including shuffle-only. Never mutate it.
  validated := public._generation_question_policy(p_blueprint);
  IF p_version NOT IN ('1.0','1.1','1.2','1.3') OR p_version IS NULL THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: unknown mapping version' USING ERRCODE='55006';
  END IF;
  IF p_mode='shuffle_only' THEN
    RETURN jsonb_build_object('canonical_dimensions','[]'::jsonb,'result_kind','ORIGINAL_CLONE');
  ELSIF p_mode IS DISTINCT FROM 'ai_generation' THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: unknown generation mode' USING ERRCODE='55006';
  END IF;
  IF p_version <> '1.3' THEN RETURN validated; END IF;
  SELECT COALESCE(jsonb_agg(d ORDER BY ord), '[]'::jsonb) INTO dims
  FROM (VALUES ('values',1),('context',2),('wording',3),('names',4),('representation',5)) candidates(d,ord)
  WHERE EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_blueprint#>'{requirement,variation_policy,allowed_transformations}') t
    WHERE t->>'dimension'=d);
  RETURN jsonb_build_object(
    'canonical_dimensions', dims,
    'result_kind', CASE WHEN jsonb_array_length(dims) > 0 THEN 'AI_RESULT' ELSE 'ORIGINAL_CLONE' END
  );
END $$;

CREATE OR REPLACE FUNCTION public._generation_is_clone(p_job public.generation_job_snapshots,p_source_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE src jsonb; expected jsonb;
BEGIN
  IF p_job.mapping_version='1.0' THEN
    RETURN p_job.public_modes='[]'::jsonb AND p_job.canonical_dimensions='[]'::jsonb;
  END IF;
  IF p_job.mapping_version IS NULL OR p_job.mapping_version NOT IN ('1.1','1.2','1.3') THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: unknown mapping version' USING ERRCODE='55006';
  END IF;
  -- Policy evidence must bind to exactly one frozen source, in both modes.
  IF jsonb_typeof(p_job.snapshot_payload->'confirmed_sources') IS DISTINCT FROM 'array'
     OR (SELECT count(*) FROM jsonb_array_elements(p_job.snapshot_payload->'confirmed_sources')
         WHERE value->>'source_question_id'=p_source_id::text) <> 1 THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: question policy not bound to exactly one frozen source' USING ERRCODE='55006';
  END IF;
  SELECT value INTO src FROM jsonb_array_elements(p_job.snapshot_payload->'confirmed_sources')
    WHERE value->>'source_question_id'=p_source_id::text;
  expected := public._generation_profile_policy(p_job.mapping_version,public._generation_job_mode(p_job),src->'canonical_blueprint');
  IF p_job.snapshot_payload#>ARRAY['question_policies',p_source_id::text] IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: frozen question policy changed' USING ERRCODE='55006';
  END IF;
  RETURN expected->>'result_kind'='ORIGINAL_CLONE';
END $$;

CREATE OR REPLACE FUNCTION public.save_generation_config(
  p_session_id uuid,
  p_n_versions int,
  p_active_variation_modes jsonb DEFAULT '[]',
  p_ordering_preferences jsonb DEFAULT '{"shuffle_questions":false,"shuffle_options":false}',
  p_expected_snapshot jsonb DEFAULT NULL,
  p_generation_mode text DEFAULT 'ai_generation'
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE
  s public.exam_sessions; snap jsonb; src jsonb; policy jsonb;
  all_dims jsonb := '[]'::jsonb;
  modes jsonb := '[]'; dims jsonb := '[]'; cfg uuid;
BEGIN
  -- Same parent-first lock order as claim and trusted final shuffle.
  SELECT * INTO s FROM public.exam_sessions WHERE id=p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE='P0002';
  END IF;
  IF public.current_role()<>'service_role'
     AND (auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM s.user_id) THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
  END IF;
  IF s.status NOT IN ('blueprinted','configured') OR s.approved_at IS NOT NULL
     OR EXISTS(SELECT 1 FROM public.generation_job_snapshots WHERE session_id=s.id)
     OR EXISTS(SELECT 1 FROM public.exam_versions WHERE session_id=s.id AND is_finalized) THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: configuration locked' USING ERRCODE='55006';
  END IF;
  IF p_n_versions IS NULL OR p_n_versions NOT BETWEEN 1 AND 4
     OR p_active_variation_modes IS DISTINCT FROM '[]'::jsonb
     OR jsonb_typeof(p_ordering_preferences) IS DISTINCT FROM 'object'
     OR p_generation_mode IS NULL OR p_generation_mode NOT IN ('ai_generation','shuffle_only') THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: invalid configuration' USING ERRCODE='22023';
  END IF;
  IF jsonb_typeof(p_ordering_preferences->'shuffle_questions') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_ordering_preferences->'shuffle_options') IS DISTINCT FROM 'boolean'
     OR p_ordering_preferences - ARRAY['shuffle_questions','shuffle_options'] <> '{}'::jsonb THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: invalid ordering preferences' USING ERRCODE='22023';
  END IF;

  snap := public.get_generation_source_snapshot(s.id);
  IF (snap->>'ready')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: %', coalesce(snap->>'reason', 'not ready') USING ERRCODE='22023';
  END IF;
  IF jsonb_typeof(snap->'manifest') IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_expected_snapshot) IS DISTINCT FROM 'object'
     OR p_expected_snapshot IS DISTINCT FROM snap->'manifest' THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: snapshot changed or missing' USING ERRCODE='55006';
  END IF;
  IF jsonb_typeof(snap->'confirmed_sources') IS DISTINCT FROM 'array'
     OR snap->>'confirmation_id' IS NULL OR snap->>'confirmed_source_hash' IS NULL THEN
    RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: invalid source evidence' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(snap->'confirmed_sources') NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: source must have 1-20 questions' USING ERRCODE='22023';
  END IF;
  FOR src IN SELECT value FROM jsonb_array_elements(snap->'confirmed_sources') LOOP
    -- Malformed policies are rejected in both modes; shuffle_only then ignores AI dimensions.
    PERFORM public._generation_question_policy(src->'canonical_blueprint');
    policy := public._generation_profile_policy('1.3',p_generation_mode,src->'canonical_blueprint');
    all_dims := all_dims || (policy->'canonical_dimensions');
  END LOOP;
  -- ERR_BANK_CAPACITY_EXCEEDED: the append target cannot take this many new version codes.
  PERFORM public._ext02_bank_capacity(s.id,p_n_versions);
  -- Retain both published aliases for compatibility; only one semantic dimension.
  IF all_dims ? 'values' THEN
    modes := modes || '["NUMERICAL","parameter_variation"]'::jsonb;
  END IF;
  IF all_dims ? 'context' THEN
    modes := modes || '["context_swap"]'::jsonb;
  END IF;
  SELECT coalesce(jsonb_agg(d ORDER BY ord),'[]'::jsonb) INTO dims
  FROM (VALUES ('values',1),('context',2),('wording',3),('names',4),('representation',5),('option_order',6)) candidates(d,ord)
  WHERE all_dims ? d;
  INSERT INTO public.generation_configs(session_id,n_versions,active_variation_modes,
    ordering_preferences,source_manifest,canonical_dimensions,mapping_version,generation_mode)
  VALUES(s.id,p_n_versions,modes,p_ordering_preferences,snap->'manifest',dims,'1.3',p_generation_mode)
  ON CONFLICT(session_id) DO UPDATE SET n_versions=EXCLUDED.n_versions,
    active_variation_modes=EXCLUDED.active_variation_modes,
    ordering_preferences=EXCLUDED.ordering_preferences,source_manifest=EXCLUDED.source_manifest,
    canonical_dimensions=EXCLUDED.canonical_dimensions,mapping_version=EXCLUDED.mapping_version,
    generation_mode=EXCLUDED.generation_mode
  RETURNING id INTO cfg;
  UPDATE public.exam_sessions SET status='configured' WHERE id=s.id;
  RETURN jsonb_build_object('success',true,'session_id',s.id,'config_id',cfg,'status','configured',
    'config',jsonb_build_object('n_versions',p_n_versions,'active_variation_modes',modes,
      'ordering_preferences',p_ordering_preferences,'source_manifest',snap->'manifest',
      'canonical_dimensions',dims,'mapping_version','1.3','generation_mode',p_generation_mode));
END $$;

CREATE OR REPLACE FUNCTION public._generation_claim_010(
  p_session_id uuid, p_is_retry boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  s public.exam_sessions;
  cfg public.generation_configs;
  job public.generation_job_snapshots;
  snap jsonb;
  token uuid;
  completed jsonb; policies jsonb; dims jsonb; modes jsonb;
BEGIN
  SELECT * INTO s FROM public.exam_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
  END IF;
  IF public.current_role() <> 'service_role' AND (auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM s.user_id) THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO cfg FROM public.generation_configs WHERE session_id = s.id;
  IF NOT EXISTS (SELECT 1 FROM public.source_artifact_confirmations WHERE session_id = s.id) THEN
    -- Pre-confirmation sessions have no frozen per-question policy; they cannot be shuffle_only.
    IF cfg.generation_mode = 'shuffle_only' THEN
      RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: shuffle_only requires confirmed sources' USING ERRCODE = '55006';
    END IF;
    -- The legacy path never counted sources; 0 or 21+ must not start a job.
    IF (SELECT count(*) FROM public.source_questions WHERE session_id = s.id) NOT BETWEEN 1 AND 20 THEN
      RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: source must have 1-20 questions' USING ERRCODE = '22023';
    END IF;
    IF cfg.id IS NOT NULL THEN
      PERFORM public._ext02_bank_capacity(s.id, cfg.n_versions);
    END IF;
    RETURN public._generation_legacy_claim(s.id, p_is_retry);
  END IF;
  IF p_is_retry IS NULL OR s.approved_at IS NOT NULL
     OR (NOT p_is_retry AND s.status <> 'configured')
     OR (p_is_retry AND s.status NOT IN ('failed', 'partial_generated')) THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: cannot claim current state' USING ERRCODE = '55006';
  END IF;
  IF cfg.id IS NULL THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: missing config' USING ERRCODE = '55006';
  END IF;
  SELECT * INTO job FROM public.generation_job_snapshots WHERE session_id = s.id;

  IF p_is_retry THEN
    -- Retry/resume uses the frozen job only; a changed live mode is a conflict.
    IF job.id IS NULL OR job.n_versions IS DISTINCT FROM cfg.n_versions
       OR job.public_modes IS DISTINCT FROM cfg.active_variation_modes
       OR job.canonical_dimensions IS DISTINCT FROM cfg.canonical_dimensions
       OR job.mapping_version IS DISTINCT FROM cfg.mapping_version
       OR job.snapshot_payload->'manifest' IS DISTINCT FROM cfg.source_manifest
       OR job.snapshot_payload->'ordering_preferences' IS DISTINCT FROM cfg.ordering_preferences
       OR public._generation_job_mode(job) IS DISTINCT FROM cfg.generation_mode THEN
      RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: missing or incompatible retry snapshot' USING ERRCODE = '55006';
    END IF;
    snap := job.snapshot_payload;
  ELSE
    IF job.id IS NOT NULL THEN
      RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: generation already started' USING ERRCODE = '55006';
    END IF;
    snap := public.get_generation_source_snapshot(s.id);
    IF (snap->>'ready')::boolean IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'ERR_SOURCE_NOT_READY' USING ERRCODE = '22023';
    END IF;
    -- 1-20 questions on the canonical revision, before any job, quota or AI call.
    IF jsonb_typeof(snap->'confirmed_sources') IS DISTINCT FROM 'array'
       OR jsonb_array_length(snap->'confirmed_sources') NOT BETWEEN 1 AND 20 THEN
      RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: source must have 1-20 questions' USING ERRCODE = '22023';
    END IF;
    IF cfg.source_manifest IS DISTINCT FROM snap->'manifest' THEN
      RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: configured source changed' USING ERRCODE = '55006';
    END IF;
    IF cfg.generation_mode NOT IN ('ai_generation','shuffle_only') THEN
      RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: unknown generation mode' USING ERRCODE = '55006';
    END IF;
  END IF;

  -- First claim and retry: re-check Bank capacity before any job change, quota or AI call.
  PERFORM public._ext02_bank_capacity(s.id, cfg.n_versions);

  -- New claims freeze mode, per-question policy and mapping 1.3 under the session lock.
  -- Retry NEVER reads current Blueprints or recalculates its frozen decisions.
  IF NOT p_is_retry THEN
    SELECT jsonb_object_agg(src->>'source_question_id',
        public._generation_profile_policy('1.3',cfg.generation_mode,src->'canonical_blueprint'))
      INTO policies FROM jsonb_array_elements(snap->'confirmed_sources') src;
    SELECT coalesce(jsonb_agg(d ORDER BY array_position(ARRAY['values','context','wording','names','representation','option_order'],d)),'[]'::jsonb) INTO dims FROM (
      SELECT DISTINCT jsonb_array_elements_text(value->'canonical_dimensions') d FROM jsonb_each(policies)
    ) dimensions;
    modes := '[]'::jsonb;
    IF dims ? 'values' THEN modes := modes || '["NUMERICAL","parameter_variation"]'::jsonb; END IF;
    IF dims ? 'context' THEN modes := modes || '["context_swap"]'::jsonb; END IF;
    UPDATE public.generation_configs SET active_variation_modes=modes,canonical_dimensions=dims,mapping_version='1.3'
      WHERE session_id=s.id RETURNING * INTO cfg;
    snap := snap || jsonb_build_object('question_policies',policies,'generation_mode',cfg.generation_mode);
  END IF;

  token := gen_random_uuid();
  IF NOT p_is_retry THEN
    INSERT INTO public.generation_job_snapshots(
      session_id, job_token, confirmation_id, source_order, confirmed_source_hash, base_seed,
      n_versions, public_modes, canonical_dimensions, mapping_version, snapshot_payload, generation_mode
    ) VALUES (
      s.id, token, (snap->>'confirmation_id')::uuid, snap->'source_order', snap->>'confirmed_source_hash', 100,
      cfg.n_versions, cfg.active_variation_modes, cfg.canonical_dimensions, cfg.mapping_version,
      snap || jsonb_build_object('base_seed', 100, 'n_versions', cfg.n_versions, 'public_modes', cfg.active_variation_modes,
        'canonical_dimensions', cfg.canonical_dimensions, 'mapping_version', cfg.mapping_version,
        'ordering_preferences', cfg.ordering_preferences),
      cfg.generation_mode
    ) RETURNING * INTO job;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('version_code', (100 + r.version_index)::text,
    'version_index', r.version_index, 'source_question_id', r.source_question_id, 'question_no', r.question_no)
    ORDER BY r.version_index, r.question_no), '[]') INTO completed
  FROM public.generation_target_results r JOIN public.version_questions q ON q.id = r.version_question_id AND q.is_current
  WHERE r.session_id = s.id AND r.snapshot_id = job.id AND r.is_success;
  UPDATE public.exam_sessions SET status = 'generating', active_job_id = token WHERE id = s.id;
  RETURN jsonb_build_object('session_id', s.id, 'job_id', token, 'status', 'generating',
    'starting_quota', s.gemini_call_count, 'gemini_call_count', s.gemini_call_count,
    'config', jsonb_build_object('n_versions', job.n_versions, 'active_variation_modes', job.public_modes,
      'ordering_preferences', job.snapshot_payload->'ordering_preferences',
      'generation_mode', public._generation_job_mode(job)),
    'committed_targets', completed, 'snapshot_id', job.id, 'context', job.snapshot_payload);
END $$;

CREATE OR REPLACE FUNCTION public._generation_assert_result_kind(p_session_id uuid, p_snapshot_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE job public.generation_job_snapshots; expected jsonb; mode text;
BEGIN
  SELECT * INTO job FROM public.generation_job_snapshots
    WHERE id=p_snapshot_id AND session_id=p_session_id;
  IF job.mapping_version IN ('1.1','1.2','1.3') THEN
    mode := public._generation_job_mode(job);
    SELECT jsonb_object_agg(src->>'source_question_id',public._generation_profile_policy(job.mapping_version,mode,src->'canonical_blueprint'))
      INTO expected FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') src;
    IF job.snapshot_payload->'question_policies' IS DISTINCT FROM expected THEN
      RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: frozen question policy changed' USING ERRCODE='55006';
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.generation_target_results r
    JOIN public.generation_job_snapshots j ON j.id = r.snapshot_id AND j.session_id = r.session_id
    WHERE r.session_id = p_session_id AND r.snapshot_id = p_snapshot_id
      AND (
        (public._generation_is_clone(j,r.source_question_id) AND r.result_kind IS DISTINCT FROM 'ORIGINAL_CLONE')
        OR
        (NOT public._generation_is_clone(j,r.source_question_id)
         AND r.result_kind NOT IN ('AI_RESULT', 'CONFIRMED_SOURCE_FALLBACK'))
      )
  ) THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: result kind differs from frozen job; explicit reconciliation required' USING ERRCODE = '55006';
  END IF;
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
    OR NOT (public._generation_profile_policy(job.mapping_version,public._review_job_mode(job),snapshot->'blueprint')->'canonical_dimensions')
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
    result := result || jsonb_build_object('variation_dimensions', policy->'canonical_dimensions',
      'variation_mapping_version',job.mapping_version);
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
REVOKE ALL ON FUNCTION public._generation_profile_policy(text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- CREATE OR REPLACE preserves the existing ACLs of the other functions.
NOTIFY pgrst, 'reload schema';
COMMIT;
