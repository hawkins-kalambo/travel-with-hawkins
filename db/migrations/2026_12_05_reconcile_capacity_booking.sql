-- staging -> main merge (5 Dec 2026): ONE create_capacity_checked_booking()
-- for both callers.
--
-- Before this, the two branches each had their own version:
--   * main (live): 2026_08_29_whatsapp_pilot_booking_rules.sql — 15 params,
--     WhatsApp pilot rules, booking_source hardcoded 'whatsapp'.
--   * staging: 2026_08_19_web_capacity_and_booking_expiry.sql — 14 params,
--     adds p_booking_source for the web flow. Applying it as-is would have
--     created a second overload beside main's (different parameter list),
--     which breaks named-argument RPC calls. That file's function section is
--     therefore superseded by this one; its other two functions are
--     included below (expire_overdue_bookings now skips WhatsApp bookings).
--
-- Rules by source (p_booking_source):
--   'whatsapp' (default — the bot's existing call is unchanged): EXACTLY the
--     live pilot rules: 1 seat, no departure within 24h, 15-minute hold when
--     < 7 days out else min(7 days, departure-24h), max 3 unpaid per contact,
--     policy_version recorded.
--   'web': staging's rules: 1-10 seats, 48-hour hold, departures from today
--     onward (the web flow creates its own departure via
--     get_or_create_route_departure), no per-contact unpaid limit.
--
-- Shared changes (both sources):
--   * Reserved-seat count also ignores an unpaid hold whose deadline has
--     passed, so a lapsed hold frees its seat immediately instead of waiting
--     for a cron run. This can only ever free seats, never oversell.
--   * operator_id and service_type are set from the route, so new bookings
--     (WhatsApp included) are tagged with their operator.
--
-- Signature: main's 15 params + p_booking_source TEXT DEFAULT 'whatsapp'.
-- The old 15-param function is dropped first in the same transaction so
-- there is never more than one overload. Return type is main's.
--
-- Idempotent.

BEGIN;

DROP FUNCTION IF EXISTS public.create_capacity_checked_booking(
  TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, UUID, TEXT);
DROP FUNCTION IF EXISTS public.create_capacity_checked_booking(
  TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.create_capacity_checked_booking(
  p_operation_key TEXT, p_booking_id TEXT, p_trip_id TEXT, p_departure_id UUID,
  p_name TEXT, p_phone TEXT, p_email TEXT, p_student_id TEXT, p_seats INTEGER,
  p_destination TEXT, p_pickup TEXT, p_location TEXT,
  p_booking_type TEXT DEFAULT 'WhatsApp',
  p_whatsapp_contact_id UUID DEFAULT NULL,
  p_policy_version TEXT DEFAULT 'wa-pilot-1',
  p_booking_source TEXT DEFAULT 'whatsapp'
)
RETURNS TABLE(outcome TEXT, booking_id TEXT, reason TEXT,
              expires_at TIMESTAMPTZ, fare BIGINT, booking_fee BIGINT)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_source TEXT := lower(COALESCE(NULLIF(btrim(p_booking_source), ''), 'whatsapp'));
  v_is_web BOOLEAN;
  v_departure public.route_departures%ROWTYPE;
  v_route public.routes%ROWTYPE;
  v_existing public.bookings%ROWTYPE;
  v_reserved INTEGER;
  v_unpaid INTEGER;
  v_fee BIGINT;
  v_departure_ts TIMESTAMPTZ;
  v_expires TIMESTAMPTZ;
BEGIN
  IF v_source NOT IN ('whatsapp', 'web') THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'invalid_source', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT; RETURN;
  END IF;
  v_is_web := v_source = 'web';

  IF p_operation_key IS NULL OR btrim(p_operation_key) = ''
     OR p_booking_id IS NULL OR btrim(p_booking_id) = '' THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'invalid_operation', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT; RETURN;
  END IF;
  IF (NOT v_is_web AND p_seats IS DISTINCT FROM 1)
     OR (v_is_web AND (p_seats IS NULL OR p_seats < 1 OR p_seats > 10)) THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'invalid_seats', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT; RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('booking-operation:' || p_operation_key));

  SELECT * INTO v_existing FROM public.bookings b WHERE b.source_operation_key = p_operation_key;
  IF FOUND THEN
    RETURN QUERY SELECT 'existing', v_existing.booking_id, NULL::TEXT,
                        v_existing.booking_expires_at, v_existing.fare, v_existing.booking_fee_amount;
    RETURN;
  END IF;

  SELECT * INTO v_departure FROM public.route_departures d WHERE d.id = p_departure_id FOR UPDATE;
  IF NOT FOUND OR v_departure.status <> 'published' OR v_departure.travel_date < CURRENT_DATE THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'departure_unavailable', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT; RETURN;
  END IF;

  v_departure_ts := (v_departure.travel_date + COALESCE(v_departure.departure_time, TIME '12:00:00')) AT TIME ZONE 'Africa/Blantyre';
  IF NOT v_is_web AND v_departure_ts - now() < interval '24 hours' THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'departure_too_soon', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT; RETURN;
  END IF;

  SELECT * INTO v_route FROM public.routes r WHERE r.id = v_departure.route_id FOR SHARE;
  IF NOT FOUND OR v_route.status <> 'active' OR v_route.fare <= 0 THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'route_unavailable', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT; RETURN;
  END IF;

  -- WhatsApp R08: at most three active unpaid reservations per contact.
  IF NOT v_is_web AND p_whatsapp_contact_id IS NOT NULL THEN
    SELECT count(*) INTO v_unpaid
      FROM public.bookings b
     WHERE b.whatsapp_contact_id = p_whatsapp_contact_id
       AND b.booking_fee_status <> 'paid'
       AND lower(COALESCE(b.status, 'booked')) NOT IN ('cancelled', 'completed');
    IF v_unpaid >= 3 THEN
      RETURN QUERY SELECT 'rejected', NULL::TEXT, 'unpaid_limit_reached', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT; RETURN;
    END IF;
  END IF;

  -- A lapsed unpaid hold no longer holds a seat, whether or not a cron has
  -- flipped its status yet.
  SELECT COALESCE(sum(b.seats), 0)::INTEGER INTO v_reserved
    FROM public.bookings b
   WHERE b.departure_id = v_departure.id
     AND lower(COALESCE(b.status, 'booked')) NOT IN ('cancelled', 'expired')
     AND NOT (
       COALESCE(b.booking_fee_status, 'unpaid') <> 'paid'
       AND b.booking_expires_at IS NOT NULL
       AND b.booking_expires_at < now()
     );
  IF v_reserved + p_seats > v_departure.capacity THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'insufficient_seats', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT; RETURN;
  END IF;

  IF v_is_web THEN
    v_expires := now() + interval '48 hours';
  ELSIF v_departure_ts - now() >= interval '7 days' THEN
    v_expires := LEAST(now() + interval '7 days', v_departure_ts - interval '24 hours');
  ELSE
    v_expires := now() + interval '15 minutes';
  END IF;

  SELECT COALESCE(s.booking_fee, 0)::BIGINT INTO v_fee
    FROM public.settings s ORDER BY s.updated_at DESC LIMIT 1;

  INSERT INTO public.bookings (
    booking_id, trip_id, departure_id, route_id, university_id,
    name, phone, email, student_id, seats, destination, travel_date,
    pickup, location, booking_type, status, payment_status, fare,
    booking_fee_amount, booking_fee_status, fare_status, booking_expires_at,
    booking_source, source_operation_key, whatsapp_contact_id, policy_version,
    operator_id, service_type
  ) VALUES (
    p_booking_id, p_trip_id, v_departure.id, v_route.id, v_route.university_id,
    btrim(p_name), btrim(p_phone), NULLIF(btrim(p_email), ''),
    COALESCE(btrim(p_student_id), ''), p_seats, btrim(p_destination),
    v_departure.travel_date, btrim(p_pickup), btrim(p_location),
    COALESCE(NULLIF(btrim(p_booking_type), ''), CASE WHEN v_is_web THEN 'Web' ELSE 'WhatsApp' END),
    'Booked', 'Pending', v_route.fare, v_fee, 'unpaid', 'unpaid',
    v_expires, v_source, p_operation_key,
    CASE WHEN v_is_web THEN NULL ELSE p_whatsapp_contact_id END,
    CASE WHEN v_is_web THEN NULL ELSE COALESCE(NULLIF(btrim(p_policy_version), ''), 'wa-pilot-1') END,
    v_route.operator_id, 'intercity'
  );

  RETURN QUERY SELECT 'created', p_booking_id, NULL::TEXT, v_expires, v_route.fare, v_fee;

EXCEPTION WHEN unique_violation THEN
  SELECT * INTO v_existing FROM public.bookings b WHERE b.source_operation_key = p_operation_key;
  IF FOUND THEN
    RETURN QUERY SELECT 'existing', v_existing.booking_id, NULL::TEXT,
                        v_existing.booking_expires_at, v_existing.fare, v_existing.booking_fee_amount;
  ELSE
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'identifier_conflict', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.create_capacity_checked_booking(
  TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_capacity_checked_booking(
  TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT)
  TO service_role;

-- From staging's 2026_08_19 (unchanged): the web flow's race-safe
-- "publish a departure on first booking". Refuses to touch an existing
-- non-published row (e.g. a WhatsApp admin's draft).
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

  PERFORM pg_advisory_xact_lock(hashtext('route-departure:' || p_route_id::text || ':' || p_travel_date::text));

  SELECT r.capacity INTO v_route_capacity FROM public.routes r WHERE r.id = p_route_id;
  v_capacity := CASE
    WHEN v_route_capacity > 0 THEN v_route_capacity
    WHEN p_default_capacity > 0 THEN p_default_capacity
    ELSE 15
  END;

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

-- From staging's 2026_08_19, now limited to non-WhatsApp bookings:
-- WhatsApp holds are released by main's expire_whatsapp_reservations()
-- (Booked -> Cancelled), and the two sweeps must not race over the same rows.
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
       AND COALESCE(b.booking_source, 'web') <> 'whatsapp'
       AND COALESCE(b.booking_fee_status, 'unpaid') <> 'paid'
       AND b.booking_expires_at IS NOT NULL
       AND b.booking_expires_at < now()
    RETURNING 1
  )
  SELECT count(*) FROM updated;
$$;

REVOKE ALL ON FUNCTION public.expire_overdue_bookings() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_overdue_bookings() TO service_role;

CREATE INDEX IF NOT EXISTS idx_bookings_expiry_sweep
  ON public.bookings (booking_expires_at)
  WHERE status IN ('Booked', 'Confirmed') AND booking_fee_status <> 'paid';

COMMIT;

-- Verification:
--   SELECT p.oid::regprocedure FROM pg_proc p
--    WHERE proname = 'create_capacity_checked_booking';
--   -- exactly ONE row, 16 arguments.
--   SELECT proname FROM pg_proc WHERE proname IN
--     ('get_or_create_route_departure', 'expire_overdue_bookings');
--   -- both present.
