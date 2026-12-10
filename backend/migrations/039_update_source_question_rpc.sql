-- SQE V3: trusted source writes, session CAS and late-write fencing.
-- Deploy with compatible ingestion/clone callers; stop and drain old writers first.
BEGIN;

CREATE FUNCTION public.update_source_question(
  p_session_id UUID, p_actor_id UUID, p_question_id UUID,
  p_expected_source_revision UUID, p_question JSONB, p_has_security_warning BOOLEAN
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET lock_timeout='5s' AS $$
DECLARE s public.exam_sessions; q public.source_questions; old_options JSONB; warning BOOLEAN;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'ARTIFACT_WORKER_REQUIRED' USING ERRCODE='42501';
  END IF;
  SELECT * INTO s FROM public.exam_sessions WHERE id=p_session_id FOR UPDATE;
  IF NOT FOUND OR p_actor_id IS NULL OR s.user_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'ARTIFACT_NOT_FOUND' USING ERRCODE='P0002';
  END IF;
  IF s.status IS DISTINCT FROM 'draft' OR s.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'ARTIFACT_SOURCE_LOCKED' USING ERRCODE='55000';
  END IF;
  IF p_expected_source_revision IS NULL THEN
    RAISE EXCEPTION 'SOURCE_EDIT_INVALID' USING ERRCODE='22023';
  END IF;
  IF s.source_content_revision IS DISTINCT FROM p_expected_source_revision THEN
    RAISE EXCEPTION 'ERR_SOURCE_REVISION_CONFLICT' USING ERRCODE='55000';
  END IF;
  SELECT * INTO q FROM public.source_questions
    WHERE id=p_question_id AND session_id=s.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ARTIFACT_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  IF jsonb_typeof(p_question) IS DISTINCT FROM 'object'
     OR NOT p_question ?& ARRAY['raw_content','options','correct_key']
     OR p_question - ARRAY['raw_content','options','correct_key'] <> '{}'::jsonb
     OR jsonb_typeof(p_question->'raw_content') IS DISTINCT FROM 'string'
     OR length(p_question->>'raw_content') NOT BETWEEN 1 AND 12000
     OR (p_question->>'raw_content') !~ '[^[:space:]]'
     OR jsonb_typeof(p_question->'correct_key') IS DISTINCT FROM 'string'
     OR (p_question->>'correct_key') NOT IN ('A','B','C','D')
     OR jsonb_typeof(p_question->'options') IS DISTINCT FROM 'object'
     OR NOT (p_question->'options') ?& ARRAY['A','B','C','D']
     OR (p_question->'options') - ARRAY['A','B','C','D'] <> '{}'::jsonb
     OR p_has_security_warning IS NULL THEN
    RAISE EXCEPTION 'SOURCE_EDIT_INVALID' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each(p_question->'options') e
      WHERE jsonb_typeof(e.value) <> 'string' OR (e.value #>> '{}') !~ '[^[:space:]]') THEN
    RAISE EXCEPTION 'SOURCE_EDIT_INVALID' USING ERRCODE='22023';
  END IF;
  warning := coalesce(q.has_security_warning,false) OR p_has_security_warning;
  old_options := CASE WHEN jsonb_typeof(q.options)='array' AND jsonb_array_length(q.options)=4
    THEN jsonb_build_object('A',q.options->0,'B',q.options->1,'C',q.options->2,'D',q.options->3)
    ELSE q.options END;
  -- Compare ordered option values; do not rewrite a legacy array on a true no-op.
  IF ROW(q.raw_content,old_options,q.correct_key,q.has_missing_answer,q.has_security_warning)
      IS DISTINCT FROM ROW(p_question->>'raw_content',p_question->'options',
        p_question->>'correct_key',false,warning) THEN
    UPDATE public.source_questions SET raw_content=p_question->>'raw_content',
      options=CASE WHEN old_options IS NOT DISTINCT FROM p_question->'options'
        THEN q.options ELSE p_question->'options' END, correct_key=p_question->>'correct_key',
      has_missing_answer=false, has_security_warning=warning, updated_at=clock_timestamp()
      WHERE id=q.id RETURNING * INTO q;
  END IF;
  SELECT * INTO s FROM public.exam_sessions WHERE id=s.id;
  RETURN jsonb_build_object('session_id',s.id,'source_revision',s.source_content_revision,
    'question',to_jsonb(q));
END $$;

CREATE FUNCTION public.replace_source_questions(
  p_session_id UUID,p_actor_id UUID,p_expected_source_revision UUID,p_questions JSONB
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET lock_timeout='5s' AS $$
DECLARE s public.exam_sessions; questions JSONB; item JSONB;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'ARTIFACT_WORKER_REQUIRED' USING ERRCODE='42501';
  END IF;
  SELECT * INTO s FROM public.exam_sessions WHERE id=p_session_id FOR UPDATE;
  IF NOT FOUND OR p_actor_id IS NULL OR s.user_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'ARTIFACT_NOT_FOUND' USING ERRCODE='P0002';
  END IF;
  IF s.status IS DISTINCT FROM 'draft' OR s.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'ARTIFACT_SOURCE_LOCKED' USING ERRCODE='55000';
  END IF;
  IF p_expected_source_revision IS NULL OR jsonb_typeof(p_questions) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'SOURCE_EDIT_INVALID' USING ERRCODE='22023';
  END IF;
  IF s.source_content_revision IS DISTINCT FROM p_expected_source_revision THEN
    RAISE EXCEPTION 'ERR_SOURCE_REVISION_CONFLICT' USING ERRCODE='55000';
  END IF;
  IF jsonb_array_length(p_questions) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'SOURCE_EDIT_INVALID' USING ERRCODE='22023';
  END IF;
  -- Trusted ingestion/clone data retains its solution and historical flags. This
  -- is a shape boundary, not editor-specific revalidation of historical content.
  FOR item IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
       OR NOT item ?& ARRAY['question_no','raw_content','options','correct_key']
       OR item - ARRAY['question_no','raw_content','options','correct_key','solution_md',
         'has_missing_answer','has_security_warning'] <> '{}'::jsonb
       OR jsonb_typeof(item->'question_no') IS DISTINCT FROM 'number'
       OR (item->>'question_no') !~ '^[1-9][0-9]*$'
       OR jsonb_typeof(item->'raw_content') IS DISTINCT FROM 'string'
       OR jsonb_typeof(item->'correct_key') IS DISTINCT FROM 'string'
       OR jsonb_typeof(item->'options') NOT IN ('array','object')
       OR (item ? 'solution_md' AND jsonb_typeof(item->'solution_md') NOT IN ('string','null'))
       OR (item ? 'has_missing_answer' AND jsonb_typeof(item->'has_missing_answer') <> 'boolean')
       OR (item ? 'has_security_warning' AND jsonb_typeof(item->'has_security_warning') <> 'boolean') THEN
      RAISE EXCEPTION 'SOURCE_EDIT_INVALID' USING ERRCODE='22023';
    END IF;
  END LOOP;
  IF (SELECT count(DISTINCT value->>'question_no') FROM jsonb_array_elements(p_questions))
      <> jsonb_array_length(p_questions) THEN
    RAISE EXCEPTION 'SOURCE_EDIT_INVALID' USING ERRCODE='22023';
  END IF;
  PERFORM public.replace_source_questions(p_session_id,p_questions);
  SELECT * INTO s FROM public.exam_sessions WHERE id=p_session_id;
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.question_no,q.id),'[]'::jsonb)
    INTO questions FROM public.source_questions q WHERE q.session_id=s.id;
  RETURN jsonb_build_object('success',true,'count',jsonb_array_length(questions),
    'source_revision',s.source_content_revision,'questions',questions);
END $$;

CREATE FUNCTION public.fence_source_write(
  p_session_id UUID,p_actor_id UUID,p_expected_source_revision UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp SET lock_timeout='5s' AS $$
DECLARE s public.exam_sessions; questions JSONB; outcome TEXT;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'ARTIFACT_WORKER_REQUIRED' USING ERRCODE='42501';
  END IF;
  SELECT * INTO s FROM public.exam_sessions WHERE id=p_session_id FOR UPDATE;
  IF NOT FOUND OR p_actor_id IS NULL OR s.user_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'ARTIFACT_NOT_FOUND' USING ERRCODE='P0002';
  END IF;
  IF p_expected_source_revision IS NULL THEN
    RAISE EXCEPTION 'SOURCE_EDIT_INVALID' USING ERRCODE='22023';
  END IF;
  IF s.status IS DISTINCT FROM 'draft' OR s.approved_at IS NOT NULL THEN
    outcome := 'source_locked';
  ELSIF s.source_content_revision IS DISTINCT FROM p_expected_source_revision THEN
    outcome := 'revision_advanced';
  ELSE
    outcome := 'fenced';
    -- A recovery barrier, not source replacement or artifact invalidation evidence.
    UPDATE public.exam_sessions SET source_content_revision=gen_random_uuid()
      WHERE id=s.id RETURNING * INTO s;
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.question_no,q.id),'[]'::jsonb)
    INTO questions FROM public.source_questions q WHERE q.session_id=s.id;
  RETURN jsonb_build_object('session_id',s.id,'outcome',outcome,'status',s.status,
    'source_revision',s.source_content_revision,'source_questions',questions);
