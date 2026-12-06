-- Visitor transfers, part 2 (booking side).
--
-- A visitor books a partner's transfer (taxi_fares row: airport pickup,
-- drop-off or tourist trip) and pays the WHOLE price up front by card or
-- mobile money (payment_mode = 'full_upfront' — no separate booking fee).
-- The partner then accepts (assigning a driver + vehicle) or declines.
--
-- Also fixes expire_overdue_bookings(): it expired any lapsed booking whose
-- booking fee wasn't paid — including one whose full fare WAS paid. It now
-- never expires a booking with a paid or cash-collected fare.
--
-- Applied to production 6 Dec 2026 (first as commission_percent, then
-- renamed to platform_commission_percent + platform_commission_amount added,
-- to keep it apart from the ambassador commission_amount column).
--
-- Idempotent: safe to run more than once.

BEGIN;

ALTER TABLE public.bookings
    ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'standard',
    ADD COLUMN IF NOT EXISTS taxi_fare_id UUID REFERENCES public.taxi_fares(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS partner_status TEXT,
    ADD COLUMN IF NOT EXISTS partner_responded_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS partner_decline_reason TEXT,
    ADD COLUMN IF NOT EXISTS assigned_driver_id UUID REFERENCES public.drivers(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS assigned_vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS pickup_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS flight_number TEXT,
    ADD COLUMN IF NOT EXISTS bags INTEGER,
    ADD COLUMN IF NOT EXISTS traveller_country TEXT,
    ADD COLUMN IF NOT EXISTS traveller_notes TEXT,
    -- Travel With Hawkins' share of a partner booking (snapshot at booking
    -- time). Separate from bookings.commission_amount, which is the
    -- AMBASSADOR referral commission.
    ADD COLUMN IF NOT EXISTS platform_commission_percent NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS platform_commission_amount BIGINT;

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_payment_mode_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_payment_mode_check
    CHECK (payment_mode IN ('standard', 'full_upfront'));
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_partner_status_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_partner_status_check
    CHECK (partner_status IS NULL OR partner_status IN ('pending', 'accepted', 'declined', 'timed_out'));
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_visitor_fields_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_visitor_fields_check CHECK (
    (bags IS NULL OR bags BETWEEN 0 AND 200)
    AND (flight_number IS NULL OR char_length(flight_number) <= 12)
    AND (traveller_country IS NULL OR char_length(traveller_country) <= 60)
    AND (partner_decline_reason IS NULL OR char_length(partner_decline_reason) <= 300)
);
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_traveller_notes_length;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_traveller_notes_length
    CHECK (traveller_notes IS NULL OR char_length(traveller_notes) <= 300);

CREATE INDEX IF NOT EXISTS idx_bookings_partner_queue
    ON public.bookings (operator_id, partner_status)
    WHERE payment_mode = 'full_upfront';

-- Approximate MWK per US dollar, set by an admin; used only to SHOW a dollar
-- price next to the kwacha price. Payments are charged in MWK.
ALTER TABLE public.settings ADD COLUMN IF NOT EXISTS usd_exchange_rate NUMERIC(10,2);

CREATE OR REPLACE FUNCTION public.expire_overdue_bookings()
 RETURNS TABLE(expired_count bigint)
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH updated AS (
    UPDATE public.bookings b
       SET status = 'Expired'
     WHERE b.status IN ('Booked', 'Confirmed')
       AND COALESCE(b.booking_source, 'web') <> 'whatsapp'
       AND COALESCE(b.booking_fee_status, 'unpaid') <> 'paid'
       -- A booking whose fare is paid (visitor transfers pay everything up
       -- front, with no booking fee) is never an unpaid hold.
       AND COALESCE(b.fare_status, 'unpaid') NOT IN ('paid', 'cash_collected')
       AND b.booking_expires_at IS NOT NULL
       AND b.booking_expires_at < now()
    RETURNING 1
  )
  SELECT count(*) FROM updated;
$function$;

COMMIT;

-- Verify:
--   SELECT count(*) FROM information_schema.columns
--   WHERE table_name = 'bookings' AND column_name IN ('payment_mode', 'partner_status', 'pickup_at', 'platform_commission_amount');  -- 4
--   SELECT prosrc LIKE '%fare_status%' FROM pg_proc WHERE proname = 'expire_overdue_bookings';  -- true
