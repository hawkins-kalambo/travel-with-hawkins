-- Visitor transfers, part 1 (partner side).
--
-- International visitors need airport pickups and trips to tourist places,
-- run by partner transport owners. These are point-to-point priced trips,
-- which is what taxi_fares already models (2026_08_11_taxi_fares.sql), so
-- they extend it rather than adding a parallel table:
--   trip_kind            city (as before) | airport_pickup | airport_dropoff | destination_trip
--   origin_place_code /  catalogue codes from lib/visitorPlaces.ts (e.g. LLW,
--   destination_place_code  cape-maclear); labels stay the display text
--   vehicle_id           the verified vehicle that does the trip (photos, seats)
--   max_passengers, max_bags, travel_minutes, description
--
-- operators.commission_percent: Travel With Hawkins' share of each transfer /
-- car-hire booking, set per partner by an admin (10% unless changed).
--
-- Idempotent: safe to run more than once.

BEGIN;

ALTER TABLE public.taxi_fares
    ADD COLUMN IF NOT EXISTS trip_kind TEXT NOT NULL DEFAULT 'city',
    ADD COLUMN IF NOT EXISTS origin_place_code TEXT,
    ADD COLUMN IF NOT EXISTS destination_place_code TEXT,
    ADD COLUMN IF NOT EXISTS vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS max_passengers INTEGER,
    ADD COLUMN IF NOT EXISTS max_bags INTEGER,
    ADD COLUMN IF NOT EXISTS travel_minutes INTEGER,
    ADD COLUMN IF NOT EXISTS description TEXT;

ALTER TABLE public.taxi_fares DROP CONSTRAINT IF EXISTS taxi_fares_trip_kind_check;
ALTER TABLE public.taxi_fares ADD CONSTRAINT taxi_fares_trip_kind_check
    CHECK (trip_kind IN ('city', 'airport_pickup', 'airport_dropoff', 'destination_trip'));

ALTER TABLE public.taxi_fares DROP CONSTRAINT IF EXISTS taxi_fares_sizes_check;
ALTER TABLE public.taxi_fares ADD CONSTRAINT taxi_fares_sizes_check CHECK (
    (max_passengers IS NULL OR max_passengers BETWEEN 1 AND 80)
    AND (max_bags IS NULL OR max_bags BETWEEN 0 AND 200)
    AND (travel_minutes IS NULL OR travel_minutes BETWEEN 5 AND 2880)
    AND (description IS NULL OR char_length(description) <= 600)
);

CREATE INDEX IF NOT EXISTS idx_taxi_fares_trip_kind ON public.taxi_fares (trip_kind, status);
CREATE INDEX IF NOT EXISTS idx_taxi_fares_vehicle_id ON public.taxi_fares (vehicle_id);

ALTER TABLE public.operators
    ADD COLUMN IF NOT EXISTS commission_percent NUMERIC(5,2) NOT NULL DEFAULT 10;
ALTER TABLE public.operators DROP CONSTRAINT IF EXISTS operators_commission_percent_check;
ALTER TABLE public.operators ADD CONSTRAINT operators_commission_percent_check
    CHECK (commission_percent >= 0 AND commission_percent <= 50);

COMMIT;

-- Verify:
--   SELECT column_name FROM information_schema.columns
--   WHERE table_name = 'taxi_fares' AND column_name IN ('trip_kind', 'vehicle_id', 'max_passengers');  -- 3 rows
--   SELECT commission_percent FROM public.operators LIMIT 1;  -- 10.00
