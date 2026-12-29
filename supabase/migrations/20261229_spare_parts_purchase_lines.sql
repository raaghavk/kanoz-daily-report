-- LIVE STEP — do not apply to production until the matching UI ships.
-- Additive / backward compatible: existing single-row purchases stay valid
-- (bill_group_id and machine_id remain null). Stock still sums
-- spare_parts_purchases.quantity. Apply this migration before deploying the
-- multi-line Stock In form, then deploy extract-receipt (spare_parts_bill type)
-- as a separate live step.

ALTER TABLE public.spare_parts_purchases
  ADD COLUMN IF NOT EXISTS bill_group_id uuid,
  ADD COLUMN IF NOT EXISTS machine_id uuid REFERENCES public.machines(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS freight_amount numeric DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_spare_parts_purchases_bill_group
  ON public.spare_parts_purchases (bill_group_id);

ALTER TABLE public.spare_parts_plant_config
  ADD COLUMN IF NOT EXISTS default_machine_id uuid REFERENCES public.machines(id) ON DELETE SET NULL;

-- Usage: optional FK so Record Usage can pick from the plant machines list.
-- Do NOT make machine_id / purpose / issued_to NOT NULL — old rows stay valid.
-- The form still writes machine_name from the chosen machine so history stays readable.
ALTER TABLE public.spare_parts_usage
  ADD COLUMN IF NOT EXISTS machine_id uuid REFERENCES public.machines(id) ON DELETE SET NULL;
