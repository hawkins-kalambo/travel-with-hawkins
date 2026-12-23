-- Close direct table access (23 Dec 2026, system audit S1, S2, S3, S5).
--
-- Any signed-in user could go straight to the database with the public key:
--   bookings         -> read, change and delete every booking
--   settings         -> change the booking fee and other site settings
--   admins           -> add or edit their own row, which the app trusts for roles
--   payout_requests  -> an ambassador could insert a request with any status
-- The app reads and writes these tables only on the server with the service
-- role (supabaseAdmin), so only service_role keeps access.
--
-- To undo, GRANT the table privileges back and recreate the policies below.
-- Don't recreate the bookings, settings or admins ones as they were.

DROP POLICY IF EXISTS "Allow authenticated access" ON public.bookings;
DROP POLICY IF EXISTS "Allow authenticated access" ON public.settings;
DROP POLICY IF EXISTS "Admins can insert own profile" ON public.admins;
DROP POLICY IF EXISTS "Admins can update own profile" ON public.admins;
DROP POLICY IF EXISTS "Ambassadors can submit own payout requests" ON public.payout_requests;
DROP POLICY IF EXISTS "payout_requests_ambassador_insert" ON public.payout_requests;

REVOKE ALL ON TABLE public.bookings, public.settings, public.admins, public.payout_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.bookings, public.settings, public.admins, public.payout_requests TO service_role;
