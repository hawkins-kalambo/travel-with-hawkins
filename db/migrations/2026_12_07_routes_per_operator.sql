-- Nationwide routes: every route belongs to an operator, and the same
-- town-to-town pair can be run by several operators (each with its own fare).
--
-- Before: idx_routes_general_leg allowed ONE general route per district pair,
-- and the admin routes API never set operator_id — so admin-created routes had
-- no operator, operators couldn't schedule buses on them, and the website's
-- bus cards (which require an active operator) hid them.
--
-- Applied to production 5 Dec 2026.

BEGIN;

-- 1. No route without an operator: anything missing one belongs to the
--    in-house operator, same as the Stage 1 backfill
--    (2026_08_10_operators_fleet_foundation.sql).
UPDATE public.routes
SET operator_id = (SELECT id FROM public.operators WHERE display_name = 'Travel With Hawkins' LIMIT 1)
WHERE operator_id IS NULL
  AND EXISTS (SELECT 1 FROM public.operators WHERE display_name = 'Travel With Hawkins');

-- 2. One general route per district pair PER OPERATOR.
DROP INDEX IF EXISTS public.idx_routes_general_leg;
CREATE UNIQUE INDEX IF NOT EXISTS idx_routes_general_leg_operator
  ON public.routes (origin_district, destination_district, operator_id)
  WHERE direction = 'general';

COMMIT;

-- Verify:
--   SELECT count(*) FROM public.routes WHERE operator_id IS NULL;   -- expect 0
--   SELECT indexname FROM pg_indexes WHERE tablename = 'routes' AND indexname LIKE 'idx_routes_general_leg%';
