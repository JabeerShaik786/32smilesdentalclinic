-- ============================================================================
-- DENTPRO OS: ADD MEDICINE COMPOSITION COLUMN TO MEDICINES CATALOGUE
-- Safe, idempotent migration preserving existing medicine records and RLS.
-- ============================================================================

ALTER TABLE public.medicines
    ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'Tablets / Capsules',
    ADD COLUMN IF NOT EXISTS dosage_form TEXT DEFAULT 'Tablet',
    ADD COLUMN IF NOT EXISTS composition TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_medicines_category ON public.medicines(category);

-- Backfill canonical clinic compositions only when composition is currently NULL
UPDATE public.medicines SET composition = 'Povidone-Iodine Gargle 2% w/v'
  WHERE LOWER(name) = LOWER('Betatwist™ Mint Flavour') AND composition IS NULL;
UPDATE public.medicines SET composition = 'Organic Fluoride Toothpaste'
  WHERE LOWER(name) = LOWER('Candy Cop PRO') AND composition IS NULL;
UPDATE public.medicines SET composition = 'Advanced Gum Care Toothpaste'
  WHERE LOWER(name) = LOWER('Gumloc® TOTAL') AND composition IS NULL;
UPDATE public.medicines SET composition = 'Foaming Fluoridated Toothpaste'
  WHERE LOWER(name) = LOWER('Hydent PRO') AND composition IS NULL;
UPDATE public.medicines SET composition = 'Ketorolac Tromethamine 10 mg'
  WHERE LOWER(name) = LOWER('Ketof-DT™') AND composition IS NULL;
UPDATE public.medicines SET composition = 'Diclofenac Potassium + Paracetamol + Serratiopeptidase'
  WHERE LOWER(name) = LOWER('Ebility®') AND composition IS NULL;
UPDATE public.medicines SET composition = 'Rabeprazole + Domperidone'
  WHERE LOWER(name) = LOWER('Angirab-DSR') AND composition IS NULL;
UPDATE public.medicines SET composition = 'Amoxicillin + Potassium Clavulanate'
  WHERE LOWER(name) = LOWER('Aramox CV 625') AND composition IS NULL;
UPDATE public.medicines SET composition = 'Metronidazole 600 mg'
  WHERE LOWER(name) = LOWER('Flagyl® ER') AND composition IS NULL;
UPDATE public.medicines SET composition = 'Aceclofenac + Paracetamol + Serratiopeptidase'
  WHERE LOWER(name) = LOWER('Ebility® ASP') AND composition IS NULL;
UPDATE public.medicines SET composition = '100 mL'
  WHERE LOWER(name) = LOWER('Hydent 360 Mouthwash') AND composition IS NULL;
UPDATE public.medicines SET composition = 'Amoxicillin + Potassium Clavulanate 500 mg + 125 mg'
  WHERE LOWER(name) = LOWER('Tresmox CV™') AND composition IS NULL;
