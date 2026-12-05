BEGIN;

ALTER TABLE public.exam_bank_items ADD COLUMN updated_at timestamptz;
ALTER TABLE public.exam_bank_rounds ADD COLUMN round_number integer;

WITH ranked AS (
    SELECT r.session_id, row_number() OVER (
        PARTITION BY r.bank_item_id ORDER BY s.approved_at NULLS LAST, s.created_at, r.session_id
    ) AS number
    FROM public.exam_bank_rounds r JOIN public.exam_sessions s ON s.id = r.session_id
)
UPDATE public.exam_bank_rounds r SET round_number = ranked.number
FROM ranked WHERE ranked.session_id = r.session_id;

ALTER TABLE public.exam_bank_rounds
    ALTER COLUMN round_number SET NOT NULL,
    ADD CONSTRAINT exam_bank_round_number_positive CHECK (round_number > 0),
    ADD CONSTRAINT exam_bank_round_number_unique UNIQUE (bank_item_id, round_number);

CREATE FUNCTION public._workspace_set_round_number()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    PERFORM 1 FROM public.exam_bank_items b WHERE b.id = NEW.bank_item_id FOR UPDATE;
    SELECT coalesce(max(r.round_number), 0) + 1 INTO NEW.round_number
    FROM public.exam_bank_rounds r WHERE r.bank_item_id = NEW.bank_item_id;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._workspace_set_round_number() FROM PUBLIC;
CREATE TRIGGER workspace_set_round_number BEFORE INSERT ON public.exam_bank_rounds
FOR EACH ROW EXECUTE FUNCTION public._workspace_set_round_number();

CREATE FUNCTION public._workspace_touch_bank()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._workspace_touch_bank() FROM PUBLIC;
CREATE TRIGGER workspace_touch_bank BEFORE UPDATE OF display_name, tags ON public.exam_bank_items
FOR EACH ROW WHEN (OLD.display_name IS DISTINCT FROM NEW.display_name OR OLD.tags IS DISTINCT FROM NEW.tags)
EXECUTE FUNCTION public._workspace_touch_bank();

CREATE INDEX workspace_sessions_owner_created ON public.exam_sessions (user_id, created_at DESC, id DESC);
CREATE INDEX workspace_sessions_owner_updated ON public.exam_sessions (user_id, updated_at DESC, id DESC);

