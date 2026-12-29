-- LIVE STEP — do not apply until this PR ships.
-- Additive: many machines per part per plant, plus optional expected life in hours.
-- Carries any existing spare_parts_plant_config.default_machine_id into the new set.

CREATE TABLE IF NOT EXISTS public.spare_parts_plant_machines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  plant_id uuid NOT NULL REFERENCES public.plants(id) ON DELETE CASCADE,
  part_id uuid NOT NULL REFERENCES public.spare_parts(id) ON DELETE CASCADE,
  machine_id uuid NOT NULL REFERENCES public.machines(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plant_id, part_id, machine_id)
);

CREATE INDEX IF NOT EXISTS idx_spare_parts_plant_machines_plant_part
  ON public.spare_parts_plant_machines (plant_id, part_id);

ALTER TABLE public.spare_parts_plant_machines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "org members can manage spare_parts_plant_machines" ON public.spare_parts_plant_machines;
CREATE POLICY "org members can manage spare_parts_plant_machines"
  ON public.spare_parts_plant_machines
  FOR ALL TO public
  USING (org_id = get_user_org_id())
  WITH CHECK (org_id = get_user_org_id());

ALTER TABLE public.spare_parts
  ADD COLUMN IF NOT EXISTS expected_life_hours numeric;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'spare_parts_expected_life_hours_positive'
  ) THEN
    ALTER TABLE public.spare_parts
      ADD CONSTRAINT spare_parts_expected_life_hours_positive
      CHECK (expected_life_hours IS NULL OR expected_life_hours > 0);
  END IF;
END $$;

-- Carry the old single default into the new set when that column already exists.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'spare_parts_plant_config'
      AND column_name = 'default_machine_id'
  ) THEN
    INSERT INTO public.spare_parts_plant_machines (org_id, plant_id, part_id, machine_id)
    SELECT org_id, plant_id, part_id, default_machine_id
    FROM public.spare_parts_plant_config
    WHERE default_machine_id IS NOT NULL
    ON CONFLICT (plant_id, part_id, machine_id) DO NOTHING;
  END IF;
END $$;
