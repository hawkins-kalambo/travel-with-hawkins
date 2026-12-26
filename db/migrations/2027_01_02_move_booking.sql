-- Moves a booking to another bus on the same road.
--
-- We promise travellers one date change. Until now an admin could only change
-- the date written on the booking: the person stayed on the old bus, so the
-- seat was counted on the wrong day and could be sold twice. This function
-- moves the booking, its seats and its date together, or changes nothing.
--
-- It takes the same lock on the trip as a new online booking and an office
-- sale, so a seat can never go to two people. The person keeps the same seat
-- numbers when they are free, and otherwise gets the first free ones.
--
-- Adds one function. To undo: DROP FUNCTION public.move_booking(text, uuid, text).

CREATE OR REPLACE FUNCTION public.move_booking(p_booking_id TEXT, p_departure_id UUID, p_trip_id TEXT)
RETURNS TABLE(outcome TEXT, reason TEXT, seat_labels TEXT[])
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_trip public.route_departures%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_seats INTEGER;
  v_held INTEGER;
  v_all TEXT[];
  v_taken TEXT[];
  v_old TEXT[];
  v_new TEXT[] := '{}';
BEGIN
  SELECT * INTO v_trip FROM public.route_departures d WHERE d.id = p_departure_id FOR UPDATE;
  IF NOT FOUND OR v_trip.status NOT IN ('published', 'closed')
     OR (v_trip.travel_date + COALESCE(v_trip.departure_time, TIME '23:59')) AT TIME ZONE 'Africa/Blantyre' <= now() THEN
    RETURN QUERY SELECT 'rejected', 'trip_unavailable', NULL::TEXT[]; RETURN;
  END IF;

  SELECT * INTO v_booking FROM public.bookings b WHERE b.booking_id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'rejected', 'not_found', NULL::TEXT[]; RETURN;
  END IF;
  IF COALESCE(v_booking.status, 'Booked') NOT IN ('Booked', 'Confirmed') OR v_booking.boarded_at IS NOT NULL
     OR (COALESCE(v_booking.booking_fee_status, 'unpaid') <> 'paid' AND v_booking.booking_expires_at IS NOT NULL AND v_booking.booking_expires_at < now()) THEN
    RETURN QUERY SELECT 'rejected', 'not_movable', NULL::TEXT[]; RETURN;
  END IF;
  IF v_booking.route_id IS DISTINCT FROM v_trip.route_id THEN
    RETURN QUERY SELECT 'rejected', 'other_route', NULL::TEXT[]; RETURN;
  END IF;
  IF v_booking.departure_id = v_trip.id THEN
    RETURN QUERY SELECT 'rejected', 'same_trip', NULL::TEXT[]; RETURN;
  END IF;

  v_seats := GREATEST(COALESCE(v_booking.seats, 1), 1);
  SELECT COALESCE(sum(b.seats), 0)::INTEGER INTO v_held
    FROM public.bookings b
   WHERE b.departure_id = v_trip.id
     AND lower(COALESCE(b.status, 'booked')) NOT IN ('cancelled', 'expired')
     AND NOT (COALESCE(b.booking_fee_status, 'unpaid') <> 'paid' AND b.booking_expires_at IS NOT NULL AND b.booking_expires_at < now());
  v_held := v_held + (SELECT count(*) FROM public.office_seats o WHERE o.departure_id = v_trip.id)::INTEGER;
  IF v_held + v_seats > v_trip.capacity THEN
    RETURN QUERY SELECT 'rejected', 'insufficient_seats', NULL::TEXT[]; RETURN;
  END IF;

  SELECT public.seat_layout_labels(v.seat_layout) INTO v_all
    FROM public.departure_vehicles dv JOIN public.vehicles v ON v.id = dv.vehicle_id
   WHERE dv.departure_id = v_trip.id;
  IF COALESCE(cardinality(v_all), 0) > 0 THEN
    PERFORM public.release_stale_seats(v_trip.id);
    SELECT COALESCE(array_agg(t.seat_label), '{}') INTO v_taken FROM (
      SELECT s.seat_label FROM public.booking_seats s WHERE s.departure_id = v_trip.id
      UNION
      SELECT o.seat_label FROM public.office_seats o WHERE o.departure_id = v_trip.id AND o.seat_label IS NOT NULL
    ) t;
    SELECT COALESCE(array_agg(s.seat_label), '{}') INTO v_old FROM public.booking_seats s WHERE s.booking_id = v_booking.id;
    IF cardinality(v_old) = v_seats AND v_old <@ v_all AND NOT (v_old && v_taken) THEN
      v_new := v_old;
    ELSE
      SELECT COALESCE(array_agg(free.l ORDER BY free.o), '{}') INTO v_new
        FROM (SELECT t.l, t.o FROM unnest(v_all) WITH ORDINALITY AS t(l, o)
               WHERE NOT (t.l = ANY (v_taken)) ORDER BY t.o LIMIT v_seats) free;
    END IF;
  END IF;

  -- The trigger on bookings lets go of the old seats when the bus changes.
  UPDATE public.bookings b
     SET departure_id = v_trip.id, travel_date = v_trip.travel_date, trip_id = COALESCE(NULLIF(btrim(p_trip_id), ''), b.trip_id)
   WHERE b.id = v_booking.id;
  DELETE FROM public.booking_seats s WHERE s.booking_id = v_booking.id;
  IF cardinality(v_new) > 0 THEN
    INSERT INTO public.booking_seats (booking_id, departure_id, seat_label)
    SELECT v_booking.id, v_trip.id, unnest(v_new);
  END IF;
  RETURN QUERY SELECT 'moved', NULL::TEXT, v_new;
END;
$function$;
REVOKE ALL ON FUNCTION public.move_booking(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.move_booking(text, uuid, text) TO service_role;
