import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { showToast } from '../../components/Toast'
import PageHeader from '../../components/PageHeader'
import MachineSelect from '../../components/MachineSelect'
import { Loader2, AlertTriangle } from 'lucide-react'
import { getLocalDate } from '../../lib/dateUtils'

export default function IssuePartPage() {
  const { plant } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const preselectedPartId = location.state?.partId || ''
  const [parts, setParts] = useState([])
  const [machines, setMachines] = useState([])
  const [selectedPlantId, setSelectedPlantId] = useState('')
  const [loadingData, setLoadingData] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [formData, setFormData] = useState({
    part_id: preselectedPartId,
    quantity: '',
    usage_date: getLocalDate(),
    machine_id: '',
    purpose: '',
    issued_to: '',
    notes: '',
  })

  const PURPOSES = ['Breakdown Repair', 'New Installation', 'Other', 'Preventive Maintenance', 'Scheduled Replacement']

  useEffect(() => { if (plant?.org_id) loadData() }, [plant]) // eslint-disable-line

  // Reload stock when selected plant changes
  useEffect(() => { if (plant?.org_id && parts.length > 0) recomputeStock() }, [selectedPlantId]) // eslint-disable-line

  async function loadData() {
    setLoadingData(true)
    try {
      const plantId = plant.id || ''
      const [partsRes, machinesRes] = await Promise.all([
        supabase.from('spare_parts').select('id, name, unit, category, brand').eq('org_id', plant.org_id).eq('is_active', true).order('name'),
        plantId
          ? supabase.from('machines').select('id, name').eq('plant_id', plantId).eq('is_active', true).order('sort_order')
          : Promise.resolve({ data: [], error: null }),
      ])
      if (partsRes.error) throw partsRes.error
      if (machinesRes.error) throw machinesRes.error
      setMachines(machinesRes.data || [])
      setSelectedPlantId(plantId)
      await computeStockForPlant(partsRes.data || [], plantId)
      if (preselectedPartId && plantId) {
        await applyDefaultMachine(preselectedPartId, plantId)
      }
    } catch { showToast('Failed to load parts', 'error') } finally { setLoadingData(false) }
  }

  async function recomputeStock() {
    const partIds = parts.map(p => p.id)
    if (!partIds.length) return
    const baseData = parts.map(p => ({ id: p.id, name: p.name, unit: p.unit, category: p.category, brand: p.brand }))
    await computeStockForPlant(baseData, selectedPlantId)
    // reset part selection when plant changes
    setFormData(prev => ({ ...prev, part_id: '', machine_id: '' }))
  }

  async function computeStockForPlant(partsData, plantId) {
    const partIds = (partsData || []).map(p => p.id)
    if (!partIds.length) { setParts([]); return }
    // Filter by plant if one is selected, otherwise org-wide
    let purchasesQuery = supabase.from('spare_parts_purchases').select('part_id, quantity').in('part_id', partIds)
    let usageQuery = supabase.from('spare_parts_usage').select('part_id, quantity').in('part_id', partIds)
    if (plantId) {
      purchasesQuery = purchasesQuery.eq('plant_id', plantId)
      usageQuery = usageQuery.eq('plant_id', plantId)
    }
    const [purchasesRes, usageRes] = await Promise.all([purchasesQuery, usageQuery])
    const purchaseMap = {}
    for (const row of (purchasesRes.data || [])) purchaseMap[row.part_id] = (purchaseMap[row.part_id] || 0) + Number(row.quantity)
    const usageMap = {}
    for (const row of (usageRes.data || [])) usageMap[row.part_id] = (usageMap[row.part_id] || 0) + Number(row.quantity)
    setParts((partsData || []).map(p => ({ ...p, current_stock: (purchaseMap[p.id] || 0) - (usageMap[p.id] || 0) })))
  }

  async function applyDefaultMachine(partId, plantId) {
    if (!partId || !plantId) return
    const { data } = await supabase.from('spare_parts_plant_config')
      .select('default_machine_id').eq('plant_id', plantId).eq('part_id', partId).maybeSingle()
    if (data?.default_machine_id) {
      setFormData(prev => ({ ...prev, machine_id: data.default_machine_id }))
    }
  }

  async function handlePartChange(partId) {
    setFormData(prev => ({ ...prev, part_id: partId }))
    await applyDefaultMachine(partId, selectedPlantId)
  }

  async function handleSubmit() {
    if (submitting) return
    if (!selectedPlantId) { showToast('Please select a plant', 'error'); return }
    if (!formData.part_id) { showToast('Please select a part', 'error'); return }
    if (!formData.quantity || parseFloat(formData.quantity) <= 0) { showToast('Enter a valid quantity', 'error'); return }
    if (!formData.machine_id) { showToast('Please select a machine', 'error'); return }
    if (!formData.purpose) { showToast('Please select a purpose', 'error'); return }
    if (!formData.usage_date) { showToast('Please select a date', 'error'); return }
    if (!formData.issued_to.trim()) { showToast('Please enter who it was issued to', 'error'); return }
    const selectedPart = parts.find(p => p.id === formData.part_id)
    if (selectedPart && parseFloat(formData.quantity) > selectedPart.current_stock) {
      showToast(`Only ${selectedPart.current_stock} ${selectedPart.unit} available at this plant`, 'error'); return
    }
    const machine = machines.find(m => m.id === formData.machine_id)
    try {
      setSubmitting(true)
      const { error } = await supabase.from('spare_parts_usage').insert([{
        org_id: plant.org_id,
        plant_id: selectedPlantId || null,
        part_id: formData.part_id,
        quantity: parseFloat(formData.quantity),
        usage_date: formData.usage_date,
        machine_id: formData.machine_id,
        machine_name: machine?.name || null,
        purpose: formData.purpose,
        issued_to: formData.issued_to.trim(),
        notes: formData.notes.trim() || null,
      }])
      if (error) throw error
      showToast('Usage recorded', 'success')
      // Check if stock fell below min level
      if (selectedPart && selectedPart.min_stock_level != null) {
        const newStock = selectedPart.current_stock - parseFloat(formData.quantity)
        if (newStock < selectedPart.min_stock_level) {
          import('../../lib/notifications').then(({ sendNotification }) => {
            sendNotification('spare_part_low_stock', {
              part_name: selectedPart.name,
              current_stock: Math.round(newStock * 100) / 100,
              min_stock_level: selectedPart.min_stock_level,
              unit: selectedPart.unit,
              plant: plant?.name || '',
            })
          }).catch(() => {})
        }
      }
      navigate(-1)
    } catch { showToast('Failed to save', 'error') } finally { setSubmitting(false) }
  }

  const selectedPart = parts.find(p => p.id === formData.part_id)
  const isOverStock = selectedPart && formData.quantity && parseFloat(formData.quantity) > selectedPart.current_stock

  const inputStyle = { width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', background: '#fefae0', fontSize: 14, outline: 'none', boxSizing: 'border-box' }
  const labelStyle = { display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.3 }
  const cardStyle = { background: '#fff', borderRadius: 14, border: '1.5px solid #e5ddd0', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }
  const req = <span style={{ color: '#d32f2f' }}>*</span>

  if (loadingData) return (
    <div style={{ minHeight: '100%', background: '#fefae0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Loader2 size={32} style={{ color: '#2d6a4f', animation: 'spin 1s linear infinite' }} />
    </div>
  )

  return (
    <div style={{ minHeight: '100%', background: '#fefae0' }}>
      <PageHeader title="Record Usage" subtitle="Record parts used" />

      <div style={{ padding: '16px 20px', paddingBottom: 100, display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Plant — always locked to current active plant */}
        <div style={cardStyle}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5 }}>Plant</div>
          <div style={{ background: '#e8f0ec', borderRadius: 10, padding: '10px 14px', fontSize: 14, fontWeight: 700, color: '#2d6a4f' }}>
            {plant?.name || '—'}
          </div>
          <div style={{ fontSize: 11, color: '#8a8d7a' }}>Showing stock available at this plant only</div>
        </div>

        {/* Part Selection */}
        <div style={cardStyle}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5 }}>Which Part?</div>
          <div>
            <label style={labelStyle}>Part {req}</label>
            <select aria-label="Part" value={formData.part_id} onChange={e => handlePartChange(e.target.value)} style={{ ...inputStyle, color: formData.part_id ? '#2c2c2c' : '#8a8d7a' }}>
              <option value="">Select part</option>
              {parts.map(p => <option key={p.id} value={p.id}>{p.name} — {p.current_stock} {p.unit} in stock</option>)}
            </select>
          </div>
          {selectedPart && (
            <div style={{ background: selectedPart.current_stock <= 0 ? '#fee2e2' : '#e8f0ec', borderRadius: 8, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
              {selectedPart.current_stock <= 0 && <AlertTriangle size={14} style={{ color: '#b91c1c' }} />}
              <span style={{ fontSize: 13, fontWeight: 600, color: selectedPart.current_stock <= 0 ? '#b91c1c' : '#2d6a4f' }}>
                Current Stock: {selectedPart.current_stock} {selectedPart.unit}
              </span>
            </div>
          )}
          <div>
            <label style={labelStyle}>Quantity Used {req}</label>
            <input aria-label="Quantity Used" type="number" value={formData.quantity} onChange={e => setFormData({ ...formData, quantity: e.target.value })} placeholder="0" min="0" step="0.01"
              style={{ ...inputStyle, border: isOverStock ? '1.5px solid #b91c1c' : '1.5px solid #e5ddd0' }} />
            {isOverStock && <div style={{ fontSize: 11, color: '#b91c1c', marginTop: 4 }}>⚠ Quantity exceeds available stock</div>}
          </div>
        </div>

        {/* Where & Why */}
        <div style={cardStyle}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5 }}>Where & Why?</div>
          <MachineSelect
            plantId={selectedPlantId}
            machines={machines}
            value={formData.machine_id}
            onChange={id => setFormData(prev => ({ ...prev, machine_id: id }))}
            onMachineAdded={m => setMachines(prev => prev.some(x => x.id === m.id) ? prev : [...prev, m])}
            required
            inputStyle={inputStyle}
            labelStyle={labelStyle}
          />
          <div>
            <label style={labelStyle}>Purpose {req}</label>
            <select aria-label="Purpose" value={formData.purpose} onChange={e => setFormData({ ...formData, purpose: e.target.value })} style={{ ...inputStyle, color: formData.purpose ? '#2c2c2c' : '#8a8d7a' }}>
              <option value="">Select purpose</option>
              {PURPOSES.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label style={labelStyle}>Date {req}</label>
            <input aria-label="Date" type="date" value={formData.usage_date} onChange={e => setFormData({ ...formData, usage_date: e.target.value })} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Issued To {req}</label>
            <input aria-label="Issued To" type="text" value={formData.issued_to} onChange={e => setFormData({ ...formData, issued_to: e.target.value })} placeholder="Technician / team name" style={inputStyle} />
          </div>
        </div>

        {/* Notes */}
        <div style={cardStyle}>
          <label style={labelStyle}>Notes <span style={{ color: '#b5b8a8', fontWeight: 400, textTransform: 'none' }}>(optional)</span></label>
          <textarea aria-label="Notes" value={formData.notes} onChange={e => setFormData({ ...formData, notes: e.target.value })} placeholder="Any additional notes" rows={3} style={{ ...inputStyle, resize: 'none' }} />
        </div>

        <button onClick={handleSubmit} disabled={submitting || isOverStock} style={{ width: '100%', padding: '14px 0', background: '#2d6a4f', color: 'white', borderRadius: 14, fontSize: 15, fontWeight: 700, border: 'none', cursor: (submitting || isOverStock) ? 'not-allowed' : 'pointer', opacity: (submitting || isOverStock) ? 0.6 : 1 }}>
          {submitting ? 'Saving...' : 'Record Usage'}
        </button>
      </div>
    </div>
  )
}
