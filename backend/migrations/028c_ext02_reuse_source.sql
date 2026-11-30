-- EXT-02 Step 7 (PR #112): create a new draft session from an approved round.
-- Number 028c is tentative (Q05 on #111). It does not require EXT-04 to be applied: the Bank
-- tables are looked up at run time (to_regclass) and the capacity helper through
-- public._ext02_bank_capacity (028). A request that names a Bank item fails closed with
-- ERR_BANK_UNAVAILABLE while the EXT-04 tables are absent. Forward-only.
BEGIN;

-- Idempotency receipts for reuse requests, keyed per user. Private to SECURITY DEFINER RPCs.
CREATE TABLE IF NOT EXISTS public.ext02_reuse_receipts (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  request_fingerprint text NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
  source_session_id uuid NOT NULL,
  new_session_id uuid NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  generation_mode text NOT NULL CHECK (generation_mode IN ('ai_generation','shuffle_only')),
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, idempotency_key)
);
ALTER TABLE public.ext02_reuse_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ext02_reuse_receipts FROM PUBLIC, anon, authenticated, service_role;

-- Builds the new draft source from either
--   'original': the immutable confirmed source frozen in the first round's job snapshot or,
--               for an approved MVP round that never had a job snapshot (Bank backfill), its own
--               source_questions after an integrity check (Q05 decision 1 on #114), or
--   'version' : the stored post-shuffle projection of one finalized version (display order,
--               options, display key and solution as persisted; the old shuffle seed is not applied).
-- The source round is named by p_source_session_id, or by p_bank_item_id (I-EXT-02), where
-- 'original' is the item's first session and 'version' is one of the item's coded versions.
-- When the source round belongs to a Bank item, the new draft is linked to it in
-- exam_bank_drafts with the item's metadata, so the default save target is that item.
-- The new session is a draft whose next_step is read from its own evidence: 'confirm_source' while
-- the source needs confirmation, 'stage2_config' once it is ready (Q05 decision 3). A full Bank
-- item does not block the draft: capacity is checked with the real version count when the config
-- is saved and before claim, and again by EXT-04 Approve (Q05 decision 2). Same key + payload returns the
-- same session; a different payload raises ERR_IDEMPOTENCY_CONFLICT; any failure rolls back.
DROP FUNCTION IF EXISTS public.reuse_session_source(uuid, text, uuid, text, text);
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
