-- Operator self-service routes (phase 3 of the overhaul plan, 21 Dec 2026).
--
-- Operators create their own town-to-town routes with boarding stops and
-- times; the admin approves each route before it goes on sale. Additive only:
-- every existing route is marked approved and keeps working as before.
--
--   routes.review_status   draft | submitted | approved | changes_requested
--   routes.review_note     the admin's reason when changes are requested
--   routes.pending_fare    a fare change on a live route, waiting for approval
--   routes.arrival_minutes minutes from the first stop to arrival
--   route_stops            ordered boarding stops, minutes after the start
--   bookings.boarding_stop_id  the stop the customer boards at

ALTER TABLE public.routes
  ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS review_note TEXT,
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pending_fare BIGINT,
  ADD COLUMN IF NOT EXISTS arrival_minutes INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'routes_review_status_check') THEN
    ALTER TABLE public.routes ADD CONSTRAINT routes_review_status_check
      CHECK (review_status IN ('draft', 'submitted', 'approved', 'changes_requested'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'routes_pending_fare_check') THEN
    ALTER TABLE public.routes ADD CONSTRAINT routes_pending_fare_check
      CHECK (pending_fare IS NULL OR pending_fare > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'routes_arrival_minutes_check') THEN
    ALTER TABLE public.routes ADD CONSTRAINT routes_arrival_minutes_check
      CHECK (arrival_minutes IS NULL OR arrival_minutes BETWEEN 1 AND 2880);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_routes_review_queue
  ON public.routes (submitted_at)
  WHERE review_status = 'submitted' OR pending_fare IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.route_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id UUID NOT NULL REFERENCES public.routes(id) ON DELETE CASCADE,
  position SMALLINT NOT NULL CHECK (position BETWEEN 1 AND 20),
  label TEXT NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 80),
  minutes_after_start INTEGER NOT NULL CHECK (minutes_after_start BETWEEN 0 AND 2880),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT route_stops_route_position_unique UNIQUE (route_id, position)
);

-- Server-only, like the other operator tables: the app reads and writes it
-- with the service role; no browser access.
ALTER TABLE public.route_stops ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS boarding_stop_id UUID REFERENCES public.route_stops(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_boarding_stop ON public.bookings (boarding_stop_id) WHERE boarding_stop_id IS NOT NULL;
