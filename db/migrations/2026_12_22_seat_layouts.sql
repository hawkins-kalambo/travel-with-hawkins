-- Seat layouts and seat choice.
--
-- 1. vehicles.seat_layout: how the seats in a bus are arranged (see
--    lib/seatLayout.ts for the shape). Seats are numbered 1..n, front to back,
--    left to right.
-- 2. booking_seats: which seat numbers each booking holds on a trip. One seat
--    per trip can be held once (unique key). A booking that is cancelled,
--    expired or moved to another trip gives its seats back.
-- 3. create_capacity_checked_booking() takes the chosen seats (p_seat_labels),
--    checks them while the trip is locked, and gives the first free seats to
--    bookings that didn't choose (WhatsApp, older pages). It returns the seats.

ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS seat_layout JSONB;

CREATE TABLE IF NOT EXISTS public.booking_seats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  departure_id UUID NOT NULL REFERENCES public.route_departures(id) ON DELETE CASCADE,
  seat_label TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (departure_id, seat_label)
);
CREATE INDEX IF NOT EXISTS idx_booking_seats_booking_id ON public.booking_seats (booking_id);
-- Only the server reads and writes seats (service role); no policies.
ALTER TABLE public.booking_seats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_seats FROM anon, authenticated;

-- Seat numbers in a layout, in order (front to back, left to right).
CREATE OR REPLACE FUNCTION public.seat_layout_labels(p_layout JSONB)
RETURNS TEXT[]
LANGUAGE sql IMMUTABLE
SET search_path TO ''
AS $$
  SELECT COALESCE(array_agg(c.value #>> '{}' ORDER BY r.ord, c.ord), '{}')
    FROM jsonb_array_elements(
           CASE WHEN jsonb_typeof(p_layout -> 'rows') = 'array' THEN p_layout -> 'rows' ELSE '[]'::jsonb END
         ) WITH ORDINALITY AS r(value, ord)
   CROSS JOIN LATERAL jsonb_array_elements(
           CASE WHEN jsonb_typeof(r.value) = 'array' THEN r.value ELSE '[]'::jsonb END
         ) WITH ORDINALITY AS c(value, ord)
   WHERE jsonb_typeof(c.value) = 'string' AND c.value #>> '{}' <> 'driver'
$$;

-- Frees the seats of bookings on this trip that no longer hold them: cancelled,
-- expired, or booking fee unpaid past the hold time (the same rule the seat
-- count uses).
CREATE OR REPLACE FUNCTION public.release_stale_seats(p_departure_id UUID)
RETURNS INTEGER
LANGUAGE sql
SET search_path TO ''
AS $$
  WITH gone AS (
    DELETE FROM public.booking_seats s
     USING public.bookings b
     WHERE s.departure_id = p_departure_id
       AND b.id = s.booking_id
       AND (
         lower(COALESCE(b.status, 'booked')) IN ('cancelled', 'expired')
         OR b.departure_id IS DISTINCT FROM s.departure_id
         OR (COALESCE(b.booking_fee_status, 'unpaid') <> 'paid'
             AND b.booking_expires_at IS NOT NULL AND b.booking_expires_at < now())
       )
    RETURNING 1
  )
  SELECT count(*)::INTEGER FROM gone
$$;

-- A cancelled, expired or moved booking gives its seats back straight away.
CREATE OR REPLACE FUNCTION public.release_booking_seats()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  IF lower(COALESCE(NEW.status, 'booked')) IN ('cancelled', 'expired')
     OR NEW.departure_id IS DISTINCT FROM OLD.departure_id THEN
    DELETE FROM public.booking_seats WHERE booking_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bookings_release_seats ON public.bookings;
CREATE TRIGGER bookings_release_seats
  AFTER UPDATE OF status, departure_id ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.release_booking_seats();

-- The seat map of one trip: its bus's layout and the seats held right now.
CREATE OR REPLACE FUNCTION public.departure_seat_map(p_departure_id UUID)
RETURNS TABLE(layout JSONB, taken TEXT[])
LANGUAGE sql STABLE
SET search_path TO ''
AS $$
  SELECT v.seat_layout,
         COALESCE((
           SELECT array_agg(s.seat_label ORDER BY s.seat_label)
             FROM public.booking_seats s
             JOIN public.bookings b ON b.id = s.booking_id
            WHERE s.departure_id = p_departure_id
              AND b.departure_id = p_departure_id
              AND lower(COALESCE(b.status, 'booked')) NOT IN ('cancelled', 'expired')
              AND NOT (COALESCE(b.booking_fee_status, 'unpaid') <> 'paid'
                       AND b.booking_expires_at IS NOT NULL AND b.booking_expires_at < now())
         ), '{}')
    FROM public.departure_vehicles dv
    JOIN public.vehicles v ON v.id = dv.vehicle_id
   WHERE dv.departure_id = p_departure_id
$$;

-- The booking function gains p_seat_labels and returns seat_labels, so the old
-- signature is dropped first.
DROP FUNCTION IF EXISTS public.create_capacity_checked_booking(text, text, text, uuid, text, text, text, text, integer, text, text, text, text, uuid, text, text);

CREATE OR REPLACE FUNCTION public.create_capacity_checked_booking(p_operation_key text, p_booking_id text, p_trip_id text, p_departure_id uuid, p_name text, p_phone text, p_email text, p_student_id text, p_seats integer, p_destination text, p_pickup text, p_location text, p_booking_type text DEFAULT 'WhatsApp'::text, p_whatsapp_contact_id uuid DEFAULT NULL::uuid, p_policy_version text DEFAULT 'wa-pilot-1'::text, p_booking_source text DEFAULT 'whatsapp'::text, p_seat_labels text[] DEFAULT NULL::text[])
 RETURNS TABLE(outcome text, booking_id text, reason text, expires_at timestamp with time zone, fare bigint, booking_fee bigint, seat_labels text[])
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  v_layout JSONB;
  v_all_seats TEXT[];
  v_taken TEXT[];
  v_seats TEXT[];
  v_booking_uuid UUID;
BEGIN
  IF v_source NOT IN ('whatsapp', 'web') THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'invalid_source', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT, NULL::TEXT[]; RETURN;
  END IF;
  v_is_web := v_source = 'web';

  IF p_operation_key IS NULL OR btrim(p_operation_key) = ''
     OR p_booking_id IS NULL OR btrim(p_booking_id) = '' THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'invalid_operation', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT, NULL::TEXT[]; RETURN;
  END IF;
  IF (NOT v_is_web AND p_seats IS DISTINCT FROM 1)
     OR (v_is_web AND (p_seats IS NULL OR p_seats < 1 OR p_seats > 10)) THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'invalid_seats', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT, NULL::TEXT[]; RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('booking-operation:' || p_operation_key));

  SELECT * INTO v_existing FROM public.bookings b WHERE b.source_operation_key = p_operation_key;
  IF FOUND THEN
    RETURN QUERY SELECT 'existing', v_existing.booking_id, NULL::TEXT,
                        v_existing.booking_expires_at, v_existing.fare, v_existing.booking_fee_amount,
                        ARRAY(SELECT s.seat_label FROM public.booking_seats s WHERE s.booking_id = v_existing.id ORDER BY s.seat_label);
    RETURN;
  END IF;

  SELECT * INTO v_departure FROM public.route_departures d WHERE d.id = p_departure_id FOR UPDATE;
  IF NOT FOUND OR v_departure.status <> 'published' OR v_departure.travel_date < CURRENT_DATE THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'departure_unavailable', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT, NULL::TEXT[]; RETURN;
  END IF;

  v_departure_ts := (v_departure.travel_date + COALESCE(v_departure.departure_time, TIME '12:00:00')) AT TIME ZONE 'Africa/Blantyre';
  IF NOT v_is_web AND v_departure_ts - now() < interval '24 hours' THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'departure_too_soon', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT, NULL::TEXT[]; RETURN;
  END IF;

  SELECT * INTO v_route FROM public.routes r WHERE r.id = v_departure.route_id FOR SHARE;
  IF NOT FOUND OR v_route.status <> 'active' OR v_route.fare <= 0 THEN
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'route_unavailable', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT, NULL::TEXT[]; RETURN;
  END IF;

  IF NOT v_is_web AND p_whatsapp_contact_id IS NOT NULL THEN
    SELECT count(*) INTO v_unpaid
      FROM public.bookings b
     WHERE b.whatsapp_contact_id = p_whatsapp_contact_id
       AND b.booking_fee_status <> 'paid'
       AND lower(COALESCE(b.status, 'booked')) NOT IN ('cancelled', 'completed');
    IF v_unpaid >= 3 THEN
      RETURN QUERY SELECT 'rejected', NULL::TEXT, 'unpaid_limit_reached', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT, NULL::TEXT[]; RETURN;
    END IF;
  END IF;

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
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'insufficient_seats', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT, NULL::TEXT[]; RETURN;
  END IF;

  -- Seat numbers, when the trip's bus has a seat layout. The departure row is
  -- locked above, so two bookings for this trip can't pick seats at once.
  SELECT v.seat_layout INTO v_layout
    FROM public.departure_vehicles dv JOIN public.vehicles v ON v.id = dv.vehicle_id
   WHERE dv.departure_id = v_departure.id;
  v_all_seats := public.seat_layout_labels(v_layout);
  IF cardinality(v_all_seats) > 0 THEN
    PERFORM public.release_stale_seats(v_departure.id);
    SELECT COALESCE(array_agg(s.seat_label), '{}') INTO v_taken
      FROM public.booking_seats s WHERE s.departure_id = v_departure.id;
    IF p_seat_labels IS NOT NULL AND cardinality(p_seat_labels) > 0 THEN
      SELECT COALESCE(array_agg(DISTINCT btrim(x)), '{}') INTO v_seats FROM unnest(p_seat_labels) x;
      IF cardinality(v_seats) <> p_seats OR cardinality(p_seat_labels) <> p_seats
         OR NOT (v_seats <@ v_all_seats) THEN
        RETURN QUERY SELECT 'rejected', NULL::TEXT, 'invalid_seat_choice', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT, NULL::TEXT[]; RETURN;
      END IF;
      IF v_seats && v_taken THEN
        RETURN QUERY SELECT 'rejected', NULL::TEXT, 'seat_taken', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT,
                            ARRAY(SELECT unnest(v_seats) INTERSECT SELECT unnest(v_taken)); RETURN;
      END IF;
    ELSE
      -- No choice made (WhatsApp, older pages): the first free seats.
      SELECT COALESCE(array_agg(l ORDER BY o), '{}') INTO v_seats
        FROM (SELECT l, o FROM unnest(v_all_seats) WITH ORDINALITY AS t(l, o)
               WHERE NOT (l = ANY (v_taken)) ORDER BY o LIMIT p_seats) free;
    END IF;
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
  )
  RETURNING id INTO v_booking_uuid;

  IF cardinality(v_seats) > 0 THEN
    INSERT INTO public.booking_seats (booking_id, departure_id, seat_label)
    SELECT v_booking_uuid, v_departure.id, unnest(v_seats);
  END IF;

  RETURN QUERY SELECT 'created', p_booking_id, NULL::TEXT, v_expires, v_route.fare, v_fee, v_seats;

