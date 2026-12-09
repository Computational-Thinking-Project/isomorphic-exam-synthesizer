-- Allocate management names only; never rewrite historical rows or printed titles.
BEGIN;

CREATE OR REPLACE FUNCTION public._ext04_allocate_display_name(
    p_owner uuid, p_name text, p_session uuid DEFAULT NULL, p_bank uuid DEFAULT NULL
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    requested text := btrim(normalize(p_name));
    base text;
    candidate text;
    suffix text;
    n bigint := 2;
BEGIN
    IF p_owner IS NULL OR requested IS NULL OR char_length(requested) NOT BETWEEN 1 AND 255 THEN
        RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('ext04_names:' || p_owner::text, 0));
    -- A no-op rename preserves even a historical duplicate.
    IF EXISTS (SELECT 1 FROM public.exam_bank_drafts d
        JOIN public.exam_sessions s ON s.id = d.session_id
        WHERE d.owner_id = p_owner AND d.session_id = p_session
          AND btrim(normalize(coalesce(d.new_display_name, s.title))) = requested)
       OR EXISTS (SELECT 1 FROM public.exam_bank_items b WHERE b.owner_id = p_owner
          AND b.id = p_bank AND btrim(normalize(b.display_name)) = requested) THEN
        RETURN requested;
    END IF;
    base := regexp_replace(requested, '( \([0-9]+\))+$', '');
    IF base = '' THEN base := requested; END IF;
    candidate := requested;
    LOOP
        EXIT WHEN NOT EXISTS (
            SELECT 1 FROM public.exam_sessions s
            LEFT JOIN public.exam_bank_drafts d ON d.session_id = s.id AND d.owner_id = s.user_id
            WHERE s.user_id = p_owner AND s.id IS DISTINCT FROM p_session
              AND s.status NOT IN ('approved', 'exported')
              AND lower(btrim(normalize(coalesce(d.new_display_name, s.title)))) = lower(candidate)
            UNION ALL
            SELECT 1 FROM public.exam_bank_items b
            WHERE b.owner_id = p_owner AND b.id IS DISTINCT FROM p_bank
              AND lower(btrim(normalize(b.display_name))) = lower(candidate)
        );
        suffix := ' (' || n::text || ')';
        candidate := left(base, 255 - char_length(suffix)) || suffix;
        n := n + 1;
    END LOOP;
    RETURN candidate;
