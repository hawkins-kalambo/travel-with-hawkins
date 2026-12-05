-- Operator media (5-6 Dec 2026): bus details and photos for travellers to
-- choose a specific bus, and operator company logos.
--
-- Agreed with the user:
--   * operators upload, per vehicle: a name/type, seat count (existing
--     vehicles.capacity), features, and 1-3 photos;
--   * operator OWNERS upload their company logo; admins can add or replace
--     any logo;
--   * nothing shows publicly until an admin approves it (admin-uploaded
--     logos are approved immediately).
--
-- Files live in a PRIVATE bucket and are shown through short-lived signed
-- URLs, so a pending or rejected image is never publicly reachable.
--
-- Additive and idempotent. Deny-by-default RLS like every operator table:
-- all access goes through server routes using the service-role client.

BEGIN;

ALTER TABLE public.vehicles
    ADD COLUMN IF NOT EXISTS display_name TEXT,
    ADD COLUMN IF NOT EXISTS features TEXT[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS public.vehicle_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
    operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
    file_path TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    rejection_reason TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vehicle_photos_vehicle_id ON public.vehicle_photos (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_photos_operator_status ON public.vehicle_photos (operator_id, status);

ALTER TABLE public.vehicle_photos ENABLE ROW LEVEL SECURITY;

-- logo_path is the APPROVED logo (shown publicly); logo_pending_path is a
-- new upload waiting for review, so replacing a logo never blanks the
-- current one while it's being checked.
ALTER TABLE public.operators
    ADD COLUMN IF NOT EXISTS logo_path TEXT,
    ADD COLUMN IF NOT EXISTS logo_pending_path TEXT,
    ADD COLUMN IF NOT EXISTS logo_status TEXT NOT NULL DEFAULT 'none',
    ADD COLUMN IF NOT EXISTS logo_rejection_reason TEXT,
    ADD COLUMN IF NOT EXISTS logo_updated_at TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'operators_logo_status_check') THEN
        ALTER TABLE public.operators
            ADD CONSTRAINT operators_logo_status_check
            CHECK (logo_status IN ('none', 'pending', 'approved', 'rejected'));
    END IF;
END $$;

INSERT INTO storage.buckets (id, name, public)
VALUES ('operator-media', 'operator-media', false)
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- Verification:
--   SELECT relrowsecurity FROM pg_class WHERE relname = 'vehicle_photos';  -- true
--   SELECT id, public FROM storage.buckets WHERE id = 'operator-media';     -- false
