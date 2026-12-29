export function usageMachineLabel(row) {
  return String(row?.machines?.name || row?.machine_name || '').trim()
}
