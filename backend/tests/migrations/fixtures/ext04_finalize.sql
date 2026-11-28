-- EXT-04 rehearsal only. Apply after ext04_exam_bank.sql on the disposable database.
BEGIN;

CREATE TABLE public.approved_exam_snapshots (
    session_id uuid PRIMARY KEY,
    bank_item_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    snapshot_revision text NOT NULL CHECK (snapshot_revision ~ '^sha256:[0-9a-f]{64}$'),
    snapshot_payload jsonb NOT NULL CHECK (jsonb_typeof(snapshot_payload) = 'object'),
    FOREIGN KEY (session_id, bank_item_id, owner_id)
        REFERENCES public.exam_bank_rounds(session_id, bank_item_id, owner_id)
);

CREATE TABLE public.finalize_approval_receipts (
    session_id uuid PRIMARY KEY REFERENCES public.approved_exam_snapshots(session_id),
    preview_revision text NOT NULL,
    receipt jsonb NOT NULL CHECK (jsonb_typeof(receipt) = 'object')
);

ALTER TABLE public.approved_exam_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finalize_approval_receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY ext04_snapshot_owner ON public.approved_exam_snapshots
    FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));
REVOKE ALL ON public.approved_exam_snapshots, public.finalize_approval_receipts
    FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.approved_exam_snapshots TO authenticated;

CREATE FUNCTION public._ext04_hash(p_document jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
    SELECT 'sha256:' || encode(sha256(convert_to(p_document::text, 'UTF8')), 'hex');
$$;

-- The owner-scoped wrapper exposes only the preview envelope. Its revision binds
-- the exact persisted projection and evidence that the API validates with R09.
CREATE FUNCTION public._ext04_finalize_context(p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE
    s public.exam_sessions;
    d public.exam_bank_drafts;
    b public.exam_bank_items;
    current_metadata public.exam_bank_metadata;
    v_ids uuid[];
    codes text[];
    mapping jsonb;
    envelope jsonb;
    evidence jsonb;
BEGIN
    SELECT * INTO STRICT s FROM public.exam_sessions WHERE id = p_session_id;
    SELECT * INTO d FROM public.exam_bank_drafts WHERE session_id = s.id AND owner_id = s.user_id;
    current_metadata := coalesce(d.metadata, public._ext04_bank_metadata('{}'));
    IF d.source_bank_item_id IS NOT NULL AND d.save_action IS DISTINCT FROM 'create_new' THEN
        SELECT * INTO b FROM public.exam_bank_items
        WHERE id = d.source_bank_item_id AND owner_id = s.user_id AND metadata = current_metadata;
        IF NOT FOUND AND d.save_action = 'append_existing' THEN
            RAISE EXCEPTION 'ERR_BANK_TARGET_INVALID' USING ERRCODE = '55006';
        END IF;
    END IF;

    SELECT array_agg(id ORDER BY version_code, id) INTO v_ids
    FROM public.exam_versions WHERE session_id = s.id;
    IF coalesce(cardinality(v_ids), 0) NOT BETWEEN 1 AND 4 THEN
        RAISE EXCEPTION 'ERR_VERSIONS_NOT_FINALIZED' USING ERRCODE = '55006';
    END IF;

    SELECT array_agg(code ORDER BY code) INTO codes FROM (
        SELECT n::text AS code FROM generate_series(101, 999) n
        WHERE NOT EXISTS (
            SELECT 1 FROM public.exam_bank_version_codes c WHERE c.bank_item_id = b.id
                AND c.public_version_code = n::text
        )
        ORDER BY n LIMIT cardinality(v_ids)
    ) available;
    IF coalesce(cardinality(codes), 0) <> cardinality(v_ids) THEN
        RAISE EXCEPTION 'ERR_BANK_CAPACITY_EXCEEDED' USING ERRCODE = '55006';
    END IF;
    SELECT jsonb_agg(jsonb_build_object('version_id', x.id, 'public_version_code', x.code) ORDER BY x.ord)
    INTO mapping FROM unnest(v_ids, codes) WITH ORDINALITY x(id, code, ord);
    envelope := jsonb_build_object(
        'title', s.title, 'metadata', current_metadata, 'bank_item_id', b.id,
        'save_action', CASE WHEN b.id IS NULL THEN 'create_new' ELSE 'append_existing' END,
        'version_mapping', mapping);
    evidence := jsonb_build_object(
        'session_id', s.id,
        'name', CASE WHEN b.id IS NULL THEN d.new_display_name END,
        'tags', CASE WHEN b.id IS NULL THEN coalesce(d.new_tags, '{}') END,
        'versions', (SELECT jsonb_agg(to_jsonb(v) ORDER BY v.id)
            FROM public.exam_versions v WHERE v.session_id = s.id),
        'questions', (SELECT jsonb_agg(to_jsonb(q) ORDER BY q.id)
            FROM public.version_questions q WHERE q.version_id = ANY(v_ids) AND q.is_current),
        'answers', (SELECT jsonb_agg(to_jsonb(k) ORDER BY k.id)
            FROM public.answer_keys k WHERE k.version_id = ANY(v_ids)),
        'sources', (SELECT jsonb_agg(to_jsonb(src) ORDER BY src.id)
            FROM public.source_questions src WHERE src.session_id = s.id),
        'config', (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id)
            FROM public.generation_configs c WHERE c.session_id = s.id),
        'job', (SELECT to_jsonb(j) FROM public.generation_job_snapshots j WHERE j.session_id = s.id),
        'ledger', (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id)
            FROM public.generation_target_results l WHERE l.session_id = s.id)
    );
    RETURN envelope || jsonb_build_object(
        'bank_display_name', coalesce(b.display_name, d.new_display_name, btrim(normalize(s.title))),
        'preview_revision', public._ext04_hash(envelope || evidence));
