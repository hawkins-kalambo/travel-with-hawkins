-- Stop prices: travellers can get on and off along the way (27 Dec 2026).
--
-- Each stop can name the town or trading centre it is in and the price from
-- the start of the route to there. The price between two stops is the
-- difference, so an operator sets one price per stop. A stop without a price
-- only picks people up, exactly as every stop did before.
--
-- Additive: nothing is removed, and existing routes and bookings behave as
-- they do today until an operator adds prices.
--
--   route_stops.place            the place travellers search (lib/malawiPlaces.ts)
--   route_stops.fare_from_start  MWK per seat from the start to this stop
--   routes.pending_stops         new stops for a live route, waiting for approval
--   bookings.dropoff_stop_id     where the passenger gets off; null = the last stop
--   save_route_stops()           replaces a route's stops in one step, keeping
--                                the ids that bookings point at
--
-- To undo:
--   DROP FUNCTION public.save_route_stops(uuid, jsonb, bigint, integer);
--   ALTER TABLE public.bookings DROP COLUMN dropoff_stop_id;
--   ALTER TABLE public.routes DROP COLUMN pending_stops;
--   ALTER TABLE public.route_stops DROP COLUMN fare_from_start, DROP COLUMN place;

BEGIN;

ALTER TABLE public.route_stops
  ADD COLUMN IF NOT EXISTS place TEXT,
  ADD COLUMN IF NOT EXISTS fare_from_start BIGINT;

ALTER TABLE public.routes
  ADD COLUMN IF NOT EXISTS pending_stops JSONB;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS dropoff_stop_id UUID REFERENCES public.route_stops(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'route_stops_fare_from_start_check') THEN
    ALTER TABLE public.route_stops ADD CONSTRAINT route_stops_fare_from_start_check
      CHECK (fare_from_start IS NULL OR (fare_from_start > 0 AND place IS NOT NULL));
  END IF;
END $$;

-- Lets stops swap places inside save_route_stops(); checked at the end of it.
ALTER TABLE public.route_stops DROP CONSTRAINT IF EXISTS route_stops_route_position_unique;
ALTER TABLE public.route_stops ADD CONSTRAINT route_stops_route_position_unique
  UNIQUE (route_id, position) DEFERRABLE INITIALLY IMMEDIATE;

CREATE INDEX IF NOT EXISTS idx_route_stops_place ON public.route_stops (place) WHERE fare_from_start IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_dropoff_stop ON public.bookings (dropoff_stop_id) WHERE dropoff_stop_id IS NOT NULL;

-- p_stops: [{ "label", "place", "minutesAfterStart", "fareFromStart" }, ...] in order.
-- With p_fare and p_arrival_minutes it also puts an approved change live:
-- fare, arrival time and stops together, or not at all.
CREATE OR REPLACE FUNCTION public.save_route_stops(
  p_route_id UUID,
  p_stops JSONB,
  p_fare BIGINT DEFAULT NULL,
  p_arrival_minutes INTEGER DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_stop RECORD;
  v_id UUID;
  v_kept UUID[] := '{}';
BEGIN
  PERFORM 1 FROM public.routes r WHERE r.id = p_route_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'route not found'; END IF;
  IF jsonb_typeof(p_stops) IS DISTINCT FROM 'array' OR jsonb_array_length(p_stops) = 0 THEN
    RAISE EXCEPTION 'a route needs at least one stop';
  END IF;

  SET CONSTRAINTS public.route_stops_route_position_unique DEFERRED;

  FOR v_stop IN
    SELECT t.ord::SMALLINT AS pos,
           btrim(t.item->>'label') AS label,
           NULLIF(btrim(t.item->>'place'), '') AS place,
           (t.item->>'minutesAfterStart')::INTEGER AS minutes,
           (t.item->>'fareFromStart')::BIGINT AS fare
      FROM jsonb_array_elements(p_stops) WITH ORDINALITY AS t(item, ord)
     ORDER BY t.ord
  LOOP
    -- The same stop as before keeps its id: matched by name, then by place.
    SELECT s.id INTO v_id
      FROM public.route_stops s
     WHERE s.route_id = p_route_id
       AND NOT (s.id = ANY (v_kept))
       AND (lower(btrim(s.label)) = lower(v_stop.label) OR (v_stop.place IS NOT NULL AND s.place = v_stop.place))
     ORDER BY (lower(btrim(s.label)) = lower(v_stop.label)) DESC, s.position
     LIMIT 1;

    IF v_id IS NULL THEN
      INSERT INTO public.route_stops (route_id, position, label, place, minutes_after_start, fare_from_start)
      VALUES (p_route_id, v_stop.pos, v_stop.label, v_stop.place, v_stop.minutes, v_stop.fare)
      RETURNING id INTO v_id;
    ELSE
      UPDATE public.route_stops s
         SET position = v_stop.pos, label = v_stop.label, place = v_stop.place,
             minutes_after_start = v_stop.minutes, fare_from_start = v_stop.fare, updated_at = now()
       WHERE s.id = v_id;
    END IF;
    v_kept := v_kept || v_id;
  END LOOP;

  DELETE FROM public.route_stops s WHERE s.route_id = p_route_id AND NOT (s.id = ANY (v_kept));

  IF p_fare IS NOT NULL THEN
    UPDATE public.routes r
       SET fare = p_fare,
           arrival_minutes = COALESCE(p_arrival_minutes, r.arrival_minutes),
           pending_stops = NULL,
           pending_fare = NULL
     WHERE r.id = p_route_id;
  END IF;

  SET CONSTRAINTS public.route_stops_route_position_unique IMMEDIATE;
END;
$function$;

REVOKE ALL ON FUNCTION public.save_route_stops(UUID, JSONB, BIGINT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_route_stops(UUID, JSONB, BIGINT, INTEGER) TO service_role;

COMMIT;