END;
$$;
REVOKE ALL ON FUNCTION public._ext04_allocate_display_name(uuid,text,uuid,uuid)
    FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.ext04_create_draft(
    p_title text, p_subject text, p_grade integer, p_source_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    actor uuid := auth.uid();
    created public.exam_sessions;
    source public.exam_sessions;
    draft_metadata public.exam_bank_metadata := public._ext04_bank_metadata('{}');
    original public.source_questions;
    cloned_id uuid;
    allocated_name text;
BEGIN
    IF actor IS NULL THEN RAISE EXCEPTION 'ERR_AUTH_REQUIRED' USING ERRCODE = '42501'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('ext04_names:' || actor::text, 0));
    IF p_source_id IS NULL THEN
        SELECT coalesce((SELECT (to_jsonb(u) - 'user_id')::public.exam_bank_metadata
            FROM public.user_exam_settings u WHERE u.user_id = actor), draft_metadata) INTO draft_metadata;
    ELSE
        SELECT * INTO source FROM public.exam_sessions WHERE id = p_source_id AND user_id = actor FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'ERR_SESSION_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
        p_title := coalesce(p_title, left(source.title, 255 - char_length(' (Bản sao)')) || ' (Bản sao)');
        p_subject := coalesce(nullif(source.subject, ''), 'Toán');
        p_grade := source.grade;
        SELECT coalesce(d.metadata, b.metadata, draft_metadata) INTO draft_metadata
        FROM public.exam_sessions s
        LEFT JOIN public.exam_bank_drafts d ON d.session_id = s.id AND d.owner_id = s.user_id
        LEFT JOIN public.exam_bank_rounds r ON r.session_id = s.id AND r.owner_id = s.user_id
        LEFT JOIN public.exam_bank_items b ON b.id = r.bank_item_id AND b.owner_id = r.owner_id
        WHERE s.id = source.id;
    END IF;
    IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 1 AND 255
        OR p_subject IS NULL OR char_length(btrim(p_subject)) > 100
        OR p_grade IS NULL OR p_grade NOT BETWEEN 1 AND 12
    THEN RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023'; END IF;

    allocated_name := public._ext04_allocate_display_name(actor, p_title);
    INSERT INTO public.exam_sessions (user_id, title, subject, grade)
    VALUES (actor, btrim(p_title), btrim(p_subject), p_grade)
    RETURNING * INTO created;
    INSERT INTO public.exam_bank_drafts (session_id, owner_id, metadata, new_display_name)
    VALUES (created.id, actor, draft_metadata, allocated_name);

    IF p_source_id IS NOT NULL THEN
        FOR original IN SELECT * FROM public.source_questions WHERE session_id = p_source_id ORDER BY question_no LOOP
            INSERT INTO public.source_questions (
                session_id, question_no, raw_content, options, correct_key, solution_md,
                has_missing_answer, has_security_warning
            ) VALUES (
                created.id, original.question_no, original.raw_content, original.options,
                original.correct_key, original.solution_md,
                original.has_missing_answer, original.has_security_warning
            ) RETURNING id INTO cloned_id;
            INSERT INTO public.question_blueprints (
                source_question_id, variables, domains, invariants, variation_modes, rule_summary, confirmed_at
            )
            SELECT cloned_id, variables, domains, invariants, variation_modes, rule_summary, confirmed_at
            FROM public.question_blueprints WHERE source_question_id = original.id;
        END LOOP;
    END IF;
    RETURN to_jsonb(created);
END;
$$;

