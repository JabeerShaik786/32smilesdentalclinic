-- ============================================================================
-- 32 Smiles Dental Clinic — Multi-Tooth Treatment Grouping Schema Sync
-- ============================================================================
-- Non-destructive, idempotent SQL migration.
-- Preserves all existing treatment records, teeth, costs, and history.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'treatments' AND column_name = 'treatment_group_id'
  ) THEN
    ALTER TABLE public.treatments ADD COLUMN treatment_group_id UUID NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'treatments' AND column_name = 'teeth_numbers'
  ) THEN
    ALTER TABLE public.treatments ADD COLUMN teeth_numbers JSONB DEFAULT '[]'::jsonb;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'treatments' AND column_name = 'tooth_details'
  ) THEN
    ALTER TABLE public.treatments ADD COLUMN tooth_details JSONB DEFAULT '[]'::jsonb;
  END IF;
END $$;

-- Backfill teeth_numbers for single-tooth rows safely without removing existing data
UPDATE public.treatments
SET teeth_numbers = jsonb_build_array(tooth_number)
WHERE tooth_number IS NOT NULL
  AND (teeth_numbers IS NULL OR jsonb_array_length(teeth_numbers) = 0);

CREATE INDEX IF NOT EXISTS idx_treatments_group_id ON public.treatments(treatment_group_id);
CREATE INDEX IF NOT EXISTS idx_treatments_date ON public.treatments(treatment_date);
