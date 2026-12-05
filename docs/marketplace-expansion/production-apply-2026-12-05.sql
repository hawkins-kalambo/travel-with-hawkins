-- Production apply: Phase 3 operator schema (prepared 5 Dec 2026)
-- Target: Supabase project travel-with-hawkins (ipnweuppbqdixmjslgwk)
-- Runs as ONE transaction: if any statement fails, nothing is changed.
--
-- NOT included (deliberately):
--   * 2026_08_19_web_capacity_and_booking_expiry.sql: its 14-parameter
--     create_capacity_checked_booking would sit beside the live 15-parameter
--     WhatsApp version as a second overload. Apply during the staging/main merge.
--   * 2026_08_11_mzuni_routes_real_fares.sql: production fares already match.
--   * 2026_08_17_settings_business_configuration_columns.sql: not needed by
--     operator features; part of the merge.
--   * routes_destination_required constraint (see note inside section 1).

BEGIN;


-- ######################################################################
-- 2026_08_10_operators_fleet_foundation.sql (routes_destination_required skipped)
-- ######################################################################

-- Marketplace Expansion, Stage 1: shared data foundation.
--
-- Introduces operators, operator staff, per-service approvals, vehicles,
-- drivers, and a unified compliance-document table — none of which exist
-- anywhere in the codebase today. Also generalizes the structured `routes`
-- table so a route can terminate at a plain public destination instead of
-- only a university, and tags every route with an owning operator.
--
-- Nothing customer-facing changes. This migration only adds tables/columns
-- and backfills a single internal operator so every existing route keeps
-- resolving exactly as it does today. See docs/route-model-decision.md for
-- why the structured `routes` table (not settings.route_objects) is the
-- foundation this builds on.
--
-- Idempotent: every statement is safe to run more than once.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =========================================================================
-- 1. Operators
-- =========================================================================
-- application_status tracks onboarding (Master Plan §4.3 "Application").
-- status tracks the operator's lifecycle once created (Master Plan §4.3
-- "Operator") and starts at 'draft' alongside application_status, moving to
-- 'approved' then 'active' as Stage 2's onboarding flow drives it forward.
--
-- Contact fields are nullable at the database level; Stage 2's onboarding
-- API is where "a real operator must supply these" gets enforced, not here
-- — the single internal operator backfilled below has no single honest
-- contact_email/phone to invent, and the schema shouldn't require one.
CREATE TABLE IF NOT EXISTS public.operators (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    legal_name TEXT NOT NULL,
    display_name TEXT NOT NULL,
    is_individual BOOLEAN NOT NULL DEFAULT false,
    contact_name TEXT,
    contact_email TEXT,
    contact_phone TEXT,
    application_status TEXT NOT NULL DEFAULT 'draft'
        CHECK (application_status IN ('draft', 'submitted', 'under_review', 'changes_required', 'approved', 'rejected')),
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'approved', 'active', 'paused', 'suspended', 'closed')),
    paychangu_connect_account_id TEXT,
    paychangu_connect_status TEXT NOT NULL DEFAULT 'not_connected'
        CHECK (paychangu_connect_status IN ('not_connected', 'pending', 'connected', 'disabled')),
    notes TEXT,
    approved_at TIMESTAMPTZ,
    approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    suspended_at TIMESTAMPTZ,
    suspended_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    suspension_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_operators_status ON public.operators (status);
CREATE INDEX IF NOT EXISTS idx_operators_application_status ON public.operators (application_status);

