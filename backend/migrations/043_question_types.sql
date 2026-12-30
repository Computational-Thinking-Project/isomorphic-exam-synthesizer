-- 043: accept true/false groups and short answers next to single choice.
--
-- The question type is derived from the stored answer shape, so there is no new
-- column and every existing row, fingerprint and snapshot keeps its exact value:
--   single choice  four options   key A, B, C or D
--   true/false     four options   key of four T/F letters, one per statement a-d
--   short answer   no options     a number of at most four characters, e.g. -1,5
--
-- Twelve live functions assumed "four options and an A-D key". Most of them were
-- redefined or renamed by later migrations, so this file patches the definition
-- that is live now instead of pasting stale copies. Each fragment must occur
-- exactly once; otherwise the migration aborts and nothing changes.
-- Safe to run twice: a function that already uses the helper is skipped.

BEGIN;

CREATE OR REPLACE FUNCTION public._question_answer_valid(p_options jsonb, p_key text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE n int;
BEGIN
  IF p_options IS NULL OR p_key IS NULL THEN RETURN false; END IF;
  IF jsonb_typeof(p_options) = 'array' THEN
    n := jsonb_array_length(p_options);
  ELSIF p_options = '{}'::jsonb THEN
    n := 0;
  ELSIF jsonb_typeof(p_options) = 'object' AND p_options ?& ARRAY['A','B','C','D']
    AND p_options - ARRAY['A','B','C','D'] = '{}'::jsonb THEN
    n := 4;
  ELSE
    RETURN false;
  END IF;
  IF n = 4 THEN RETURN p_key ~ '^([ABCD]|[TF]{4})$'; END IF;
  -- The official answer grid has four cells, including the minus and the comma.
  RETURN n = 0 AND length(p_key) <= 4
    AND p_key ~ '^-?(0|[1-9][0-9]*)(,[0-9]+)?$' AND p_key !~ '^-0(,0+)?$';
END $$;
REVOKE ALL ON FUNCTION public._question_answer_valid(jsonb, text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public._qtypes_patch(p_name text, p_edits text[]) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE target oid; def text; old_text text; hits int;
BEGIN
  SELECT oid INTO STRICT target FROM pg_catalog.pg_proc
    WHERE proname = p_name AND pronamespace = 'public'::regnamespace;
  def := replace(pg_get_functiondef(target), E'\r\n', E'\n');
  IF strpos(def, 'question types (043)') > 0 THEN RETURN; END IF;
  FOR i IN 1 .. array_length(p_edits, 1) BY 2 LOOP
    old_text := replace(p_edits[i], E'\r\n', E'\n');
    hits := (length(def) - length(replace(def, old_text, ''))) / length(old_text);
    IF hits <> 1 THEN
      RAISE EXCEPTION 'QTYPES_PATCH_MISMATCH: % fragment % found % times', p_name, (i + 1) / 2, hits;
    END IF;
    def := replace(def, old_text, replace(p_edits[i + 1], E'\r\n', E'\n'));
  END LOOP;
  def := regexp_replace(def, '\nBEGIN\n', E'\nBEGIN\n  -- question types (043)\n');
  IF strpos(def, 'question types (043)') = 0 THEN
    RAISE EXCEPTION 'QTYPES_PATCH_MISMATCH: % has no body marker', p_name;
  END IF;
  EXECUTE def;
END $$;

SELECT public._qtypes_patch('update_source_question', ARRAY[
$q$     OR (p_question->>'correct_key') NOT IN ('A','B','C','D')
$q$, '',
$q$     OR NOT (p_question->'options') ?& ARRAY['A','B','C','D']
     OR (p_question->'options') - ARRAY['A','B','C','D'] <> '{}'::jsonb
$q$, $q$     OR NOT public._question_answer_valid(p_question->'options', p_question->>'correct_key')
$q$]);

SELECT public._qtypes_patch('_generation_source_item', ARRAY[
$q$'options',opts,'supplied_answer',jsonb_build_object('option_ids',jsonb_build_array(qid||'.'||(p_input->>'correct_answer')),'value',null,'explanation',null),$q$,
$q$'options',coalesce(opts,'[]'::jsonb),'supplied_answer',CASE
    WHEN p_input->>'correct_answer' ~ '^[ABCD]$' THEN
      jsonb_build_object('option_ids',jsonb_build_array(qid||'.'||(p_input->>'correct_answer')),'value',null,'explanation',null)
    ELSE jsonb_build_object('option_ids',CASE WHEN opts IS NULL THEN '[]'::jsonb ELSE
        (SELECT coalesce(jsonb_agg(qid||'.'||substr('ABCD',i,1) ORDER BY i),'[]'::jsonb) FROM generate_series(1,4) i
          WHERE substr(p_input->>'correct_answer',i,1)='T') END,
      'value',jsonb_build_object('type','text','value',p_input->>'correct_answer'),'explanation',null) END,$q$]);

SELECT public._qtypes_patch('review_complete_regeneration', ARRAY[
$q$(p_candidate->>'correct_key') !~ '^[ABCD]$'$q$,
$q$NOT public._question_answer_valid(p_candidate->'options', p_candidate->>'correct_key')$q$,
$q$jsonb_array_length(p_candidate->'options')<>4 OR EXISTS$q$,
$q$jsonb_array_length(p_candidate->'options') NOT IN (0,4) OR EXISTS$q$,
$q$IF distinct_options<>4 OR$q$,
$q$IF distinct_options<>jsonb_array_length(p_candidate->'options') OR$q$]);

SELECT public._qtypes_patch('_review_apply_action', ARRAY[
$q$jsonb_array_length(input->'options') <> 4$q$, $q$jsonb_array_length(input->'options') NOT IN (0,4)$q$,
$q$input->>'correct_answer' NOT IN ('A', 'B', 'C', 'D') OR input->>'correct_answer' IS NULL$q$,
$q$NOT public._question_answer_valid(input->'options', input->>'correct_answer')$q$]);

SELECT public._qtypes_patch('_generation_fallback_record', ARRAY[
$q$jsonb_array_length(input->'options') <> 4$q$, $q$jsonb_array_length(input->'options') NOT IN (0,4)$q$,
$q$input->>'correct_answer' NOT IN ('A', 'B', 'C', 'D') OR input->>'correct_answer' IS NULL$q$,
$q$NOT public._question_answer_valid(input->'options', input->>'correct_answer')$q$]);

SELECT public._qtypes_patch('persist_generation_clone', ARRAY[
$q$jsonb_array_length(input->'options')<>4 OR coalesce(input->>'correct_answer','') NOT IN ('A','B','C','D')$q$,
$q$NOT public._question_answer_valid(input->'options', input->>'correct_answer')$q$]);

SELECT public._qtypes_patch('_generation_persist_010', ARRAY[
$q$jsonb_typeof(p_options) IS DISTINCT FROM 'array' OR jsonb_array_length(p_options)<>4$q$,
$q$jsonb_typeof(p_options) IS DISTINCT FROM 'array' OR NOT public._question_answer_valid(p_options, p_correct_key)$q$,
$q$p_correct_key NOT IN ('A','B','C','D') OR p_correct_key IS NULL$q$, $q$p_correct_key IS NULL$q$]);

SELECT public._qtypes_patch('_review_current_snapshot_base', ARRAY[
$q$jsonb_array_length(src.options) = 4 THEN$q$, $q$jsonb_array_length(src.options) IN (0,4) THEN$q$,
$q$IF src.correct_key NOT IN ('A', 'B', 'C', 'D') THEN$q$,
$q$IF NOT public._question_answer_valid(v_norm_options, src.correct_key) THEN$q$,
$q$jsonb_array_length(q_rec.canonical_options) = 4 THEN$q$,
$q$jsonb_array_length(q_rec.canonical_options) IN (0,4) THEN$q$]);

SELECT public._qtypes_patch('finalize_approve_session', ARRAY[
$q$k.display_correct_key NOT IN ('A','B','C','D')$q$,
$q$k.display_correct_key !~ '^([ABCD]|[TF]{4}|-?[0-9]+(,[0-9]+)?)$'$q$]);

-- Statements a-d build on each other, so a true/false map must stay identity.
SELECT public._qtypes_patch('finalize_persist_shuffle', ARRAY[
$q$q.canonical_correct_key NOT IN ('A','B','C','D')$q$,
$q$NOT public._question_answer_valid(q.canonical_options, q.canonical_correct_key)$q$,
$q$         OR jsonb_array_length(q.canonical_options) <> 4
$q$, '',
$q$jsonb_array_length(qr->'options') <> 4$q$,
$q$jsonb_array_length(qr->'options') <> jsonb_array_length(q.canonical_options)$q$,
$q$(SELECT count(*) FROM jsonb_object_keys(qr->'permutation_map')) <> 4$q$,
$q$(SELECT count(*) FROM jsonb_object_keys(qr->'permutation_map')) <> jsonb_array_length(q.canonical_options)$q$,
$q$(SELECT count(DISTINCT value) FROM jsonb_each_text(qr->'permutation_map')) <> 4$q$,
$q$(SELECT count(DISTINCT value) FROM jsonb_each_text(qr->'permutation_map')) <> jsonb_array_length(q.canonical_options)$q$,
$q$FOREACH label IN ARRAY ARRAY['A','B','C','D'] LOOP$q$,
$q$FOREACH label IN ARRAY (CASE WHEN jsonb_array_length(q.canonical_options) = 0
          THEN ARRAY[]::text[] ELSE ARRAY['A','B','C','D'] END) LOOP$q$,
$q$IF mapped IS NULL OR mapped NOT IN ('A','B','C','D') OR$q$,
$q$IF mapped IS NULL OR mapped NOT IN ('A','B','C','D') OR
           (q.canonical_correct_key ~ '^[TF]{4}$' AND mapped <> label) OR$q$,
$q$qr->>'display_correct_key' IS DISTINCT FROM qr->'permutation_map'->>q.canonical_correct_key$q$,
$q$qr->>'display_correct_key' IS DISTINCT FROM (CASE WHEN q.canonical_correct_key ~ '^[ABCD]$'
          THEN qr->'permutation_map'->>q.canonical_correct_key ELSE q.canonical_correct_key END)$q$]);

-- A short answer is stored as {} in a source row. Copying it into a new round is fine.
SELECT public._qtypes_patch('reuse_session_source', ARRAY[
$q$s0.options IN ('[]', '{}')))$q$,
$q$(s0.options IN ('[]', '{}') AND NOT public._question_answer_valid(s0.options, s0.correct_key))))$q$]);

-- Plain SQL function, so it is replaced as a whole. {} means "no options", not four nulls;
-- without this the source of an exam with short answers can never be confirmed.
CREATE OR REPLACE FUNCTION public._artifact_source_input(p_row public.source_questions)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id',p_row.id,'question_text',p_row.raw_content,
    'options',CASE WHEN p_row.options='{}'::jsonb THEN '[]'::jsonb
      WHEN jsonb_typeof(p_row.options)='object'
      THEN jsonb_build_array(p_row.options->'A',p_row.options->'B',p_row.options->'C',p_row.options->'D')
      ELSE p_row.options END,
    'correct_answer',p_row.correct_key,'solution',coalesce(p_row.solution_md,''))
$$;

DROP FUNCTION public._qtypes_patch(text, text[]);

COMMIT;
