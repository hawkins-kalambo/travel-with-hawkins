-- Operator ratings.
--
-- The day after a bus trip, a traveller who paid gets one SMS with a private
-- link (/rate/<token>) to rate the operator 1 to 5 stars, with an optional
-- comment. One review per booking. Stars show on bus choices once an
-- operator has 3 or more; operators see the comments in their portal; the
-- admin can hide a review (abuse, personal details) without deleting it.

CREATE TABLE IF NOT EXISTS public.trip_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
  operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
  route_id UUID REFERENCES public.routes(id) ON DELETE SET NULL,
  travel_date DATE,
  trip_label TEXT,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT CHECK (comment IS NULL OR char_length(comment) <= 500),
  reviewer_name TEXT,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
  hidden_reason TEXT,
  hidden_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  hidden_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_trip_reviews_operator ON public.trip_reviews (operator_id, status, created_at DESC);
-- Only the server reads and writes reviews (service role); no policies.
ALTER TABLE public.trip_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trip_reviews FROM anon, authenticated;

-- The private link sent by SMS, and when it was sent (once per booking).
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS review_token TEXT,
  ADD COLUMN IF NOT EXISTS review_requested_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_review_token ON public.bookings (review_token) WHERE review_token IS NOT NULL;

-- The hourly job that sends the rating SMS, with its own token (see
-- 2026_12_21d_payment_reminders.sql for how the token works).
INSERT INTO private.scheduler_tokens (name) VALUES ('review-requests') ON CONFLICT (name) DO NOTHING;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'review-requests';
SELECT cron.schedule(
  'review-requests',
  '15 * * * *',
  $job$
    SELECT net.http_get(
      url := 'https://www.travelwithhawkins.com/api/cron/review-requests',
      headers := jsonb_build_object('x-scheduler-token', (SELECT token FROM private.scheduler_tokens WHERE name = 'review-requests')),
      timeout_milliseconds := 30000
    );
  $job$
);