DROP TRIGGER IF EXISTS set_operators_updated_at ON public.operators;
CREATE TRIGGER set_operators_updated_at
BEFORE UPDATE ON public.operators
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 2. Operator staff (mirrors university_admin_assignments: a scoped
--    assignment table, not a role baked into `profiles`)
-- =========================================================================
-- Unlike university_admin (one role, variable per-assignment permission
-- booleans), operator staff have distinct named roles that map to fixed
-- permission sets (Master Plan §4.4) — so no separate boolean columns here;
-- Stage 2's application code derives permissions from staff_role, the same
-- way lib/permissions.ts derives them from a profiles.role name today.
CREATE TABLE IF NOT EXISTS public.operator_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    staff_role TEXT NOT NULL
        CHECK (staff_role IN ('owner', 'manager', 'dispatcher', 'finance_officer', 'booking_agent', 'driver')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    assigned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT operator_memberships_operator_user_unique UNIQUE (operator_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_operator_memberships_operator_id ON public.operator_memberships (operator_id);
CREATE INDEX IF NOT EXISTS idx_operator_memberships_user_id ON public.operator_memberships (user_id);
CREATE INDEX IF NOT EXISTS idx_operator_memberships_active_user ON public.operator_memberships (user_id, status);

DROP TRIGGER IF EXISTS set_operator_memberships_updated_at ON public.operator_memberships;
CREATE TRIGGER set_operator_memberships_updated_at
BEFORE UPDATE ON public.operator_memberships
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 3. Per-service approvals (Master Plan §4.1: multi-service operators get
--    separate approval for each service category)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.service_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
    service_type TEXT NOT NULL CHECK (service_type IN ('intercity', 'taxi', 'car_hire')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
    reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT service_approvals_operator_service_unique UNIQUE (operator_id, service_type)
);

CREATE INDEX IF NOT EXISTS idx_service_approvals_operator_id ON public.service_approvals (operator_id);
CREATE INDEX IF NOT EXISTS idx_service_approvals_status ON public.service_approvals (status);

DROP TRIGGER IF EXISTS set_service_approvals_updated_at ON public.service_approvals;
CREATE TRIGGER set_service_approvals_updated_at
BEFORE UPDATE ON public.service_approvals
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 4. Vehicles
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
    service_type TEXT NOT NULL CHECK (service_type IN ('intercity', 'taxi', 'car_hire')),
    registration_number TEXT NOT NULL,
    make TEXT,
    model TEXT,
    capacity INTEGER,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'active', 'maintenance', 'expired_documents', 'suspended', 'retired')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT vehicles_registration_number_unique UNIQUE (registration_number)
);

CREATE INDEX IF NOT EXISTS idx_vehicles_operator_id ON public.vehicles (operator_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_status ON public.vehicles (status);

DROP TRIGGER IF EXISTS set_vehicles_updated_at ON public.vehicles;
CREATE TRIGGER set_vehicles_updated_at
BEFORE UPDATE ON public.vehicles
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 5. Drivers
-- =========================================================================
-- user_id is nullable: a driver exists as a compliance/roster record from
-- the moment an operator adds them, whether or not they ever get portal
-- access (operator_memberships with staff_role='driver' is the separate,
-- optional grant of that access).
CREATE TABLE IF NOT EXISTS public.drivers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    license_number TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'verified', 'inactive', 'expired_licence', 'suspended')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT drivers_license_number_unique UNIQUE (license_number)
);

CREATE INDEX IF NOT EXISTS idx_drivers_operator_id ON public.drivers (operator_id);
CREATE INDEX IF NOT EXISTS idx_drivers_status ON public.drivers (status);

DROP TRIGGER IF EXISTS set_drivers_updated_at ON public.drivers;
CREATE TRIGGER set_drivers_updated_at
BEFORE UPDATE ON public.drivers
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 6. Compliance documents (operator, vehicle, and driver documents share
--    one status model per Master Plan §4.3 — one table, polymorphic subject,
--    same pattern audit_logs already uses for entity_type/entity_id)
-- =========================================================================
-- operator_id is always set, even for a vehicle/driver's document, so
-- "every document for operator X" is one indexed query with no join across
-- three tables. subject_id is intentionally not a foreign key: it points at
-- operators, vehicles, or drivers depending on subject_type, same rationale
-- as audit_logs.entity_id. document_type is free text rather than a CHECK
-- enum since the document taxonomy will grow per service type without
-- needing a migration each time.
CREATE TABLE IF NOT EXISTS public.operator_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
    subject_type TEXT NOT NULL CHECK (subject_type IN ('operator', 'vehicle', 'driver')),
    subject_id UUID NOT NULL,
    document_type TEXT NOT NULL,
    file_path TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'verified', 'rejected', 'expiring', 'expired', 'replaced')),
    expires_at TIMESTAMPTZ,
    reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    rejection_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_operator_documents_operator_id ON public.operator_documents (operator_id);
