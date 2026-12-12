-- 041: let the teacher go back from step 4 (Rà soát và phê duyệt) to step 3
-- (Kiểm duyệt) before final approval.
--
-- finalize_persist_shuffle (009) writes display fields (question_no, options,
-- correct_key, solution_md) and answer_keys, then marks every version
-- is_finalized. Review RPCs refuse to run while any of that exists
-- (REVIEW_POST_SHUFFLE_LOCKED). This function undoes the shuffle so review is
-- open again; the canonical_* columns are never touched, so re-entering the
-- preview shuffles again from the same canonical content.
--
-- Approved/exported sessions stay locked: their PDFs, OMR sheets and bank
-- rows may already exist.

CREATE OR REPLACE FUNCTION public.finalize_reopen_review(p_session_id uuid, p_actor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  s public.exam_sessions%ROWTYPE;
  shuffled boolean;
  cnt integer;
BEGIN
  SELECT * INTO s FROM public.exam_sessions WHERE id=p_session_id FOR UPDATE;
  -- Same boundary as finalize_persist_shuffle: only the backend service
  -- principal, acting for the session owner.
  IF coalesce(nullif(current_setting('role',true),'none'),session_user) <> 'service_role'
     OR NOT FOUND OR p_actor_id IS NULL OR s.user_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED' USING ERRCODE='42501';
  END IF;
  IF s.status IN ('approved','exported') OR s.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'ERR_SESSION_LOCKED' USING ERRCODE='55000';
  END IF;
  IF s.status <> 'reviewed' THEN
    RAISE EXCEPTION 'ERR_REOPEN_NOT_READY' USING ERRCODE='55000';
  END IF;

  PERFORM 1 FROM public.exam_versions WHERE session_id=p_session_id ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.version_questions q0 JOIN public.exam_versions v0 ON v0.id=q0.version_id
    WHERE v0.session_id=p_session_id ORDER BY q0.id FOR UPDATE OF q0;

  SELECT EXISTS (
    SELECT 1 FROM public.exam_versions v WHERE v.session_id=p_session_id
      AND (v.is_finalized OR EXISTS (SELECT 1 FROM public.answer_keys k WHERE k.version_id=v.id))
  ) INTO shuffled;
  IF NOT shuffled THEN
    -- Review is already open; repeating the call is harmless.
    RETURN jsonb_build_object('session_id',p_session_id,'status',s.status,'reopened',false);
  END IF;

  DELETE FROM public.answer_keys a USING public.exam_versions v
    WHERE a.version_id=v.id AND v.session_id=p_session_id;

  -- Restore the pre-shuffle display fields from the canonical columns, the same
  -- values review and regeneration write before any shuffle.
  UPDATE public.version_questions q SET
      question_no=q.canonical_question_no,
      options=q.canonical_options,
      correct_key=q.canonical_correct_key,
      solution_md=q.canonical_solution_md,
      updated_at=clock_timestamp()
    FROM public.exam_versions v
    WHERE q.version_id=v.id AND v.session_id=p_session_id AND q.is_current
      AND (q.question_no IS DISTINCT FROM q.canonical_question_no
        OR q.options IS DISTINCT FROM q.canonical_options
        OR q.correct_key IS DISTINCT FROM q.canonical_correct_key
        OR q.solution_md IS DISTINCT FROM q.canonical_solution_md);

  UPDATE public.exam_versions SET is_finalized=false, shuffle_seed=NULL, permutations=NULL
    WHERE session_id=p_session_id;
  GET DIAGNOSTICS cnt = ROW_COUNT;

  -- Never report success unless review is really open again.
  IF EXISTS (
    SELECT 1 FROM public.exam_versions v WHERE v.session_id=p_session_id
      AND (v.is_finalized OR EXISTS (SELECT 1 FROM public.answer_keys k WHERE k.version_id=v.id))
  ) THEN
    RAISE EXCEPTION 'ERR_REOPEN_INCOMPLETE';
  END IF;

  RETURN jsonb_build_object('session_id',p_session_id,'status',s.status,'reopened',true,'versions',cnt);
END $$;

REVOKE ALL ON FUNCTION public.finalize_reopen_review(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_reopen_review(uuid,uuid) TO service_role;
