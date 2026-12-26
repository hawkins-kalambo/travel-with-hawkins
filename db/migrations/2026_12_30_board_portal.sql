-- Board of Advisors portal (stage 7, 26 Dec 2026).
--
-- Advisors sign in with a code sent to their email. They read totals, write
-- advice, vote on big questions and see meetings and papers. They never see a
-- customer's name, phone number or single payment, and can change nothing in
-- the business. Every table here is server only: the app checks who is asking.
--
-- Also adds is_test to bus companies and bookings, so trials are never counted.
--
-- To undo: DROP TABLE public.board_paper_reads, public.board_papers, public.board_meeting_replies,
--            public.board_meetings, public.board_ballots, public.board_votes, public.board_advice,
--            public.board_updates, public.board_advisors;
--          ALTER TABLE public.operators DROP COLUMN is_test;
--          ALTER TABLE public.bookings DROP COLUMN is_test;
--          (then empty and delete the board-papers bucket)

ALTER TABLE public.operators ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.operators.is_test IS 'A company used for testing: left out of the board''s numbers.';
COMMENT ON COLUMN public.bookings.is_test IS 'A test booking: left out of the board''s numbers.';

CREATE TABLE IF NOT EXISTS public.board_advisors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
  full_name TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 120),
  about TEXT CHECK (char_length(about) <= 200),
  is_chair BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  -- Set the first time they enter an emailed code; this is what gives access.
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  code_hash TEXT,
  code_expires_at TIMESTAMPTZ,
  code_attempts SMALLINT NOT NULL DEFAULT 0,
  promise_accepted_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  invited_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS board_advisors_one_chair ON public.board_advisors (is_chair) WHERE is_chair AND status = 'active';

-- The founders' note to the board, and where the plan is. The newest is shown.
CREATE TABLE IF NOT EXISTS public.board_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  author_name TEXT NOT NULL,
  plan_steps TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(plan_steps) <= 5),
  plan_at SMALLINT NOT NULL DEFAULT 1 CHECK (plan_at BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.board_advice (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  advisor_id UUID NOT NULL REFERENCES public.board_advisors(id) ON DELETE CASCADE,
  area TEXT NOT NULL CHECK (area IN ('bookings', 'money', 'companies', 'service', 'ambassadors', 'other')),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'replied', 'done')),
  reply TEXT CHECK (char_length(reply) <= 2000),
  replied_by TEXT,
  replied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS board_advice_recent_idx ON public.board_advice (created_at DESC);
CREATE INDEX IF NOT EXISTS board_advice_advisor_idx ON public.board_advice (advisor_id);

CREATE TABLE IF NOT EXISTS public.board_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question TEXT NOT NULL CHECK (char_length(question) BETWEEN 5 AND 200),
  gain TEXT CHECK (char_length(gain) <= 600),
  cost TEXT CHECK (char_length(cost) <= 600),
  risk TEXT CHECK (char_length(risk) <= 600),
  closes_at TIMESTAMPTZ NOT NULL,
  -- The board advises; this is what the founders decided afterwards.
  decision TEXT CHECK (decision IN ('yes', 'no', 'later')),
  decision_note TEXT CHECK (char_length(decision_note) <= 600),
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.board_ballots (
  vote_id UUID NOT NULL REFERENCES public.board_votes(id) ON DELETE CASCADE,
  advisor_id UUID NOT NULL REFERENCES public.board_advisors(id) ON DELETE CASCADE,
  choice TEXT NOT NULL CHECK (choice IN ('for', 'against', 'abstain')),
  reason TEXT CHECK (char_length(reason) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (vote_id, advisor_id)
);
CREATE INDEX IF NOT EXISTS board_ballots_advisor_idx ON public.board_ballots (advisor_id);

CREATE TABLE IF NOT EXISTS public.board_meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  place TEXT CHECK (char_length(place) <= 300),
  agenda JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(agenda) = 'array'),
  -- What was agreed, filled in after the meeting: [{text, owner, done}]
  agreed JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(agreed) = 'array'),
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS public.board_meeting_replies (
  meeting_id UUID NOT NULL REFERENCES public.board_meetings(id) ON DELETE CASCADE,
  advisor_id UUID NOT NULL REFERENCES public.board_advisors(id) ON DELETE CASCADE,
  coming BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (meeting_id, advisor_id)
);
CREATE INDEX IF NOT EXISTS board_meeting_replies_advisor_idx ON public.board_meeting_replies (advisor_id);

CREATE TABLE IF NOT EXISTS public.board_papers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 160),
  file_path TEXT NOT NULL UNIQUE,
  meeting_id UUID REFERENCES public.board_meetings(id) ON DELETE SET NULL,
  vote_id UUID REFERENCES public.board_votes(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS board_papers_meeting_idx ON public.board_papers (meeting_id);
CREATE INDEX IF NOT EXISTS board_papers_vote_idx ON public.board_papers (vote_id);

CREATE TABLE IF NOT EXISTS public.board_paper_reads (
  paper_id UUID NOT NULL REFERENCES public.board_papers(id) ON DELETE CASCADE,
  advisor_id UUID NOT NULL REFERENCES public.board_advisors(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (paper_id, advisor_id)
);
CREATE INDEX IF NOT EXISTS board_paper_reads_advisor_idx ON public.board_paper_reads (advisor_id);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['board_advisors', 'board_updates', 'board_advice', 'board_votes', 'board_ballots', 'board_meetings', 'board_meeting_replies', 'board_papers', 'board_paper_reads'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
    EXECUTE format('COMMENT ON TABLE public.%I IS %L', t, 'Board of Advisors portal. Server only.');
  END LOOP;
END $$;

-- Board papers: private PDFs, opened through links that last a minute.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('board-papers', 'board-papers', false, 4194304, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

-- Chigwanya Shutter and Mbique are test companies (told by the owner on 26 Dec 2026).
UPDATE public.operators SET is_test = true
WHERE id IN ('2c434445-4895-4815-ba25-5f2a559b55b3', '0d798739-3ff0-4134-bf06-8b45f98273c0');
