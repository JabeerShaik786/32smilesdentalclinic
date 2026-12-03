-- ============================================================================
-- 32 Smiles Dental Clinic — Optional Additive Billing & Treatments Schema Sync
-- ============================================================================
-- Non-destructive, idempotent migration for project `gjxpellqcgxlicbylbhe`.
-- Safely adds dedicated invoice metadata columns to `public.billing` and
-- `sub_treatment` to `public.treatments` if not already present.
-- Preserves all existing billing records, treatments, patients, and RLS policies.
-- ============================================================================

DO $$
BEGIN
  -- 1. public.billing additive columns (aligning receipt_id-based schema with invoice fields)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'billing' AND column_name = 'invoice_id'
  ) THEN
    ALTER TABLE public.billing ADD COLUMN invoice_id TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'billing' AND column_name = 'doctor'
  ) THEN
    ALTER TABLE public.billing ADD COLUMN doctor TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'billing' AND column_name = 'discount'
  ) THEN
    ALTER TABLE public.billing ADD COLUMN discount NUMERIC DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'billing' AND column_name = 'discount_type'
  ) THEN
    ALTER TABLE public.billing ADD COLUMN discount_type TEXT CHECK (discount_type IN ('percentage', 'fixed'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'billing' AND column_name = 'discount_value'
  ) THEN
    ALTER TABLE public.billing ADD COLUMN discount_value NUMERIC DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'billing' AND column_name = 'tax'
  ) THEN
    ALTER TABLE public.billing ADD COLUMN tax NUMERIC DEFAULT 0;
  END IF;

  -- 2. public.treatments additive sub_treatment column
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'treatments' AND column_name = 'sub_treatment'
  ) THEN
    ALTER TABLE public.treatments ADD COLUMN sub_treatment TEXT;
  END IF;
END $$;

-- Backfill invoice_id from receipt_id for any existing rows without invoice_id
UPDATE public.billing
SET invoice_id = receipt_id
WHERE invoice_id IS NULL AND receipt_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_billing_receipt_id ON public.billing(receipt_id);
CREATE INDEX IF NOT EXISTS idx_billing_invoice_id ON public.billing(invoice_id);
CREATE INDEX IF NOT EXISTS idx_billing_patient_id ON public.billing(patient_id);
CREATE INDEX IF NOT EXISTS idx_treatments_patient_id ON public.treatments(patient_id);
