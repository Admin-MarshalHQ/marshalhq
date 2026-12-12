-- Apply after pilot-security.sql. No grants, ownership, logic or user rows change.
-- Keep application relations schema-qualified in the function body.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER FUNCTION public.setru_disable_sessions() SET search_path = pg_catalog, pg_temp;
COMMIT;