CREATE FUNCTION public._workspace_source_ready(p_session_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    evidence jsonb;
BEGIN
    evidence := public.get_generation_source_snapshot(p_session_id);
    IF evidence->'ready' = 'true'::jsonb THEN RETURN true; END IF;
    IF evidence->>'reason' IS DISTINCT FROM 'NO_CONFIRMATION' THEN RETURN false; END IF;

    -- The detail endpoint also accepts historical confirmed Blueprints.
    RETURN EXISTS (SELECT 1 FROM public.source_questions WHERE session_id = p_session_id)
       AND NOT EXISTS (
           SELECT 1 FROM public.source_questions s
           LEFT JOIN public.question_blueprints b ON b.source_question_id = s.id
           WHERE s.session_id = p_session_id
           GROUP BY s.id
           HAVING count(b.id) <> 1 OR count(b.confirmed_at) <> 1 OR NOT coalesce(bool_and(
               jsonb_typeof(to_jsonb(b.variation_modes)) = 'array' AND NOT EXISTS (
                   SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(to_jsonb(b.variation_modes)) = 'array'
                       THEN to_jsonb(b.variation_modes) ELSE '[]'::jsonb END) mode
                   WHERE jsonb_typeof(mode) <> 'string' OR btrim(mode #>> '{}') = ''
               )
           ), false)
       );
END;
$$;
REVOKE ALL ON FUNCTION public._workspace_source_ready(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._workspace_source_ready(uuid) TO authenticated;

-- All reads run as the signed-in owner and keep the existing RLS policies active.
CREATE FUNCTION public.workspace_exam_list(
    p_view text, p_bank boolean, p_sort text, p_query text, p_statuses text[],
    p_page integer, p_size integer, p_bank_id uuid DEFAULT NULL, p_session_id uuid DEFAULT NULL,
    p_step text DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql SET search_path = pg_catalog AS $$
    WITH owned AS (
        SELECT s.id, s.title, s.status::text AS status, s.grade, s.created_at, s.updated_at,
               s.approved_at, b.id AS bank_item_id, b.display_name AS bank_name,
               b.created_at AS bank_created_at, coalesce(b.updated_at, b.created_at) AS bank_updated_at,
               r.round_number, coalesce(d.new_display_name, s.title) AS draft_name
        FROM public.exam_sessions s
        LEFT JOIN public.exam_bank_rounds r ON p_bank AND r.session_id = s.id AND r.owner_id = s.user_id
        LEFT JOIN public.exam_bank_items b ON b.id = r.bank_item_id AND b.owner_id = s.user_id
        LEFT JOIN public.exam_bank_drafts d ON p_bank AND d.session_id = s.id AND d.owner_id = s.user_id
        WHERE s.user_id = (SELECT auth.uid())
    ),
    singles AS (
        SELECT id, id AS session_id, bank_item_id, title,
               CASE WHEN status IN ('approved', 'exported') THEN coalesce(bank_name, title)
                    ELSE draft_name END AS display_name,
               status, grade, created_at, updated_at, round_number
        FROM owned
        WHERE (p_view = 'drafts' AND status NOT IN ('approved', 'exported') AND approved_at IS NULL)
           OR (p_view = 'recent' AND bank_item_id IS NULL AND
               (status IN ('approved', 'exported') OR approved_at IS NULL))
           OR (status IN ('approved', 'exported') AND (
               p_view = 'grading' OR (p_view = 'rounds' AND bank_item_id = p_bank_id)
               OR (p_view = 'round' AND id = p_session_id)))
    ),
    recent_banks AS (
        SELECT bank_item_id AS id,
               (array_agg(session.id ORDER BY session.updated_at DESC, session.id DESC))[1] AS session_id,
               bank_item_id, max(bank_name) AS title,
               max(bank_name) AS display_name,
               CASE WHEN bool_or(status = 'exported') THEN 'exported' ELSE 'approved' END AS status,
               max(grade) AS grade, min(bank_created_at) AS created_at,
               greatest(max(updated_at), max(bank_updated_at)) AS updated_at,
               NULL::integer AS round_number
        FROM owned session
        WHERE p_view = 'recent' AND bank_item_id IS NOT NULL AND status IN ('approved', 'exported')
        GROUP BY bank_item_id
    ),
    filtered AS (
        SELECT * FROM (SELECT * FROM singles UNION ALL SELECT * FROM recent_banks) AS candidates
        WHERE (p_statuses IS NULL OR status = ANY(p_statuses))
          AND (p_query IS NULL OR strpos(lower(display_name), lower(p_query)) > 0)
          AND CASE WHEN p_view = 'drafts' AND status = 'blueprinted' AND p_step IN ('source', 'generation')
                   THEN public._workspace_source_ready(session_id) = (p_step = 'generation') ELSE true END
    ),
    paged AS (
        SELECT *, row_number() OVER (
            ORDER BY CASE WHEN p_view = 'grading' THEN status = 'exported' END DESC,
                     CASE WHEN p_view = 'rounds' THEN round_number END,
                     CASE WHEN p_sort = 'updated' THEN updated_at ELSE created_at END DESC, id DESC
        ) AS result_order
        FROM filtered
        ORDER BY result_order
        LIMIT CASE WHEN p_view = 'rounds' THEN NULL ELSE least(p_size, 100) END
        OFFSET (p_page::bigint - 1) * p_size
    ),
    cards AS (
        SELECT p.*, coalesce(v.versions, '[]'::jsonb) AS versions,
               CASE WHEN p.status = 'blueprinted' THEN public._workspace_source_ready(p.session_id) END AS source_ready
        FROM paged p
        LEFT JOIN LATERAL (
            SELECT jsonb_agg(jsonb_build_object('code', version.code, 'question_count', version.question_count)
                             ORDER BY version.code) AS versions
            FROM (
                SELECT j->>'public_version_code' AS code, jsonb_array_length(j->'questions') AS question_count
                FROM public.approved_exam_snapshots a
                CROSS JOIN LATERAL jsonb_array_elements(a.snapshot_payload->'versions') j
                WHERE a.session_id = p.session_id AND a.owner_id = (SELECT auth.uid())
                UNION ALL
                SELECT coalesce(c.public_version_code, e.version_code), count(q.id)::integer
                FROM public.exam_versions e
                LEFT JOIN public.exam_bank_version_codes c ON p_bank AND c.version_id = e.id
                LEFT JOIN public.version_questions q ON q.version_id = e.id AND q.is_current
                WHERE e.session_id = p.session_id AND NOT EXISTS (
                    SELECT 1 FROM public.approved_exam_snapshots a
                    WHERE a.session_id = p.session_id AND a.owner_id = (SELECT auth.uid())
                )
                GROUP BY e.id, c.public_version_code, e.version_code
            ) version
        ) v ON p_view IN ('grading', 'rounds', 'round')
    )
    SELECT jsonb_build_object('items', coalesce(
        (SELECT jsonb_agg(to_jsonb(cards) - 'result_order' ORDER BY result_order) FROM cards), '[]'::jsonb),
        'total', (SELECT count(*) FROM filtered), 'page', p_page, 'page_size', p_size);
$$;
REVOKE ALL ON FUNCTION public.workspace_exam_list(text, boolean, text, text, text[], integer, integer, uuid, uuid, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.workspace_exam_list(text, boolean, text, text, text[], integer, integer, uuid, uuid, text)
    TO authenticated;

COMMIT;
