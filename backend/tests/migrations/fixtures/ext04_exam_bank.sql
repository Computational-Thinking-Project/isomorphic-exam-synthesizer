-- EXT-04 rehearsal. Promote after Q05; this file is outside the migration chain.
BEGIN;

DO $$ BEGIN
CREATE DOMAIN public.exam_bank_metadata AS jsonb
DEFAULT '{"school":null,"subject":null,"exam_type":null,"grade":null,"semester":null,"academic_year":null,"exam_date":null,"duration_minutes":null}'
CHECK (
    jsonb_typeof(VALUE) = 'object'
    AND VALUE ?& ARRAY['school','subject','exam_type','grade','semester',
                        'academic_year','exam_date','duration_minutes']
    AND VALUE - ARRAY['school','subject','exam_type','grade','semester',
                       'academic_year','exam_date','duration_minutes'] = '{}'::jsonb
);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS ext04_exam_sessions_id_owner
    ON public.exam_sessions(id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS ext04_exam_versions_id_session
    ON public.exam_versions(id, session_id);

CREATE TABLE IF NOT EXISTS public.exam_bank_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL,
    first_session_id uuid NOT NULL UNIQUE,
    display_name text NOT NULL CHECK (
        char_length(display_name) BETWEEN 1 AND 255 AND display_name = btrim(normalize(display_name))
    ),
    metadata public.exam_bank_metadata NOT NULL,
    tags text[] NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, owner_id),
    FOREIGN KEY (first_session_id, owner_id)
        REFERENCES public.exam_sessions(id, user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.exam_bank_rounds (
    session_id uuid PRIMARY KEY,
    bank_item_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    is_legacy boolean NOT NULL DEFAULT false,
    UNIQUE (session_id, bank_item_id),
    UNIQUE (session_id, bank_item_id, owner_id),
    FOREIGN KEY (session_id, owner_id)
        REFERENCES public.exam_sessions(id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (bank_item_id, owner_id)
        REFERENCES public.exam_bank_items(id, owner_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.exam_bank_version_codes (
    version_id uuid PRIMARY KEY,
    session_id uuid NOT NULL,
    bank_item_id uuid NOT NULL,
    public_version_code text NOT NULL,
    UNIQUE (bank_item_id, public_version_code),
    FOREIGN KEY (version_id, session_id)
        REFERENCES public.exam_versions(id, session_id) ON DELETE CASCADE,
    FOREIGN KEY (session_id, bank_item_id)
        REFERENCES public.exam_bank_rounds(session_id, bank_item_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.exam_bank_drafts (
    session_id uuid PRIMARY KEY,
    owner_id uuid NOT NULL,
    metadata public.exam_bank_metadata NOT NULL,
    source_type text CHECK (source_type IN ('original', 'version')),
    source_bank_item_id uuid,
    source_session_id uuid,
    source_version_id uuid,
    save_action text CHECK (save_action IN ('append_existing', 'create_new')),
    new_display_name text CHECK (
        char_length(new_display_name) BETWEEN 1 AND 255
        AND new_display_name = btrim(normalize(new_display_name))
    ),
    new_tags text[] NOT NULL DEFAULT '{}',
    CHECK (
        (source_type IS NULL AND source_bank_item_id IS NULL
            AND source_session_id IS NULL AND source_version_id IS NULL)
        OR (source_type IS NOT NULL AND source_bank_item_id IS NOT NULL
            AND source_session_id IS NOT NULL AND source_session_id <> session_id
            AND (source_version_id IS NOT NULL) = (source_type = 'version'))
    ),
    CHECK (save_action IS DISTINCT FROM 'append_existing' OR source_bank_item_id IS NOT NULL),
    FOREIGN KEY (session_id, owner_id)
        REFERENCES public.exam_sessions(id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (source_session_id, source_bank_item_id, owner_id)
        REFERENCES public.exam_bank_rounds(session_id, bank_item_id, owner_id),
    FOREIGN KEY (source_version_id, source_session_id)
        REFERENCES public.exam_versions(id, session_id)
);

ALTER TABLE public.exam_bank_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_bank_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_bank_version_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_bank_drafts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS exam_bank_items_owner ON public.exam_bank_items;
DROP POLICY IF EXISTS exam_bank_rounds_owner ON public.exam_bank_rounds;
DROP POLICY IF EXISTS exam_bank_version_codes_owner ON public.exam_bank_version_codes;
DROP POLICY IF EXISTS exam_bank_drafts_owner ON public.exam_bank_drafts;
CREATE POLICY exam_bank_items_owner ON public.exam_bank_items
    FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));
CREATE POLICY exam_bank_rounds_owner ON public.exam_bank_rounds
    FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));
CREATE POLICY exam_bank_version_codes_owner ON public.exam_bank_version_codes
    FOR SELECT TO authenticated USING (EXISTS (
        SELECT 1 FROM public.exam_bank_rounds r
        WHERE r.session_id = exam_bank_version_codes.session_id AND r.owner_id = (SELECT auth.uid())
    ));
CREATE POLICY exam_bank_drafts_owner ON public.exam_bank_drafts
    FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));
REVOKE ALL ON TABLE public.exam_bank_items, public.exam_bank_rounds,
    public.exam_bank_version_codes, public.exam_bank_drafts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.exam_bank_items, public.exam_bank_rounds,
    public.exam_bank_version_codes, public.exam_bank_drafts TO authenticated;

CREATE OR REPLACE FUNCTION public._ext04_tags(p_tags jsonb)
RETURNS text[] LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
BEGIN
    IF p_tags IS NULL THEN RETURN '{}'; END IF;
    IF jsonb_typeof(p_tags) <> 'array' THEN
        RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_tags) AS t(v) WHERE jsonb_typeof(v) <> 'string')
    THEN RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023'; END IF;
    RETURN (SELECT coalesce(array_agg(tag ORDER BY first_seen), '{}') FROM (
        SELECT normalized.tag, min(ord) AS first_seen
        FROM jsonb_array_elements_text(p_tags) WITH ORDINALITY t(value, ord)
        CROSS JOIN LATERAL (
            SELECT regexp_replace(normalize(value), '^[[:space:]]+|[[:space:]]+$', '', 'g') AS tag
        ) normalized
        WHERE normalized.tag <> ''
        GROUP BY normalized.tag
    ) tags);