CREATE OR REPLACE FUNCTION public.ext04_patch_draft(p_session_id uuid, p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    s public.exam_sessions;
    d public.exam_bank_drafts;
    next_metadata public.exam_bank_metadata;
    next_action text;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('ext04_names:' || auth.uid()::text, 0));
    SELECT * INTO s FROM public.exam_sessions WHERE id = p_session_id AND user_id = auth.uid() FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'ERR_SESSION_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    IF s.status IN ('approved', 'exported') OR s.approved_at IS NOT NULL THEN
        RAISE EXCEPTION 'ERR_SESSION_LOCKED' USING ERRCODE = '55000';
    END IF;
    IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR p_patch = '{}'::jsonb
        OR p_patch - ARRAY['title','metadata','save_action','new_display_name','new_tags'] <> '{}'::jsonb
        OR (p_patch ? 'title' AND (
            jsonb_typeof(p_patch->'title') <> 'string'
            OR char_length(btrim(p_patch->>'title')) NOT BETWEEN 1 AND 255
        ))
        OR (p_patch ? 'metadata' AND jsonb_typeof(p_patch->'metadata') <> 'object')
        OR (p_patch->>'save_action' NOT IN ('append_existing', 'create_new'))
        OR (p_patch->'new_display_name' <> 'null'::jsonb AND (
            jsonb_typeof(p_patch->'new_display_name') <> 'string'
            OR char_length(btrim(p_patch->>'new_display_name')) NOT BETWEEN 1 AND 255
        )) THEN
        RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.exam_bank_drafts (session_id, owner_id)
    VALUES (s.id, s.user_id) ON CONFLICT (session_id) DO NOTHING;
    SELECT * INTO STRICT d FROM public.exam_bank_drafts WHERE session_id = s.id;
    next_metadata := CASE WHEN p_patch ? 'metadata'
        THEN public._ext04_bank_metadata(d.metadata::jsonb || p_patch->'metadata') ELSE d.metadata END;
    next_action := CASE WHEN p_patch ? 'save_action' THEN p_patch->>'save_action' ELSE d.save_action END;
    IF next_action = 'append_existing' AND NOT EXISTS (
        SELECT 1 FROM public.exam_bank_items b
        WHERE b.id = d.source_bank_item_id AND b.owner_id = s.user_id AND b.metadata = next_metadata
    ) THEN
        IF p_patch ? 'save_action' THEN
            RAISE EXCEPTION 'ERR_BANK_TARGET_INVALID' USING ERRCODE = '55006';
        END IF;
        next_action := NULL;
    END IF;
    UPDATE public.exam_bank_drafts
    SET metadata = next_metadata, save_action = next_action,
        new_display_name = CASE WHEN p_patch ? 'new_display_name'
            THEN public._ext04_allocate_display_name(s.user_id,
                coalesce(p_patch->>'new_display_name', p_patch->>'title', s.title), s.id)
            ELSE d.new_display_name END,
        new_tags = CASE WHEN p_patch ? 'new_tags'
            THEN public._ext04_tags(nullif(p_patch->'new_tags', 'null'::jsonb)) ELSE d.new_tags END
    WHERE session_id = s.id;
    IF p_patch ? 'title' THEN
        UPDATE public.exam_sessions SET title = btrim(p_patch->>'title') WHERE id = s.id;
    END IF;
    RETURN public.ext04_draft_state(s.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.ext04_bank_patch(p_bank_item_id uuid, p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    b public.exam_bank_items;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('ext04_names:' || auth.uid()::text, 0));
    IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR p_patch = '{}'::jsonb
        OR p_patch - ARRAY['display_name','tags'] <> '{}'::jsonb
        OR (p_patch ? 'display_name' AND (
            jsonb_typeof(p_patch->'display_name') <> 'string'
            OR char_length(btrim(p_patch->>'display_name')) NOT BETWEEN 1 AND 255
        ))
        OR (p_patch ? 'tags' AND jsonb_typeof(p_patch->'tags') <> 'array')
    THEN RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023'; END IF;
    UPDATE public.exam_bank_items SET
        display_name = CASE WHEN p_patch ? 'display_name' THEN public._ext04_allocate_display_name(auth.uid(), p_patch->>'display_name', NULL, p_bank_item_id) ELSE display_name END,
        tags = CASE WHEN p_patch ? 'tags' THEN public._ext04_tags(p_patch->'tags') ELSE tags END
    WHERE id = p_bank_item_id AND owner_id = auth.uid() RETURNING * INTO b;
    IF NOT FOUND THEN RAISE EXCEPTION 'ERR_BANK_ITEM_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    RETURN jsonb_build_object('bank_item_id', b.id, 'display_name', b.display_name, 'tags', b.tags);
END;
$$;

CREATE OR REPLACE FUNCTION public.ext04_approve_session(p_session_id uuid, p_actor_id uuid, p_preview_revision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    s public.exam_sessions;
    d public.exam_bank_drafts;
    previous public.finalize_approval_receipts;
    context jsonb;
    target_id uuid;
    payload jsonb;
    approval jsonb;
    receipt jsonb;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('ext04_names:' || p_actor_id::text, 0));
    SELECT * INTO s FROM public.exam_sessions WHERE id = p_session_id AND user_id = p_actor_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'ERR_SESSION_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    IF p_preview_revision IS NULL OR p_preview_revision !~ '^sha256:[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'ERR_FINALIZE_PREVIEW_STALE' USING ERRCODE = '55006';
    END IF;
    SELECT * INTO previous FROM public.finalize_approval_receipts WHERE session_id = s.id;
    IF FOUND AND previous.preview_revision = p_preview_revision THEN RETURN previous.receipt; END IF;
    IF s.status <> 'reviewed' OR s.approved_at IS NOT NULL OR s.active_job_id IS NOT NULL THEN
        RAISE EXCEPTION 'ERR_FINALIZE_PREVIEW_STALE' USING ERRCODE = '55006';
    END IF;

    SELECT * INTO d FROM public.exam_bank_drafts WHERE session_id = s.id AND owner_id = s.user_id;
    -- Lock before calculating remaining capacity, even when the target became ineligible.
    PERFORM 1 FROM public.exam_bank_items WHERE id = d.source_bank_item_id AND owner_id = s.user_id FOR UPDATE;
    context := public._ext04_finalize_context(s.id);
    IF context->>'preview_revision' IS DISTINCT FROM p_preview_revision THEN
        RAISE EXCEPTION 'ERR_FINALIZE_PREVIEW_STALE' USING ERRCODE = '55006';
    END IF;
    target_id := (context->>'bank_item_id')::uuid;
    -- Reuse the existing strict readiness, finalized key and audit transaction.
    -- The same trusted DB owner calls this after cutover revokes direct EXECUTE.
    approval := public.finalize_approve_session(s.id, p_actor_id, s.updated_at);
    IF target_id IS NULL THEN
        INSERT INTO public.exam_bank_items (owner_id, first_session_id, display_name, metadata, tags)
        VALUES (s.user_id, s.id, coalesce(d.new_display_name, btrim(normalize(s.title))),
            (context->'metadata')::public.exam_bank_metadata, coalesce(d.new_tags, '{}'))
        RETURNING id INTO target_id;
    END IF;
    INSERT INTO public.exam_bank_rounds (session_id, bank_item_id, owner_id, is_legacy)
    VALUES (s.id, target_id, s.user_id, false);
    INSERT INTO public.exam_bank_version_codes (version_id, session_id, bank_item_id, public_version_code)
    SELECT (m->>'version_id')::uuid, s.id, target_id, m->>'public_version_code'
    FROM jsonb_array_elements(context->'version_mapping') m;

    SELECT jsonb_build_object('session_id', s.id, 'bank_item_id', target_id,
        'title', s.title, 'metadata', context->'metadata',
        'versions', jsonb_agg(jsonb_build_object(
            'version_id', c.version_id, 'public_version_code', c.public_version_code,
            'questions', v.questions) ORDER BY c.public_version_code))
    INTO payload FROM public.exam_bank_version_codes c
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object(
            'version_question_id', q.id, 'source_question_id', q.source_question_id,
            'canonical_question_no', q.canonical_question_no, 'content', q.content,
            'options', q.options, 'correct_key', q.correct_key, 'solution_md', q.solution_md
        ) ORDER BY q.question_no) AS questions
        FROM public.version_questions q WHERE q.version_id = c.version_id AND q.is_current
    ) v WHERE c.session_id = s.id AND c.bank_item_id = target_id;
    INSERT INTO public.approved_exam_snapshots (session_id, bank_item_id, owner_id, snapshot_revision, snapshot_payload)
    VALUES (s.id, target_id, s.user_id, public._ext04_hash(payload), payload);
    receipt := jsonb_build_object(
        'session_id', s.id, 'status', 'approved', 'approved_at', approval->'approved_at',
        'message', 'Đã duyệt và lưu', 'bank_item_id', target_id, 'save_action', context->'save_action',
        'preview_revision', p_preview_revision, 'versions', context->'version_mapping');
    INSERT INTO public.finalize_approval_receipts VALUES (s.id, p_preview_revision, receipt);
    DELETE FROM public.exam_bank_drafts WHERE session_id = s.id AND owner_id = s.user_id;
    RETURN receipt;
END;
$$;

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

  PERFORM pg_advisory_xact_lock(hashtextextended('ext04_names:' || uid::text, 0));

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
        source_bank_item_id, source_session_id, source_version_id, new_display_name)
      VALUES (new_id, uid, bank.metadata, p_source_type, bank.id, src_session.id, p_source_version_id,
        public._ext04_allocate_display_name(uid, src_session.title, new_id));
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

NOTIFY pgrst, 'reload schema';
COMMIT;