CREATE INDEX IF NOT EXISTS idx_operator_documents_subject ON public.operator_documents (subject_type, subject_id);
CREATE INDEX IF NOT EXISTS idx_operator_documents_status ON public.operator_documents (status);
CREATE INDEX IF NOT EXISTS idx_operator_documents_expires_at ON public.operator_documents (expires_at);

DROP TRIGGER IF EXISTS set_operator_documents_updated_at ON public.operator_documents;
CREATE TRIGGER set_operator_documents_updated_at
BEFORE UPDATE ON public.operator_documents
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 7. Generalize `routes`: nullable university_id, an operator owner, and a
--    plain destination for non-university public-intercity corridors.
--    See docs/route-model-decision.md for the full reasoning.
-- =========================================================================

ALTER TABLE public.routes ALTER COLUMN university_id DROP NOT NULL;

ALTER TABLE public.routes
    ADD COLUMN IF NOT EXISTS operator_id UUID REFERENCES public.operators(id),
    ADD COLUMN IF NOT EXISTS destination_label TEXT;

-- SKIPPED for production (5 Dec 2026): the routes_destination_required
-- constraint. main's 2026_09_05_route_types_and_requests.sql (already live)
-- creates 'general' routes with university_id NULL and destination_district
-- set, so this constraint would block admins from creating general routes.
-- Re-decide during the staging <-> main merge.

CREATE INDEX IF NOT EXISTS idx_routes_operator_id ON public.routes (operator_id);