END;
$$;

CREATE OR REPLACE FUNCTION public._ext04_bank_metadata(p_metadata jsonb)
RETURNS public.exam_bank_metadata
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE
    defaults CONSTANT jsonb := '{"school":null,"subject":null,"exam_type":null,"grade":null,"semester":null,"academic_year":null,"exam_date":null,"duration_minutes":null}';
    k text;
    v jsonb;
    value text;
    result jsonb := defaults;
BEGIN
    IF jsonb_typeof(p_metadata) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023';
    END IF;
    FOR k, v IN SELECT key, e.value FROM jsonb_each(p_metadata) AS e LOOP
        IF NOT (defaults ? k) THEN
            RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023';
        END IF;
        IF v = 'null'::jsonb THEN CONTINUE; END IF;
        value := v #>> '{}';
        CASE
        WHEN k IN ('school', 'subject', 'exam_type') AND jsonb_typeof(v) = 'string' THEN
            v := coalesce(to_jsonb(nullif(btrim(normalize(value)), '')), 'null'::jsonb);
        WHEN k = 'grade' AND jsonb_typeof(v) = 'number' AND value ~ '^([1-9]|1[0-2])$' THEN
            NULL;
        WHEN k = 'semester' AND jsonb_typeof(v) = 'number' AND value IN ('1', '2') THEN
            NULL;
        WHEN k = 'duration_minutes' AND jsonb_typeof(v) = 'number' AND value ~ '^[1-9][0-9]*$' THEN
            NULL;
        WHEN k = 'exam_date' AND jsonb_typeof(v) = 'string' AND value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
            PERFORM value::date;
        WHEN k = 'academic_year' AND jsonb_typeof(v) = 'string' AND value ~ '^[0-9]{4}-[0-9]{4}$' THEN
            IF left(value, 4)::int = 0 OR right(value, 4)::int <> left(value, 4)::int + 1 THEN
                RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023';
            END IF;
        ELSE
            RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023';
        END CASE;
        result := jsonb_set(result, ARRAY[k], v);
    END LOOP;
    RETURN result;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
    RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023';
