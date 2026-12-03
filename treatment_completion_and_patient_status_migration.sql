-- ============================================================================
-- 32 Smiles Dental Clinic — Treatment Completion Date & Patient Status Sync
-- ============================================================================
-- Non-destructive, idempotent SQL migration.
-- Preserves all existing patients, treatments, billing, and clinical history.
-- ============================================================================

DO $$
BEGIN
  -- 1. Add actual completion date & reopen tracking columns to public.treatments
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'treatments' AND column_name = 'completion_date'
  ) THEN
    ALTER TABLE public.treatments ADD COLUMN completion_date DATE NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'treatments' AND column_name = 'completed_at'
  ) THEN
    ALTER TABLE public.treatments ADD COLUMN completed_at TIMESTAMPTZ NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'treatments' AND column_name = 'reopened_at'
  ) THEN
    ALTER TABLE public.treatments ADD COLUMN reopened_at TIMESTAMPTZ NULL;
  END IF;

  -- 2. Ensure public.patients has status column ('Active' | 'Inactive', default 'Active')
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'patients' AND column_name = 'status'
  ) THEN
    ALTER TABLE public.patients
      ADD COLUMN status TEXT CHECK (status IN ('Active', 'Inactive')) DEFAULT 'Active';
  END IF;
END $$;

-- 3. Backfill NULL patient statuses safely without overwriting existing Active/Inactive rows
UPDATE public.patients
SET status = 'Active'
WHERE status IS NULL OR TRIM(status) = '';

-- 4. Backfill completion_date for existing Completed treatments without overwriting present values
UPDATE public.treatments
SET
  completion_date = COALESCE(completion_date, treatment_date, updated_at::date, created_at::date),
  completed_at = COALESCE(completed_at, updated_at, created_at, now())
WHERE stage = 'Completed' AND completion_date IS NULL;

CREATE INDEX IF NOT EXISTS idx_patients_status ON public.patients(status);
CREATE INDEX IF NOT EXISTS idx_treatments_stage ON public.treatments(stage);
CREATE INDEX IF NOT EXISTS idx_treatments_completion_date ON public.treatments(completion_date);
