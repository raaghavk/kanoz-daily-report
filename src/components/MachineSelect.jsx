import { Link } from 'react-router-dom'

const defaultInput = { width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', background: '#fefae0', fontSize: 14, outline: 'none', boxSizing: 'border-box' }
const defaultLabel = { display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.3 }

export function NoActiveMachinesMessage() {
  return (
    <div role="status" style={{ fontSize: 12, color: '#92400E', background: '#FEF3C7', border: '1px solid #F59E0B', borderRadius: 10, padding: '10px 12px', fontWeight: 600 }}>
      No active machines on this plant. Add them in{' '}
      <Link to="/admin" style={{ color: '#2d6a4f', fontWeight: 800 }}>Plant Settings</Link>
      {' '}(Settings → Plant Settings → Machines).
    </div>
  )
}

export default function MachineSelect({
  machines = [],
  value,
  onChange,
  required = false,
  optional = false,
  ariaLabel = 'Machine / Equipment',
  label = 'Machine / Equipment',
  inputStyle = defaultInput,
  labelStyle = defaultLabel,
}) {
  const req = required ? <span style={{ color: '#d32f2f' }}> *</span> : null

  return (
    <div>
      <label style={labelStyle}>{label}{req}{optional && <span style={{ fontWeight: 400, textTransform: 'none' }}> (optional)</span>}</label>
      {machines.length === 0 ? (
        <NoActiveMachinesMessage />
      ) : (
        <select aria-label={ariaLabel} value={value || ''} onChange={e => onChange?.(e.target.value)}
          style={{ ...inputStyle, color: value ? '#2c2c2c' : '#8a8d7a' }}>
          <option value="">{required ? 'Select machine' : 'Not attributed'}</option>
          {machines.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      )}
    </div>
  )
}