END $$;

REVOKE ALL ON FUNCTION public.update_source_question(UUID,UUID,UUID,UUID,JSONB,BOOLEAN),
  public.replace_source_questions(UUID,UUID,UUID,JSONB), public.fence_source_write(UUID,UUID,UUID)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.update_source_question(UUID,UUID,UUID,UUID,JSONB,BOOLEAN),
  public.replace_source_questions(UUID,UUID,UUID,JSONB), public.fence_source_write(UUID,UUID,UUID)
  TO service_role;
REVOKE ALL ON FUNCTION public.replace_source_questions(UUID,JSONB)
  FROM PUBLIC,anon,authenticated,service_role;

REVOKE INSERT,UPDATE,DELETE ON public.source_questions FROM PUBLIC,anon,authenticated;
DO $$ DECLARE cols TEXT; role_name TEXT; BEGIN
  SELECT string_agg(quote_ident(attname),',') INTO cols FROM pg_attribute
    WHERE attrelid='public.source_questions'::regclass AND attnum>0 AND NOT attisdropped;
  EXECUTE format('REVOKE INSERT (%s),UPDATE (%s) ON public.source_questions FROM PUBLIC,anon,authenticated',cols,cols);
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_table_privilege(role_name,'public.source_questions','INSERT,UPDATE,DELETE')
       OR has_any_column_privilege(role_name,'public.source_questions','INSERT,UPDATE') THEN
      RAISE EXCEPTION 'SQE source DML remains inherited for %',role_name;
    END IF;
  END LOOP;
  -- The old helper must stay executable by the actual nested definer owners.
  IF EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid IN (
      'public.apply_pdf_ingest(uuid,uuid,uuid,uuid,text,jsonb)'::regprocedure,
      'public.replace_source_questions(uuid,uuid,uuid,jsonb)'::regprocedure)
      AND NOT has_function_privilege(p.proowner,
        'public.replace_source_questions(uuid,jsonb)','EXECUTE')) THEN
    RAISE EXCEPTION 'SQE internal replacement helper owner mismatch';
  END IF;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
