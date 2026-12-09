-- Filter workspace draft search and completed Bank items before pagination.
CREATE OR REPLACE FUNCTION public.workspace_exam_list(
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
        WHERE p_view IN ('recent', 'recent_completed') AND bank_item_id IS NOT NULL AND status IN ('approved', 'exported')
        GROUP BY bank_item_id
    ),
    filtered AS (
        SELECT * FROM (SELECT * FROM singles UNION ALL SELECT * FROM recent_banks) AS candidates
        WHERE (p_statuses IS NULL OR status = ANY(p_statuses))
          AND (p_query IS NULL OR CASE WHEN p_view = 'drafts' THEN
              strpos(
                  lower(translate(normalize(display_name, NFD), U&'\0110\0111\0300\0301\0302\0303\0306\0309\031B\0323', 'Dd')),
                  lower(translate(normalize(p_query, NFD), U&'\0110\0111\0300\0301\0302\0303\0306\0309\031B\0323', 'Dd'))
              ) > 0
          ELSE strpos(lower(display_name), lower(p_query)) > 0 END)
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
