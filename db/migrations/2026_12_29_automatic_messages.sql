-- Automatic messages (stage 3, 26 Dec 2026): trip reminders for travellers
-- and paid-booking alerts for bus companies.
--
-- One row per message. dedupe_key makes sure one event can only ever make
-- one message; the scheduler's runs add the rows, send them and retry the
-- ones that failed (lib/automaticMessagesServer.ts).
--
-- Every type has its own switch in feature_flags (keys starting "msg_"),
-- all OFF here. Nothing is sent until an admin switches a type on.
--
-- To undo: SELECT cron.unschedule('automatic-messages');
--          DROP TABLE public.automatic_messages;
--          DELETE FROM public.feature_flags WHERE key LIKE 'msg\_%';
--          DELETE FROM private.scheduler_tokens WHERE name = 'automatic-messages';

CREATE TABLE IF NOT EXISTS public.automatic_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('trip_reminder_24h', 'trip_reminder_3h', 'operator_booking_sms', 'operator_booking_email', 'operator_evening_summary')),
  channel TEXT NOT NULL CHECK (channel IN ('sms', 'email', 'whatsapp')),
  dedupe_key TEXT NOT NULL UNIQUE,
  booking_id TEXT,
  operator_id UUID REFERENCES public.operators(id) ON DELETE CASCADE,
  travel_date DATE,
  recipient TEXT,
  body TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
  reason TEXT,
  attempts SMALLINT NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  is_test BOOLEAN NOT NULL DEFAULT false,
  provider_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ
);
COMMENT ON TABLE public.automatic_messages IS 'Trip reminders and bus company alerts: one row per message, with retries. Server only.';

CREATE INDEX IF NOT EXISTS automatic_messages_due_idx ON public.automatic_messages (next_attempt_at) WHERE status IN ('queued', 'sending');
CREATE INDEX IF NOT EXISTS automatic_messages_recent_idx ON public.automatic_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS automatic_messages_operator_idx ON public.automatic_messages (operator_id);

-- Holds phone numbers and ticket links: only the server may touch it.
ALTER TABLE public.automatic_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.automatic_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.automatic_messages TO service_role;

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('msg_trip_reminder_24h', false, 'Automatic message: SMS to the traveller the day before the trip'),
  ('msg_trip_reminder_3h', false, 'Automatic message: SMS to the traveller 3 hours before the trip'),
  ('msg_operator_booking_sms', false, 'Automatic message: SMS to the bus company for each paid booking'),
  ('msg_operator_booking_email', false, 'Automatic message: email to the bus company for each paid booking'),
  ('msg_operator_evening_summary', false, 'Automatic message: evening email to the bus company with tomorrow''s passengers')
ON CONFLICT (key) DO NOTHING;

INSERT INTO private.scheduler_tokens (name) VALUES ('automatic-messages') ON CONFLICT (name) DO NOTHING;

-- Every 5 minutes. Re-running this file replaces the job rather than adding a second.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'automatic-messages';
SELECT cron.schedule(
  'automatic-messages',
  '*/5 * * * *',
  $job$
    SELECT net.http_get(
      url := 'https://www.travelwithhawkins.com/api/cron/automatic-messages',
      headers := jsonb_build_object('x-scheduler-token', (SELECT token FROM private.scheduler_tokens WHERE name = 'automatic-messages')),
      timeout_milliseconds := 55000
    );
  $job$
);
