-- Customer requests for services without a listed price yet: taxi, airport
-- pickup or drop-off, car hire, tours. They come from the website's request
-- forms and from WhatsApp. Each one alerts the admin by SMS and email at once,
-- and sits in the admin's Requests page until someone has called back.

CREATE TABLE IF NOT EXISTS public.service_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE,
  service TEXT NOT NULL CHECK (service IN ('taxi', 'airport_pickup', 'airport_dropoff', 'car_hire', 'tour')),
  source TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('web', 'whatsapp')),
  name TEXT,
  phone TEXT,
  email TEXT,
  pickup TEXT,
  destination TEXT,
  travel_date DATE,
  travel_time TEXT,
  as_soon_as_possible BOOLEAN NOT NULL DEFAULT false,
  passengers SMALLINT,
  bags SMALLINT,
  flight_number TEXT,
  days SMALLINT,
  with_driver BOOLEAN,
  details TEXT CHECK (details IS NULL OR char_length(details) <= 2000),
  whatsapp_conversation_id UUID,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'booked', 'closed')),
  admin_note TEXT,
  handled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  handled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_service_requests_status ON public.service_requests (status, created_at DESC);
-- Only the server reads and writes requests (service role); no policies.
ALTER TABLE public.service_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_requests FROM anon, authenticated;
