-- The booking fee is charged for each seat (28 Dec 2026).
--
-- settings.booking_fee is the price for one seat. bookings.booking_fee_amount
-- stays the total to pay, so payments, receipts, reminders and reports need no
-- change. Bookings already made keep the fee they were given.
--
-- Only one line differs from 2026_12_22_seat_layouts.sql: "* p_seats".
-- WhatsApp bookings are always one seat, so their fee stays the same.
--
-- Apply AFTER the code is live. Until then a booking for several seats is
-- charged the old, lower fee, never more than the page showed.
--
-- To undo: run create_capacity_checked_booking() from 2026_12_22_seat_layouts.sql again.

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
