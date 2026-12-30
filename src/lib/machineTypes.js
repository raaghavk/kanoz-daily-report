/** Hardcoded defaults for the Plant Settings machine-type dropdown. */
export const DEFAULT_MACHINE_TYPES = ['Log Eater', 'Hammer Mill', 'Pellet Machine', 'Mixer', 'Screener', 'Other']

/** Hardcoded defaults for the Plant Settings equipment-type dropdown. */
export const DEFAULT_EQUIPMENT_TYPES = ['Generator', 'Vehicle', 'Loader', 'Weighbridge', 'Pump', 'Other']

/**
 * Names shown in Plant Settings type dropdowns.
 *
 * Always includes `defaults` so a deactivated or incomplete machine_type_options
 * table cannot shrink the list to one option. Active custom rows from that
 * table are appended. The value already saved on the record being edited is
 * always included so save cannot silently blank or replace it.
 */
export function listTypeNames({ defaults = [], stored = [], current = '' } = {}) {
  const names = []
  const seen = new Set()
  const add = (raw) => {
    const name = String(raw ?? '').trim()
    if (!name) return
    const key = name.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    names.push(name)
  }
  for (const d of defaults) add(d)
  for (const o of stored) {
    if (o && o.is_active === false) continue
    add(o?.name)
  }
  add(current)
  return names
}
