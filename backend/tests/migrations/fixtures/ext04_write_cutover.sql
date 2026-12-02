-- Q05 candidate cutover. Run only in the rehearsal after EXT-04 schema and
-- after stopping and draining old Approve and DELETE callers.
BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_proc AS writer, pg_proc AS legacy
        WHERE writer.oid = 'public.ext04_approve_session(uuid,uuid,text)'::regprocedure
          AND legacy.oid = 'public.finalize_approve_session(uuid,uuid,timestamptz)'::regprocedure
          AND writer.proowner = legacy.proowner AND writer.prosecdef AND legacy.prosecdef
    ) OR NOT EXISTS (
        SELECT 1 FROM pg_proc AS deletion, pg_proc AS recovery
        WHERE deletion.oid = 'public.delete_draft_session(uuid)'::regprocedure
          AND recovery.oid = 'public._review_recover_expired_locked(uuid)'::regprocedure
          AND deletion.proowner = recovery.proowner AND deletion.prosecdef AND NOT recovery.prosecdef
    ) THEN
        RAISE EXCEPTION 'EXT-04 RPC ownership must match the Q05 manifest';
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.finalize_approve_session(uuid, uuid, timestamptz)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE DELETE ON TABLE public.exam_sessions FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE
    caller text;
BEGIN
    FOREACH caller IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
        IF has_function_privilege(caller, 'public.finalize_approve_session(uuid,uuid,timestamptz)', 'EXECUTE')
            OR has_table_privilege(caller, 'public.exam_sessions', 'DELETE') THEN
            RAISE EXCEPTION 'EXT-04 old write privilege is still effective for %', caller;
        END IF;
    END LOOP;
END;
$$;

-- Include MVP rounds approved since the additive schema phase was installed.
SELECT public._backfill_legacy_exam_bank();

GRANT EXECUTE ON FUNCTION public.ext04_approve_session(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_draft_session(uuid) TO authenticated;

COMMIT;
