-- Tickets with a QR code, and boarding by the conductor.
--
-- Every booking gets a random ticket code (12 URL-safe characters). The QR on
-- the ticket page holds https://www.travelwithhawkins.com/t/<code>, so the
-- code can't be guessed from a booking ID, and a ticket that's been edited
-- won't match any booking. The conductor's phone downloads the trip's
-- passenger list (with the codes) before leaving, so scanning works offline.
--
-- boarded_at / boarded_by record each passenger getting on, separate from
-- the trip's journey status (Boarding, Departed, Arrived).

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS ticket_code TEXT
    DEFAULT translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/', '-_');
-- ADD COLUMN with a volatile default gives every existing booking its own code.
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_ticket_code ON public.bookings (ticket_code);

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS boarded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS boarded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
