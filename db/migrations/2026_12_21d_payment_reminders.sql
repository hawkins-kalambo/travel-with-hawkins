-- Payment reminders (overhaul plan, phase 6, 21 Dec 2026).
--
-- Each unpaid booking gets at most two SMS with the pay link: 2 hours after
-- booking, and 6 hours before the hold ends. Vercel Hobby only runs jobs
-- once a day, so Supabase's scheduler (pg_cron) calls the reminder endpoint
-- every 10 minutes, through pg_net. The endpoint checks a random token that
-- is created here and never leaves the database.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS payment_reminder_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_final_reminder_sent_at TIMESTAMPTZ;

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.scheduler_tokens (
  name TEXT PRIMARY KEY,
  token TEXT NOT NULL DEFAULT encode(extensions.gen_random_bytes(32), 'hex'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO private.scheduler_tokens (name) VALUES ('payment-reminders') ON CONFLICT (name) DO NOTHING;

-- The endpoint asks "is this the scheduler?" without ever reading the token.
CREATE OR REPLACE FUNCTION public.scheduler_token_matches(p_name TEXT, p_token TEXT)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM private.scheduler_tokens t
     WHERE t.name = p_name AND p_token IS NOT NULL AND length(p_token) = 64 AND t.token = p_token
  );
$$;
REVOKE ALL ON FUNCTION public.scheduler_token_matches(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.scheduler_token_matches(TEXT, TEXT) TO service_role;

-- Every 10 minutes. Re-running this file replaces the job rather than adding a second.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'payment-reminders';
SELECT cron.schedule(
  'payment-reminders',
  '*/10 * * * *',
  $job$
    SELECT net.http_get(
      url := 'https://www.travelwithhawkins.com/api/cron/payment-reminders',
      headers := jsonb_build_object('x-scheduler-token', (SELECT token FROM private.scheduler_tokens WHERE name = 'payment-reminders')),
      timeout_milliseconds := 30000
    );
  $job$
);
