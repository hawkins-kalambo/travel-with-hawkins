-- Monthly reports for the Board of Advisors (stage 7, 26 Dec 2026).
--
-- One row a month. The team sees the report from the 1st of the next month and
-- can add a comment and the month's costs. On the 3rd it goes to the board by
-- itself, unless the team puts it on hold (lib/boardReportServer.ts).
--
-- Until then nothing is stored but the comment and the costs: the report is
-- worked out each time it is opened, so a correction shows at once. When it is
-- sent, everything in it is kept in "data" and never changes again.
--
-- To undo: SELECT cron.unschedule('board-reports');
--          DROP TABLE public.board_report_reads, public.board_reports;
--          DELETE FROM private.scheduler_tokens WHERE name = 'board-reports';

CREATE TABLE IF NOT EXISTS public.board_reports (
  month TEXT PRIMARY KEY CHECK (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent')),
  on_hold BOOLEAN NOT NULL DEFAULT false,
  comment TEXT CHECK (char_length(comment) <= 600),
  comment_by TEXT,
  -- What the month cost besides refunds and commission: [{name, amount}], in MWK.
  costs JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(costs) = 'array'),
  data JSONB CHECK (jsonb_typeof(data) = 'object'),
  told_team_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  emailed_count SMALLINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status = 'draft' OR (data IS NOT NULL AND sent_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS public.board_report_reads (
  month TEXT NOT NULL REFERENCES public.board_reports(month) ON DELETE CASCADE,
  advisor_id UUID NOT NULL REFERENCES public.board_advisors(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (month, advisor_id)
);
CREATE INDEX IF NOT EXISTS board_report_reads_advisor_idx ON public.board_report_reads (advisor_id);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['board_reports', 'board_report_reads'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
    EXECUTE format('COMMENT ON TABLE public.%I IS %L', t, 'Monthly reports for the Board of Advisors. Server only.');
  END LOOP;
END $$;

INSERT INTO private.scheduler_tokens (name) VALUES ('board-reports') ON CONFLICT (name) DO NOTHING;

-- 07:00, 08:00 and 09:00 in Malawi on the first ten days of the month. Extra
-- runs do nothing; they are there in case one fails.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'board-reports';
SELECT cron.schedule(
  'board-reports',
  '0 5,6,7 1-10 * *',
  $job$
    SELECT net.http_get(
      url := 'https://www.travelwithhawkins.com/api/cron/board-reports',
      headers := jsonb_build_object('x-scheduler-token', (SELECT token FROM private.scheduler_tokens WHERE name = 'board-reports')),
      timeout_milliseconds := 55000
    );
  $job$
);