END;
$$;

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
BEGIN
    IF actor IS NULL THEN RAISE EXCEPTION 'ERR_AUTH_REQUIRED' USING ERRCODE = '42501'; END IF;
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

    INSERT INTO public.exam_sessions (user_id, title, subject, grade)
    VALUES (actor, btrim(p_title), btrim(p_subject), p_grade)
    RETURNING * INTO created;
    INSERT INTO public.exam_bank_drafts (session_id, owner_id, metadata)
    VALUES (created.id, actor, draft_metadata);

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

CREATE OR REPLACE FUNCTION public.ext04_draft_state(p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
    draft public.exam_bank_drafts;
    s public.exam_sessions;
BEGIN
    SELECT * INTO s FROM public.exam_sessions WHERE id = p_session_id AND user_id = auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'ERR_SESSION_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    SELECT * INTO draft FROM public.exam_bank_drafts WHERE session_id = p_session_id AND owner_id = s.user_id;
    RETURN jsonb_build_object('title', s.title,
        'metadata', coalesce(draft.metadata, public._ext04_bank_metadata('{}')),
        'save_action', draft.save_action, 'new_display_name', draft.new_display_name,
        'new_tags', coalesce(draft.new_tags, '{}'), 'source_bank_item_id', draft.source_bank_item_id,
        'append_available', EXISTS (SELECT 1 FROM public.exam_bank_items b
            WHERE b.id = draft.source_bank_item_id AND b.owner_id = s.user_id AND b.metadata = draft.metadata));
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
            THEN btrim(normalize(p_patch->>'new_display_name')) ELSE d.new_display_name END,
        new_tags = CASE WHEN p_patch ? 'new_tags'
            THEN public._ext04_tags(nullif(p_patch->'new_tags', 'null'::jsonb)) ELSE d.new_tags END
    WHERE session_id = s.id;
    IF p_patch ? 'title' THEN
        UPDATE public.exam_sessions SET title = btrim(p_patch->>'title') WHERE id = s.id;
    END IF;
    RETURN public.ext04_draft_state(s.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.ext04_bank_list(p_filters jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    WITH params AS (
        SELECT greatest(1, least(1000000, coalesce((p_filters->>'page')::int, 1))) AS page,
            greatest(1, least(100, coalesce((p_filters->>'page_size')::int, 20))) AS page_size,
            lower(btrim(normalize(coalesce(p_filters->>'q', '')))) AS search,
            public._ext04_tags(p_filters->'tags') AS tags
    ), filtered AS (
        SELECT b.*,
            (SELECT count(*) FROM public.exam_bank_version_codes c WHERE c.bank_item_id = b.id) AS version_count
        FROM public.exam_bank_items b CROSS JOIN params p
        WHERE b.owner_id = auth.uid() AND b.tags @> p.tags
        AND (p.search = '' OR strpos(lower(b.display_name), p.search) > 0
            OR strpos(lower(coalesce(b.metadata->>'subject', '')), p.search) > 0
            OR strpos(coalesce(b.metadata->>'grade', ''), p.search) > 0
            OR strpos(coalesce(b.metadata->>'exam_date', ''), p.search) > 0
            OR strpos((b.created_at AT TIME ZONE 'UTC')::date::text, p.search) > 0)
        AND NOT EXISTS (
            SELECT 1 FROM jsonb_each(p_filters) AS f(key, value)
            WHERE b.metadata ? f.key AND b.metadata->f.key IS DISTINCT FROM f.value
        )
        AND (NOT p_filters ? 'exam_date_from' OR (b.metadata->>'exam_date')::date >= (p_filters->>'exam_date_from')::date)
        AND (NOT p_filters ? 'exam_date_to' OR (b.metadata->>'exam_date')::date <= (p_filters->>'exam_date_to')::date)
        AND (NOT p_filters ? 'created_from' OR (b.created_at AT TIME ZONE 'UTC')::date >= (p_filters->>'created_from')::date)
        AND (NOT p_filters ? 'created_to' OR (b.created_at AT TIME ZONE 'UTC')::date <= (p_filters->>'created_to')::date)
        AND (NOT p_filters ? 'generation_mode' OR EXISTS (
            SELECT 1 FROM public.exam_bank_rounds r
            LEFT JOIN public.generation_job_snapshots j ON j.session_id = r.session_id
            WHERE r.bank_item_id = b.id AND r.owner_id = b.owner_id
                AND coalesce(j.snapshot_payload->>'generation_mode', 'ai_generation') = p_filters->>'generation_mode'
        ))
    ), paged AS (
        SELECT id AS bank_item_id, display_name, metadata, tags, created_at, version_count
        FROM filtered ORDER BY created_at DESC, id
        LIMIT (SELECT page_size FROM params) OFFSET (SELECT (page - 1) * page_size FROM params)
    )
    SELECT jsonb_build_object('page', p.page, 'page_size', p.page_size,
        'total', (SELECT count(*) FROM filtered),
        'items', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY created_at DESC, bank_item_id), '[]') FROM paged t))
    FROM params p;
