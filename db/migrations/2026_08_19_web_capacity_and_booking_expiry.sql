-- NOTE (5 Dec 2026): superseded by 2026_12_05_reconcile_capacity_booking.sql,
-- which contains the current versions of every function below. Apply that
-- file, not this one.
--
-- Marketplace Expansion, Stage 3: real seat-capacity enforcement for the main
-- web booking flow, plus expiry for unpaid bookings so a no-show doesn't
-- permanently hold a seat.
--
-- This is a companion to db/migrations/2026_08_10_whatsapp_customer_service.sql
-- (a separate, currently-uncommitted parallel effort) — it layers
-- CREATE OR REPLACE onto that migration's create_capacity_checked_booking()
-- function and adds new objects alongside route_departures, but never edits
-- that file or anything under lib/whatsapp/ / app/api/admin/whatsapp/.
-- Apply this AFTER 2026_08_10_whatsapp_customer_service.sql.
--
-- Idempotent: every statement is safe to run more than once.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'route_departures'
  ) THEN
    RAISE EXCEPTION 'route_departures is missing — apply 2026_08_10_whatsapp_customer_service.sql first';
  END IF;
END $$;

-- =========================================================================
-- 1. get_or_create_route_departure — race-safe "auto-publish on first
--    booking" for the web flow. The WhatsApp bot never needs this: it only
--    ever books against departures an admin has already published via its
--    own admin tool. The web flow has no such pre-publish step today (a
--    customer can freely pick any future date for a structured route) and
--    this preserves that UX while still getting a real, lockable capacity
--    row per (route_id, travel_date).
--
--    Deliberately refuses to touch a row that already exists but isn't
--    'published' (e.g. a 'draft' row from the WhatsApp admin tool) rather
--    than silently resurrecting it — that row may belong to someone else's
--    in-flight workflow.
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_or_create_route_departure(
  p_route_id UUID, p_travel_date DATE, p_default_capacity INTEGER DEFAULT NULL
)
RETURNS TABLE(outcome TEXT, departure_id UUID, capacity INTEGER, reason TEXT)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_capacity INTEGER;
  v_route_capacity INTEGER;
  v_row public.route_departures%ROWTYPE;
BEGIN
  IF p_route_id IS NULL OR p_travel_date IS NULL OR p_travel_date < CURRENT_DATE THEN
    RETURN QUERY SELECT 'rejected'::TEXT, NULL::UUID, NULL::INTEGER, 'invalid_date'::TEXT;
    RETURN;
  END IF;

  -- A distinct lock namespace from create_capacity_checked_booking's
  -- 'booking-operation:' lock and claim_booking_dedupe's bare hashtext(key)
  -- — three independent lock domains now; keep them distinguishable.
  PERFORM pg_advisory_xact_lock(hashtext('route-departure:' || p_route_id::text || ':' || p_travel_date::text));

  SELECT r.capacity INTO v_route_capacity FROM public.routes r WHERE r.id = p_route_id;
  v_capacity := CASE
    WHEN v_route_capacity > 0 THEN v_route_capacity
    WHEN p_default_capacity > 0 THEN p_default_capacity
    ELSE 15
  END;

  -- Web-created rows never carry a departure_time (no time-of-day concept
  -- in the web flow) — this is the exact slot the existing unique index's
  -- COALESCE(departure_time, TIME '00:00') dedupes on.
  INSERT INTO public.route_departures (route_id, travel_date, departure_time, capacity, status)
  VALUES (p_route_id, p_travel_date, NULL, v_capacity, 'published')
  ON CONFLICT (route_id, travel_date, COALESCE(departure_time, TIME '00:00')) DO NOTHING;

  SELECT * INTO v_row FROM public.route_departures d
   WHERE d.route_id = p_route_id AND d.travel_date = p_travel_date AND d.departure_time IS NULL
   FOR UPDATE;

  IF v_row.status = 'published' THEN
    RETURN QUERY SELECT 'ready'::TEXT, v_row.id, v_row.capacity, NULL::TEXT;
  ELSE
    RETURN QUERY SELECT 'rejected'::TEXT, NULL::UUID, NULL::INTEGER, 'departure_unavailable'::TEXT;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_route_departure(UUID, DATE, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_route_departure(UUID, DATE, INTEGER) TO service_role;

-- =========================================================================
-- 2. create_capacity_checked_booking — REMOVED at the staging -> main merge
--    (5 Dec 2026). The 14-parameter version that lived here would have
--    created a second overload beside main's live 15-parameter WhatsApp
--    version. Both are replaced by ONE 16-parameter function in
--    2026_12_05_reconcile_capacity_booking.sql (applied to production).
-- =========================================================================

-- =========================================================================
-- 3. expire_overdue_bookings — the cron sweep target. Flips a lapsed,
--    still-unpaid Booked/Confirmed booking to 'Expired' for admin
--    visibility/reporting. NOT load-bearing for capacity correctness —
--    create_capacity_checked_booking's own reserved-seats query (above)
--    already excludes a lapsed booking regardless of whether this has run,
--    so a slow/down cron never allows overselling.
--
--    The status IN ('Booked','Confirmed') guard intentionally mirrors the
--    ALLOWED_TRANSITIONS entries added to lib/bookingLifecycle.ts alongside
--    this migration — the two are meant to stay in lockstep; if one changes
--    which states can expire, update the other.
-- =========================================================================
CREATE OR REPLACE FUNCTION public.expire_overdue_bookings()
RETURNS TABLE(expired_count BIGINT)
LANGUAGE sql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH updated AS (
    UPDATE public.bookings b
       SET status = 'Expired'
     WHERE b.status IN ('Booked', 'Confirmed')
       AND COALESCE(b.booking_fee_status, 'unpaid') <> 'paid'
       AND b.booking_expires_at IS NOT NULL
       AND b.booking_expires_at < now()
    RETURNING 1
  )
  SELECT count(*) FROM updated;
$$;

REVOKE ALL ON FUNCTION public.expire_overdue_bookings() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_overdue_bookings() TO service_role;

-- =========================================================================
-- 4. Index to keep the sweep (and any admin "unpaid & overdue" query) cheap
--    as bookings grows, matching expire_overdue_bookings()'s own WHERE shape.
-- =========================================================================
CREATE INDEX IF NOT EXISTS idx_bookings_expiry_sweep
  ON public.bookings (booking_expires_at)
  WHERE status IN ('Booked', 'Confirmed') AND booking_fee_status <> 'paid';

-- Verification (run after applying):
--   SELECT proname FROM pg_proc WHERE proname IN
--     ('create_capacity_checked_booking', 'get_or_create_route_departure', 'expire_overdue_bookings');
--   -- expect all three.
--   SELECT * FROM public.get_or_create_route_departure('<a real route id>', CURRENT_DATE + 1, 15);
--   SELECT * FROM public.get_or_create_route_departure('<same route id>', CURRENT_DATE + 1, 15);
--   -- second call returns the SAME departure_id as the first (outcome='ready' both times).
--   SELECT * FROM public.expire_overdue_bookings();
--   -- returns a row with expired_count (0 is fine on a fresh apply).
