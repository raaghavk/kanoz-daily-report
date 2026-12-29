import { useState } from 'react'
import { Plus } from 'lucide-react'
import Modal from './Modal'
import { showToast } from './Toast'
import { supabase } from '../lib/supabase'
import { addPlantMachine, findMachineByName } from '../lib/machines'

const defaultInput = { width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', background: '#fefae0', fontSize: 14, outline: 'none', boxSizing: 'border-box' }
const defaultLabel = { display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.3 }

export default function MachineSelect({
  plantId,
  machines = [],
  value,
  onChange,
  onMachineAdded,
  required = false,
  optional = false,
  ariaLabel = 'Machine / Equipment',
  label = 'Machine / Equipment',
  inputStyle = defaultInput,
  labelStyle = defaultLabel,
}) {
  const [showAdd, setShowAdd] = useState(false)
  const [newName, setNewName] = useState('')
  const [saving, setSaving] = useState(false)
  const req = required ? <span style={{ color: '#d32f2f' }}> *</span> : null

  async function handleAdd() {
    if (saving) return
    const trimmed = newName.trim()
    if (!trimmed) { showToast('Machine name is required', 'error'); return }
    if (!plantId) { showToast('No plant selected', 'error'); return }
    const existing = findMachineByName(machines, trimmed)
    if (existing) {
      onChange?.(existing.id)
      setShowAdd(false)
      setNewName('')
      showToast(`Using existing ${existing.name}`, 'success')
      return
    }
    try {
      setSaving(true)
      const created = await addPlantMachine(supabase, {
        plantId,
        name: trimmed,
        sortOrder: machines.length + 1,
      })
      onMachineAdded?.(created)
      onChange?.(created.id)
      setShowAdd(false)
      setNewName('')
      showToast('Machine added', 'success')
    } catch {
      showToast('Failed to add machine', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <label style={{ ...labelStyle, marginBottom: 0 }}>{label}{req}{optional && <span style={{ fontWeight: 400, textTransform: 'none' }}> (optional)</span>}</label>
        <button type="button" onClick={() => setShowAdd(true)}
          style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', background: '#e8f0ec', border: 'none', borderRadius: 8, fontSize: 11, fontWeight: 600, color: '#2d6a4f', cursor: 'pointer' }}>
          <Plus size={12} /> Add machine
        </button>
      </div>
      <select aria-label={ariaLabel} value={value || ''} onChange={e => onChange?.(e.target.value)}
        style={{ ...inputStyle, color: value ? '#2c2c2c' : '#8a8d7a' }}>
        <option value="">{required ? 'Select machine' : 'Not attributed'}</option>
        {machines.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      {required && machines.length === 0 && (
        <div style={{ fontSize: 11, color: '#d97706', marginTop: 4 }}>
          No machines on this plant yet — add one so usage can be recorded.
        </div>
      )}
      <Modal isOpen={showAdd} onClose={() => { if (!saving) { setShowAdd(false); setNewName('') } }} title="Add Machine">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={defaultLabel}>Name <span style={{ color: '#d32f2f' }}>*</span></label>
            <input aria-label="New machine name" type="text" value={newName} onChange={e => setNewName(e.target.value)}
              placeholder="e.g., Hammer Mill" style={defaultInput}
              onKeyDown={e => { if (e.key === 'Enter') handleAdd() }} />
          </div>
          <div style={{ fontSize: 11, color: '#8a8d7a' }}>
            This adds to the plant machine list used by shift reports, stock in, and usage — not a spare-parts-only list.
          </div>
          <div style={{ display: 'flex', gap: 8, paddingTop: 4 }}>
            <button type="button" onClick={() => { setShowAdd(false); setNewName('') }}
              style={{ flex: 1, padding: '10px 0', background: '#f3f4f6', color: '#2c2c2c', borderRadius: 8, fontSize: 14, fontWeight: 600, border: 'none', cursor: 'pointer' }}>Cancel</button>
            <button type="button" onClick={handleAdd} disabled={saving}
              style={{ flex: 1, padding: '10px 0', background: '#2d6a4f', color: 'white', borderRadius: 8, fontSize: 14, fontWeight: 600, border: 'none', cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>
              {saving ? 'Adding...' : 'Add Machine'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
