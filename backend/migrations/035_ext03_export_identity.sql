-- EXT-03 G5 (I-EXT-05): package identity kinds for Private Export. Forward-only.
-- Number 035 is proposed on #127 (Q05) and still needs Duy's confirmation.
-- Apply via the approved manifest only after GO; never infer shared-DB state from Git.
--
-- 1. Ledger rows record identity_kind and, for configured packages, the normalized
--    effective_config, so GET /export?packaging_key=... returns the package's config.
-- 2. private_export_legacy_identity persists, per MVP round, the packager version its
--    default package was built with (F113-01), so a later runtime packager version
--    never recomputes a different legacy key.
-- 3. private_export_ledger_command accepts the three kinds. legacy_default keeps the
--    RPC020 key formula check; ext_default/configured keys are computed by the backend
--    (canonical JSON with a domain tag) and checked here for shape and consistency.
--    A new 'lookup' action resolves a stored key for its owner.
BEGIN;

ALTER TABLE public.private_export_ledger
  ADD COLUMN identity_kind text NOT NULL DEFAULT 'legacy_default'
    CHECK (identity_kind IN ('legacy_default','ext_default','configured')),
  ADD COLUMN effective_config jsonb,
  ADD CONSTRAINT private_export_ledger_config_kind
    CHECK ((identity_kind='configured') = (effective_config IS NOT NULL)),
  ADD CONSTRAINT private_export_ledger_config_object
    CHECK (effective_config IS NULL OR jsonb_typeof(effective_config)='object');

CREATE TABLE public.private_export_legacy_identity (
  session_id uuid NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL,
  revision text NOT NULL CHECK (revision ~ '^sha256:[0-9a-f]{64}$'),
  packager_version text NOT NULL CHECK (packager_version ~ '^[a-zA-Z0-9_.-]{1,64}$'),
  packaging_key text NOT NULL CHECK (packaging_key ~ '^[0-9a-f]{64}$'),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (session_id, revision),
  CHECK (packaging_key = encode(sha256(convert_to(packager_version||E'\n'||revision,'UTF8')),'hex'))
);
ALTER TABLE public.private_export_legacy_identity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.private_export_legacy_identity FROM PUBLIC,anon,authenticated,service_role;

-- F113-01 mapping, one row per (session_id, revision), chosen in this fixed order:
--   1. the row whose key is the W4 default key under the runtime packager version
--      at migration time ('w4-export-v2');
--   2. otherwise the only 'ready' row;
--   3. otherwise none: the round fails closed and is listed by the NOTICE below.
-- Rounds with no ledger row need no mapping: the backend uses the runtime version.
INSERT INTO public.private_export_legacy_identity(session_id,owner_id,revision,packager_version,packaging_key)
SELECT DISTINCT ON (l.session_id,l.revision) l.session_id,s.user_id,l.revision,l.packager_version,l.packaging_key
FROM public.private_export_ledger l
JOIN public.exam_sessions s ON s.id=l.session_id
WHERE l.packaging_key = encode(sha256(convert_to('w4-export-v2'||E'\n'||l.revision,'UTF8')),'hex')
   OR (l.state='ready' AND 1 = (
        SELECT count(*) FROM public.private_export_ledger o
        WHERE o.session_id=l.session_id AND o.revision=l.revision AND o.state='ready'))
ORDER BY l.session_id,l.revision,
  (l.packaging_key = encode(sha256(convert_to('w4-export-v2'||E'\n'||l.revision,'UTF8')),'hex')) DESC;

DO $$
DECLARE unmapped integer;
BEGIN
  SELECT count(*) INTO unmapped FROM (
    SELECT DISTINCT l.session_id,l.revision FROM public.private_export_ledger l
    WHERE NOT EXISTS (SELECT 1 FROM public.private_export_legacy_identity m
                      WHERE m.session_id=l.session_id AND m.revision=l.revision)
  ) missing;
  RAISE NOTICE 'EXT-03 legacy identity: % (session, revision) pairs left unmapped; they fail closed (409).', unmapped;
END $$;

