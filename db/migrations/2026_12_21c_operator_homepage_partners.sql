-- Partners on the home page (21 Dec 2026).
--
-- The admin chooses which operators appear in the "Our partners" section of
-- the public home page. Only an active operator with an approved logo can be
-- shown; the API enforces that, and the public list filters on it again.

ALTER TABLE public.operators
  ADD COLUMN IF NOT EXISTS show_on_homepage BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS homepage_added_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_operators_homepage
  ON public.operators (homepage_added_at)
  WHERE show_on_homepage;
