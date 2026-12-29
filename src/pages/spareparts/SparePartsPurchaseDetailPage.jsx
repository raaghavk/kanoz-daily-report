import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import PageHeader from '../../components/PageHeader'
import { Loader2, FileText } from 'lucide-react'
import { loadPurchaseBill, billGroupTotal, billLineTotal } from '../../lib/sparePartsPurchases'
import { usageMachineLabel } from '../../lib/machines'

export default function SparePartsPurchaseDetailPage() {
  const { id } = useParams()
  const { plant } = useAuth()
  const [bill, setBill] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!plant?.id || !id) return
    let cancelled = false
    loadPurchaseBill(supabase, { plantId: plant.id, id })
      .then(data => { if (!cancelled) { setBill(data); setError('') } })
      .catch(err => { if (!cancelled) { setError(err?.message || 'Failed to load bill'); setBill(null) } })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [plant?.id, id])

  const fmtDate = d => d ? new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
  const fmtAmt = n => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const card = { background: '#fff', borderRadius: 14, border: '1.5px solid #e5ddd0', padding: 16 }
  const label = { fontSize: 11, fontWeight: 600, color: '#8a8d7a', textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 4 }
  const value = { fontSize: 14, fontWeight: 700, color: '#2c2c2c' }

  if (loading) {
    return (
      <div style={{ minHeight: '100%', background: '#fefae0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Loader2 size={32} style={{ color: '#2d6a4f', animation: 'spin 1s linear infinite' }} />
      </div>
    )
  }

  if (error || !bill) {
    return (
      <div style={{ minHeight: '100%', background: '#fefae0' }}>
        <PageHeader title="Purchase bill" backTo="/spare-parts/purchase-history" />
        <div role="alert" style={{ padding: 20, color: '#b91c1c', fontSize: 14, fontWeight: 600 }}>
          {error || 'Bill not found'}
        </div>
      </div>
    )
  }

  const first = bill.lines[0] || {}
  const billUrl = bill.bill_image_url || first.bill_image_url
  const isPdf = billUrl && String(billUrl).toLowerCase().includes('.pdf')
  const subtotal = bill.lines.reduce((s, r) => s + (Number(r.quantity) || 0) * (Number(r.rate_per_unit) || 0), 0)
  const gstPct = Number(bill.gst_percent || first.gst_percent) || 0
  const gstAmt = bill.lines.reduce((s, r) => s + (Number(r.gst_amount) || ((Number(r.quantity) || 0) * (Number(r.rate_per_unit) || 0) * gstPct / 100)), 0)
  const freight = Number(bill.freight_amount) || 0
  const total = billGroupTotal(bill)
  const warranty = first.warranty_months
    ? `${first.warranty_months} months${first.warranty_expiry_date ? ` · until ${fmtDate(first.warranty_expiry_date)}` : ''}`
    : (first.warranty_expiry_date ? `until ${fmtDate(first.warranty_expiry_date)}` : 'No warranty')

  return (
    <div style={{ minHeight: '100%', background: '#fefae0' }}>
      <PageHeader title="Purchase bill" subtitle={bill.spare_parts_suppliers?.name || 'Spare parts'} backTo="/spare-parts/purchase-history" />

      <div style={{ padding: '16px 20px', paddingBottom: 100, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ ...card, background: '#2d6a4f', color: 'white', border: 'none' }}>
          <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 4 }}>{fmtDate(bill.purchase_date)}</div>
          <div style={{ fontSize: 26, fontWeight: 800 }}>{fmtAmt(total)}</div>
          <div style={{ fontSize: 12, opacity: 0.8, marginTop: 4 }}>
            {bill.lines.length === 1 ? (first.spare_parts?.name || '1 part') : `${bill.lines.length} parts`}
            {gstPct ? ` · GST ${gstPct}%` : ''}
          </div>
        </div>

        <div style={card}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 }}>Bill</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <div style={label}>Supplier</div>
              <div style={value}>{bill.spare_parts_suppliers?.name || '—'}</div>
            </div>
            <div>
              <div style={label}>Date</div>
              <div style={value}>{fmtDate(bill.purchase_date)}</div>
            </div>
            <div>
              <div style={label}>Invoice no.</div>
              <div style={value}>{bill.bill_number || '—'}</div>
            </div>
            <div>
              <div style={label}>Entered by</div>
              <div style={value}>{bill.purchased_by || '—'}</div>
            </div>
          </div>
          {bill.spare_parts_suppliers?.phone && (
            <div style={{ marginTop: 12 }}>
              <div style={label}>Supplier phone</div>
              <div style={value}>{bill.spare_parts_suppliers.phone}</div>
            </div>
          )}
        </div>

        <div style={card}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>Parts</div>
          {bill.lines.map((line, idx) => {
            const machine = usageMachineLabel(line)
            return (
              <div key={line.id || idx} style={{ padding: '12px 0', borderTop: idx > 0 ? '1px solid #f0ebe0' : 'none' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#2c2c2c' }}>{line.spare_parts?.name || '—'}</div>
                    <div style={{ fontSize: 11, color: '#8a8d7a', marginTop: 2 }}>
                      {[line.spare_parts?.brand, line.spare_parts?.part_number].filter(Boolean).join(' · ') || line.spare_parts?.category || ''}
                    </div>
                    <div style={{ fontSize: 12, color: '#595c4a', marginTop: 4 }}>
                      {line.quantity} {line.spare_parts?.unit || ''} × {fmtAmt(line.rate_per_unit)}
                    </div>
                    {machine && <div style={{ fontSize: 11, color: '#2d6a4f', marginTop: 4, fontWeight: 600 }}>Machine: {machine}</div>}
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0, fontSize: 14, fontWeight: 700, color: '#2c2c2c' }}>
                    {fmtAmt(billLineTotal(line))}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div style={card}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>Totals</div>
          <Row label="Subtotal" value={fmtAmt(subtotal)} />
          {gstAmt > 0 && <Row label={`GST (${gstPct}%)`} value={fmtAmt(gstAmt)} />}
          {freight > 0 && <Row label="Freight" value={fmtAmt(freight)} />}
          <Row label="Total" value={fmtAmt(total)} bold />
          <div style={{ marginTop: 12 }}>
            <div style={label}>Warranty</div>
            <div style={value}>{warranty}</div>
          </div>
        </div>

        {billUrl && (
          <div style={card}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>Bill image</div>
            <a href={billUrl} target="_blank" rel="noopener noreferrer"
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: '#e8f0ec', textDecoration: 'none', color: '#2d6a4f', fontWeight: 700, fontSize: 13 }}>
              <FileText size={18} /> {isPdf ? 'View Bill PDF' : 'View Bill Image'}
            </a>
          </div>
        )}

        {first.notes && (
          <div style={card}>
            <div style={label}>Notes</div>
            <div style={{ fontSize: 14, color: '#2c2c2c', whiteSpace: 'pre-wrap' }}>{first.notes}</div>
          </div>
        )}

        <div style={{ fontSize: 11, color: '#8a8d7a', lineHeight: 1.45 }}>
          This bill is view-only. Changing a saved purchase would rewrite stock (purchases minus usage), so edits stay on a future Stock In rather than this screen.
        </div>
      </div>
    </div>
  )
}

function Row({ label, value, bold }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #f0ebe0' }}>
      <span style={{ fontSize: 13, color: bold ? '#2c2c2c' : '#8a8d7a', fontWeight: bold ? 800 : 500 }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: bold ? 800 : 600, color: '#2c2c2c' }}>{value}</span>
    </div>
  )
}
