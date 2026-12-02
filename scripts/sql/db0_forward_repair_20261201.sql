-- DB0 forward repair for candidate dev@2190c0e on the hosted group DB.
-- Generated from the #112 a170111 reference (026 merged with 028, plus 029d).
-- Part A restores the 026/029d bodies missing on the target. Part B undoes the
-- 031 revocations that block the MVP Approve/DELETE writers of dev. Part C fixes
-- ACL drift the runtime depends on. No data is read or changed.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- Part A: 026/029d objects from #112 a170111
-- _generation_question_policy(jsonb)
CREATE OR REPLACE FUNCTION public._generation_question_policy(p_blueprint jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE transforms jsonb; t jsonb; dims jsonb;
BEGIN
  transforms := p_blueprint#>'{requirement,variation_policy,allowed_transformations}';
  IF jsonb_typeof(transforms) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: malformed policy' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(transforms)=0 THEN
    RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: empty policy' USING ERRCODE='22023';
  END IF;
  FOR t IN SELECT value FROM jsonb_array_elements(transforms) LOOP
    IF jsonb_typeof(t) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: malformed transformation' USING ERRCODE='22023';
    END IF;
    IF coalesce(t->>'dimension','') NOT IN ('values','context','wording','names','representation','option_order')
      OR jsonb_typeof(t->'id') IS DISTINCT FROM 'string' OR length(btrim(t->>'id'))=0
      OR jsonb_typeof(t->'description') IS DISTINCT FROM 'string' OR length(btrim(t->>'description'))=0
      OR jsonb_typeof(t->'target_refs') IS DISTINCT FROM 'array'
      OR jsonb_typeof(t->'preconditions') IS DISTINCT FROM 'array'
      OR jsonb_typeof(t->'limits') IS DISTINCT FROM 'array'
      OR t - ARRAY['id','dimension','description','target_refs','preconditions','limits'] <> '{}'::jsonb THEN
      RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: malformed transformation' USING ERRCODE='22023';
    END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements((t->'target_refs')||(t->'preconditions')||(t->'limits')) x
      WHERE jsonb_typeof(x) IS DISTINCT FROM 'string' OR length(btrim(x#>>'{}'))=0) THEN
      RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: malformed transformation references' USING ERRCODE='22023';
    END IF;
  END LOOP;
  SELECT coalesce(jsonb_agg(d ORDER BY ord),'[]'::jsonb) INTO dims
  FROM (VALUES ('values',1),('context',2)) allowed(d,ord)
  WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(transforms) transform WHERE transform->>'dimension'=d);
  RETURN jsonb_build_object('canonical_dimensions',dims,'result_kind',
    CASE WHEN dims='[]'::jsonb THEN 'ORIGINAL_CLONE' ELSE 'AI_RESULT' END);
END $function$;
ALTER FUNCTION public._generation_question_policy(jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public._generation_question_policy(jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- _generation_committed(uuid,uuid)
CREATE OR REPLACE FUNCTION public._generation_committed(p_session_id uuid, p_snapshot_id uuid)
 RETURNS SETOF generation_target_results
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  SELECT r.* FROM public.generation_target_results r
  JOIN public.generation_job_snapshots j ON j.id = r.snapshot_id AND j.session_id = r.session_id
  JOIN public.version_questions q ON q.id = r.version_question_id AND q.is_current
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
  WHERE r.session_id = p_session_id AND r.snapshot_id = p_snapshot_id AND r.is_success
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
       AND q.status IN ('pending_review', 'approved')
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
$function$;
ALTER FUNCTION public._generation_committed(uuid,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public._generation_committed(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;

-- persist_generation_result(uuid,uuid,integer,uuid,integer,boolean,text,integer,integer,text,jsonb,text,jsonb,text,text,boolean)
CREATE OR REPLACE FUNCTION public.persist_generation_result(p_session_id uuid, p_job_token uuid, p_version_index integer, p_source_question_id uuid, p_question_no integer, p_is_success boolean, p_error_code text, p_attempts integer, p_seed integer, p_request_fingerprint text, p_raw_result jsonb, p_content text, p_options jsonb, p_correct_key text, p_solution_md text, p_has_warning boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  s public.exam_sessions;
  job public.generation_job_snapshots;
  prior public.generation_target_results;
  kind text;
  expected jsonb;
  v_id uuid;
  q_id uuid;
  q_rec public.version_questions%ROWTYPE;
  val_report jsonb;
BEGIN
  -- 1. Require actual service_role; lock exam_sessions FOR UPDATE
  IF public.current_role() <> 'service_role' THEN
    RAISE EXCEPTION 'Worker only' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO s FROM public.exam_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
  END IF;

  -- 2. Check session existence, status='generating', non-null job token, and absence of approval BEFORE replay lookup
  IF s.status <> 'generating' OR p_job_token IS NULL OR s.active_job_id IS DISTINCT FROM p_job_token THEN
    RAISE EXCEPTION 'Fencing token mismatch' USING ERRCODE = '55006';
  END IF;
  IF s.approved_at IS NOT NULL OR s.status IN ('approved', 'exported') THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: session already approved' USING ERRCODE = '55006';
  END IF;

  -- 3. Load and validate the frozen job; reject Original Clone jobs
  SELECT * INTO job FROM public.generation_job_snapshots WHERE session_id = s.id;
  IF job.id IS NULL THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: missing generation snapshot' USING ERRCODE = '55006';
  END IF;
  IF public._generation_is_clone(job,p_source_question_id) THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: clone job requires ORIGINAL_CLONE result kind' USING ERRCODE = '22023';
  END IF;

  -- 4. Validate existing result kinds and inspect the slot's prior result
  PERFORM public._generation_assert_result_kind(s.id, job.id);

  IF jsonb_typeof(p_raw_result) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: raw_result must be a json object' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO prior FROM public.generation_target_results
  WHERE session_id = s.id AND version_index = p_version_index AND source_question_id = p_source_question_id;

  -- 5. Dispatch based on result_kind discriminator
  IF p_raw_result ? 'result_kind' THEN
    IF p_raw_result->'result_kind' = 'null'::jsonb THEN
      RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: result_kind cannot be null' USING ERRCODE = '22023';
    END IF;
    kind := p_raw_result->>'result_kind';
    IF kind NOT IN ('CONFIRMED_SOURCE_FALLBACK', 'AI_RESULT') THEN
      RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: unsupported result_kind %', kind USING ERRCODE = '22023';
    END IF;
  ELSE
    kind := 'AI_RESULT';
  END IF;

  IF kind = 'AI_RESULT' THEN
    -- AI dispatch: reject attempts to replace an existing fallback first
    IF prior.id IS NOT NULL AND prior.result_kind = 'CONFIRMED_SOURCE_FALLBACK' THEN
      RAISE EXCEPTION 'ERR_GENERATION_RESULT_CONFLICT: cannot overwrite fallback with AI result' USING ERRCODE = '23505';
    END IF;

    RETURN public._generation_persist_010(
      p_session_id, p_job_token, p_version_index, p_source_question_id,
      p_question_no, p_is_success, p_error_code, p_attempts, p_seed,
      p_request_fingerprint, p_raw_result, p_content, p_options,
      p_correct_key, p_solution_md, p_has_warning
    );
  END IF;

  -- --------------------------------------------------------------------------
  -- CONFIRMED_SOURCE_FALLBACK branch
  -- --------------------------------------------------------------------------
  IF p_is_success IS NOT TRUE THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: fallback requires is_success=true' USING ERRCODE = '22023';
  END IF;
  IF p_attempts IS DISTINCT FROM 4 THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: fallback requires attempts=4' USING ERRCODE = '22023';
  END IF;
  IF p_error_code IS DISTINCT FROM 'GENERATION_RETRIES_EXHAUSTED' THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: fallback requires error_code=GENERATION_RETRIES_EXHAUSTED' USING ERRCODE = '22023';
  END IF;
  IF p_has_warning IS NOT TRUE THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: fallback requires has_warning=true' USING ERRCODE = '22023';
  END IF;
  IF p_raw_result ? 'candidate' OR p_raw_result ? 'validation' THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: fallback cannot contain AI candidate or validation' USING ERRCODE = '22023';
  END IF;

  -- Check caller projection matches raw result fields
  IF p_raw_result->>'source_question_id' IS DISTINCT FROM p_source_question_id::text
     OR p_raw_result->'version_index' IS DISTINCT FROM to_jsonb(p_version_index)
     OR p_raw_result->'question_no' IS DISTINCT FROM to_jsonb(p_question_no)
     OR p_raw_result->'seed' IS DISTINCT FROM to_jsonb(p_seed)
     OR p_raw_result->>'request_fingerprint' IS DISTINCT FROM p_request_fingerprint
     OR p_raw_result->>'content' IS DISTINCT FROM p_content
     OR p_raw_result->'options' IS DISTINCT FROM p_options
     OR p_raw_result->>'correct_key' IS DISTINCT FROM p_correct_key
     OR p_raw_result->>'solution_md' IS DISTINCT FROM p_solution_md THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: caller projection mismatch' USING ERRCODE = '22023';
  END IF;

  -- Verify and independently construct expected fallback record
  expected := public._generation_fallback_record(
    job, p_source_question_id, p_version_index, p_request_fingerprint, p_raw_result->>'last_error_code'
  );

  IF p_raw_result IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: raw_result does not match verified fallback record' USING ERRCODE = '22023';
  END IF;

  -- Check prior result state transitions
  IF prior.id IS NOT NULL THEN
    IF prior.is_success THEN
      IF prior.result_kind = 'CONFIRMED_SOURCE_FALLBACK' THEN
        -- Active replay verification
        IF prior.snapshot_id IS DISTINCT FROM job.id
           OR prior.raw_result IS DISTINCT FROM expected
           OR prior.seed IS DISTINCT FROM p_seed
           OR prior.question_no IS DISTINCT FROM p_question_no THEN
          RAISE EXCEPTION 'ERR_GENERATION_RESULT_CONFLICT: fallback record conflict' USING ERRCODE = '23505';
        END IF;

        -- Verify intact pending/current projection and report
        SELECT * INTO q_rec FROM public.version_questions WHERE id = prior.version_question_id;
        IF q_rec.id IS NULL OR NOT q_rec.is_current OR q_rec.status <> 'pending_review'
           OR q_rec.content IS DISTINCT FROM expected->>'content'
           OR q_rec.canonical_options IS DISTINCT FROM expected->'options'
           OR q_rec.canonical_correct_key IS DISTINCT FROM expected->>'correct_key'
           OR q_rec.canonical_solution_md IS DISTINCT FROM expected->>'solution_md'
           OR NOT q_rec.has_warning THEN
          RAISE EXCEPTION 'ERR_GENERATION_RESULT_CONFLICT: committed fallback projection changed' USING ERRCODE = '23505';
        END IF;

        -- Return replay receipt without modifying state
        RETURN jsonb_build_object(
          'success', true,
          'replayed', true,
          'session_id', s.id,
          'snapshot_id', job.id,
          'version_index', p_version_index,
          'source_question_id', p_source_question_id,
          'version_question_id', prior.version_question_id,
          'result_kind', 'CONFIRMED_SOURCE_FALLBACK',
          'candidate_status', 'pending_review',
          'attempts', 4,
          'error_code', 'GENERATION_RETRIES_EXHAUSTED',
          'source_revision_id', (expected->>'source_revision_id')::uuid,
          'confirmed_source_hash', expected->>'confirmed_source_hash'
        );
      ELSE
        RAISE EXCEPTION 'ERR_GENERATION_RESULT_CONFLICT: cannot overwrite committed result' USING ERRCODE = '23505';
      END IF;
    ELSE
      -- Prior failure: must be same snapshot and have no candidate ID
      IF prior.snapshot_id IS DISTINCT FROM job.id OR prior.version_question_id IS NOT NULL THEN
        RAISE EXCEPTION 'ERR_GENERATION_RESULT_CONFLICT: invalid prior failure state' USING ERRCODE = '23505';
      END IF;
    END IF;
  END IF;

  -- Ensure exam_versions row exists
  INSERT INTO public.exam_versions(session_id, version_code)
  VALUES(s.id, (100 + p_version_index)::text)
  ON CONFLICT(session_id, version_code) DO NOTHING;

  SELECT id INTO v_id FROM public.exam_versions
  WHERE session_id = s.id AND version_code = (100 + p_version_index)::text;

  -- Check no current candidate exists on this slot
  IF EXISTS (
    SELECT 1 FROM public.version_questions
    WHERE version_id = v_id AND source_question_id = p_source_question_id AND is_current
  ) THEN
    RAISE EXCEPTION 'ERR_GENERATION_RESULT_CONFLICT: display-only target requires explicit reconciliation' USING ERRCODE = '23505';
  END IF;

  -- Construct canonical fallback validation report
  val_report := jsonb_build_object(
    'fallback_source', true,
    'reason', 'GENERATION_RETRIES_EXHAUSTED',
    'attempts', 4,
    'validation_status', 'not_validated',
    'source_revision_id', (expected->>'source_revision_id')::uuid,
    'source_fingerprint', expected->>'source_fingerprint',
    'confirmed_source_hash', expected->>'confirmed_source_hash'
  );

  -- Atomic candidate insertion
  INSERT INTO public.version_questions(
    version_id, source_question_id, question_no, content, options, correct_key, solution_md,
    canonical_question_no, canonical_options, canonical_correct_key, canonical_solution_md,
    has_warning, status, is_current, validation_report
  ) VALUES (
    v_id, p_source_question_id, (expected->>'question_no')::int,
    expected->>'content', expected->'options', expected->>'correct_key', expected->>'solution_md',
    (expected->>'question_no')::int, expected->'options', expected->>'correct_key', expected->>'solution_md',
    true, 'pending_review', true, val_report
  ) RETURNING id INTO q_id;

  -- Atomic ledger insertion / replacement of prior failure
  INSERT INTO public.generation_target_results(
    session_id, snapshot_id, job_token, version_index, source_question_id, question_no,
    is_success, error_code, attempts, seed, request_fingerprint, raw_result,
    version_question_id, result_kind, clone_fingerprint
  ) VALUES (
    s.id, job.id, p_job_token, p_version_index, p_source_question_id, (expected->>'question_no')::int,
    true, 'GENERATION_RETRIES_EXHAUSTED', 4, (expected->>'seed')::int, p_request_fingerprint, expected,
    q_id, 'CONFIRMED_SOURCE_FALLBACK', NULL
  ) ON CONFLICT (session_id, version_index, source_question_id) DO UPDATE SET
    snapshot_id = EXCLUDED.snapshot_id,
    job_token = EXCLUDED.job_token,
    question_no = EXCLUDED.question_no,
    is_success = true,
    error_code = 'GENERATION_RETRIES_EXHAUSTED',
    attempts = 4,
    seed = EXCLUDED.seed,
    request_fingerprint = EXCLUDED.request_fingerprint,
    raw_result = EXCLUDED.raw_result,
    version_question_id = EXCLUDED.version_question_id,
    result_kind = 'CONFIRMED_SOURCE_FALLBACK',
    clone_fingerprint = NULL,
    created_at = now();

  UPDATE public.exam_sessions SET updated_at = clock_timestamp() WHERE id = s.id;

  RETURN jsonb_build_object(
    'success', true,
    'replayed', false,
    'session_id', s.id,
    'snapshot_id', job.id,
    'version_index', p_version_index,
    'source_question_id', p_source_question_id,
    'version_question_id', q_id,
    'result_kind', 'CONFIRMED_SOURCE_FALLBACK',
    'candidate_status', 'pending_review',
    'attempts', 4,
    'error_code', 'GENERATION_RETRIES_EXHAUSTED',
    'source_revision_id', (expected->>'source_revision_id')::uuid,
    'confirmed_source_hash', expected->>'confirmed_source_hash'
  );
END;
$function$;
ALTER FUNCTION public.persist_generation_result(uuid,uuid,integer,uuid,integer,boolean,text,integer,integer,text,jsonb,text,jsonb,text,text,boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.persist_generation_result(uuid,uuid,integer,uuid,integer,boolean,text,integer,integer,text,jsonb,text,jsonb,text,text,boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.persist_generation_result(uuid,uuid,integer,uuid,integer,boolean,text,integer,integer,text,jsonb,text,jsonb,text,text,boolean) TO service_role;

-- persist_generation_clone(uuid,uuid,jsonb)
CREATE OR REPLACE FUNCTION public.persist_generation_clone(p_session_id uuid, p_job_token uuid, p_clone_record jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE s public.exam_sessions; job public.generation_job_snapshots; src jsonb; input jsonb;
 solution text; legacy_expected jsonb; spaces text := U&'\0009-\000D\001C-\0020\0085\00A0\1680\2000-\200A\2028\2029\202F\205F\3000';
 prior public.generation_target_results; expected jsonb; digest text; idx int; ver int; v_id uuid; q_id uuid;
BEGIN
 IF public.current_role()<>'service_role' THEN RAISE EXCEPTION 'Worker only' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.exam_sessions WHERE id=p_session_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Session not found' USING ERRCODE='P0002'; END IF;
 IF s.status<>'generating' OR p_job_token IS NULL OR s.active_job_id IS DISTINCT FROM p_job_token THEN
  RAISE EXCEPTION 'Fencing token mismatch' USING ERRCODE='55006'; END IF;
 SELECT * INTO job FROM public.generation_job_snapshots WHERE session_id=s.id;
 IF jsonb_typeof(p_clone_record) IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: invalid clone record' USING ERRCODE='22023'; END IF;
 -- Text comparison before integer conversion rejects strings, fractions and null.
 IF p_clone_record->'version_index' IS NULL OR jsonb_typeof(p_clone_record->'version_index') IS DISTINCT FROM 'number'
  OR p_clone_record->>'version_index' NOT IN ('1','2','3','4') THEN
  RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: invalid clone version' USING ERRCODE='22023'; END IF;
 ver:=(p_clone_record->>'version_index')::int;
 SELECT x,ord::int-1 INTO src,idx FROM jsonb_array_elements(job.snapshot_payload->'confirmed_sources') WITH ORDINALITY a(x,ord)
 WHERE x->>'source_question_id'=p_clone_record->>'source_question_id';
 IF src IS NULL OR ver>job.n_versions THEN
  RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: invalid clone slot' USING ERRCODE='22023'; END IF;
 IF NOT public._generation_is_clone(job,(src->>'source_question_id')::uuid) THEN
  RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: clone requires ORIGINAL_CLONE question policy' USING ERRCODE='22023'; END IF;
 input:=src->'confirmed_input';
 IF jsonb_typeof(input->'question_text') IS DISTINCT FROM 'string' OR btrim(input->>'question_text')=''
  OR jsonb_typeof(input->'options') IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: malformed clone source' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(input->'options')<>4 OR coalesce(input->>'correct_answer','') NOT IN ('A','B','C','D')
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(input->'options') o WHERE jsonb_typeof(o)<>'string' OR btrim(o#>>'{}')='')
  OR (input->'solution' IS NOT NULL AND jsonb_typeof(input->'solution') NOT IN ('null','string')) THEN
  RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: malformed clone options/key/solution' USING ERRCODE='22023'; END IF;
  solution := CASE WHEN coalesce(input->>'solution','') ~ ('[^' || spaces || ']')
    THEN input->>'solution' ELSE 'Không có lời giải cho câu hỏi này.' END;
 expected:=jsonb_build_object('result_kind','ORIGINAL_CLONE','snapshot_id',job.id,
  'version_index',ver,'source_question_id',src->'source_question_id','question_no',src->'question_no',
  'source_revision_id',src->'source_revision_id','source_fingerprint',src->'source_fingerprint',
  'blueprint_revision_id',src->'blueprint_revision_id','confirmed_source_hash',job.confirmed_source_hash,
  'seed',job.base_seed+ver*1000+idx,'content',input->'question_text','options',input->'options',
  'correct_key',input->'correct_answer','solution_md',solution);
 legacy_expected := jsonb_set(expected, '{solution_md}', coalesce(input->'solution','null'::jsonb));
 SELECT * INTO prior FROM public.generation_target_results WHERE session_id=s.id AND version_index=ver
  AND source_question_id=(src->>'source_question_id')::uuid;
 IF prior.is_success AND prior.result_kind='ORIGINAL_CLONE' AND prior.snapshot_id=job.id
    AND prior.raw_result=legacy_expected AND p_clone_record IN (legacy_expected, expected) THEN
   expected := legacy_expected;
 END IF;
 IF p_clone_record IS DISTINCT FROM expected AND NOT (coalesce(prior.is_success,false) AND expected=legacy_expected
     AND p_clone_record=jsonb_set(expected,'{solution_md}',to_jsonb(solution))) THEN
   RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: clone record differs from frozen source/slot' USING ERRCODE='22023';
 END IF;
 digest:=encode(sha256(convert_to(public._generation_json(expected),'UTF8')),'hex');
 IF prior.id IS NOT NULL AND prior.result_kind IS DISTINCT FROM 'ORIGINAL_CLONE' THEN
  RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: result kind differs from frozen job; explicit reconciliation required' USING ERRCODE='55006'; END IF;
 IF prior.is_success THEN
  IF prior.result_kind<>'ORIGINAL_CLONE' OR prior.snapshot_id<>job.id OR prior.raw_result IS DISTINCT FROM expected
   OR prior.clone_fingerprint IS DISTINCT FROM digest THEN
   RAISE EXCEPTION 'Successful target is immutable' USING ERRCODE='23505'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public._generation_committed(s.id,job.id) r WHERE r.id=prior.id) THEN
   RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: committed clone projection changed' USING ERRCODE='55006'; END IF;
  q_id:=prior.version_question_id;
 ELSE
  INSERT INTO public.exam_versions(session_id,version_code) VALUES(s.id,(100+ver)::text) ON CONFLICT(session_id,version_code) DO NOTHING;
  SELECT id INTO v_id FROM public.exam_versions WHERE session_id=s.id AND version_code=(100+ver)::text;
  IF EXISTS(SELECT 1 FROM public.version_questions WHERE version_id=v_id AND source_question_id=(src->>'source_question_id')::uuid AND is_current) THEN
   RAISE EXCEPTION 'ERR_CONFIG_CONFLICT: display-only target requires explicit reconciliation' USING ERRCODE='23505'; END IF;
  INSERT INTO public.version_questions(version_id,source_question_id,question_no,content,options,correct_key,solution_md,
   canonical_question_no,canonical_options,canonical_correct_key,canonical_solution_md,has_warning,status,is_current)
  VALUES(v_id,(src->>'source_question_id')::uuid,(src->>'question_no')::int,input->>'question_text',input->'options',
   input->>'correct_answer',solution,(src->>'question_no')::int,input->'options',input->>'correct_answer',solution,
   false,'pending_review',true) RETURNING id INTO q_id;
  INSERT INTO public.generation_target_results(session_id,snapshot_id,job_token,version_index,source_question_id,question_no,
   is_success,error_code,attempts,seed,request_fingerprint,raw_result,version_question_id,result_kind,clone_fingerprint)
  VALUES(s.id,job.id,p_job_token,ver,(src->>'source_question_id')::uuid,(src->>'question_no')::int,true,NULL,0,
   job.base_seed+ver*1000+idx,NULL,expected,q_id,'ORIGINAL_CLONE',digest)
  ON CONFLICT(session_id,version_index,source_question_id) DO UPDATE SET snapshot_id=EXCLUDED.snapshot_id,job_token=EXCLUDED.job_token,
   question_no=EXCLUDED.question_no,is_success=true,error_code=NULL,attempts=0,seed=EXCLUDED.seed,request_fingerprint=NULL,
   raw_result=EXCLUDED.raw_result,version_question_id=EXCLUDED.version_question_id,result_kind=EXCLUDED.result_kind,
   clone_fingerprint=EXCLUDED.clone_fingerprint,created_at=now();
  UPDATE public.exam_sessions SET updated_at=clock_timestamp() WHERE id=s.id;
 END IF;
 RETURN jsonb_build_object('success',true,'replayed',coalesce(prior.is_success,false),'session_id',s.id,'snapshot_id',job.id,
  'version_index',ver,'source_question_id',src->'source_question_id','version_question_id',q_id,
  'result_kind','ORIGINAL_CLONE','clone_fingerprint',digest);
END $function$;
ALTER FUNCTION public.persist_generation_clone(uuid,uuid,jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.persist_generation_clone(uuid,uuid,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.persist_generation_clone(uuid,uuid,jsonb) TO service_role;

-- reuse_session_source(uuid,text,uuid,text,text,uuid)
CREATE OR REPLACE FUNCTION public.reuse_session_source(p_source_session_id uuid, p_source_type text, p_source_version_id uuid, p_generation_mode text, p_idempotency_key text, p_bank_item_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
    -- F05: only a backfilled MVP round (legacy Bank link) may lack a job snapshot. Any other
    -- round without one, including an EXT round, fails closed before any draft or receipt.
    -- Two statements: the Bank query must not be planned while the Bank tables are absent.
    IF NOT has_bank THEN
      RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: no frozen confirmed source' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.exam_bank_rounds r
      WHERE r.session_id = src_session.id AND r.owner_id = uid AND r.is_legacy
    ) THEN
      RAISE EXCEPTION 'ERR_SOURCE_NOT_READY: no frozen confirmed source' USING ERRCODE = '22023';
    END IF;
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
END $function$;
ALTER FUNCTION public.reuse_session_source(uuid,text,uuid,text,text,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.reuse_session_source(uuid,text,uuid,text,text,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reuse_session_source(uuid,text,uuid,text,text,uuid) TO authenticated;

-- Part B: undo 031 for the dev MVP writers (state before 031 on the target)
GRANT EXECUTE ON FUNCTION public.finalize_approve_session(uuid, uuid, timestamptz) TO authenticated, service_role;
GRANT DELETE ON TABLE public.exam_sessions TO authenticated;

-- Part C: ACL drift the runtime depends on
GRANT SELECT ON TABLE public.exam_sessions TO service_role;  -- 025
GRANT EXECUTE ON FUNCTION public.is_valid_variation_modes(jsonb) TO service_role;  -- dev and #112

-- Postconditions: fail the transaction instead of committing a partial repair.
DO $$
BEGIN
  IF to_regprocedure('public._generation_question_policy(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'repair: helper missing'; END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'save_generation_config') <> 1 THEN
    RAISE EXCEPTION 'repair: save_generation_config must have exactly one overload'; END IF;
  IF NOT has_function_privilege('authenticated', 'public.finalize_approve_session(uuid,uuid,timestamptz)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.finalize_approve_session(uuid,uuid,timestamptz)', 'EXECUTE') THEN
    RAISE EXCEPTION 'repair: approve grant missing'; END IF;
  IF NOT has_table_privilege('service_role', 'public.exam_sessions', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.exam_sessions', 'DELETE') THEN
    RAISE EXCEPTION 'repair: exam_sessions grants missing'; END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