EXCEPTION WHEN unique_violation THEN
  SELECT * INTO v_existing FROM public.bookings b WHERE b.source_operation_key = p_operation_key;
  IF FOUND THEN
    RETURN QUERY SELECT 'existing', v_existing.booking_id, NULL::TEXT,
                        v_existing.booking_expires_at, v_existing.fare, v_existing.booking_fee_amount,
                        ARRAY(SELECT s.seat_label FROM public.booking_seats s WHERE s.booking_id = v_existing.id ORDER BY s.seat_label);
  ELSE
    -- A seat taken at the same instant lands here through booking_seats' unique key.
    RETURN QUERY SELECT 'rejected', NULL::TEXT, 'identifier_conflict', NULL::TIMESTAMPTZ, NULL::BIGINT, NULL::BIGINT, NULL::TEXT[];
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_capacity_checked_booking(text, text, text, uuid, text, text, text, text, integer, text, text, text, text, uuid, text, text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_capacity_checked_booking(text, text, text, uuid, text, text, text, text, integer, text, text, text, text, uuid, text, text, text[]) TO service_role;
REVOKE ALL ON FUNCTION public.release_stale_seats(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_stale_seats(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.departure_seat_map(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.departure_seat_map(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.release_booking_seats() FROM PUBLIC, anon, authenticated;