$$;

CREATE OR REPLACE FUNCTION public.ext04_bank_detail(p_bank_item_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    b public.exam_bank_items;
    original jsonb;
    versions jsonb;
BEGIN
    SELECT * INTO b FROM public.exam_bank_items WHERE id = p_bank_item_id AND owner_id = auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'ERR_BANK_ITEM_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    SELECT snapshot_payload->'confirmed_sources' INTO original
    FROM public.generation_job_snapshots WHERE session_id = b.first_session_id;
    IF FOUND THEN
        IF jsonb_typeof(original) IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION 'ERR_INCONSISTENT_ANSWER_KEYS' USING ERRCODE = '55006';
        END IF;
        SELECT jsonb_agg(jsonb_build_object(
            'source_question_id', q->>'source_question_id', 'question_no', q->'question_no',
            'content', q->'confirmed_input'->>'question_text', 'options', q->'confirmed_input'->'options',
            'correct_key', q->'confirmed_input'->>'correct_answer', 'solution_md', q->'confirmed_input'->>'solution'
        ) ORDER BY ord) INTO original FROM jsonb_array_elements(original) WITH ORDINALITY a(q, ord);
    ELSE
        SELECT jsonb_agg(jsonb_build_object(
            'source_question_id', id, 'question_no', question_no, 'content', raw_content,
            'options', options, 'correct_key', correct_key, 'solution_md', solution_md
        ) ORDER BY question_no) INTO original
        FROM public.source_questions WHERE session_id = b.first_session_id;
    END IF;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'version_id', c.version_id, 'session_id', c.session_id, 'public_version_code', c.public_version_code,
        'question_count', jsonb_array_length(v.questions), 'questions', v.questions,
        'generation_mode', coalesce(j.snapshot_payload->>'generation_mode', 'ai_generation')
    ) ORDER BY c.public_version_code, c.version_id), '[]') INTO versions
    FROM public.exam_bank_version_codes c
    JOIN public.exam_bank_rounds r ON r.session_id = c.session_id AND r.bank_item_id = c.bank_item_id
    LEFT JOIN public.generation_job_snapshots j ON j.session_id = r.session_id
    CROSS JOIN LATERAL (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
            'version_question_id', q.id, 'question_no', q.question_no, 'content', q.content,
            'options', q.options, 'correct_key', q.correct_key, 'solution_md', q.solution_md
        ) ORDER BY q.question_no), '[]') AS questions
        FROM public.version_questions q WHERE q.version_id = c.version_id AND q.is_current
    ) v
    WHERE r.bank_item_id = b.id AND r.owner_id = b.owner_id;
    RETURN jsonb_build_object('bank_item_id', b.id, 'display_name', b.display_name, 'metadata', b.metadata,
        'tags', b.tags, 'created_at', b.created_at, 'versions', versions,
        'original', jsonb_build_object('session_id', b.first_session_id, 'questions', coalesce(original, '[]')));
END;
$$;

