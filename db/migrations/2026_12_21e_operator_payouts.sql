-- Operator payouts (overhaul plan, phase 6, 21 Dec 2026).
--
-- Fares paid online land in Travel with Hawkins' PayChangu account; the
-- admin pays each operator their share by mobile money or bank transfer and
-- records it here. What an operator is owed is worked out from bookings
-- (lib/operatorEarnings.ts) minus these payouts. Server-side access only.

CREATE TABLE IF NOT EXISTS public.operator_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id UUID NOT NULL REFERENCES public.operators(id) ON DELETE RESTRICT,
  amount BIGINT NOT NULL CHECK (amount > 0 AND amount <= 100000000),
  method TEXT NOT NULL CHECK (method IN ('airtel_money', 'tnm_mpamba', 'bank_transfer', 'cash', 'other')),
  reference TEXT NOT NULL CHECK (char_length(btrim(reference)) BETWEEN 2 AND 120),
  note TEXT CHECK (note IS NULL OR char_length(note) <= 500),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT operator_payouts_reference_unique UNIQUE (operator_id, method, reference)
);

CREATE INDEX IF NOT EXISTS idx_operator_payouts_operator ON public.operator_payouts (operator_id, paid_at DESC);
ALTER TABLE public.operator_payouts ENABLE ROW LEVEL SECURITY;