CREATE OR REPLACE FUNCTION public.private_export_ledger_command(
  p_session_id uuid, p_actor_id uuid, p_identity jsonb, p_action text,
  p_token uuid DEFAULT NULL, p_receipt jsonb DEFAULT NULL, p_reason text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE
  s public.exam_sessions%ROWTYPE;
  r public.private_export_ledger%ROWTYPE;
  m public.private_export_legacy_identity%ROWTYPE;
  k text; rev text; ver text; kind text; cfg jsonb; result_state text;
  receipt_keys integer;
BEGIN
  -- Check actual invoker role, not auth.role()/untrusted JWT role claims.
  IF coalesce(nullif(current_setting('role',true),'none'),session_user)<>'service_role' THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED' USING ERRCODE='42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('read','lookup','legacy','claim','checkpoint','complete','fail','restart') THEN
    RAISE EXCEPTION 'ERR_EXPORT_INVALID_COMMAND';
  END IF;
  IF p_action IN ('read','lookup','legacy') THEN
    SELECT * INTO s FROM public.exam_sessions WHERE id=p_session_id;
  ELSE
    -- Root-first locks serialize all claims and lifecycle completion for a session.
    SELECT * INTO s FROM public.exam_sessions WHERE id=p_session_id FOR UPDATE;
  END IF;
  IF NOT FOUND OR p_actor_id IS NULL OR s.user_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED' USING ERRCODE='42501';
  END IF;
  IF s.status NOT IN ('approved','exported') OR s.approved_at IS NULL THEN
    RAISE EXCEPTION 'ERR_INVALID_SESSION_STATE';
  END IF;
  IF p_action='legacy' THEN
    -- The packager version persisted for this MVP round, or null to use the runtime one.
    -- If legacy ledger rows exist without a mapping, fail closed rather than minting a new key.
    rev:=p_identity->>'revision';
    IF jsonb_typeof(p_identity) IS DISTINCT FROM 'object' OR rev IS NULL
       OR rev !~ '^sha256:[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'ERR_EXPORT_IDENTITY_INVALID';
    END IF;
    SELECT * INTO m FROM public.private_export_legacy_identity WHERE session_id=p_session_id AND revision=rev;
    IF m.packager_version IS NULL AND EXISTS (
      SELECT 1 FROM public.private_export_ledger l
      WHERE l.session_id=p_session_id AND l.revision=rev AND l.identity_kind='legacy_default'
    ) THEN
      RETURN jsonb_build_object('packager_version',NULL,'ambiguous',true);
    END IF;
    RETURN jsonb_build_object('packager_version',m.packager_version,'ambiguous',false);
  END IF;
  k:=p_identity->>'packaging_key';
  IF jsonb_typeof(p_identity) IS DISTINCT FROM 'object' OR k IS NULL OR k !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'ERR_EXPORT_IDENTITY_INVALID';
  END IF;

  IF p_action='lookup' THEN
    -- Resolve a key the client stored; a key of another session reads as not found.
    SELECT * INTO r FROM public.private_export_ledger WHERE session_id=p_session_id AND packaging_key=k;
    IF r.session_id IS NULL THEN RETURN jsonb_build_object('found',false); END IF;
    RETURN jsonb_build_object('found',true,'revision',r.revision,'packager_version',r.packager_version,
      'identity_kind',r.identity_kind,'effective_config',r.effective_config);
  END IF;

  rev:=p_identity->>'revision'; ver:=p_identity->>'packager_version';
  kind:=coalesce(p_identity->>'identity_kind','legacy_default');
  cfg:=CASE WHEN jsonb_typeof(p_identity->'effective_config')='null' THEN NULL
            ELSE p_identity->'effective_config' END;
  IF rev IS NULL OR rev !~ '^sha256:[0-9a-f]{64}$'
     OR ver IS NULL OR ver !~ '^[a-zA-Z0-9_.-]{1,64}$'
     OR kind NOT IN ('legacy_default','ext_default','configured')
     -- NULL-safe: a legacy identity has no effective_config key at all.
     OR (kind='configured' AND jsonb_typeof(cfg) IS DISTINCT FROM 'object')
     OR (kind<>'configured' AND cfg IS NOT NULL)
     OR (kind='legacy_default' AND k IS DISTINCT FROM
         encode(sha256(convert_to(ver||E'\n'||rev,'UTF8')),'hex')) THEN
    RAISE EXCEPTION 'ERR_EXPORT_IDENTITY_INVALID';
  END IF;
  -- The legacy mapping is not enforced here: with G5 off the backend still sends the
  -- runtime W4 key, exactly as under RPC020. With G5 on it reads the mapping first
  -- ('legacy'), so the persisted version wins (F113-01).
  IF p_action='read' THEN
    SELECT * INTO r FROM public.private_export_ledger WHERE session_id=p_session_id AND packaging_key=k;
  ELSE
    SELECT * INTO r FROM public.private_export_ledger WHERE session_id=p_session_id AND packaging_key=k FOR UPDATE;
  END IF;
  IF r.session_id IS NOT NULL AND (r.revision<>rev OR r.packager_version<>ver
     OR r.identity_kind<>kind OR r.effective_config IS DISTINCT FROM cfg
     OR r.approved_at IS DISTINCT FROM s.approved_at OR r.snapshot_title IS DISTINCT FROM s.title) THEN
    RAISE EXCEPTION 'ERR_EXPORT_IDENTITY_INVALID';
  END IF;

  IF p_action='read' THEN
    IF r.session_id IS NULL THEN RETURN jsonb_build_object('state','idle'); END IF;
  ELSIF p_action='claim' THEN
    IF r.session_id IS NULL THEN
      INSERT INTO public.private_export_ledger(session_id,packaging_key,revision,packager_version,
        identity_kind,effective_config,approved_at,snapshot_title,state,phase,token,lease_until)
      VALUES(p_session_id,k,rev,ver,kind,cfg,s.approved_at,s.title,'preparing','build',gen_random_uuid(),
        clock_timestamp()+interval '900 seconds') RETURNING * INTO r;
      IF kind='legacy_default' THEN
        INSERT INTO public.private_export_legacy_identity(session_id,owner_id,revision,packager_version,packaging_key)
        VALUES(p_session_id,s.user_id,rev,ver,k) ON CONFLICT (session_id,revision) DO NOTHING;
      END IF;
      result_state:='claimed';
    ELSIF r.state='ready' THEN result_state:='ready';
    ELSIF r.state='preparing' AND r.lease_until>clock_timestamp() THEN result_state:='pending';
    ELSE
      -- Keep the OLD object receipt but grant NEW fencing authority for recovery.
      UPDATE public.private_export_ledger SET token=gen_random_uuid(),state='preparing',error_code=NULL,
        phase=CASE WHEN expected IS NULL THEN 'build' ELSE 'recover' END,
        lease_until=clock_timestamp()+interval '900 seconds',updated_at=clock_timestamp()
      WHERE session_id=p_session_id AND packaging_key=k RETURNING * INTO r;
      result_state:=CASE WHEN r.expected IS NULL THEN 'claimed' ELSE 'recovering' END;
    END IF;
  ELSE
    IF r.session_id IS NULL OR p_token IS NULL OR r.token IS DISTINCT FROM p_token THEN
      RAISE EXCEPTION 'ERR_EXPORT_STALE_ATTEMPT';
    END IF;
    -- Replays of committed completion/checkpoint/failure are idempotent only
    -- for exactly matching input. No replay can revert an existing ready row.
    IF r.state='ready' AND p_action IN ('complete','checkpoint') AND r.expected=p_receipt THEN
      RETURN jsonb_build_object('state','ready','token',r.token,'receipt',r.expected);
    END IF;
    IF r.state='failed' AND p_action='fail' AND r.error_code=p_reason THEN
      RETURN jsonb_build_object('state','failed','error_code',r.error_code);
    END IF;
    IF r.state<>'preparing' OR r.lease_until<=clock_timestamp() THEN
      RAISE EXCEPTION 'ERR_EXPORT_STALE_ATTEMPT';
    END IF;
    IF p_action='checkpoint' THEN
      IF r.phase<>'build' OR jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'ERR_EXPORT_RECEIPT_INVALID';
      END IF;
      SELECT count(*) INTO receipt_keys FROM jsonb_object_keys(p_receipt);
      IF receipt_keys<>4 OR p_receipt->>'object_path' IS DISTINCT FROM
          p_session_id::text||'/'||k||'/'||p_token::text||'.zip'
        OR p_receipt->>'filename' IS DISTINCT FROM 'exam_bundle_'||p_session_id::text||'.zip'
        OR coalesce(p_receipt->>'sha256','') !~ '^[0-9a-f]{64}$'
        OR jsonb_typeof(p_receipt->'sha256') IS DISTINCT FROM 'string'
        OR jsonb_typeof(p_receipt->'size_bytes') IS DISTINCT FROM 'number'
        OR (p_receipt->>'size_bytes') !~ '^[0-9]{1,9}$' THEN
        RAISE EXCEPTION 'ERR_EXPORT_RECEIPT_INVALID';
      END IF;
      IF (p_receipt->>'size_bytes')::bigint NOT BETWEEN 1 AND 104857600
        OR (r.expected IS NOT NULL AND r.expected IS DISTINCT FROM p_receipt) THEN
        RAISE EXCEPTION 'ERR_EXPORT_RECEIPT_INVALID';
      END IF;
      UPDATE public.private_export_ledger SET expected=p_receipt,updated_at=clock_timestamp()
        WHERE session_id=p_session_id AND packaging_key=k RETURNING * INTO r;
    ELSIF p_action='complete' THEN
      IF r.expected IS NULL OR r.expected IS DISTINCT FROM p_receipt THEN
        RAISE EXCEPTION 'ERR_EXPORT_RECEIPT_INVALID';
      END IF;
      UPDATE public.private_export_ledger SET state='ready',updated_at=clock_timestamp()
        WHERE session_id=p_session_id AND packaging_key=k RETURNING * INTO r;
      UPDATE public.exam_sessions SET status='exported' WHERE id=p_session_id AND status='approved';
    ELSIF p_action='fail' THEN
      IF r.expected IS NOT NULL OR p_reason IS NULL OR p_reason NOT IN
        ('ERR_EXPORT_BUILD_FAILED','ERR_EXPORT_COMPILER_UNAVAILABLE') THEN
        RAISE EXCEPTION 'ERR_EXPORT_RECEIPT_INVALID';
      END IF;
      UPDATE public.private_export_ledger SET state='failed',error_code=p_reason,updated_at=clock_timestamp()
        WHERE session_id=p_session_id AND packaging_key=k RETURNING * INTO r;
    ELSIF p_action='restart' THEN
      IF r.phase<>'recover' OR r.expected IS NULL OR r.expected IS DISTINCT FROM p_receipt
        OR p_reason IS NULL OR p_reason NOT IN ('missing','checksum_mismatch') THEN
        RAISE EXCEPTION 'ERR_EXPORT_RECEIPT_INVALID';
      END IF;
      -- Backend attests conclusive verification failure. A timeout is not missing.
      UPDATE public.private_export_ledger SET expected=NULL,phase='build',token=gen_random_uuid(),
        lease_until=clock_timestamp()+interval '900 seconds',updated_at=clock_timestamp()
        WHERE session_id=p_session_id AND packaging_key=k RETURNING * INTO r;
      result_state:='claimed';
    END IF;
  END IF;
  result_state:=coalesce(result_state,CASE WHEN r.state='preparing' THEN 'pending' ELSE r.state END);
  RETURN jsonb_build_object('state',result_state,'token',r.token,'receipt',
    CASE WHEN result_state IN ('ready','recovering') OR p_action='checkpoint'
      THEN r.expected ELSE NULL END,
    'error_code',r.error_code);
END $$;
REVOKE ALL ON FUNCTION public.private_export_ledger_command(uuid,uuid,jsonb,text,uuid,jsonb,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.private_export_ledger_command(uuid,uuid,jsonb,text,uuid,jsonb,text)
  TO service_role;

COMMIT;