CREATE OR REPLACE FUNCTION public.ext04_bank_patch(p_bank_item_id uuid, p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    b public.exam_bank_items;
BEGIN
    IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR p_patch = '{}'::jsonb
        OR p_patch - ARRAY['display_name','tags'] <> '{}'::jsonb
        OR (p_patch ? 'display_name' AND (
            jsonb_typeof(p_patch->'display_name') <> 'string'
            OR char_length(btrim(p_patch->>'display_name')) NOT BETWEEN 1 AND 255
        ))
        OR (p_patch ? 'tags' AND jsonb_typeof(p_patch->'tags') <> 'array')
    THEN RAISE EXCEPTION 'ERR_BANK_INPUT_INVALID' USING ERRCODE = '22023'; END IF;
    UPDATE public.exam_bank_items SET
        display_name = CASE WHEN p_patch ? 'display_name' THEN btrim(normalize(p_patch->>'display_name')) ELSE display_name END,
        tags = CASE WHEN p_patch ? 'tags' THEN public._ext04_tags(p_patch->'tags') ELSE tags END
    WHERE id = p_bank_item_id AND owner_id = auth.uid() RETURNING * INTO b;
    IF NOT FOUND THEN RAISE EXCEPTION 'ERR_BANK_ITEM_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
    RETURN jsonb_build_object('bank_item_id', b.id, 'display_name', b.display_name, 'tags', b.tags);
END;
$$;

REVOKE ALL ON FUNCTION public._ext04_tags(jsonb), public._ext04_bank_metadata(jsonb),
    public.ext04_create_draft(text, text, integer, uuid), public.ext04_draft_state(uuid),
    public.ext04_patch_draft(uuid, jsonb), public.ext04_bank_list(jsonb),
    public.ext04_bank_detail(uuid), public.ext04_bank_patch(uuid, jsonb)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._ext04_tags(jsonb), public._ext04_bank_metadata(jsonb),
    public.ext04_create_draft(text, text, integer, uuid), public.ext04_draft_state(uuid),
    public.ext04_patch_draft(uuid, jsonb), public.ext04_bank_list(jsonb),
    public.ext04_bank_detail(uuid), public.ext04_bank_patch(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public._bank_capacity_check(p_session_id uuid, p_n_versions int)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_owner uuid := auth.uid();
    v_target uuid;
    v_used int;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.exam_sessions s WHERE s.id = p_session_id AND s.user_id = v_owner
    ) THEN
        RAISE EXCEPTION 'ERR_SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;
    IF p_n_versions IS NULL OR p_n_versions NOT BETWEEN 1 AND 4 THEN
        RAISE EXCEPTION 'ERR_CONFIG_CONFLICT' USING ERRCODE = '22023';
    END IF;

    SELECT b.id INTO v_target
    FROM public.exam_bank_drafts d
    JOIN public.exam_bank_items b ON b.id = d.source_bank_item_id AND b.owner_id = d.owner_id
    WHERE d.session_id = p_session_id AND d.owner_id = v_owner
        AND d.save_action IS DISTINCT FROM 'create_new'
        AND d.metadata = b.metadata;
    IF NOT FOUND THEN RETURN; END IF;

    SELECT count(*) INTO v_used FROM public.exam_bank_version_codes
    WHERE bank_item_id = v_target AND public_version_code COLLATE "C" ~ '^[0-9]{3}$'
        AND public_version_code COLLATE "C" BETWEEN '101' AND '999';

    IF 899 - v_used < p_n_versions THEN
        RAISE EXCEPTION 'ERR_BANK_CAPACITY_EXCEEDED' USING ERRCODE = '55006';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public._bank_capacity_check(uuid, int) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public._backfill_legacy_exam_bank()
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    INSERT INTO public.exam_bank_items (owner_id, first_session_id, display_name, created_at)
    SELECT s.user_id, s.id, coalesce(nullif(btrim(left(btrim(normalize(s.title)), 255)), ''), 'Phiên đề'), s.created_at
    FROM public.exam_sessions s
    WHERE s.status IN ('approved', 'exported')
        AND NOT EXISTS (SELECT 1 FROM public.exam_bank_rounds r WHERE r.session_id = s.id)
    ON CONFLICT (first_session_id) DO NOTHING;

    INSERT INTO public.exam_bank_rounds (session_id, bank_item_id, owner_id, is_legacy)
    SELECT b.first_session_id, b.id, b.owner_id, true
    FROM public.exam_bank_items b
    JOIN public.exam_sessions s ON s.id = b.first_session_id
    WHERE s.status IN ('approved', 'exported')
    ON CONFLICT (session_id) DO NOTHING;

    INSERT INTO public.exam_bank_version_codes (version_id, session_id, bank_item_id, public_version_code)
    SELECT v.id, r.session_id, r.bank_item_id, v.version_code
    FROM public.exam_bank_rounds r JOIN public.exam_versions v ON v.session_id = r.session_id
    WHERE r.is_legacy
    ON CONFLICT (version_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public._backfill_legacy_exam_bank() FROM PUBLIC, anon, authenticated, service_role;

SELECT public._backfill_legacy_exam_bank();

COMMIT;
