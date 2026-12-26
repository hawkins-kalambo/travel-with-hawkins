-- Seats a bus company sells or keeps at its own office.
--
-- Companies also sell seats at their depot, on paper or in their own system.
-- Those seats must not be sold again online. Each one is a row here, next to
-- booking_seats, and both the website and the WhatsApp assistant count it,
-- because create_capacity_checked_booking() and departure_seat_map() do.
--
-- It is its own table, not a booking: no booking fee is paid on these seats,
-- so they must stay out of our bookings, reports, commissions and messages.
--
--   kind 'kept': the company keeps the seat for its office; nobody sits there yet.
--   kind 'sold': someone has it. Seats sold together share one sale_code.
--   seat_label NULL: a bus without a seat map, counted only.
--
-- Adds only. To undo: run the two functions from 2026_12_28 and 2026_12_22
-- again, then DROP FUNCTION hold_office_seats, DROP TABLE office_seats and
-- ALTER TABLE vehicles DROP COLUMN office_seats.

CREATE TABLE IF NOT EXISTS public.office_seats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  departure_id UUID NOT NULL REFERENCES public.route_departures(id) ON DELETE CASCADE,
  operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
  seat_label TEXT CHECK (seat_label IS NULL OR char_length(seat_label) BETWEEN 1 AND 6),
  kind TEXT NOT NULL CHECK (kind IN ('kept', 'sold')),
  sale_code TEXT CHECK (sale_code IS NULL OR char_length(sale_code) BETWEEN 4 AND 20),
  passenger_name TEXT CHECK (passenger_name IS NULL OR char_length(passenger_name) <= 80),
  passenger_phone TEXT CHECK (passenger_phone IS NULL OR char_length(passenger_phone) <= 20),
  boarding_stop_id UUID REFERENCES public.route_stops(id) ON DELETE SET NULL,
  gets_off TEXT CHECK (gets_off IS NULL OR char_length(gets_off) <= 80),
  -- What the conductor still has to collect for this seat, in MWK.
  to_pay BIGINT NOT NULL DEFAULT 0 CHECK (to_pay >= 0 AND to_pay <= 10000000),
  cash_taken_at TIMESTAMPTZ,
  boarded_at TIMESTAMPTZ,
  boarded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (departure_id, seat_label),
  CHECK (kind <> 'sold' OR (sale_code IS NOT NULL AND passenger_name IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS office_seats_operator_idx ON public.office_seats (operator_id);
CREATE INDEX IF NOT EXISTS office_seats_boarding_stop_idx ON public.office_seats (boarding_stop_id);
ALTER TABLE public.office_seats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.office_seats FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.office_seats TO service_role;
COMMENT ON TABLE public.office_seats IS 'Seats a bus company sold or keeps at its own office. Server only.';

-- The seats of this bus the company always keeps for its office. Each new
-- trip starts with them kept.
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS office_seats TEXT[] NOT NULL DEFAULT '{}';

-- Holds seats for the office. Takes the same lock on the trip as an online
-- booking, so the two can never get the same seat.
CREATE OR REPLACE FUNCTION public.hold_office_seats(
  p_departure_id UUID, p_operator_id UUID, p_kind TEXT, p_seat_labels TEXT[], p_seats INTEGER,
  p_sale_code TEXT DEFAULT NULL, p_name TEXT DEFAULT NULL, p_phone TEXT DEFAULT NULL,
  p_boarding_stop_id UUID DEFAULT NULL, p_gets_off TEXT DEFAULT NULL, p_to_pay BIGINT DEFAULT 0, p_created_by UUID DEFAULT NULL
)
RETURNS TABLE(outcome TEXT, reason TEXT, seat_labels TEXT[])
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_departure public.route_departures%ROWTYPE;
  v_all TEXT[];
  v_wanted TEXT[];
  v_clash TEXT[];
  v_kept INTEGER := 0;
  v_new INTEGER;
  v_held INTEGER;
BEGIN
  IF p_kind NOT IN ('kept', 'sold') THEN
    RETURN QUERY SELECT 'rejected', 'invalid_kind', NULL::TEXT[]; RETURN;
  END IF;
  SELECT * INTO v_departure FROM public.route_departures d WHERE d.id = p_departure_id FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.routes r WHERE r.id = v_departure.route_id AND r.operator_id = p_operator_id) THEN
    RETURN QUERY SELECT 'rejected', 'not_found', NULL::TEXT[]; RETURN;
  END IF;
  IF v_departure.status NOT IN ('published', 'closed') OR v_departure.travel_date < (now() AT TIME ZONE 'Africa/Blantyre')::DATE - 1 THEN
    RETURN QUERY SELECT 'rejected', 'departure_unavailable', NULL::TEXT[]; RETURN;
  END IF;

  PERFORM public.release_stale_seats(v_departure.id);
  SELECT public.seat_layout_labels(v.seat_layout) INTO v_all
    FROM public.departure_vehicles dv JOIN public.vehicles v ON v.id = dv.vehicle_id
   WHERE dv.departure_id = v_departure.id;

  IF COALESCE(cardinality(v_all), 0) > 0 THEN
    SELECT COALESCE(array_agg(DISTINCT btrim(x)), '{}') INTO v_wanted FROM unnest(p_seat_labels) x;
    IF cardinality(v_wanted) = 0 OR NOT (v_wanted <@ v_all) THEN
      RETURN QUERY SELECT 'rejected', 'invalid_seat_choice', NULL::TEXT[]; RETURN;
    END IF;
    SELECT array_agg(t.seat_label) INTO v_clash FROM (
      SELECT s.seat_label FROM public.booking_seats s WHERE s.departure_id = v_departure.id AND s.seat_label = ANY (v_wanted)
      UNION
      SELECT o.seat_label FROM public.office_seats o WHERE o.departure_id = v_departure.id AND o.kind = 'sold' AND o.seat_label = ANY (v_wanted)
    ) t;
    IF v_clash IS NOT NULL THEN
      RETURN QUERY SELECT 'rejected', 'seat_taken', v_clash; RETURN;
    END IF;
    SELECT count(*)::INTEGER INTO v_kept FROM public.office_seats o WHERE o.departure_id = v_departure.id AND o.seat_label = ANY (v_wanted);
    v_new := cardinality(v_wanted) - v_kept;
  ELSE
    IF p_seats IS NULL OR p_seats < 1 OR p_seats > 80 THEN
      RETURN QUERY SELECT 'rejected', 'invalid_seats', NULL::TEXT[]; RETURN;
    END IF;
    IF p_kind = 'sold' THEN
      SELECT LEAST(count(*), p_seats)::INTEGER INTO v_kept FROM public.office_seats o WHERE o.departure_id = v_departure.id AND o.kind = 'kept';
    END IF;
    v_new := p_seats - v_kept;
  END IF;

  -- Bookings made before the bus had a seat map hold a place but no number.
  SELECT COALESCE(sum(b.seats), 0)::INTEGER INTO v_held
    FROM public.bookings b
   WHERE b.departure_id = v_departure.id
     AND lower(COALESCE(b.status, 'booked')) NOT IN ('cancelled', 'expired')
     AND NOT (COALESCE(b.booking_fee_status, 'unpaid') <> 'paid' AND b.booking_expires_at IS NOT NULL AND b.booking_expires_at < now());
  v_held := v_held + (SELECT count(*) FROM public.office_seats o WHERE o.departure_id = v_departure.id)::INTEGER;
  IF v_held + v_new > v_departure.capacity THEN
    RETURN QUERY SELECT 'rejected', 'insufficient_seats', NULL::TEXT[]; RETURN;
  END IF;

  IF p_kind = 'kept' THEN
    INSERT INTO public.office_seats (departure_id, operator_id, seat_label, kind, created_by)
    SELECT v_departure.id, p_operator_id, l, 'kept', p_created_by
      FROM unnest(CASE WHEN v_wanted IS NOT NULL THEN v_wanted ELSE array_fill(NULL::TEXT, ARRAY[p_seats]) END) l
    ON CONFLICT (departure_id, seat_label) DO NOTHING;
  ELSE
    -- Seats kept for the office become this person's seats.
    DELETE FROM public.office_seats o
     WHERE o.id IN (
       SELECT k.id FROM public.office_seats k
        WHERE k.departure_id = v_departure.id AND k.kind = 'kept'
          AND (v_wanted IS NULL OR k.seat_label = ANY (v_wanted))
        ORDER BY k.created_at LIMIT v_kept
     );
    INSERT INTO public.office_seats (departure_id, operator_id, seat_label, kind, sale_code, passenger_name, passenger_phone, boarding_stop_id, gets_off, to_pay, created_by)
    SELECT v_departure.id, p_operator_id, l, 'sold', p_sale_code, btrim(p_name), NULLIF(btrim(p_phone), ''), p_boarding_stop_id, NULLIF(btrim(p_gets_off), ''), COALESCE(p_to_pay, 0), p_created_by
      FROM unnest(CASE WHEN v_wanted IS NOT NULL THEN v_wanted ELSE array_fill(NULL::TEXT, ARRAY[p_seats]) END) l;
  END IF;
  RETURN QUERY SELECT 'held', NULL::TEXT, v_wanted;
END;
$function$;
REVOKE ALL ON FUNCTION public.hold_office_seats(uuid, uuid, text, text[], integer, text, text, text, uuid, text, bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hold_office_seats(uuid, uuid, text, text[], integer, text, text, text, uuid, text, bigint, uuid) TO service_role;

-- The seat map travellers pick from: office seats show as taken.
CREATE OR REPLACE FUNCTION public.departure_seat_map(p_departure_id UUID)
RETURNS TABLE(layout JSONB, taken TEXT[])
LANGUAGE sql STABLE
SET search_path TO ''
AS $$
  SELECT v.seat_layout,
         COALESCE((
           SELECT array_agg(t.seat_label ORDER BY t.seat_label) FROM (
             SELECT s.seat_label
               FROM public.booking_seats s
               JOIN public.bookings b ON b.id = s.booking_id
              WHERE s.departure_id = p_departure_id
                AND b.departure_id = p_departure_id
                AND lower(COALESCE(b.status, 'booked')) NOT IN ('cancelled', 'expired')
                AND NOT (COALESCE(b.booking_fee_status, 'unpaid') <> 'paid'
                         AND b.booking_expires_at IS NOT NULL AND b.booking_expires_at < now())
             UNION
             SELECT o.seat_label FROM public.office_seats o WHERE o.departure_id = p_departure_id AND o.seat_label IS NOT NULL
           ) t
         ), '{}')
    FROM public.departure_vehicles dv
    JOIN public.vehicles v ON v.id = dv.vehicle_id
   WHERE dv.departure_id = p_departure_id
$$;

-- The booking function, the same as in 2026_12_28 but counting office seats.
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
  -- Seats the bus company sold or keeps at its own office.
  v_reserved := v_reserved + (SELECT count(*) FROM public.office_seats o WHERE o.departure_id = v_departure.id)::INTEGER;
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
      FROM (
        SELECT b.seat_label FROM public.booking_seats b WHERE b.departure_id = v_departure.id
        UNION
        SELECT o.seat_label FROM public.office_seats o WHERE o.departure_id = v_departure.id AND o.seat_label IS NOT NULL
      ) s;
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

  -- The fee is charged for each seat; bookings store the total.
  SELECT COALESCE(s.booking_fee, 0)::BIGINT * p_seats INTO v_fee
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
