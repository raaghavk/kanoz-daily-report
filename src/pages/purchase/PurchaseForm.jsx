import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Sparkles } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { kgToMtStr } from '../../lib/units'
import { showToast } from '../../components/Toast'
import Modal from '../../components/Modal'
import PhotoUpload from '../../components/PhotoUpload'
import { sanitizeText, sanitizeNumber } from '../../lib/sanitize'
import AddTransporterModal from '../../components/AddTransporterModal'
import { getLocalDate } from '../../lib/dateUtils'
import { normalizePurchaseSerial, isPurchaseSerialUniqueViolation, isLiveDuplicateSerial } from '../../lib/purchaseSerial'
import { cascadeResyncFrom, earlierCascadePoint } from '../../lib/cascadeResync'
import { plotLabel, plotsWithSaved } from '../../lib/plotStock'

export default function PurchaseForm() {
  const navigate = useNavigate()
  const { id } = useParams()
  const location = useLocation()
  const returnToShift = location.state?.returnToShift || false
  const returnToStep = location.state?.returnToStep || 3
  const { plant, employee } = useAuth()
  const queryClient = useQueryClient()

  const [saving, setSaving] = useState(false)
  const [showAddSupplier, setShowAddSupplier] = useState(false)
  const [showAddTransporter, setShowAddTransporter] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [showManageVehicles, setShowManageVehicles] = useState(false)
  const [newVehicleNumber, setNewVehicleNumber] = useState('')
  const [newVehicleType, setNewVehicleType] = useState('Tractor')
  const [addingVehicle, setAddingVehicle] = useState(false)
  const [duplicateHint, setDuplicateHint] = useState(null)
  const lastToastedSerialRef = useRef('')

  const [formData, setFormData] = useState({
    date: getLocalDate(),
    purchase_time: new Date().toTimeString().slice(0, 5),
    serial_no: '',
    supplier_id: '',
    raw_material_type_id: '',
    vehicle_number: '',
    vehicle_type: 'company',
    transporter_id: '',
    net_weight: '',
    moisture_percentage: '',
    deduction_kg: '',
    quantity_kg: '',
    rate_per_kg: '',
    total_rm_amount: '',
    loading_charges: 0,
    unloading_charges: 0,
    transport_charges: 0,
    other_charges: 0,
    total_amount: '',
    average_cost_per_kg: '',
    katta_parchi_photo: null,
    payment_status: 'Pending',
    remarks: '',
    plot_id: '',
  })

  const [supplierForm, setSupplierForm] = useState({
    name: '',
    mobile: '',
    raw_material_type_id: '',
    rate_offered: '',
    address: '',
    remarks: '',
    location_lat: null,
    location_lng: null,
  })
  const [fetchingLocation, setFetchingLocation] = useState(false)

  const { data: suppliers = [] } = useQuery({
    queryKey: ['suppliers', plant?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('suppliers').select('*').eq('plant_id', plant.id).eq('is_active', true).order('name')
      if (error) throw error
      return data || []
    },
    enabled: !!plant?.id,
    refetchOnMount: 'always',
    staleTime: 0,
  })

  const { data: companyVehicles = [] } = useQuery({
    queryKey: ['companyVehicles', plant?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('vehicles').select('*').eq('plant_id', plant.id).eq('type', 'company').eq('is_active', true).order('number')
      if (error) throw error
      return data || []
    },
    enabled: !!plant?.id,
    refetchOnMount: 'always',
    staleTime: 0,
  })

  const { data: transporters = [] } = useQuery({
    queryKey: ['transporters', plant?.org_id],
    queryFn: async () => {
      const { data, error } = await supabase.from('transporters').select('*').eq('org_id', plant.org_id).eq('is_active', true).order('name')
      if (error) throw error
      return data || []
    },
    enabled: !!plant?.org_id,
    refetchOnMount: 'always',
    staleTime: 0,
  })

  const { data: rawMaterials = [] } = useQuery({
    queryKey: ['rawMaterials', plant?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('raw_material_types').select('*').eq('plant_id', plant.id).eq('is_active', true).order('name')
      if (error) throw error
      return data || []
    },
    enabled: !!plant?.id,
    refetchOnMount: 'always',
    staleTime: 0,
  })

  const { data: storagePlots = [] } = useQuery({
    queryKey: ['storagePlots', plant?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('storage_plots').select('*').eq('plant_id', plant.id).eq('is_active', true).order('is_primary', { ascending: false })
      if (error) throw error
      return data || []
    },
    enabled: !!plant?.id,
  })

  const { data: selectedTransporterVehicles = [] } = useQuery({
    queryKey: ['transporter-vehicles-purchase', formData.transporter_id],
    queryFn: async () => {
      if (!formData.transporter_id) return []
      const { data } = await supabase
        .from('transporter_vehicles')
        .select('*')
        .eq('transporter_id', formData.transporter_id)
        .eq('is_active', true)
        .order('vehicle_number')
      return data || []
    },
    enabled: !!formData.transporter_id,
    refetchOnMount: 'always',
    staleTime: 0,
  })

  const { data: purchaseData, isLoading: loading, isError } = useQuery({
    queryKey: ['purchase', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('raw_material_purchases').select('*, storage_plots(id, name, is_primary, is_active)').eq('id', id).eq('is_deleted', false).single()
      if (error) throw error
      return data
    },
    enabled: !!id && !!plant?.id,
  })

  useEffect(() => {
    if (!purchaseData) return
    setFormData({
      date: purchaseData.date || getLocalDate(),
      purchase_time: purchaseData.purchase_time || '',
      serial_no: purchaseData.serial_no || '',
      supplier_id: purchaseData.supplier_id || '',
      raw_material_type_id: purchaseData.raw_material_type_id || '',
      vehicle_number: purchaseData.vehicle_number || '',
      vehicle_type: (purchaseData.transporter_id || purchaseData.tractor_owner === 'Other owner') ? 'other' : 'company',
      transporter_id: purchaseData.transporter_id || '',
      net_weight: purchaseData.net_weight ?? '',
      moisture_percentage: purchaseData.moisture_percent ?? '',
      deduction_kg: purchaseData.deduction_kg ?? '',
      quantity_kg: purchaseData.quantity_kg ?? '',
      rate_per_kg: purchaseData.rate_per_kg ?? '',
      total_rm_amount: purchaseData.total_rm_amount ?? '',
      loading_charges: purchaseData.loading_expense ?? purchaseData.loading_charges ?? 0,
      unloading_charges: purchaseData.unloading_expense ?? purchaseData.unloading_charges ?? 0,
      transport_charges: purchaseData.transport_expense ?? purchaseData.transport_charges ?? 0,
      other_charges: purchaseData.other_expense ?? 0,
      total_amount: purchaseData.total_amount ?? '',
      average_cost_per_kg: purchaseData.avg_cost_per_kg ?? purchaseData.average_cost_per_kg ?? '',
      katta_parchi_photo: purchaseData.katta_parchi_url || purchaseData.katta_parchi_photo || null,
      payment_status: purchaseData.payment_status || 'Pending',
      remarks: purchaseData.remarks || '',
      plot_id: purchaseData.plot_id || '',
    })
  }, [purchaseData])

  // Apply voice prefill when master data is loaded
  useEffect(() => {
    const prefill = location.state?.prefill
    if (!prefill) return
    if (!rawMaterials.length && !suppliers.length) return // wait for data

    const updated = { ...formData }
    if (prefill.supplier_id) updated.supplier_id = prefill.supplier_id
    if (prefill.raw_material_type_id) updated.raw_material_type_id = prefill.raw_material_type_id
    if (prefill.net_weight) updated.net_weight = String(prefill.net_weight)
    if (prefill.rate_per_kg) updated.rate_per_kg = String(prefill.rate_per_kg)
    if (prefill.vehicle_number) {
      updated.vehicle_number = prefill.vehicle_number
      updated.vehicle_type = prefill.vehicle_type || 'other'
    }
    if (prefill.serial_no) updated.serial_no = normalizePurchaseSerial(prefill.serial_no) || String(prefill.serial_no)
    updateCalculatedFields(updated)
    setFormData(updated)
  }, [location.state?.prefill, rawMaterials.length, suppliers.length]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleFieldChange(field, value) {
    if (field === 'serial_no') setDuplicateHint(null)
    setFormData(prev => {
      const updated = { ...prev, [field]: value }
      updateCalculatedFields(updated)
      return updated
    })
  }

  async function scanKattaParchi(directUrl) {
    const imageUrl = directUrl !== undefined ? directUrl : formData.katta_parchi_photo
    if (!imageUrl) return
    try {
      setScanning(true)
      const { data: result, error } = await supabase.functions.invoke('extract-receipt', {
        body: { imageUrl, type: 'katta_parchi' }
      })

      if (error) {
        showToast('Could not extract data from photo', 'error')
        return
      }

      if (result?.success) {
        // Functional update: auto-scan fires right after upload, before React has
        // re-rendered with the new photo — spreading stale formData here used to
        // wipe katta_parchi_photo (photo "disappeared" after scanning).
        setFormData(prev => {
          const updated = { ...prev }
          if (imageUrl && !updated.katta_parchi_photo) updated.katta_parchi_photo = imageUrl
          if (result.data?.vehicle_number) updated.vehicle_number = result.data.vehicle_number
          if (result.data?.net_weight) updated.net_weight = result.data.net_weight
          if (result.data?.time) updated.purchase_time = result.data.time
          if (result.data?.serial_no) updated.serial_no = normalizePurchaseSerial(result.data.serial_no) || String(result.data.serial_no)
          if (result.data?.date) {
            const parsed = new Date(result.data.date)
            if (!isNaN(parsed.getTime())) updated.date = result.data.date
          }
          updateCalculatedFields(updated)
          return updated
        })
        showToast('Fields auto-filled from photo', 'success')
        if (result.data?.serial_no) {
          checkDuplicateSerial(result.data.serial_no, { toast: true })
        }
      } else {
        showToast('Could not extract data from photo', 'error')
      }
    } catch (err) {
      console.error('Error scanning photo:', err)
      showToast('Could not extract data from photo', 'error')
    } finally {
      setScanning(false)
    }
  }

  function updateCalculatedFields(data) {
    const net = parseFloat(data.net_weight) || 0
    const moisture = parseFloat(data.moisture_percentage) || 0
    const deduction = (net * moisture) / 100
    const finalQty = net - deduction
    const rate = parseFloat(data.rate_per_kg) || 0
    const rmAmount = finalQty * rate
    const loading = parseFloat(data.loading_charges) || 0
    const unloading = parseFloat(data.unloading_charges) || 0
    const transport = parseFloat(data.transport_charges) || 0
    const other = parseFloat(data.other_charges) || 0
    const totalAmount = rmAmount + loading + unloading + transport + other
    const avgCost = finalQty > 0 ? totalAmount / finalQty : 0

    data.deduction_kg = deduction > 0 ? deduction.toFixed(2) : ''
    data.quantity_kg = finalQty > 0 ? finalQty.toFixed(2) : ''
    data.total_rm_amount = rmAmount > 0 ? rmAmount.toFixed(2) : ''
    data.total_amount = totalAmount > 0 ? totalAmount.toFixed(2) : ''
    data.average_cost_per_kg = avgCost > 0 ? avgCost.toFixed(2) : ''
  }

  function fetchSupplierLocation() {
    if (!navigator.geolocation) {
      showToast('Geolocation not supported by your browser', 'error')
      return
    }
    setFetchingLocation(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setSupplierForm(prev => ({
          ...prev,
          location_lat: position.coords.latitude,
          location_lng: position.coords.longitude,
        }))
        setFetchingLocation(false)
        showToast('Location captured', 'success')
      },
      () => {
        setFetchingLocation(false)
        showToast('Failed to get location. Please allow location access.', 'error')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  async function addNewSupplier() {
    try {
      if (!supplierForm.name.trim()) {
        showToast('Supplier name is required', 'error')
        return
      }
      if (!supplierForm.mobile.trim()) {
        showToast('Supplier phone is required', 'error')
        return
      }
      if (!supplierForm.raw_material_type_id) {
        showToast('Raw material type is required', 'error')
        return
      }

      // Map raw_material_type_id to the text name (suppliers table uses text column, NOT uuid)
      const rmName = rawMaterials.find(m => m.id === supplierForm.raw_material_type_id)?.name || ''
      const mobileWithPrefix = '+91' + supplierForm.mobile.replace(/^\+91/, '').trim()
      const supplierData = {
        plant_id: plant?.id,
        org_id: plant?.org_id,
        name: supplierForm.name.trim(),
        mobile: mobileWithPrefix,
        raw_material_type: rmName,
        rate_offered: supplierForm.rate_offered ? parseFloat(supplierForm.rate_offered) : null,
        address: supplierForm.address || null,
        remarks: supplierForm.remarks || null,
        location_lat: supplierForm.location_lat,
        location_lng: supplierForm.location_lng,
        is_active: true,
      }

      const { data, error } = await supabase
        .from('suppliers')
        .insert([supplierData])
        .select()
        .single()

      if (error) throw error

      queryClient.invalidateQueries({ queryKey: ['suppliers', plant?.id] })
      handleFieldChange('supplier_id', data.id)
      if (supplierForm.raw_material_type_id) {
        handleFieldChange('raw_material_type_id', supplierForm.raw_material_type_id)
      }
      setShowAddSupplier(false)
      setSupplierForm({
        name: '',
        mobile: '',
        raw_material_type_id: '',
        rate_offered: '',
        address: '',
        remarks: '',
        location_lat: null,
        location_lng: null,
      })
      showToast('Supplier added successfully', 'success')
    } catch (err) {
      console.error('Error adding supplier:', err)
      showToast('Failed to add supplier', 'error')
    }
  }

  async function addCompanyVehicle() {
    if (!newVehicleNumber.trim()) return
    setAddingVehicle(true)
    try {
      await supabase.from('vehicles').insert([{
        plant_id: plant.id,
        number: newVehicleNumber.trim().toUpperCase(),
        type: 'company',
        vehicle_type: newVehicleType,
        is_active: true,
      }])
      queryClient.invalidateQueries({ queryKey: ['companyVehicles', plant?.id] })
      setNewVehicleNumber('')
      setNewVehicleType('Tractor')
      showToast('Vehicle added', 'success')
    } catch { showToast('Failed to add vehicle', 'error') }
    finally { setAddingVehicle(false) }
  }

  async function deactivateVehicle(vehicleId) {
    try {
      await supabase.from('vehicles').update({ is_active: false }).eq('id', vehicleId)
      queryClient.invalidateQueries({ queryKey: ['companyVehicles', plant?.id] })
      showToast('Vehicle removed', 'success')
    } catch { showToast('Failed to remove vehicle', 'error') }
  }

  function notifyDuplicateSerial(serial, dup) {
    if (dup) setDuplicateHint({ ...dup, serial })
    const extra = dup?.date
      ? ` (${dup.supplier_name || 'purchase'} on ${dup.date})`
      : ' for this plant'
    showToast(
      `Serial No ${serial} is already entered${extra}. This looks like a duplicate.${dup?.id ? ' Tap to open it.' : ''}`,
      'error',
      {
        duration: 8000,
        onClick: dup?.id ? () => navigate(`/purchase/${dup.id}`) : undefined,
      },
    )
  }

  async function findLiveDuplicatePurchase(serial, excludeId) {
    const { data: existing } = await supabase.from('raw_material_purchases')
      .select('id, date, supplier_name, serial_no')
      .eq('plant_id', plant?.id)
      .eq('is_deleted', false)
    return (existing || []).find(row => isLiveDuplicateSerial(row, serial, excludeId)) || null
  }

  async function checkDuplicateSerial(raw, { toast = true } = {}) {
    const serial = normalizePurchaseSerial(raw)
    if (!serial || !plant?.id) {
      setDuplicateHint(null)
      return null
    }
    const dup = await findLiveDuplicatePurchase(serial, id)
    if (!dup) {
      setDuplicateHint(null)
      lastToastedSerialRef.current = ''
      return null
    }
    setDuplicateHint({ ...dup, serial })
    if (toast && lastToastedSerialRef.current !== serial) {
      lastToastedSerialRef.current = serial
      notifyDuplicateSerial(serial, dup)
    }
    return dup
  }

  async function savePurchase() {
    if (saving) return
    try {
      const serial = normalizePurchaseSerial(formData.serial_no)
      if (!serial) {
        showToast('Serial No / Parchi No is required', 'error')
        return
      }
      // Unique per plant on the canonical serial (leading zeros stripped for digit-only values).
      // Ignore soft-deleted rows (same rule as draft PR #81).
      {
        const dup = await findLiveDuplicatePurchase(serial, id)
        if (dup) {
          notifyDuplicateSerial(serial, dup)
          return
        }
      }
      if (!formData.supplier_id || !formData.raw_material_type_id || !formData.net_weight) {
        showToast('Please fill in all required fields', 'error')
        return
      }
      if (!formData.katta_parchi_photo) {
        showToast('Weight bridge photo is mandatory', 'error')
        return
      }

      // Value sanity — block clearly-invalid numbers/dates.
      {
        const net = parseFloat(formData.net_weight)
        const moist = parseFloat(formData.moisture_percentage)
        const rate = parseFloat(formData.rate_per_kg)
        if (!(net > 0)) { showToast('Net weight must be greater than 0', 'error'); return }
        if (formData.moisture_percentage !== '' && (moist < 0 || moist > 100)) { showToast('Moisture % must be between 0 and 100', 'error'); return }
        if (formData.rate_per_kg !== '' && !(rate >= 0)) { showToast('Rate per kg cannot be negative', 'error'); return }
        if (formData.date && formData.date > getLocalDate()) { showToast('Purchase date cannot be in the future', 'error'); return }
        // Warn (allow) on an unusually large load — a truck rarely exceeds ~60 MT.
        if (net > 60000 && !window.confirm(`Net weight is ${Math.round(net).toLocaleString('en-IN')} kg (${(net/1000).toFixed(1)} MT) — that's unusually large. Save anyway?`)) { return }
      }

      setSaving(true)

      // Check if this purchase is for a past shift
      const purchaseDate = formData.date
      const today = getLocalDate()
      if (purchaseDate < today && !id) {
        // This is a new purchase for a past date
        const confirmed = window.confirm(
          `This purchase is for ${purchaseDate} (a past date). It will be linked to the shift report for that period.\n\nContinue saving?`
        )
        if (!confirmed) {
          setSaving(false)
          return
        }
      }

      // Add retroactive marker to remarks if needed
      let remarksText = formData.remarks || ''
      if (purchaseDate < today && !id) {
        remarksText = remarksText + (remarksText ? ' ' : '') + '[Added retroactively]'
      }

      // Get names for text columns (DB has both uuid FK + text columns)
      const rmTypeName = rawMaterials.find(m => m.id === formData.raw_material_type_id)?.name || ''
      const supplierName = suppliers.find(s => s.id === formData.supplier_id)?.name || ''

      // On edit, cascade from the earlier of old vs new datetime so moving a purchase
      // backward still repairs every affected shift. Capture before the write payload
      // shadows the loaded purchaseData from the query.
      const priorCascadePoint = id && purchaseData
        ? { date: purchaseData.date, time: purchaseData.purchase_time }
        : null

      const purchasePayload = {
        plant_id: plant?.id,
        employee_id: employee?.id,
        created_by: employee?.id,
        date: formData.date,
        purchase_time: formData.purchase_time || null,
        serial_no: sanitizeText(serial, 50) || null,
        supplier_id: formData.supplier_id,
        supplier_name: supplierName,
        raw_material_type_id: formData.raw_material_type_id,
        raw_material_type: rmTypeName,
        vehicle_number: sanitizeText(formData.vehicle_number, 20) || null,
        tractor_owner: formData.vehicle_type === 'company' ? 'Company Owned' : 'Other owner',
        transporter_id: formData.vehicle_type === 'other' ? (formData.transporter_id || null) : null,
        net_weight: sanitizeNumber(formData.net_weight),
        moisture_percent: sanitizeNumber(formData.moisture_percentage) || 0,
        deduction_kg: sanitizeNumber(formData.deduction_kg) || 0,
        quantity_kg: sanitizeNumber(formData.quantity_kg) || 0,
        rate_per_kg: sanitizeNumber(formData.rate_per_kg) || 0,
        loading_expense: sanitizeNumber(formData.loading_charges) || 0,
        unloading_expense: sanitizeNumber(formData.unloading_charges) || 0,
        transport_expense: sanitizeNumber(formData.transport_charges) || 0,
        other_expense: sanitizeNumber(formData.other_charges) || 0,
        // total_rm_amount, total_amount, avg_cost_per_kg are GENERATED columns — DB computes them
        katta_parchi_url: formData.katta_parchi_photo,
        payment_status: formData.payment_status,
        remarks: sanitizeText(remarksText, 500) || null,
        plot_id: formData.plot_id || storagePlots.find(p => p.is_primary)?.id || null,
      }

      if (id) {
        const { error } = await supabase
          .from('raw_material_purchases')
          .update(purchasePayload)
          .eq('id', id)

        if (error) {
          if (isPurchaseSerialUniqueViolation(error)) {
            notifyDuplicateSerial(serial, await findLiveDuplicatePurchase(serial, id))
            return
          }
          throw error
        }
      } else {
        const { data: inserted, error } = await supabase
          .from('raw_material_purchases')
          .insert([purchasePayload])
          .select('id')
          .single()

        if (error) {
          if (isPurchaseSerialUniqueViolation(error)) {
            notifyDuplicateSerial(serial, await findLiveDuplicatePurchase(serial, id))
            return
          }
          throw error
        }
        // Notify on new purchase
        const rmName = rawMaterials.find(m => m.id === formData.raw_material_type_id)?.name || 'RM'
        const supName = suppliers.find(s => s.id === formData.supplier_id)?.name || 'Supplier'
        import('../../lib/notifications').then(({ sendNotification }) => {
          sendNotification('purchase_added', {
            material: rmName,
            quantity_kg: formData.quantity_kg || formData.net_weight || '?',
            supplier: supName,
            plant: plant?.name || '',
            purchase_id: inserted?.id,
          })
        }).catch(() => {})
      }

      // Cascade stock through all later shift reports (any month).
      const cascadePoint = earlierCascadePoint(
        priorCascadePoint,
        { date: formData.date, time: formData.purchase_time },
      )
      let cascadeCount = 0
      try {
        if (cascadePoint?.date && plant?.id) {
          const result = await cascadeResyncFrom(plant.id, cascadePoint.date, cascadePoint.time)
          cascadeCount = result.count || 0
        }
      } catch (cascadeErr) {
        console.error('Cascade resync failed:', cascadeErr)
        showToast(
          id
            ? 'Purchase updated, but stock cascade failed — open affected reports and tap Update'
            : 'Purchase saved, but stock cascade failed — open affected reports and tap Update',
          'error',
        )
      }
      if (cascadeCount > 0) {
        showToast(
          `${id ? 'Purchase updated' : 'Purchase saved'} · updated ${cascadeCount} later shift report${cascadeCount === 1 ? '' : 's'}`,
          'success',
        )
      } else {
        showToast(id ? 'Purchase updated successfully' : 'Purchase saved successfully', 'success')
      }

      if (id) queryClient.invalidateQueries({ queryKey: ['purchase', id] })
      if (returnToShift) { navigate('/shift/new', { state: { returnToStep } }); return }
      navigate(id ? `/purchase/${id}` : '/purchase')
    } catch (err) {
      console.error('Error saving purchase:', err)
      if (isPurchaseSerialUniqueViolation(err)) {
        const serial = normalizePurchaseSerial(formData.serial_no) || formData.serial_no
        notifyDuplicateSerial(serial, await findLiveDuplicatePurchase(serial, id))
      } else {
        showToast('Failed to save purchase', 'error')
      }
    } finally {
      setSaving(false)
    }
  }

  if (id && isError) {
    return (
      <div style={{ minHeight: '100vh', background: '#fefae0' }}>
        <PageHeader title="Error" backTo="/purchase" />
        <div style={{ padding: 24, textAlign: 'center', color: '#d32f2f' }}>
          Failed to load purchase. Please go back and try again.
        </div>
      </div>
    )
  }

  if (loading || (id && !purchaseData)) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
        <Loader2 size={40} style={{ color: '#2d6a4f', animation: 'spin 1s linear infinite' }} />
      </div>
    )
  }

  const plotOptions = plotsWithSaved(storagePlots, purchaseData?.storage_plots)

  return (
    <div style={{ minHeight: '100%', background: '#fefae0', paddingBottom: 80 }}>
      <div style={{ position: 'sticky', top: 0, zIndex: 10 }}>
        <PageHeader title={id ? 'Edit Purchase' : 'New Purchase'} subtitle={returnToShift ? 'Add purchase, then back to shift' : 'Raw Material Purchase Entry'} {...(returnToShift ? { onBack: () => navigate('/shift/new', { state: { returnToStep } }) } : { backTo: id ? `/purchase/${id}` : '/purchase' })} />
      </div>

      <div style={{ padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* Weight Bridge Photo — scan first card */}
        <div style={{ background: '#fff', borderRadius: 14, padding: 16, border: '1.5px solid #e5ddd0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <Sparkles size={16} style={{ color: '#2d6a4f' }} />
            <span style={{ fontSize: 13, fontWeight: 700, color: '#2c2c2c' }}>Weight Bridge Photo</span>
            <span style={{ fontSize: 11, color: '#d32f2f' }}>*</span>
          </div>
          <PhotoUpload
            label=""
            required
            value={formData.katta_parchi_photo}
            onChange={async (url) => {
              handleFieldChange('katta_parchi_photo', url)
              if (url) scanKattaParchi(url)
            }}
            folder="purchases"
          />
          <div style={{ fontSize: 10, color: '#d32f2f', marginTop: 4 }}>* Required</div>
          {formData.katta_parchi_photo && (
            <button
              type="button"
              onClick={() => scanKattaParchi()}
              disabled={scanning}
              style={{
                marginTop: 12, width: '100%', padding: '12px 16px',
                background: '#FEF3C7', color: '#92400E',
                border: '1.5px solid #F59E0B', borderRadius: 12,
                fontSize: 14, fontWeight: 600,
                cursor: scanning ? 'not-allowed' : 'pointer',
                opacity: scanning ? 0.6 : 1,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              }}
            >
              <Sparkles size={18} />
              {scanning ? 'Scanning...' : '↻ Re-scan Photo'}
            </button>
          )}
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: 16, border: '1.5px solid #e5ddd0' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>
                Date <span style={{ color: '#d32f2f' }}>*</span>
              </label>
              <input
                type="date"
                value={formData.date}
                onChange={e => handleFieldChange('date', e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Time</label>
              <input
                type="time"
                value={formData.purchase_time}
                onChange={e => handleFieldChange('purchase_time', e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }}
              />
            </div>
          </div>
        </div>

        {plotOptions.length > 0 && (
          <div style={{ background: '#fff', borderRadius: 14, padding: 16, border: '1.5px solid #e5ddd0' }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>
              Unload at plot
            </label>
            <select
              value={formData.plot_id || plotOptions.find(p => p.is_primary)?.id || ''}
              onChange={e => handleFieldChange('plot_id', e.target.value)}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, outline: 'none', background: '#fefae0' }}
            >
              {plotOptions.map(p => (
                <option key={p.id} value={p.id}>{plotLabel(p)}{p.is_active === false ? ' (inactive)' : ''}</option>
              ))}
            </select>
            <div style={{ fontSize: 11, color: '#8a8d7a', marginTop: 6 }}>
              Choose the land parcel where this material was dumped. Transfer to the factory later from Stock.
            </div>
          </div>
        )}

        <div style={{ background: '#fff', borderRadius: 14, padding: 16, border: '1.5px solid #e5ddd0' }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>
            Serial No / Parchi No <span style={{ color: '#d32f2f' }}>*</span>
          </label>
          <input
            type="text"
            placeholder="e.g., 8501"
            value={formData.serial_no}
            onChange={e => handleFieldChange('serial_no', e.target.value)}
            onBlur={() => {
              const canonical = normalizePurchaseSerial(formData.serial_no)
              if (canonical && canonical !== formData.serial_no) handleFieldChange('serial_no', canonical)
              checkDuplicateSerial(canonical || formData.serial_no)
            }}
            style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }}
          />
          {duplicateHint?.id ? (
            <button
              type="button"
              onClick={() => navigate(`/purchase/${duplicateHint.id}`)}
              style={{
                display: 'block', width: '100%', marginTop: 8, padding: '8px 10px',
                background: '#fdecea', border: '1px solid #f5c2c0', borderRadius: 10,
                fontSize: 12, fontWeight: 600, color: '#d32f2f', textAlign: 'left', cursor: 'pointer',
              }}
            >
              Serial No {duplicateHint.serial} is already entered
              {duplicateHint.date ? ` (${duplicateHint.supplier_name || 'purchase'} on ${duplicateHint.date})` : ''}.
              {' '}Tap to open it.
            </button>
          ) : (
            <div style={{ fontSize: 11, color: '#8a8d7a', marginTop: 6 }}>
              Unique per plant. Leading zeros on number-only parchis are ignored (025194 = 25194).
            </div>
          )}
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: 16, border: '1.5px solid #e5ddd0' }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>
            Supplier <span style={{ color: '#d32f2f' }}>*</span>
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <select
              value={formData.supplier_id}
              onChange={e => {
                const supplierId = e.target.value
                const selectedSupplier = suppliers.find(s => s.id === supplierId)
                const updated = { ...formData, supplier_id: supplierId }

                // Auto-fill raw material type from supplier
                if (selectedSupplier?.raw_material_type_id) {
                  updated.raw_material_type_id = selectedSupplier.raw_material_type_id
                } else if (selectedSupplier?.raw_material_type) {
                  const matchingRM = rawMaterials.find(m => m.name === selectedSupplier.raw_material_type)
                  if (matchingRM) {
                    updated.raw_material_type_id = matchingRM.id
                  }
                }

                updateCalculatedFields(updated)
                setFormData(updated)
              }}
              style={{ flex: 1, padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0' }}
            >
              <option value="">Select supplier...</option>
              {suppliers.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <button
              onClick={() => setShowAddSupplier(true)}
              style={{ padding: '10px 12px', background: '#2d6a4f', color: 'white', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 4, border: 'none', cursor: 'pointer' }}
            >
              <Plus size={16} />
            </button>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: 16, border: '1.5px solid #e5ddd0' }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>
            Raw Material Type <span style={{ color: '#d32f2f' }}>*</span>
          </label>
          <select
            value={formData.raw_material_type_id}
            onChange={e => handleFieldChange('raw_material_type_id', e.target.value)}
            style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0' }}
          >
            <option value="">Select type...</option>
            {rawMaterials.map(m => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: 16, border: '1.5px solid #e5ddd0' }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Vehicle Type</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <button
              type="button"
              onClick={() => handleFieldChange('vehicle_type', 'company')}
              style={{
                flex: 1, padding: '10px 12px', borderRadius: 12, fontSize: 13, fontWeight: 600,
                border: '1.5px solid',
                borderColor: formData.vehicle_type === 'company' ? '#2d6a4f' : '#e5ddd0',
                background: formData.vehicle_type === 'company' ? '#e8f0ec' : '#fff',
                color: formData.vehicle_type === 'company' ? '#2d6a4f' : '#595c4a',
                cursor: 'pointer',
              }}
            >
              Company Owned
            </button>
            <button
              type="button"
              onClick={() => handleFieldChange('vehicle_type', 'other')}
              style={{
                flex: 1, padding: '10px 12px', borderRadius: 12, fontSize: 13, fontWeight: 600,
                border: '1.5px solid',
                borderColor: formData.vehicle_type === 'other' ? '#2d6a4f' : '#e5ddd0',
                background: formData.vehicle_type === 'other' ? '#e8f0ec' : '#fff',
                color: formData.vehicle_type === 'other' ? '#2d6a4f' : '#595c4a',
                cursor: 'pointer',
              }}
            >
              Other Vehicle
            </button>
          </div>
          {formData.vehicle_type === 'company' ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#8a8d7a' }}>Vehicle Number</label>
                <button type="button" onClick={() => setShowManageVehicles(true)} style={{ fontSize: 11, color: '#2d6a4f', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>⚙ Manage</button>
              </div>
              {companyVehicles.length > 0 ? (
                <select
                  value={formData.vehicle_number}
                  onChange={e => handleFieldChange('vehicle_number', e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }}
                >
                  <option value="">Select vehicle...</option>
                  {formData.vehicle_number && !companyVehicles.some(v => v.number === formData.vehicle_number) && (
                    <option value={formData.vehicle_number}>{formData.vehicle_number}</option>
                  )}
                  {companyVehicles.map(v => (
                    <option key={v.id} value={v.number}>{v.number}</option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  placeholder="e.g., HR-01-AB-1234"
                  value={formData.vehicle_number}
                  onChange={e => handleFieldChange('vehicle_number', e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }}
                />
              )}
            </>
          ) : transporters.length > 0 ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#8a8d7a' }}>Transporter</label>
                <button type="button" onClick={() => setShowAddTransporter(true)} style={{ background: 'none', border: 'none', color: '#2d6a4f', fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0 }}>+ Add New</button>
              </div>
              <select
                value={formData.transporter_id}
                onChange={e => {
                  const t = transporters.find(tr => tr.id === e.target.value)
                  const updated = { ...formData, transporter_id: e.target.value }
                  if (t?.vehicle_number) updated.vehicle_number = t.vehicle_number
                  updateCalculatedFields(updated)
                  setFormData(updated)
                }}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', marginBottom: 12, boxSizing: 'border-box' }}
              >
                <option value="">Select transporter...</option>
                {transporters.map(t => (
                  <option key={t.id} value={t.id}>{t.name}{t.category ? ` (${t.category})` : ''}</option>
                ))}
              </select>
              {formData.transporter_id && selectedTransporterVehicles.length > 0 && (
                <>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Select Vehicle</label>
                  <select
                    value={formData.vehicle_number}
                    onChange={e => {
                      const updated = { ...formData, vehicle_number: e.target.value }
                      updateCalculatedFields(updated)
                      setFormData(updated)
                    }}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', marginBottom: 12, boxSizing: 'border-box' }}
                  >
                    <option value="">Select vehicle...</option>
                    {selectedTransporterVehicles.map(v => (
                      <option key={v.id} value={v.vehicle_number}>{v.vehicle_number} ({v.vehicle_type}){v.driver_name ? ` — ${v.driver_name}` : ''}</option>
                    ))}
                  </select>
                </>
              )}
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Vehicle Number</label>
              <input type="text" placeholder="e.g., HR-01-AB-1234" value={formData.vehicle_number} onChange={e => handleFieldChange('vehicle_number', e.target.value)} style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }} />
            </>
          ) : (
            <>
              <button type="button" onClick={() => setShowAddTransporter(true)} style={{ width: '100%', padding: '10px 0', background: '#fff', color: '#2d6a4f', border: '1.5px dashed #2d6a4f', borderRadius: 12, fontSize: 13, fontWeight: 700, cursor: 'pointer', marginBottom: 12 }}>+ Add Transporter</button>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Vehicle Number</label>
              <input type="text" placeholder="e.g., HR-01-AB-1234" value={formData.vehicle_number} onChange={e => handleFieldChange('vehicle_number', e.target.value)} style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }} />
            </>
          )}
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: 20, border: '1.5px solid #e5ddd0' }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: '#2c2c2c', marginBottom: 16 }}>Weight Details</h3>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>
              Net Weight (kg) <span style={{ color: '#d32f2f' }}>*</span>
            </label>
            <input
              type="number"
              step="0.01"
              placeholder="Enter net weight"
              value={formData.net_weight}
              onChange={e => handleFieldChange('net_weight', e.target.value)}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0' }}
            />
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: 20, border: '1.5px solid #e5ddd0' }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: '#2c2c2c', marginBottom: 16 }}>Moisture & Deduction</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Moisture %</label>
              <input
                type="number"
                step="0.01"
                value={formData.moisture_percentage}
                onChange={e => handleFieldChange('moisture_percentage', e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Deduction (kg)</label>
              <input
                type="number"
                disabled
                value={formData.deduction_kg}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', background: '#fefae0', opacity: 0.6, cursor: 'not-allowed', boxSizing: 'border-box' }}
              />
              <div style={{ fontSize: 10, color: '#b5b8a8', marginTop: 4 }}>Auto-calculated</div>
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>
              Final Quantity (kg) <span style={{ color: '#d32f2f' }}>*</span>
            </label>
            <input
              type="number"
              disabled
              value={formData.quantity_kg}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', background: '#fefae0', opacity: 0.6, cursor: 'not-allowed', boxSizing: 'border-box' }}
            />
            <div style={{ fontSize: 10, color: '#b5b8a8', marginTop: 4 }}>Auto-calculated · {kgToMtStr(formData.quantity_kg)} MT</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: 20, border: '1.5px solid #e5ddd0' }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: '#2c2c2c', marginBottom: 16 }}>Pricing</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>
                Rate per kg (₹) <span style={{ color: '#d32f2f' }}>*</span>
              </label>
              <input
                type="number"
                step="0.01"
                value={formData.rate_per_kg}
                onChange={e => handleFieldChange('rate_per_kg', e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>RM Amount (₹)</label>
              <input
                type="number"
                disabled
                value={formData.total_rm_amount}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', background: '#fefae0', opacity: 0.6, cursor: 'not-allowed', boxSizing: 'border-box' }}
              />
              <div style={{ fontSize: 10, color: '#b5b8a8', marginTop: 4 }}>Auto-calculated</div>
            </div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: 20, border: '1.5px solid #e5ddd0' }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: '#2c2c2c', marginBottom: 16 }}>Charges</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Loading (₹)</label>
              <input
                type="number"
                step="0.01"
                value={formData.loading_charges}
                onChange={e => handleFieldChange('loading_charges', e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Unloading (₹)</label>
              <input
                type="number"
                step="0.01"
                value={formData.unloading_charges}
                onChange={e => handleFieldChange('unloading_charges', e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }}
              />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Transport (₹)</label>
              <input
                type="number"
                step="0.01"
                value={formData.transport_charges}
                onChange={e => handleFieldChange('transport_charges', e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Other (₹)</label>
              <input
                type="number"
                step="0.01"
                value={formData.other_charges}
                onChange={e => handleFieldChange('other_charges', e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', boxSizing: 'border-box' }}
              />
            </div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: 20, border: '1.5px solid #e5ddd0' }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: '#2c2c2c', marginBottom: 16 }}>Summary</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #e5ddd0' }}>
              <span style={{ fontSize: 13, color: '#595c4a' }}>RM Amount</span>
              <span style={{ fontWeight: 700, color: '#2c2c2c' }}>₹{(parseFloat(formData.total_rm_amount) || 0).toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #e5ddd0' }}>
              <span style={{ fontSize: 13, color: '#595c4a' }}>Total Charges</span>
              <span style={{ fontWeight: 700, color: '#2c2c2c' }}>₹{((parseFloat(formData.loading_charges) || 0) + (parseFloat(formData.unloading_charges) || 0) + (parseFloat(formData.transport_charges) || 0) + (parseFloat(formData.other_charges) || 0)).toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px', background: '#e8f0ec', borderRadius: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: '#2c2c2c' }}>Total Amount</span>
              <span style={{ fontSize: 18, fontWeight: 800, color: '#2d6a4f' }}>₹{(parseFloat(formData.total_amount) || 0).toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0' }}>
              <span style={{ fontSize: 13, color: '#595c4a' }}>Avg Cost per kg</span>
              <span style={{ fontWeight: 700, color: '#2c2c2c' }}>₹{(parseFloat(formData.average_cost_per_kg) || 0).toFixed(2)}</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div style={{ background: '#fff', borderRadius: 14, padding: 16, border: '1.5px solid #e5ddd0' }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>
              Payment Status <span style={{ color: '#d32f2f' }}>*</span>
            </label>
            <select
              value={formData.payment_status}
              onChange={e => handleFieldChange('payment_status', e.target.value)}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0' }}
            >
              <option value="Pending">Pending</option>
              <option value="Paid">Paid</option>
            </select>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: 16, border: '1.5px solid #e5ddd0' }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 8 }}>Remarks</label>
          <textarea
            value={formData.remarks}
            onChange={e => handleFieldChange('remarks', e.target.value)}
            placeholder="Add any additional notes..."
            rows={3}
            style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', resize: 'none' }}
          />
        </div>

        <button
          onClick={savePurchase}
          disabled={saving}
          style={{ width: '100%', padding: '14px 0', borderRadius: 14, background: '#2d6a4f', color: 'white', fontWeight: 700, fontSize: 16, opacity: saving ? 0.5 : 1, cursor: saving ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, border: 'none' }}
        >
          {saving && <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} />}
          {saving ? 'Saving...' : id ? 'Update Purchase' : 'Save Purchase'}
        </button>
      </div>

      <Modal isOpen={showAddSupplier} onClose={() => setShowAddSupplier(false)} title="Add New Supplier">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6 }}>
              Name <span style={{ color: '#d32f2f' }}>*</span>
            </label>
            <input
              type="text"
              placeholder="Supplier name"
              value={supplierForm.name}
              onChange={e => setSupplierForm({ ...supplierForm, name: e.target.value })}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6 }}>
              Phone <span style={{ color: '#d32f2f' }}>*</span>
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 0 }}>
              <span style={{ padding: '10px 8px 10px 12px', background: '#e8f0ec', borderRadius: '12px 0 0 12px', border: '1.5px solid #e5ddd0', borderRight: 'none', fontSize: 14, color: '#2d6a4f', fontWeight: 600 }}>+91</span>
              <input
                type="tel"
                placeholder="10-digit number"
                value={supplierForm.mobile}
                onChange={e => setSupplierForm({ ...supplierForm, mobile: e.target.value })}
                style={{ flex: 1, padding: '10px 12px', borderRadius: '0 12px 12px 0', border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0' }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6 }}>
              Raw Material Type <span style={{ color: '#d32f2f' }}>*</span>
            </label>
            <select
              value={supplierForm.raw_material_type_id}
              onChange={e => setSupplierForm({ ...supplierForm, raw_material_type_id: e.target.value })}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0' }}
            >
              <option value="">Select type...</option>
              {rawMaterials.map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6 }}>Rate Offered (₹/kg)</label>
            <input
              type="number"
              step="0.01"
              placeholder="0.00"
              value={supplierForm.rate_offered}
              onChange={e => setSupplierForm({ ...supplierForm, rate_offered: e.target.value })}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6 }}>Address</label>
            <textarea
              placeholder="Supplier address"
              value={supplierForm.address}
              onChange={e => setSupplierForm({ ...supplierForm, address: e.target.value })}
              rows={2}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', resize: 'none' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6 }}>Remarks</label>
            <textarea
              placeholder="Additional notes"
              value={supplierForm.remarks}
              onChange={e => setSupplierForm({ ...supplierForm, remarks: e.target.value })}
              rows={2}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 14, color: '#2c2c2c', outline: 'none', background: '#fefae0', resize: 'none' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#8a8d7a', marginBottom: 6 }}>Geolocation</label>
            <button
              type="button"
              onClick={fetchSupplierLocation}
              disabled={fetchingLocation}
              style={{
                width: '100%', padding: '10px 12px', borderRadius: 12,
                border: '1.5px solid #e5ddd0', fontSize: 13, fontWeight: 600,
                background: supplierForm.location_lat ? '#e8f0ec' : '#fefae0',
                color: supplierForm.location_lat ? '#2d6a4f' : '#595c4a',
                cursor: fetchingLocation ? 'not-allowed' : 'pointer',
                opacity: fetchingLocation ? 0.6 : 1,
              }}
            >
              {fetchingLocation ? 'Fetching location...' : supplierForm.location_lat ? `Location captured (${supplierForm.location_lat.toFixed(4)}, ${supplierForm.location_lng.toFixed(4)})` : 'Capture Current Location'}
            </button>
          </div>

          <button
            onClick={addNewSupplier}
            style={{ width: '100%', padding: '12px 0', borderRadius: 14, background: '#2d6a4f', color: 'white', fontWeight: 700, border: 'none', cursor: 'pointer' }}
          >
            Add Supplier
          </button>
        </div>
      </Modal>

      <Modal isOpen={showManageVehicles} onClose={() => setShowManageVehicles(false)} title="Manage Company Vehicles">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {companyVehicles.length === 0 ? (
            <p style={{ fontSize: 13, color: '#8a8d7a', textAlign: 'center', margin: 0 }}>No company vehicles added yet</p>
          ) : (
            companyVehicles.map(v => (
              <div key={v.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: '#f9f7f0', borderRadius: 10, border: '1px solid #e5ddd0' }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#2c2c2c' }}>{v.number}{v.vehicle_type ? ` — ${v.vehicle_type}` : ''}</span>
                <button onClick={() => deactivateVehicle(v.id)} style={{ fontSize: 11, color: '#d32f2f', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>Remove</button>
              </div>
            ))
          )}
          <div style={{ borderTop: '1px solid #e5ddd0', paddingTop: 12, display: 'flex', gap: 8 }}>
            <input type="text" placeholder="Vehicle number (e.g., UP70 AB 1234)" value={newVehicleNumber} onChange={e => setNewVehicleNumber(e.target.value)} style={{ flex: 1, padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 13, outline: 'none', background: '#fefae0' }} />
            <select value={newVehicleType} onChange={e => setNewVehicleType(e.target.value)} style={{ padding: '10px 12px', borderRadius: 12, border: '1.5px solid #e5ddd0', fontSize: 13, outline: 'none', background: '#fefae0' }}>
              {['Tractor', 'Truck', 'Hywa', 'Pickup', 'Trolley', 'Other'].map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <button onClick={addCompanyVehicle} disabled={addingVehicle} style={{ padding: '10px 16px', background: '#2d6a4f', color: '#fff', borderRadius: 10, border: 'none', cursor: addingVehicle ? 'not-allowed' : 'pointer', fontSize: 13, fontWeight: 600 }}>
              {addingVehicle ? '...' : 'Add'}
            </button>
          </div>
        </div>
      </Modal>
      <AddTransporterModal
        isOpen={showAddTransporter}
        onClose={() => setShowAddTransporter(false)}
        orgId={plant?.org_id}
        onAdded={t => {
          queryClient.invalidateQueries({ queryKey: ['transporters', plant?.org_id] })
          handleFieldChange('transporter_id', t.id)
        }}
      />

    </div>
  )
}
