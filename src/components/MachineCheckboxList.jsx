export default function MachineCheckboxList({ machines, selectedIds, onChange, label = 'Used on machines' }) {
  const selected = new Set(selectedIds || [])

  function toggle(id) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onChange([...next])
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
        <label style={{ fontSize: 11, fontWeight: 600, color: '#8a8d7a' }}>
          {label} <span style={{ fontWeight: 500 }}>(optional)</span>
        </label>
        {selected.size > 0 && (
          <span style={{ fontSize: 11, color: '#2d6a4f', fontWeight: 600 }}>{selected.size} selected</span>
        )}
      </div>
      {!machines?.length ? (
        <div style={{ fontSize: 12, color: '#8a8d7a', background: '#f7f4ea', borderRadius: 10, padding: '10px 12px', lineHeight: 1.4 }}>
          No active machines in Plant Settings for this plant.
        </div>
      ) : (
        <div
          role="group"
          aria-label={label}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
            gap: 8,
            maxHeight: 168,
            overflowY: 'auto',
            padding: 2,
          }}
        >
          {machines.map(m => {
            const on = selected.has(m.id)
            return (
              <label
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: `1.5px solid ${on ? '#2d6a4f' : '#e5ddd0'}`,
                  background: on ? '#e8f0ec' : '#fff',
                  cursor: 'pointer',
                  minWidth: 0,
                }}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggle(m.id)}
                  aria-label={m.name}
                  style={{ width: 16, height: 16, accentColor: '#2d6a4f', flexShrink: 0, margin: 0 }}
                />
                <span style={{ fontSize: 13, fontWeight: on ? 700 : 500, color: '#2c2c2c', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {m.name}
                </span>
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}
