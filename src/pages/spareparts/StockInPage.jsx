import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { showToast } from '../../components/Toast'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import ErrorState from '../../components/ErrorState'
import MachineSelect, { NoActiveMachinesMessage } from '../../components/MachineSelect'
import { Loader2, Plus, FileText, X, Upload, Edit2, CheckCircle, AlertTriangle, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { getBrands, saveCustomBrand } from '../../lib/brands'
import MachineCheckboxList from '../../components/MachineCheckboxList'
import {
  loadPartMachineIds,
  loadPlantMachines,
  orderMachinesForUsage,
  parseExpectedLifeHours,
  savePartMachines,
  usagePreselectMachineId,
} from '../../lib/sparePartsMachines'
import { getLocalDate } from '../../lib/dateUtils'
import {
  describeSaveError,
  describeUploadError,
  LOAD_TIMEOUT_MS,
  uploadSparePartBill,
  withTimeout,
} from '../../lib/billUpload'
import {
  applySparePartsBillOcr,
  SCAN_FAILED,
  SCAN_TIMEOUT,
  SCAN_TIMEOUT_MS,
  SPARE_PARTS_BILL_TYPE,
} from '../../lib/sparePartsBillOcr'

function newLine() {
  const key = (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `l-${Date.now()}-${Math.random()}`
  return { key, part_id: '', quantity: '', rate_per_unit: '', machine_id: '', min_stock_level: '' }
}

// ── Bill PDF / Image uploader ─────────────────────────────────────────────────
function BillUpload({ value, onChange, required }) {
  const fileRef = useRef()
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [pendingFile, setPendingFile] = useState(null)

  async function uploadFile(file) {
    if (!file) return
    setUploading(true)
    setUploadError('')
    try {
      const publicUrl = await uploadSparePartBill(supabase, file)
      onChange(publicUrl)
      setPendingFile(null)
      showToast('Bill uploaded', 'success')
    } catch (err) {
      const msg = describeUploadError(err)
      setUploadError(msg)
      setPendingFile(file)
      onChange(null)
      showToast(msg, 'error')
      if (fileRef.current) fileRef.current.value = ''
    } finally {
      setUploading(false)
    }
  }

  async function handleFile(e) {
    const file = e.target.files[0]
    if (!file) return
    setPendingFile(file)
    await uploadFile(file)
  }

  function clear() {
    onChange(null)
    setUploadError('')
    setPendingFile(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  const isPdf = value && value.toLowerCase().includes('.pdf')

  return (
    <div>
      <input ref={fileRef} type="file" accept="application/pdf,image/*" style={{ display: 'none' }} onChange={handleFile} />
      {value ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', background: '#e8f0ec' }}>
          <FileText size={20} style={{ color: '#2d6a4f', flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <a href={value} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, fontWeight: 600, color: '#2d6a4f', textDecoration: 'none', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {isPdf ? 'View Bill PDF' : 'View Bill Image'}
            </a>
            <div style={{ fontSize: 10, color: '#595c4a' }}>Tap to open · tap × to replace</div>
          </div>
          <button type="button" onClick={clear} style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(0,0,0,0.1)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <X size={14} style={{ color: '#2c2c2c' }} />
          </button>
        </div>
      ) : (
        <div>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
            style={{ width: '100%', padding: '14px 12px', borderRadius: 12, border: `2px dashed ${required || uploadError ? '#fca5a5' : '#b8d4c4'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: '#2d6a4f', cursor: uploading ? 'not-allowed' : 'pointer', background: 'rgba(45,106,79,0.03)', fontWeight: 600, fontSize: 13 }}>
            {uploading ? <><Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> Compressing & uploading bill…</> : <><Upload size={18} /> Upload Bill PDF / Photo</>}
          </button>
          {uploading && (
            <div style={{ fontSize: 11, color: '#8a8d7a', marginTop: 6, textAlign: 'center' }}>
              Photos are compressed first so this should finish in a few seconds on mobile data.
            </div>
          )}
          {uploadError && !uploading && (
            <div role="alert" style={{ marginTop: 8, padding: '10px 12px', borderRadius: 10, background: '#fee2e2', border: '1px solid #fca5a5' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <AlertTriangle size={16} style={{ color: '#b91c1c', flexShrink: 0, marginTop: 1 }} />
                <div style={{ flex: 1, fontSize: 12, color: '#b91c1c', fontWeight: 600 }}>{uploadError}</div>
              </div>
              <button type="button" onClick={() => pendingFile && uploadFile(pendingFile)}
                style={{ marginTop: 8, width: '100%', padding: '8px 0', background: '#2d6a4f', color: 'white', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <RefreshCw size={12} /> Retry upload
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Add New Part modal ────────────────────────────────────────────────────────
function AddPartModal({ isOpen, onClose, onPartAdded, orgId, plantId }) {
  const [submitting, setSubmitting] = useState(false)
  const [plantMachines, setPlantMachines] = useState([])
  const [formData, setFormData] = useState({ name: '', part_number: '', brand: '', brand_other: '', category: '', category_other: '', unit: 'pcs', notes: '', expected_life_hours: '', machine_ids: [] })
  const [brands, setBrands] = useState(() => getBrands())
  const CATEGORIES = ['Bearing', 'Belt', 'Coupling', 'Electrical', 'Fasteners', 'Filter', 'Gearbox', 'Hydraulic', 'Motor', 'Pneumatic', 'Sensor', 'Other']
  const UNITS = ['kg', 'litres', 'metres', 'pair', 'pcs', 'set']
  const inp = { width: '100%', maxWidth: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', background: '#fefae0', fontSize: 14, outline: 'none', boxSizing: 'border-box' }
  const lbl = { display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6 }
  const req = <span style={{ color: '#d32f2f' }}>*</span>

  useEffect(() => {
    if (!isOpen || !plantId) return
    loadPlantMachines(supabase, plantId).then(setPlantMachines).catch(() => setPlantMachines([]))
  }, [isOpen, plantId])

  async function handleAdd() {
    if (submitting) return
    if (!formData.name.trim()) { showToast('Part name is required', 'error'); return }
    if (!formData.brand) { showToast('Brand / Manufacturer is required', 'error'); return }
    if (formData.brand === 'Other' && !formData.brand_other.trim()) { showToast('Please specify the brand', 'error'); return }
    if (!formData.category) { showToast('Category is required', 'error'); return }
    if (formData.category === 'Other' && !formData.category_other.trim()) { showToast('Please specify the category', 'error'); return }
    if (!formData.unit) { showToast('Unit is required', 'error'); return }
    const life = parseExpectedLifeHours(formData.expected_life_hours)
    if (life.error) { showToast(life.error, 'error'); return }
    const finalBrand = formData.brand === 'Other' ? formData.brand_other.trim() : formData.brand
    const finalCategory = formData.category === 'Other' ? formData.category_other.trim() : formData.category
    try {
      setSubmitting(true)
      const { data, error } = await supabase.from('spare_parts').insert([{
        org_id: orgId, name: formData.name.trim(), part_number: formData.part_number.trim() || null,
        brand: finalBrand, category: finalCategory, unit: formData.unit,
        notes: formData.notes.trim() || null, expected_life_hours: life.hours, is_active: true,
      }]).select()
      if (error) throw error
      if (formData.machine_ids.length && plantId) {
        await savePartMachines(supabase, { orgId, plantId, partId: data[0].id, machineIds: formData.machine_ids })
      }
      if (formData.brand === 'Other') {
        saveCustomBrand(finalBrand)
        setBrands(getBrands())
      }
      showToast('Part added — set min stock level when you complete this stock in', 'success')
      setFormData({ name: '', part_number: '', brand: '', brand_other: '', category: '', category_other: '', unit: 'pcs', notes: '', expected_life_hours: '', machine_ids: [] })
      onPartAdded(data[0]); onClose()
    } catch { showToast('Failed to add part', 'error') } finally { setSubmitting(false) }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add New Part">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div><label style={lbl}>Part Name {req}</label>
          <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} placeholder="e.g., Bearing 6205" style={inp} /></div>
        <div><label style={lbl}>Part Number / Code <span style={{ fontWeight: 500, color: '#8a8d7a' }}>(optional)</span></label>
          <input type="text" value={formData.part_number} onChange={e => setFormData({ ...formData, part_number: e.target.value })} placeholder="e.g., SKF-6205" style={inp} /></div>
        <div><label style={lbl}>Brand / Manufacturer {req}</label>
          <select value={formData.brand} onChange={e => setFormData({ ...formData, brand: e.target.value, brand_other: '' })} style={{ ...inp, color: formData.brand ? '#2c2c2c' : '#8a8d7a' }}>
            <option value="">Select brand</option>{brands.map(b => <option key={b} value={b}>{b}</option>)}
          </select></div>
        {formData.brand === 'Other' && (
          <div><label style={lbl}>Specify Brand {req}</label>
            <input type="text" value={formData.brand_other} onChange={e => setFormData({ ...formData, brand_other: e.target.value })} placeholder="e.g., Kirloskar, Greaves..." style={inp} /></div>
        )}
        <div style={{ display: 'flex', gap: 10, minWidth: 0 }}>
          <div style={{ flex: 1, minWidth: 0 }}><label style={lbl}>Category {req}</label>
            <select value={formData.category} onChange={e => setFormData({ ...formData, category: e.target.value, category_other: '' })} style={{ ...inp, color: formData.category ? '#2c2c2c' : '#8a8d7a' }}>
              <option value="">Select</option>{CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select></div>
          <div style={{ flex: 1, minWidth: 0 }}><label style={lbl}>Unit {req}</label>
            <select value={formData.unit} onChange={e => setFormData({ ...formData, unit: e.target.value })} style={inp}>
              {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
            </select></div>
        </div>
        {formData.category === 'Other' && (
          <div><label style={lbl}>Specify Category {req}</label>
            <input type="text" value={formData.category_other} onChange={e => setFormData({ ...formData, category_other: e.target.value })} placeholder="e.g., Seals, Pump..." style={inp} /></div>
        )}
        <div style={{ background: '#f0f7f3', borderRadius: 10, padding: '8px 12px', fontSize: 11, color: '#2d6a4f' }}>
          💡 Min stock level will be set in the next step when you complete the stock in
        </div>
        <MachineCheckboxList
          machines={plantMachines}
          selectedIds={formData.machine_ids}
          onChange={ids => setFormData({ ...formData, machine_ids: ids })}
        />
        <div>
          <label style={lbl}>Expected life <span style={{ fontWeight: 500, color: '#8a8d7a' }}>(optional, hours)</span></label>
          <input type="number" min="0" step="1" inputMode="decimal" value={formData.expected_life_hours}
            onChange={e => setFormData({ ...formData, expected_life_hours: e.target.value })}
            placeholder="e.g., 2000" aria-label="Expected life in hours" style={inp} />
        </div>
        <div><label style={lbl}>Notes <span style={{ color: '#b5b8a8', fontWeight: 400 }}>(optional)</span></label>
          <textarea value={formData.notes} onChange={e => setFormData({ ...formData, notes: e.target.value })} placeholder="Any additional notes" rows={2} style={{ ...inp, resize: 'none' }} /></div>
        <div style={{ display: 'flex', gap: 8, paddingTop: 8, minWidth: 0 }}>
          <button onClick={onClose} style={{ flex: 1, minWidth: 0, padding: '10px 0', background: '#f3f4f6', color: '#2c2c2c', borderRadius: 8, fontSize: 14, fontWeight: 600, border: 'none', cursor: 'pointer' }}>Cancel</button>
          <button onClick={handleAdd} disabled={submitting} style={{ flex: 1, minWidth: 0, padding: '10px 0', background: '#2d6a4f', color: 'white', borderRadius: 8, fontSize: 14, fontWeight: 600, border: 'none', cursor: 'pointer', opacity: submitting ? 0.6 : 1 }}>
            {submitting ? 'Adding...' : 'Add Part'}</button>
        </div>
      </div>
    </Modal>
  )
}

// ── Review / Summary screen ───────────────────────────────────────────────────
function ReviewScreen({ formData, parts, suppliers, plants, machines, onEdit, onConfirm, submitting, saveError }) {
  const supplier = suppliers.find(s => s.id === formData.supplier_id)
  const receivingPlant = plants.find(p => p.id === formData.plant_id)
  const lines = formData.lines || []
  const subtotal = lines.reduce((s, l) => s + (parseFloat(l.quantity) || 0) * (parseFloat(l.rate_per_unit) || 0), 0)
  const gstAmt = subtotal * (parseFloat(formData.gst_percent) || 0) / 100
  const freight = parseFloat(formData.freight_amount) || 0
  const grandTotal = subtotal + gstAmt + freight

  function fmt(dateStr) {
    if (!dateStr) return '—'
    return new Date(dateStr).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  }

  const row = (label, value, highlight) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '9px 0', borderBottom: '1px solid #f0ebe0' }}>
      <span style={{ fontSize: 12, color: '#8a8d7a', fontWeight: 500 }}>{label}</span>
      <span style={{ fontSize: 13, color: highlight ? '#2d6a4f' : '#2c2c2c', fontWeight: highlight ? 700 : 600, textAlign: 'right', maxWidth: '60%' }}>{value}</span>
    </div>
  )

  return (
    <div style={{ minHeight: '100%', background: '#fefae0' }}>
      <PageHeader title="Review" subtitle="Check before saving" onBack={onEdit} />
      <div style={{ padding: '16px 20px', paddingBottom: 100, display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Header confirm banner */}
        <div style={{ background: '#e8f0ec', borderRadius: 14, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle size={20} style={{ color: '#2d6a4f', flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#2d6a4f' }}>Everything looks good?</div>
            <div style={{ fontSize: 11, color: '#595c4a', marginTop: 2 }}>Review the details below, then confirm to save.</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, border: '1.5px solid #e5ddd0', padding: '4px 16px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5, padding: '10px 0 4px' }}>Bill</div>
          {row('Purchasing Plant', receivingPlant?.name || '—')}
          {row('Supplier', supplier?.name || '—')}
          {formData.bill_number && row('Invoice', formData.bill_number)}
          {row('Purchase Date', fmt(formData.purchase_date))}
          {row('Purchased By', formData.purchased_by)}
          {row('Bill photo', formData.bill_image_url ? '✓ Uploaded' : '—')}
        </div>

        <div style={{ background: '#fff', borderRadius: 14, border: '1.5px solid #e5ddd0', padding: '4px 16px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5, padding: '10px 0 4px' }}>
            {lines.length === 1 ? 'Part' : `${lines.length} parts`}
          </div>
          {lines.map((line, i) => {
            const part = parts.find(p => p.id === line.part_id)
            const machine = machines.find(m => m.id === line.machine_id)
            const lineTotal = (parseFloat(line.quantity) || 0) * (parseFloat(line.rate_per_unit) || 0)
            return (
              <div key={line.key || i} style={{ padding: '8px 0', borderBottom: '1px solid #f0ebe0' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#2c2c2c' }}>{part?.name || '—'}</div>
                <div style={{ fontSize: 11, color: '#8a8d7a', marginTop: 2 }}>
                  {line.quantity} {part?.unit || ''} · ₹{parseFloat(line.rate_per_unit || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  {machine ? ` · ${machine.name}` : ''}
                  {line.min_stock_level !== '' ? ` · min ${line.min_stock_level}` : ''}
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', marginTop: 2 }}>₹{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
              </div>
            )
          })}
          {row('Subtotal', `₹${subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)}
          {parseFloat(formData.gst_percent) > 0 && row(`GST @ ${formData.gst_percent}%`, `₹${gstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)}
          {freight > 0 && row('Freight', `₹${freight.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)}
          {row('Grand Total', `₹${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, true)}
        </div>

        {/* Warranty */}
        <div style={{ background: '#fff', borderRadius: 14, border: '1.5px solid #e5ddd0', padding: '4px 16px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5, padding: '10px 0 4px' }}>Warranty</div>
          {formData.no_warranty
            ? <div style={{ fontSize: 13, color: '#b91c1c', fontWeight: 600, padding: '4px 0 12px' }}>No Warranty</div>
            : <>
                {row('Duration', formData.warranty_months ? `${formData.warranty_months} months` : '—')}
                {row('Expiry Date', fmt(formData.warranty_expiry_date))}
              </>
          }
        </div>

        {formData.notes && (
          <div style={{ background: '#fff', borderRadius: 14, border: '1.5px solid #e5ddd0', padding: '4px 16px' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5, padding: '10px 0 4px' }}>Notes</div>
            <div style={{ fontSize: 13, color: '#595c4a', padding: '4px 0 12px' }}>{formData.notes}</div>
          </div>
        )}

        {saveError && (
          <div role="alert" style={{ background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: 12, padding: '12px 14px' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#b91c1c', marginBottom: 4 }}>Could not save purchase</div>
            <div style={{ fontSize: 12, color: '#7f1d1d' }}>{saveError}</div>
          </div>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" onClick={onEdit} style={{ flex: 1, padding: '13px 0', background: '#f3f4f6', color: '#2c2c2c', borderRadius: 12, fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Edit2 size={15} /> Edit
          </button>
          <button type="button" onClick={onConfirm} disabled={submitting} style={{ flex: 2, padding: '13px 0', background: '#2d6a4f', color: 'white', borderRadius: 12, fontSize: 14, fontWeight: 700, border: 'none', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.6 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            {submitting ? <><Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> Saving...</> : <><CheckCircle size={16} /> {saveError ? 'Retry save' : 'Confirm & Save'}</>}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main StockInPage ──────────────────────────────────────────────────────────
export default function StockInPage() {
  const { plant } = useAuth()
  const navigate = useNavigate()
  const [parts, setParts] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [plants, setPlants] = useState([])
  const [machines, setMachines] = useState([])
  const [existingConfigs, setExistingConfigs] = useState({})
  const [partMachineIdsByPart, setPartMachineIdsByPart] = useState({})
  const [loadingData, setLoadingData] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [showAddPart, setShowAddPart] = useState(false)
  const [addPartLineIndex, setAddPartLineIndex] = useState(0)
  const [showReview, setShowReview] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState('')
  const hasLoadedRef = useRef(false)
  const plantId = plant?.id
  const orgId = plant?.org_id

  const GST_OPTIONS = ['0', '5', '12', '18', '28']

  const [formData, setFormData] = useState({
    plant_id: '',
    supplier_id: '',
    gst_percent: '18',
    purchase_date: getLocalDate(),
    bill_image_url: '',
    bill_number: '',
    freight_amount: '',
    no_warranty: false,
    warranty_months: '',
    warranty_expiry_date: '',
    purchased_by: '',
    notes: '',
    lines: [newLine()],
  })

  // Depend on plant id/org, not the object identity — AuthContext replaces
  // `plant` on token refresh, which used to remount this page into an endless spinner.
  useEffect(() => { loadData() }, [plantId, orgId]) // eslint-disable-line

  // Auto-compute warranty expiry when months or date changes
  useEffect(() => {
    if (formData.warranty_months && formData.purchase_date) {
      const d = new Date(formData.purchase_date)
      d.setMonth(d.getMonth() + parseInt(formData.warranty_months))
      setFormData(prev => ({ ...prev, warranty_expiry_date: getLocalDate(d) }))
    }
  }, [formData.warranty_months, formData.purchase_date])

  async function loadData() {
    if (!orgId) {
      setLoadingData(false)
      setLoadError('No plant selected. Switch plant from Settings and retry.')
      return
    }
    if (!hasLoadedRef.current) setLoadingData(true)
    setLoadError('')
    try {
      const [partsRes, suppliersRes, plantsRes, machinesRes] = await withTimeout(
        Promise.all([
          supabase.from('spare_parts').select('id, name, unit, category, brand, part_number').eq('org_id', orgId).eq('is_active', true).order('name'),
          supabase.from('spare_parts_suppliers').select('id, name').eq('org_id', orgId).eq('is_active', true).order('name'),
          supabase.from('plants').select('id, name').eq('org_id', orgId).eq('is_active', true).order('name'),
          plantId
            ? supabase.from('machines').select('id, name').eq('plant_id', plantId).eq('is_active', true).order('sort_order')
            : Promise.resolve({ data: [], error: null }),
        ]),
        LOAD_TIMEOUT_MS,
        'Loading timed out. Check your connection and retry.',
      )
      const firstErr = partsRes.error || suppliersRes.error || plantsRes.error || machinesRes.error
      if (firstErr) throw firstErr
      setParts(partsRes.data || [])
      setSuppliers(suppliersRes.data || [])
      setPlants(plantsRes.data || [])
      setMachines(machinesRes.data || [])
      setFormData(prev => ({ ...prev, plant_id: plantId || prev.plant_id || '' }))
      hasLoadedRef.current = true
    } catch (err) {
      const msg = err?.message || 'Failed to load the purchase form'
      setLoadError(msg)
      showToast(msg, 'error')
    } finally {
      setLoadingData(false)
    }
  }

  async function loadLineDefaults(index, partId) {
    if (!partId || !formData.plant_id) return
    const key = `${formData.plant_id}__${partId}`
    let minVal = existingConfigs[key]
    if (minVal === undefined) {
      const { data } = await supabase.from('spare_parts_plant_config')
        .select('min_stock_level').eq('plant_id', formData.plant_id).eq('part_id', partId).maybeSingle()
      minVal = data?.min_stock_level ?? null
      setExistingConfigs(prev => ({ ...prev, [key]: minVal }))
    }
    const ids = await loadPartMachineIds(supabase, { plantId: formData.plant_id, partId }).catch(() => [])
    setPartMachineIdsByPart(prev => ({ ...prev, [partId]: ids }))
    const machineId = usagePreselectMachineId(ids)
    setFormData(prev => ({
      ...prev,
      lines: prev.lines.map((l, i) => i === index ? {
        ...l,
        part_id: partId,
        min_stock_level: minVal == null ? l.min_stock_level : String(minVal),
        machine_id: l.machine_id || machineId,
      } : l),
    }))
  }

  function updateLine(index, patch) {
    setFormData(prev => ({
      ...prev,
      lines: prev.lines.map((l, i) => i === index ? { ...l, ...patch } : l),
    }))
  }

  async function scanBill(imageUrl) {
    if (!imageUrl) return
    setScanning(true)
    setScanError('')
    try {
      const { data: result, error } = await withTimeout(
        supabase.functions.invoke('extract-receipt', { body: { imageUrl, type: SPARE_PARTS_BILL_TYPE } }),
        SCAN_TIMEOUT_MS,
        SCAN_TIMEOUT,
      )
      if (error || !result?.success) throw new Error(SCAN_FAILED)
      const mapped = applySparePartsBillOcr(result.data, { suppliers, parts, gstOptions: GST_OPTIONS })
      let nextLines = null
      if (mapped.lines.length) {
        nextLines = []
        for (const l of mapped.lines) {
          const line = { ...newLine(), ...l, machine_id: '', min_stock_level: '' }
          if (l.part_id && formData.plant_id) {
            const { data } = await supabase.from('spare_parts_plant_config')
              .select('min_stock_level').eq('plant_id', formData.plant_id).eq('part_id', l.part_id).maybeSingle()
            if (data?.min_stock_level != null) line.min_stock_level = String(data.min_stock_level)
            const ids = await loadPartMachineIds(supabase, { plantId: formData.plant_id, partId: l.part_id }).catch(() => [])
            setPartMachineIdsByPart(prev => ({ ...prev, [l.part_id]: ids }))
            const pre = usagePreselectMachineId(ids)
            if (pre) line.machine_id = pre
          }
          nextLines.push(line)
        }
      }
      setFormData(prev => {
        const next = { ...prev }
        if (mapped.supplier_id) next.supplier_id = mapped.supplier_id
        if (mapped.purchase_date) next.purchase_date = mapped.purchase_date
        if (mapped.bill_number) next.bill_number = mapped.bill_number
        if (mapped.gst_percent !== '') next.gst_percent = mapped.gst_percent
        if (mapped.freight_amount !== '') next.freight_amount = mapped.freight_amount
        if (nextLines) next.lines = nextLines
        return next
      })
      showToast('Fields filled from the bill — review before saving', 'success')
    } catch (err) {
      const raw = err?.message || ''
      const msg = /timed out/i.test(raw) ? SCAN_TIMEOUT : SCAN_FAILED
      setScanError(msg)
      showToast(msg, 'error')
    } finally {
      setScanning(false)
    }
  }

  function handleReview() {
    if (!formData.plant_id) { showToast('Please select a plant / location', 'error'); return }
    if (!formData.supplier_id) { showToast('Please select a supplier', 'error'); return }
    if (!formData.purchase_date) { showToast('Purchase date is required', 'error'); return }
    if (!formData.bill_image_url) { showToast('Please upload the bill', 'error'); return }
    if (!formData.purchased_by.trim()) { showToast('Enter who purchased this', 'error'); return }
    if (!formData.no_warranty && !formData.warranty_months) { showToast('Enter warranty duration or select "No Warranty"', 'error'); return }
    if (!formData.no_warranty && !formData.warranty_expiry_date) { showToast('Warranty expiry date is required', 'error'); return }
    const lines = formData.lines || []
    if (!lines.length) { showToast('Add at least one part', 'error'); return }
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const n = i + 1
      if (!line.part_id) { showToast(`Select a part on line ${n}`, 'error'); return }
      if (!line.quantity || parseFloat(line.quantity) <= 0) { showToast(`Enter a valid quantity on line ${n}`, 'error'); return }
      if (!line.rate_per_unit || parseFloat(line.rate_per_unit) <= 0) { showToast(`Enter rate per unit on line ${n}`, 'error'); return }
      if (line.min_stock_level === '' || line.min_stock_level === null) { showToast(`Minimum stock level is required on line ${n}`, 'error'); return }
    }
    setShowReview(true)
  }

  async function handleConfirm() {
    if (submitting) return
    try {
      setSaveError('')
      setSubmitting(true)
      const billGroupId = crypto.randomUUID()
      const freight = parseFloat(formData.freight_amount) || 0
      const rows = formData.lines.map(line => ({
        org_id: plant.org_id,
        plant_id: formData.plant_id || null,
        part_id: line.part_id,
        supplier_id: formData.supplier_id,
        quantity: parseFloat(line.quantity),
        rate_per_unit: parseFloat(line.rate_per_unit),
        gst_percent: parseFloat(formData.gst_percent) || 0,
        purchase_date: formData.purchase_date,
        bill_image_url: formData.bill_image_url,
        bill_number: formData.bill_number.trim() || null,
        warranty_months: formData.no_warranty ? null : parseInt(formData.warranty_months),
        warranty_expiry_date: formData.no_warranty ? null : formData.warranty_expiry_date,
        purchased_by: formData.purchased_by.trim(),
        notes: formData.notes.trim() || null,
        bill_group_id: billGroupId,
        machine_id: line.machine_id || null,
        freight_amount: freight,
      }))
      const { error } = await supabase.from('spare_parts_purchases').insert(rows)
      if (error) throw error
      for (const line of formData.lines) {
        if (!formData.plant_id || !line.part_id || line.min_stock_level === '') continue
        const { error: configErr } = await supabase.from('spare_parts_plant_config').upsert({
          org_id: plant.org_id,
          plant_id: formData.plant_id,
          part_id: line.part_id,
          min_stock_level: parseFloat(line.min_stock_level) || 0,
          default_machine_id: line.machine_id || null,
        }, { onConflict: 'plant_id,part_id' })
        if (configErr) throw configErr
      }
      showToast('Stock added successfully', 'success')
      navigate(-1)
    } catch (err) {
      const msg = describeSaveError(err)
      setSaveError(msg)
      showToast(msg, 'error')
    } finally { setSubmitting(false) }
  }

  const subtotal = (formData.lines || []).reduce((s, l) => s + (parseFloat(l.quantity) || 0) * (parseFloat(l.rate_per_unit) || 0), 0)
  const gstAmt = subtotal * (parseFloat(formData.gst_percent) || 0) / 100
  const freightAmt = parseFloat(formData.freight_amount) || 0
  const grandTotal = subtotal + gstAmt + freightAmt

  const inputStyle = { width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', background: '#fefae0', fontSize: 14, outline: 'none', boxSizing: 'border-box' }
  const labelStyle = { display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.3 }
  const cardStyle = { background: '#fff', borderRadius: 14, border: '1.5px solid #e5ddd0', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }
  const req = <span style={{ color: '#d32f2f' }}>*</span>

  if (loadingData) return (
    <div style={{ minHeight: '100%', background: '#fefae0', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Loader2 size={32} style={{ color: '#2d6a4f', animation: 'spin 1s linear infinite' }} />
      <p style={{ fontSize: 13, color: '#595c4a' }}>Loading purchase form…</p>
    </div>
  )

  if (loadError && !hasLoadedRef.current) return (
    <div style={{ minHeight: '100%', background: '#fefae0' }}>
      <PageHeader title="Stock In" subtitle="Record parts received" backTo="/spare-parts" />
      <ErrorState message={loadError} onRetry={loadData} />
    </div>
  )

  // Show review screen instead of form
  if (showReview) return (
    <ReviewScreen
      formData={formData}
      parts={parts}
      suppliers={suppliers}
      plants={plants}
      machines={machines}
      onEdit={() => { setShowReview(false); setSaveError('') }}
      onConfirm={handleConfirm}
      submitting={submitting}
      saveError={saveError}
    />
  )

  return (
    <div style={{ minHeight: '100%', background: '#fefae0' }}>
      <PageHeader title="Stock In" subtitle="Record parts received" backTo="/spare-parts" />

      <div style={{ padding: '16px 20px', paddingBottom: 100, display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Plant — always locked to current active plant */}
        <div style={cardStyle}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5 }}>Purchasing Plant</div>
          <div style={{ background: '#e8f0ec', borderRadius: 10, padding: '10px 14px', fontSize: 14, fontWeight: 700, color: '#2d6a4f' }}>
            {plant?.name || '—'}
          </div>
          <div style={{ fontSize: 11, color: '#8a8d7a', marginTop: 4 }}>To stock in at a different plant, switch your active plant from Settings.</div>
        </div>

        <div style={cardStyle}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5 }}>Supplier</div>
          <div>
            <label style={labelStyle}>Supplier {req}</label>
            <select aria-label="Supplier" value={formData.supplier_id} onChange={e => setFormData({ ...formData, supplier_id: e.target.value })}
              style={{ ...inputStyle, color: formData.supplier_id ? '#2c2c2c' : '#8a8d7a' }}>
              <option value="">Select supplier</option>
              {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {suppliers.length === 0 && (
              <div style={{ fontSize: 11, color: '#d97706', marginTop: 4 }}>
                No suppliers yet —{' '}
                <button onClick={() => navigate('/spare-parts/suppliers')} style={{ background: 'none', border: 'none', color: '#d97706', fontWeight: 700, cursor: 'pointer', fontSize: 11, padding: 0, textDecoration: 'underline' }}>
                  add one first
                </button>
              </div>
            )}
          </div>
        </div>

        <div style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5 }}>Parts on this bill</div>
            <button type="button" onClick={() => setFormData(prev => ({ ...prev, lines: [...prev.lines, newLine()] }))}
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', background: '#e8f0ec', border: 'none', borderRadius: 8, fontSize: 11, fontWeight: 600, color: '#2d6a4f', cursor: 'pointer' }}>
              <Plus size={12} /> Add part
            </button>
          </div>
          {(formData.lines || []).map((line, i) => {
            const selectedPart = parts.find(p => p.id === line.part_id)
            return (
              <div key={line.key} style={{ border: '1px solid #f0ebe0', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#8a8d7a' }}>Line {i + 1}</span>
                  {formData.lines.length > 1 && (
                    <button type="button" aria-label={`Remove line ${i + 1}`} onClick={() => setFormData(prev => ({ ...prev, lines: prev.lines.filter((_, idx) => idx !== i) }))}
                      style={{ background: 'none', border: 'none', color: '#b91c1c', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700 }}>
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 600, color: '#8a8d7a', textTransform: 'uppercase', letterSpacing: 0.3 }}>Part {req}</label>
                    <button type="button" onClick={() => { setAddPartLineIndex(i); setShowAddPart(true) }}
                      style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', background: '#e8f0ec', border: 'none', borderRadius: 8, fontSize: 11, fontWeight: 600, color: '#2d6a4f', cursor: 'pointer' }}>
                      <Plus size={12} /> Add New Part
                    </button>
                  </div>
                  <select aria-label={`Part ${i + 1}`} value={line.part_id} onChange={e => { updateLine(i, { part_id: e.target.value }); loadLineDefaults(i, e.target.value) }}
                    style={{ ...inputStyle, color: line.part_id ? '#2c2c2c' : '#8a8d7a' }}>
                    <option value="">{line.unmatchedName ? `Select: ${line.unmatchedName}` : 'Select part'}</option>
                    {parts.map(p => <option key={p.id} value={p.id}>{p.name}{p.category ? ` (${p.category})` : ''}</option>)}
                  </select>
                </div>
                {selectedPart && (
                  <div style={{ background: '#e8f0ec', borderRadius: 8, padding: '6px 12px', fontSize: 12, color: '#2d6a4f', fontWeight: 600, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <span>Unit: <span style={{ fontWeight: 800 }}>{selectedPart.unit}</span></span>
                    {selectedPart.brand && <span>Brand: <span style={{ fontWeight: 800 }}>{selectedPart.brand}</span></span>}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 10 }}>
                  <div style={{ flex: 1 }}>
                    <label style={labelStyle}>Qty {req}{selectedPart && <span style={{ fontWeight: 800, color: '#2d6a4f', marginLeft: 4, textTransform: 'lowercase' }}>({selectedPart.unit})</span>}</label>
                    <input aria-label={`Quantity ${i + 1}`} type="number" value={line.quantity} onChange={e => updateLine(i, { quantity: e.target.value })} placeholder="0" min="0" step="0.01" style={inputStyle} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={labelStyle}>Rate (₹) {req}</label>
                    <input aria-label={`Rate per unit ${i + 1}`} type="number" value={line.rate_per_unit} onChange={e => updateLine(i, { rate_per_unit: e.target.value })} placeholder="0.00" min="0" step="0.01" style={inputStyle} />
                  </div>
                </div>
                {i === 0 && machines.length === 0 && <NoActiveMachinesMessage />}
                {machines.length > 0 && (
                  <MachineSelect
                    machines={orderMachinesForUsage(machines, partMachineIdsByPart[line.part_id] || [])}
                    value={line.machine_id}
                    onChange={id => updateLine(i, { machine_id: id })}
                    optional
                    label="Machine"
                    ariaLabel={`Machine ${i + 1}`}
                    inputStyle={inputStyle}
                    labelStyle={labelStyle}
                  />
                )}
                {line.part_id && formData.plant_id && (
                  <div>
                    <label style={labelStyle}>Min stock at {plants.find(p => p.id === formData.plant_id)?.name || 'plant'} {req}</label>
                    <input aria-label={`Minimum stock ${i + 1}`} type="number" value={line.min_stock_level} onChange={e => updateLine(i, { min_stock_level: e.target.value })}
                      placeholder="e.g., 2" min="0" step="1" style={inputStyle} />
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <div style={cardStyle}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5 }}>Bill</div>
          <div>
            <label style={labelStyle}>GST % {req}</label>
            <div style={{ display: 'flex', gap: 8 }}>
              {GST_OPTIONS.map(g => (
                <button key={g} type="button" onClick={() => setFormData({ ...formData, gst_percent: g })}
                  style={{ flex: 1, padding: '8px 0', borderRadius: 8, border: `1.5px solid ${formData.gst_percent === g ? '#2d6a4f' : '#e5ddd0'}`, background: formData.gst_percent === g ? '#2d6a4f' : '#fff', color: formData.gst_percent === g ? 'white' : '#595c4a', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  {g}%
                </button>
              ))}
            </div>
          </div>
          <div>
            <label style={labelStyle}>Freight (₹) <span style={{ fontWeight: 400, textTransform: 'none' }}>(optional)</span></label>
            <input aria-label="Freight" type="number" value={formData.freight_amount} onChange={e => setFormData({ ...formData, freight_amount: e.target.value })} placeholder="0" min="0" step="0.01" style={inputStyle} />
          </div>
          {subtotal > 0 && (
            <div style={{ background: '#f8faf8', borderRadius: 10, border: '1px solid #e5ddd0', overflow: 'hidden' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 12px', borderBottom: '1px solid #f0ebe0' }}>
                <span style={{ fontSize: 12, color: '#8a8d7a' }}>Subtotal</span>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#2c2c2c' }}>₹{subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
              {gstAmt > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 12px', borderBottom: '1px solid #f0ebe0' }}>
                  <span style={{ fontSize: 12, color: '#8a8d7a' }}>GST ({formData.gst_percent}%)</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#2c2c2c' }}>₹{gstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              )}
              {freightAmt > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 12px', borderBottom: '1px solid #f0ebe0' }}>
                  <span style={{ fontSize: 12, color: '#8a8d7a' }}>Freight</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#2c2c2c' }}>₹{freightAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 12px', background: '#e8f0ec' }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#2d6a4f' }}>Grand Total</span>
                <span style={{ fontSize: 15, fontWeight: 800, color: '#2d6a4f' }}>₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
          )}
          <div>
            <label style={labelStyle}>Purchase Date {req}</label>
            <input type="date" value={formData.purchase_date} onChange={e => setFormData({ ...formData, purchase_date: e.target.value })} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Invoice no. <span style={{ fontWeight: 400, textTransform: 'none' }}>(optional)</span></label>
            <input aria-label="Invoice number" type="text" value={formData.bill_number} onChange={e => setFormData({ ...formData, bill_number: e.target.value })} placeholder="From the bill" style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Bill PDF / Photo {req}</label>
            <BillUpload
              value={formData.bill_image_url}
              onChange={v => {
                setFormData(prev => ({ ...prev, bill_image_url: v || '' }))
                if (v) scanBill(v)
                else { setScanError(''); setScanning(false) }
              }}
              required={!formData.bill_image_url}
            />
            {scanning && (
              <div role="status" style={{ marginTop: 8, padding: '10px 12px', borderRadius: 10, background: '#FEF3C7', border: '1px solid #F59E0B', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600, color: '#92400E' }}>
                <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> Reading bill… you can keep filling the form.
              </div>
            )}
            {scanError && !scanning && (
              <div role="alert" style={{ marginTop: 8, padding: '10px 12px', borderRadius: 10, background: '#fee2e2', border: '1px solid #fca5a5', fontSize: 12, color: '#b91c1c', fontWeight: 600 }}>
                {scanError}
              </div>
            )}
            {formData.bill_image_url && (
              <button type="button" onClick={() => scanBill(formData.bill_image_url)} disabled={scanning}
                style={{ marginTop: 10, width: '100%', padding: '10px 12px', background: '#FEF3C7', color: '#92400E', border: '1.5px solid #F59E0B', borderRadius: 12, fontSize: 13, fontWeight: 600, cursor: scanning ? 'not-allowed' : 'pointer', opacity: scanning ? 0.6 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Sparkles size={16} /> {scanning ? 'Scanning…' : 'Re-scan bill'}
              </button>
            )}
          </div>
          <div>
            <label style={labelStyle}>Purchased By {req}</label>
            <input aria-label="Purchased by" type="text" value={formData.purchased_by} onChange={e => setFormData({ ...formData, purchased_by: e.target.value })} placeholder="Name of person who purchased" style={inputStyle} />
          </div>
        </div>

        {/* Warranty */}
        <div style={cardStyle}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5 }}>Warranty</div>
          {/* No Warranty toggle */}
          <button
            type="button"
            onClick={() => setFormData({ ...formData, no_warranty: !formData.no_warranty, warranty_months: '', warranty_expiry_date: '' })}
            style={{ display: 'flex', alignItems: 'center', gap: 10, background: formData.no_warranty ? '#fee2e2' : '#f5f5f5', border: `1.5px solid ${formData.no_warranty ? '#fca5a5' : '#e5ddd0'}`, borderRadius: 10, padding: '10px 14px', cursor: 'pointer', width: '100%', textAlign: 'left' }}
          >
            <div style={{ width: 20, height: 20, borderRadius: 6, border: `2px solid ${formData.no_warranty ? '#b91c1c' : '#b5b8a8'}`, background: formData.no_warranty ? '#b91c1c' : 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {formData.no_warranty && <span style={{ color: 'white', fontSize: 13, fontWeight: 800, lineHeight: 1 }}>✓</span>}
            </div>
            <span style={{ fontSize: 13, fontWeight: 600, color: formData.no_warranty ? '#b91c1c' : '#2c2c2c' }}>No Warranty</span>
          </button>
          {!formData.no_warranty && (
            <>
              <div style={{ display: 'flex', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>Duration (Months) {req}</label>
                  <input aria-label="Warranty duration months" type="number" value={formData.warranty_months} onChange={e => setFormData({ ...formData, warranty_months: e.target.value })} placeholder="e.g., 12" min="0" style={inputStyle} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>Expiry Date {req}</label>
                  <input type="date" value={formData.warranty_expiry_date} onChange={e => setFormData({ ...formData, warranty_expiry_date: e.target.value })} style={inputStyle} />
                </div>
              </div>
              <div style={{ fontSize: 11, color: '#8a8d7a' }}>Expiry date auto-fills when you enter months. You can adjust manually.</div>
            </>
          )}
        </div>

        {/* Notes — only optional field */}
        <div style={cardStyle}>
          <label style={{ ...labelStyle, marginBottom: 0 }}>Notes <span style={{ color: '#b5b8a8', fontWeight: 400, textTransform: 'none' }}>(optional)</span></label>
          <textarea value={formData.notes} onChange={e => setFormData({ ...formData, notes: e.target.value })} placeholder="Any additional notes" rows={3} style={{ ...inputStyle, resize: 'none', marginTop: 6 }} />
        </div>

        <button onClick={handleReview} style={{ width: '100%', padding: '14px 0', background: '#2d6a4f', color: 'white', borderRadius: 14, fontSize: 15, fontWeight: 700, border: 'none', cursor: 'pointer' }}>
          Review & Save →
        </button>
      </div>

      <AddPartModal
        isOpen={showAddPart}
        onClose={() => setShowAddPart(false)}
        orgId={plant?.org_id}
        plantId={plant?.id}
        onPartAdded={(newPart) => {
          setParts(prev => [...prev, newPart].sort((a, b) => a.name.localeCompare(b.name)))
          updateLine(addPartLineIndex, { part_id: newPart.id })
          loadLineDefaults(addPartLineIndex, newPart.id)
        }}
      />
    </div>
  )
}
