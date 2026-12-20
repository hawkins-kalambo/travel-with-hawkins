-- Lock down server-only functions (20 Dec 2026).
--
-- These SECURITY DEFINER functions were executable by the public `anon` key
-- and by any signed-in user through /rest/v1/rpc/...:
--   record_manual_fare_payment     -> anyone could mark a booking's fare paid
--   claim_payment_receipt_email    -> anyone could mess with receipt state
--   cleanup_expired_booking_dedupe_claims, cleanup_expired_rate_limit_buckets
-- The app only calls them from the server with the service role
-- (supabaseAdmin), so only service_role keeps EXECUTE.
--
-- communication_is_admin() (used inside RLS policies) and
-- prevent_self_role_change() (a trigger) are left as they are.

REVOKE EXECUTE ON FUNCTION public.record_manual_fare_payment(text, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_manual_fare_payment(text, uuid, text, text, text, text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.claim_payment_receipt_email(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_payment_receipt_email(uuid, text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.cleanup_expired_booking_dedupe_claims() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_booking_dedupe_claims() TO service_role;

REVOKE EXECUTE ON FUNCTION public.cleanup_expired_rate_limit_buckets() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_rate_limit_buckets() TO service_role;
