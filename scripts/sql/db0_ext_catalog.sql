-- DB0 refresh for #73/#74. Catalog reads only; never invoke business RPCs.
-- Run on the authorized target and the isolated reference with PostgreSQL 17.
-- Keep the complete output local. Publish only the relevant diff and provenance.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '30s';
SELECT current_setting('server_version') AS server_version,
       current_database() AS database_name, current_user AS operator,
       now() AS captured_at,
       to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS ledger_exists;

-- An absent ledger is unknown history, not proof that migrations never ran.
SELECT n.nspname AS schema_name, p.proname, p.oid::regprocedure::text AS signature,
       pg_get_function_identity_arguments(p.oid) AS identity_arguments,
       pg_get_function_arguments(p.oid) AS arguments_and_defaults,
       pg_get_function_result(p.oid) AS result_type,
       pg_get_userbyid(p.proowner) AS owner, p.prosecdef AS security_definer,
       p.proconfig, p.proacl,
       md5(pg_get_functiondef(p.oid)) AS definition_md5,
       pg_get_functiondef(p.oid) AS definition,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute,
       EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS public_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prokind = 'f'
ORDER BY p.proname, signature;

SELECT n.nspname AS schema_name, c.relname, c.relrowsecurity, c.relforcerowsecurity,
       pg_get_userbyid(c.relowner) AS owner, c.relacl,
       has_table_privilege('anon', c.oid, 'SELECT') AS anon_select,
       has_table_privilege('authenticated', c.oid, 'SELECT') AS authenticated_select,
       has_table_privilege('service_role', c.oid, 'SELECT') AS service_select
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('public', 'storage') AND c.relkind IN ('r', 'p')
ORDER BY n.nspname, c.relname;

SELECT n.nspname AS schema_name, c.relname, r.role_name, v.privilege,
       has_table_privilege(r.role_name, c.oid, v.privilege) AS effective_privilege
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) r(role_name)
CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
                   ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) v(privilege)
WHERE n.nspname IN ('public', 'storage') AND c.relkind IN ('r', 'p')
ORDER BY n.nspname, c.relname, r.role_name, v.privilege;

SELECT rolname, rolsuper, rolinherit, rolbypassrls FROM pg_roles ORDER BY rolname;
SELECT pg_get_userbyid(roleid) AS granted_role, pg_get_userbyid(member) AS member_role,
       admin_option, inherit_option, set_option FROM pg_auth_members
ORDER BY granted_role, member_role;

SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies WHERE schemaname IN ('public', 'storage')
ORDER BY schemaname, tablename, policyname;

SELECT n.nspname AS schema_name, c.relname, a.attnum, a.attname,
       format_type(a.atttypid, a.atttypmod) AS data_type, a.attnotnull,
       a.attidentity, a.attgenerated, pg_get_expr(d.adbin, d.adrelid) AS default_expression
FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
WHERE n.nspname IN ('public', 'storage') AND c.relkind IN ('r', 'p')
      AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY n.nspname, c.relname, a.attnum;

SELECT n.nspname AS schema_name, c.relname, ty.typname AS domain_name, k.conname, k.contype,
       k.convalidated, k.condeferrable, k.condeferred, pg_get_constraintdef(k.oid) AS definition
FROM pg_constraint k LEFT JOIN pg_class c ON c.oid = k.conrelid
LEFT JOIN pg_type ty ON ty.oid = k.contypid
JOIN pg_namespace n ON n.oid = k.connamespace
WHERE n.nspname IN ('public', 'storage') ORDER BY n.nspname, c.relname, ty.typname, k.conname;

SELECT n.nspname AS schema_name, t.typname, t.typtype,
       format_type(t.typbasetype, t.typtypmod) AS domain_base_type,
       t.typnotnull, t.typdefault, e.enumlabel, e.enumsortorder
FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
LEFT JOIN pg_enum e ON e.enumtypid = t.oid
WHERE n.nspname IN ('public', 'storage') AND t.typtype IN ('d', 'e')
ORDER BY n.nspname, t.typname, e.enumsortorder;

SELECT n.nspname AS schema_name, c.relname, idx.relname AS index_name,
       i.indisvalid, i.indisready, pg_get_indexdef(i.indexrelid) AS definition
FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_class idx ON idx.oid = i.indexrelid
WHERE n.nspname IN ('public', 'storage') ORDER BY n.nspname, c.relname, idx.relname;

SELECT table_schema, table_name, column_name, grantee, privilege_type, is_grantable
FROM information_schema.column_privileges WHERE table_schema IN ('public', 'storage')
ORDER BY table_schema, table_name, column_name, grantee, privilege_type;

SELECT n.nspname AS schema_name, c.relname, t.tgname, t.tgenabled,
       pg_get_triggerdef(t.oid) AS definition
FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal AND n.nspname IN ('public', 'auth', 'storage')
ORDER BY n.nspname, c.relname, t.tgname;
COMMIT;
