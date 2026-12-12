-- 042: let the teacher press "Đã duyệt" again to take an approval back.
--
-- review_accept_question (028b) only moves a current candidate to 'approved';
-- there was no way back short of regenerating or reverting the question.
-- review_unapprove_question puts the same candidate back to 'pending_review'.
-- It follows the accept contract: owner only (auth.uid()), idempotent through
-- review_action_receipts, the session progress is recalculated, so a session
-- that was 'reviewed' drops back to 'generated' until every slot is approved
-- again.
--
-- Never after the shuffle: answer keys and display order were built from the
-- approved set. The teacher reopens review first (041), which clears them.

ALTER TYPE public.review_action_type ADD VALUE IF NOT EXISTS 'UNAPPROVE';

DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.review_action_receipts'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%action_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.review_action_receipts DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE public.review_action_receipts
  ADD CONSTRAINT review_action_receipts_action_type_check
  CHECK (action_type IN ('ACCEPT','REVERT','UNAPPROVE'));

CREATE OR REPLACE FUNCTION public.review_unapprove_question(p_session_id uuid, p_question_id uuid, p_action_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  s public.exam_sessions;
  q public.version_questions;
  receipt public.review_action_receipts;
  job public.generation_job_snapshots;
  changed boolean;
  progress jsonb;
  result jsonb;
BEGIN
  s := public._review_lock_session(p_session_id, true);
  IF p_action_id IS NULL THEN
    RAISE EXCEPTION 'REVIEW_INVALID_PAYLOAD' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('review_action:'||p_action_id::text, 0));

  SELECT * INTO receipt FROM public.review_action_receipts WHERE action_id=p_action_id;
  IF FOUND THEN
    IF receipt.session_id IS DISTINCT FROM s.id OR receipt.question_id IS DISTINCT FROM p_question_id
      OR receipt.actor_id IS DISTINCT FROM auth.uid() OR receipt.action_type IS DISTINCT FROM 'UNAPPROVE' THEN
      RAISE EXCEPTION 'REVIEW_IDEMPOTENCY_CONFLICT' USING ERRCODE='22023';
    END IF;
    RETURN receipt.result || jsonb_build_object('replayed', true);
  END IF;

  SELECT * INTO job FROM public.generation_job_snapshots WHERE session_id=s.id;
  IF job.id IS NOT NULL AND public._generation_job_mode(job) = 'shuffle_only' THEN
    RAISE EXCEPTION 'ERR_MODE_SHUFFLE_ONLY' USING ERRCODE='55006';
  END IF;
  PERFORM public._review_assert_editable(s.id);
  IF EXISTS (
    SELECT 1 FROM public.exam_versions v WHERE v.session_id=s.id
      AND (v.is_finalized OR EXISTS (SELECT 1 FROM public.answer_keys k WHERE k.version_id=v.id))
  ) THEN
    RAISE EXCEPTION 'REVIEW_POST_SHUFFLE_LOCKED' USING ERRCODE='55000';
  END IF;

  SELECT q0.* INTO q FROM public.version_questions q0 JOIN public.exam_versions v ON v.id=q0.version_id
    WHERE q0.id=p_question_id AND v.session_id=s.id FOR UPDATE OF q0;
  IF NOT FOUND THEN RAISE EXCEPTION 'REVIEW_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  IF NOT q.is_current THEN RAISE EXCEPTION 'REVIEW_STALE' USING ERRCODE='55000'; END IF;
  IF q.status='regenerating' THEN RAISE EXCEPTION 'REVIEW_BUSY' USING ERRCODE='55000'; END IF;

  changed := q.status='approved';
  IF changed THEN
    UPDATE public.version_questions SET status='pending_review', updated_at=clock_timestamp() WHERE id=q.id;
    INSERT INTO public.review_logs(version_question_id,session_id,user_id,action_type,reason,regenerated_from_id)
      VALUES (q.id, s.id, auth.uid(), 'UNAPPROVE'::public.review_action_type, 'UNAPPROVE', NULL);
  END IF;

  progress := public._review_recalculate(s.id);
  SELECT * INTO s FROM public.exam_sessions WHERE id=s.id;
  result := jsonb_build_object('session_id',s.id,'session_status',s.status,'replayed',false,
    'previous_question_id',q.id,'question_id',q.id,'question_status','pending_review',
    'invalidated_version_ids','[]'::jsonb,'progress',progress);
  INSERT INTO public.review_action_receipts(action_id,session_id,question_id,actor_id,action_type,result)
    VALUES (p_action_id, s.id, q.id, auth.uid(), 'UNAPPROVE', result);
  RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.review_unapprove_question(uuid, uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.review_unapprove_question(uuid, uuid, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