END;
$$;

CREATE FUNCTION public.ext04_preview_context(p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    s public.exam_sessions;
    receipt jsonb;
    printable jsonb;
    display_name text;
BEGIN
    SELECT * INTO s FROM public.exam_sessions WHERE id = p_session_id AND user_id = auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'ERR_SESSION_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    IF s.status IN ('approved', 'exported') THEN
        receipt := public.ext04_finalize_receipt(s.id);
        SELECT snapshot_payload->'metadata' INTO printable
        FROM public.approved_exam_snapshots WHERE session_id = s.id;
        SELECT b.display_name INTO STRICT display_name FROM public.exam_bank_items b
        WHERE b.id = (receipt->>'bank_item_id')::uuid AND b.owner_id = s.user_id;
        RETURN jsonb_build_object('title', s.title,
            'metadata', coalesce(printable, public._ext04_bank_metadata('{}')::jsonb),
            'bank_item_id', receipt->'bank_item_id', 'bank_display_name', display_name,
            'save_action', receipt->'save_action',
            'version_mapping', receipt->'versions', 'preview_revision', receipt->'preview_revision');
    END IF;
    IF s.status <> 'reviewed' OR s.approved_at IS NOT NULL OR s.active_job_id IS NOT NULL
        OR (public._review_progress(s.id)->>'ready')::boolean IS DISTINCT FROM true
    THEN RAISE EXCEPTION 'ERR_INVALID_SESSION_STATE' USING ERRCODE = '55006'; END IF;
    RETURN public._ext04_finalize_context(p_session_id);
END;
$$;

CREATE FUNCTION public.ext04_finalize_receipt(p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    s public.exam_sessions;
    r public.exam_bank_rounds;
    result jsonb;
    mapping jsonb;
BEGIN
    SELECT * INTO s FROM public.exam_sessions WHERE id = p_session_id AND user_id = auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'ERR_SESSION_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    IF s.status NOT IN ('approved', 'exported') AND s.approved_at IS NULL THEN
        RAISE EXCEPTION 'ERR_FINALIZE_RECEIPT_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;
    SELECT receipt INTO result FROM public.finalize_approval_receipts WHERE session_id = s.id;
    IF FOUND THEN RETURN result; END IF;

    SELECT * INTO r FROM public.exam_bank_rounds WHERE session_id = s.id AND owner_id = s.user_id;
    SELECT jsonb_agg(jsonb_build_object('version_id', version_id, 'public_version_code', public_version_code)
        ORDER BY public_version_code, version_id) INTO mapping
    FROM public.exam_bank_version_codes WHERE session_id = s.id AND bank_item_id = r.bank_item_id;
    IF r.is_legacy IS DISTINCT FROM true OR s.approved_at IS NULL OR mapping IS NULL
        OR s.status NOT IN ('approved', 'exported')
        OR jsonb_array_length(mapping) <> (SELECT count(*) FROM public.exam_versions WHERE session_id = s.id)
    THEN RAISE EXCEPTION 'ERR_FINALIZE_RECEIPT_UNAVAILABLE' USING ERRCODE = '55006'; END IF;
    RETURN jsonb_build_object('session_id', s.id, 'status', s.status, 'approved_at', s.approved_at,
        'message', 'Đã duyệt và lưu', 'bank_item_id', r.bank_item_id, 'save_action', 'create_new',
        'preview_revision', NULL, 'versions', mapping);
END;
$$;

-- Only the backend can attest that it verified the Preview projection and R09.
-- Recompute the bound revision under the shared session / bank locks.
CREATE FUNCTION public.ext04_rehearse_approve(p_session_id uuid, p_actor_id uuid, p_preview_revision text)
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
    -- Reuse the existing strict readiness, finalized key and audit transaction
    -- in this rehearsal. Its direct EXECUTE grant is a Q05 cutover concern.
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

REVOKE ALL ON FUNCTION public._ext04_hash(jsonb), public._ext04_finalize_context(uuid),
    public.ext04_preview_context(uuid), public.ext04_finalize_receipt(uuid),
    public.ext04_rehearse_approve(uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ext04_preview_context(uuid), public.ext04_finalize_receipt(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ext04_rehearse_approve(uuid, uuid, text) TO service_role;

COMMIT;
