-- Operator messages (phase 4 of the overhaul plan, 21 Dec 2026).
--
-- One conversation per operator with the Travel with Hawkins team. Messages
-- can be linked to a route, bus, trip or booking, can carry a photo or PDF,
-- and approvals or requests for changes are written in as system entries,
-- so each operator has one history. Additive only; server-side access only.

CREATE TABLE IF NOT EXISTS public.operator_conversations (
  operator_id UUID PRIMARY KEY REFERENCES public.operators(id) ON DELETE CASCADE,
  last_message_at TIMESTAMPTZ,
  last_message_preview TEXT,
  last_sender_kind TEXT CHECK (last_sender_kind IN ('operator', 'admin', 'system')),
  operator_last_read_at TIMESTAMPTZ,
  admin_last_read_at TIMESTAMPTZ,
  -- When each side last had the portal or admin messages page open, so an
  -- SMS goes only to someone who isn't looking.
  operator_last_seen_at TIMESTAMPTZ,
  admin_last_seen_at TIMESTAMPTZ,
  operator_alerted_at TIMESTAMPTZ,
  admin_alerted_at TIMESTAMPTZ,
  assigned_admin_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_operator_conversations_recent
  ON public.operator_conversations (last_message_at DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS public.operator_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
  sender_kind TEXT NOT NULL CHECK (sender_kind IN ('operator', 'admin', 'system')),
  sender_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_name TEXT CHECK (sender_name IS NULL OR char_length(sender_name) <= 120),
  body TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 4000),
  subject_kind TEXT CHECK (subject_kind IS NULL OR subject_kind IN ('route', 'vehicle', 'trip', 'booking')),
  subject_id TEXT CHECK (subject_id IS NULL OR char_length(subject_id) <= 80),
  subject_label TEXT CHECK (subject_label IS NULL OR char_length(subject_label) <= 160),
  attachment_path TEXT,
  attachment_name TEXT CHECK (attachment_name IS NULL OR char_length(attachment_name) <= 160),
  attachment_type TEXT CHECK (attachment_type IS NULL OR attachment_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT operator_messages_not_empty CHECK (char_length(btrim(body)) > 0 OR attachment_path IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_operator_messages_thread
  ON public.operator_messages (operator_id, created_at DESC);

ALTER TABLE public.operator_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_messages ENABLE ROW LEVEL SECURITY;

-- Private bucket for attachments; files are served through short-lived
-- signed links from the API, never publicly.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('operator-message-files', 'operator-message-files', false, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO NOTHING;