-- =========================================================================
-- 8. Audit-log tenant marker (mirrors the university_id addition in
--    2026_08_08_university_admin_assignments.sql)
-- =========================================================================
ALTER TABLE public.audit_logs
    ADD COLUMN IF NOT EXISTS operator_id UUID REFERENCES public.operators(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_operator_id ON public.audit_logs (operator_id);

-- =========================================================================
-- 9. Extend the canonical profile role constraint for the operator-staff
--    auth domain. No application code sets this role yet (that's Stage 2) —
--    this only makes the value legal at the database level ahead of time,
--    the same order university_admin's constraint change landed in.
-- =========================================================================
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check
    CHECK (role IN ('super_admin', 'admin', 'university_admin', 'viewer', 'ambassador', 'operator_staff', 'customer'));

-- =========================================================================
-- 10. Row Level Security — enabled, zero anon/authenticated policies, same
--     deny-by-default posture as university_admin_assignments and the
--     universities/routes tables. Every read/write goes through server
--     routes using the service-role client, built starting Stage 2.
-- =========================================================================
ALTER TABLE public.operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_documents ENABLE ROW LEVEL SECURITY;

-- =========================================================================
-- 11. Backfill: one internal operator owns every route/booking that exists
--     today, so operator_id can go from nullable to required later without
--     a second migration having to guess which operator old rows belong to.
-- =========================================================================
INSERT INTO public.operators (legal_name, display_name, is_individual, application_status, status)
SELECT 'Travel With Hawkins', 'Travel With Hawkins', false, 'approved', 'active'
WHERE NOT EXISTS (SELECT 1 FROM public.operators WHERE display_name = 'Travel With Hawkins');

INSERT INTO public.service_approvals (operator_id, service_type, status, reviewed_at)
SELECT o.id, 'intercity', 'approved', now()
FROM public.operators o
WHERE o.display_name = 'Travel With Hawkins'
  AND NOT EXISTS (
      SELECT 1 FROM public.service_approvals sa
      WHERE sa.operator_id = o.id AND sa.service_type = 'intercity'
  );

UPDATE public.routes
SET operator_id = (SELECT id FROM public.operators WHERE display_name = 'Travel With Hawkins')
WHERE operator_id IS NULL;

-- Verification (run after applying):
--   SELECT display_name, application_status, status FROM public.operators;
--   -- expect exactly one row: 'Travel With Hawkins', 'approved', 'active'.
--   SELECT service_type, status FROM public.service_approvals;
--   -- expect one 'intercity' / 'approved' row.
--   SELECT count(*) FROM public.routes WHERE operator_id IS NULL;
--   -- expect 0.
--   SELECT column_name, is_nullable FROM information_schema.columns
--   WHERE table_name = 'routes' AND column_name IN ('university_id', 'operator_id', 'destination_label');
--   -- university_id and destination_label should be nullable ('YES');
--   -- operator_id nullable for now too (enforced NOT NULL in a later stage).
--   SELECT relname, relrowsecurity FROM pg_class
--   WHERE relname IN ('operators', 'operator_memberships', 'service_approvals', 'vehicles', 'drivers', 'operator_documents');
--   -- relrowsecurity should be true for all six.


-- ######################################################################
-- 2026_08_10_bookings_operator_service_type.sql
-- ######################################################################

-- Marketplace Expansion, Stage 3: makes the universal booking model
-- (Master Plan §3.3) real on public.bookings itself. Stage 1
-- (2026_08_10_operators_fleet_foundation.sql) added operator_id to routes
-- but never propagated it to bookings — this closes that gap.
--
-- Deliberately does NOT add a "channel" column: a separate, unrelated
-- migration in this tree already adds bookings.booking_source ('web' |
-- 'whatsapp') covering the same concept Master Plan §3.3 calls "channel".
-- Adding a second column for the same idea would fork it. If that work
-- hasn't landed in your database yet, this migration doesn't depend on it
-- either way — booking_source stays whatever that other migration defines
-- when it runs, in whatever order the two are applied.
--
-- Nothing customer-facing changes by itself. Every existing booking is
-- backfilled to the internal "Travel With Hawkins" operator and
-- service_type 'intercity' — application code is updated separately to
-- start stamping operator_id on new bookings going forward.
--
-- Idempotent: safe to run multiple times.

ALTER TABLE public.bookings
    ADD COLUMN IF NOT EXISTS operator_id UUID REFERENCES public.operators(id),
    ADD COLUMN IF NOT EXISTS service_type TEXT NOT NULL DEFAULT 'intercity';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'bookings_service_type_check'
    ) THEN
        ALTER TABLE public.bookings
            ADD CONSTRAINT bookings_service_type_check
            CHECK (service_type IN ('intercity', 'taxi', 'car_hire'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_bookings_operator_id ON public.bookings (operator_id);
CREATE INDEX IF NOT EXISTS idx_bookings_service_type ON public.bookings (service_type);

UPDATE public.bookings
SET operator_id = (SELECT id FROM public.operators WHERE display_name = 'Travel With Hawkins')
WHERE operator_id IS NULL;

-- Verification (run after applying):
--   SELECT count(*) FROM public.bookings WHERE operator_id IS NULL;
--   -- expect 0.
--   SELECT service_type, count(*) FROM public.bookings GROUP BY service_type;
--   -- expect a single 'intercity' row covering every existing booking.


-- ######################################################################
-- 2026_08_10_operator_documents_storage_bucket.sql
-- ######################################################################

-- Marketplace Expansion, Stage 2: private storage for operator compliance
-- documents (business registration, insurance, vehicle registration,
-- driver's licenses, etc).
--
-- Unlike customer-profiles (public: true, per 2026_08_02_customer_email_otp.sql
-- — profile pictures are meant to render directly), compliance documents are
-- sensitive and must never be publicly readable by URL. Access is brokered
-- exclusively through short-lived signed URLs generated server-side with the
-- service-role key (see lib/operatorDocuments.ts), matching Master Plan
-- §7.4: "Private documents use short-lived authorised access."
--
-- Safe to run multiple times.

INSERT INTO storage.buckets (id, name, public)
VALUES ('operator-documents', 'operator-documents', false)
ON CONFLICT (id) DO NOTHING;


-- ######################################################################
-- 2026_08_11_car_hire_listings.sql
-- ######################################################################

-- Marketplace Expansion, Stage 3: car-hire vertical. Unlike taxi (a fare
-- per point-to-point leg), car-hire pricing is per vehicle, per day — an
-- operator lists one of their own car_hire vehicles (already registrable
-- via vehicles.service_type, see 2026_08_10_operators_fleet_foundation.sql)
-- at a daily rate, once that vehicle has passed admin verification
-- (vehicles.status = 'active') and their car_hire service_approval is
-- itself approved (same gate the operator-facing endpoint enforces for
-- taxi_fares).
--
-- A separate listings table rather than columns on vehicles, same
-- reasoning as taxi_fares: whether a vehicle is *registered* (compliance,
-- admin-owned) and whether it's *listed for hire at a rate* (commercial,
-- operator-owned) are different concerns that shouldn't share a status
-- column — a vehicle can be verified and still not for hire this week.
--
-- bookings.rental_end_date is new too: every existing service type books a
-- single travel_date, but a car-hire booking spans a date range. Kept
-- nullable and car-hire-only, same "add a column for the concept that
-- needs it" pattern as journey_direction/home_district before it.
--
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.car_hire_listings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
    vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
    daily_rate BIGINT NOT NULL,
    driver_included BOOLEAN NOT NULL DEFAULT false,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT car_hire_listings_unique_vehicle UNIQUE (vehicle_id)
);

CREATE INDEX IF NOT EXISTS idx_car_hire_listings_operator_id ON public.car_hire_listings (operator_id);
CREATE INDEX IF NOT EXISTS idx_car_hire_listings_status ON public.car_hire_listings (status);

DROP TRIGGER IF EXISTS set_car_hire_listings_updated_at ON public.car_hire_listings;
CREATE TRIGGER set_car_hire_listings_updated_at
BEFORE UPDATE ON public.car_hire_listings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.car_hire_listings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.bookings
    ADD COLUMN IF NOT EXISTS rental_end_date DATE;

-- Verification (run after applying):
--   SELECT relrowsecurity FROM pg_class WHERE relname = 'car_hire_listings';
--   -- expect true.
--   SELECT column_name FROM information_schema.columns
--   WHERE table_name = 'bookings' AND column_name = 'rental_end_date';
--   -- expect one row.


-- ######################################################################
-- 2026_08_11_taxi_fares.sql
-- ######################################################################

-- Marketplace Expansion, Stage 3: first slice of the taxi vertical.
-- Unlike intercity (admin-managed corridors between a district and a
-- university), a real taxi marketplace needs each approved operator
-- pricing their own point-to-point legs independently — there's no shared
-- "one operator owns the corridor" model to hang this off of, so it gets
-- its own table rather than overloading public.routes (which is also
-- shaped around university_id/direction/commission concepts that don't
-- apply here).
--
-- The gate that matters is the operator's own service_approvals row for
-- service_type = 'taxi' (admin-controlled, see app/api/admin/operators/
-- service-approvals) — once approved, the operator manages their own fare
-- legs directly, same as they already self-manage their fleet.
--
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.taxi_fares (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE CASCADE,
    origin_label TEXT NOT NULL,
    destination_label TEXT NOT NULL,
    fare BIGINT NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT taxi_fares_unique_leg UNIQUE (operator_id, origin_label, destination_label)
);

CREATE INDEX IF NOT EXISTS idx_taxi_fares_operator_id ON public.taxi_fares (operator_id);
CREATE INDEX IF NOT EXISTS idx_taxi_fares_status ON public.taxi_fares (status);

DROP TRIGGER IF EXISTS set_taxi_fares_updated_at ON public.taxi_fares;
CREATE TRIGGER set_taxi_fares_updated_at
BEFORE UPDATE ON public.taxi_fares
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Deny-by-default RLS, same posture as every other operator-facing table —
-- all access goes through server routes using the service-role client.
ALTER TABLE public.taxi_fares ENABLE ROW LEVEL SECURITY;

-- Verification (run after applying):
--   SELECT relrowsecurity FROM pg_class WHERE relname = 'taxi_fares';
--   -- expect true.
--   SELECT conname FROM pg_constraint WHERE conname = 'taxi_fares_unique_leg';
--   -- expect one row.


-- ######################################################################
-- 2026_08_20_launch_safety_controls.sql
-- ######################################################################

-- Marketplace Expansion, Phase 3 Step 1: launch-safety controls.
--
-- Adds server-controlled feature flags and a structured incident-management
-- table. Deliberately does NOT add new pause columns to operators/vehicles/
-- drivers/service_approvals — those tables already have working pause/
-- suspend states (see db/migrations/2026_08_10_operators_fleet_foundation.sql)
-- that were simply missing UI/enforcement, not missing schema.
--
-- References public.route_departures (defined in the separate, uncommitted
-- WhatsApp effort's db/migrations/2026_08_10_whatsapp_customer_service.sql)
-- via a nullable FK, same precedent already set by
-- 2026_08_19_web_capacity_and_booking_expiry.sql — this does not edit that
-- file or any WhatsApp-owned code.
--
-- Idempotent: every statement is safe to run more than once.

-- =========================================================================
-- 1. feature_flags — server-controlled kill switches. Enforcement reads
--    happen server-side via the service-role client (lib/featureFlags.ts),
--    same posture as how settings/audit_logs are already read — never via
--    anon/authenticated RLS policies, so none are granted here.
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.feature_flags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key TEXT NOT NULL UNIQUE,
    enabled BOOLEAN NOT NULL DEFAULT false,
    description TEXT,
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_feature_flags_updated_at ON public.feature_flags;
CREATE TRIGGER set_feature_flags_updated_at
BEFORE UPDATE ON public.feature_flags
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;

-- Seed the seven flags named in the Phase 3 spec. The four gating
-- already-live functionality default enabled (turning one off is a real
-- kill-switch); the three gating not-yet-built functionality default
-- disabled (turning one on is a launch action, not a rollback).
INSERT INTO public.feature_flags (key, enabled, description) VALUES
    ('student_booking_enabled', true, 'Student/custom-destination bookings via the main web flow.'),
    ('public_intercity_enabled', true, 'Structured-route (university-anchored and public destination_label) intercity bookings.'),
    ('taxi_enabled', true, 'Taxi fare bookings.'),
    ('car_hire_enabled', true, 'Car-hire listing bookings.'),
    ('operator_intercity_portal_enabled', false, 'Operator-facing intercity routes/departures/bookings/manifest panels (not yet built).'),
    ('multi_operator_comparison_enabled', false, 'Multi-operator search & compare UI for the same corridor (not yet built; requires a real second operator).'),
    ('wave1_multi_corridor_launch_enabled', false, 'The new multi-corridor marketplace (Mzuzu/Lilongwe/Blantyre multi-operator launch) — distinct from the already-live single-operator booking flow, which this flag does not gate.')
ON CONFLICT (key) DO NOTHING;

-- =========================================================================
-- 2. incidents — structured incident case tracking. State-change history
--    lives in audit_logs (entity_type='incident'), not a bespoke timeline
--    table here — reusing the pattern every other admin mutation already
--    follows, including the "fetch full history for one entity" read shape
--    GET /api/admin/bookings?auditBookingId=... already established.
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.incidents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_number TEXT NOT NULL UNIQUE,
    severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'investigating', 'resolved', 'closed')),
    title TEXT NOT NULL,
    description TEXT,
    scope_type TEXT NOT NULL CHECK (scope_type IN ('marketplace', 'service_type', 'operator', 'route', 'departure', 'listing', 'booking', 'other')),
    scope_service_type TEXT CHECK (scope_service_type IS NULL OR scope_service_type IN ('intercity', 'taxi', 'car_hire')),
    operator_id UUID REFERENCES public.operators(id) ON DELETE SET NULL,
    route_id UUID REFERENCES public.routes(id) ON DELETE SET NULL,
    departure_id UUID REFERENCES public.route_departures(id) ON DELETE SET NULL,
    booking_id TEXT REFERENCES public.bookings(booking_id) ON DELETE SET NULL,
    reported_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    owner_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    acknowledged_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    resolution TEXT,
    root_cause TEXT,
    corrective_action TEXT,
    customer_communication_sent BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_incidents_status ON public.incidents (status);
CREATE INDEX IF NOT EXISTS idx_incidents_severity ON public.incidents (severity);
CREATE INDEX IF NOT EXISTS idx_incidents_operator_id ON public.incidents (operator_id);
CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON public.incidents (created_at DESC);

DROP TRIGGER IF EXISTS set_incidents_updated_at ON public.incidents;
CREATE TRIGGER set_incidents_updated_at
BEFORE UPDATE ON public.incidents
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- Deny-by-default posture, same as audit_logs/operators — every read/write
-- goes through server routes using the service-role client.
ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;

-- Verification (run after applying):
--   SELECT key, enabled FROM public.feature_flags ORDER BY key;
--   -- expect 7 rows: student_booking_enabled/public_intercity_enabled/
--   -- taxi_enabled/car_hire_enabled = true; the other three = false.
--   SELECT relname, relrowsecurity FROM pg_class
--   WHERE relname IN ('feature_flags', 'incidents');
--   -- relrowsecurity should be true for both.


COMMIT;
