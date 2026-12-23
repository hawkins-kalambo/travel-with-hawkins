-- System audit, 23 Dec 2026: S4 (operator emails) and S6 (old table rights).
-- Apply BEFORE deploying the code that goes with it: operator registration
-- saves a code in operator_email_codes.

-- S4. The code a new operator enters to prove their email. One per account.
CREATE TABLE IF NOT EXISTS public.operator_email_codes (
  user_id     UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash   TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  consumed_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.operator_email_codes ENABLE ROW LEVEL SECURITY;

-- S6. The browser only uses Supabase to sign in; every table is read and
-- written by the server (service_role). So visitors (anon) and signed-in
-- users (authenticated) need no rights on any table. Row level security stays
-- on as a second barrier. To undo for one table: GRANT SELECT ON ... TO authenticated.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Tables made later start closed too.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
