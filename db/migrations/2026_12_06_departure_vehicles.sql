-- Bus choice part 2 (D9): operators schedule a specific bus on a route,
-- date and time. The trip itself is a normal route_departures row (so the
-- WhatsApp bot and the booking function see it), and this table records
-- which of the operator's vehicles runs it. route_departures is
-- WhatsApp-owned, so its schema is deliberately left unchanged.
--
-- Additive and idempotent. Deny-by-default RLS: server routes only.

BEGIN;

CREATE TABLE IF NOT EXISTS public.departure_vehicles (
    departure_id UUID PRIMARY KEY REFERENCES public.route_departures(id) ON DELETE CASCADE,
    vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
    operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_departure_vehicles_vehicle_id ON public.departure_vehicles (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_departure_vehicles_operator_id ON public.departure_vehicles (operator_id);

ALTER TABLE public.departure_vehicles ENABLE ROW LEVEL SECURITY;

COMMIT;
