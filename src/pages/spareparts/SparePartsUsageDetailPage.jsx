import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import PageHeader from '../../components/PageHeader'
import { Loader2 } from 'lucide-react'
import { usageMachineLabel } from '../../lib/machines'

export default function SparePartsUsageDetailPage() {
  const { id } = useParams()
  const { plant } = useAuth()
  const [row, setRow] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!plant?.id || !id) return
    let cancelled = false
    supabase.from('spare_parts_usage')
      .select('*, spare_parts(name, unit, brand, category)')
      .eq('plant_id', plant.id)
      .eq('id', id)
      .maybeSingle()
      .then(async ({ data, error: err }) => {
        if (cancelled) return
        if (err) { setError(err.message); setRow(null); return }
        let next = data
        if (data?.machine_id) {
          const m = await supabase.from('machines').select('name').eq('id', data.machine_id).maybeSingle()
          if (cancelled) return
          if (m.data?.name) next = { ...data, machines: { name: m.data.name } }
        }
        setRow(next)
        setError('')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [plant?.id, id])

  const fmtDate = d => d ? new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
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

  if (error || !row) {
    return (
      <div style={{ minHeight: '100%', background: '#fefae0' }}>
        <PageHeader title="Usage" backTo="/spare-parts/usage-history" />
        <div role="alert" style={{ padding: 20, color: '#b91c1c', fontSize: 14, fontWeight: 600 }}>
          {error || 'Usage record not found'}
        </div>
      </div>
    )
  }

  const machine = usageMachineLabel(row)

  return (
    <div style={{ minHeight: '100%', background: '#fefae0' }}>
      <PageHeader title="Usage" subtitle={row.spare_parts?.name || 'Part used'} backTo="/spare-parts/usage-history" />
      <div style={{ padding: '16px 20px', paddingBottom: 100, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ ...card, background: '#d97706', color: 'white', border: 'none' }}>
          <div style={{ fontSize: 12, opacity: 0.85, marginBottom: 4 }}>{fmtDate(row.usage_date)}</div>
          <div style={{ fontSize: 26, fontWeight: 800 }}>{row.quantity} {row.spare_parts?.unit || ''}</div>
          <div style={{ fontSize: 13, opacity: 0.9, marginTop: 4 }}>{row.spare_parts?.name || '—'}</div>
        </div>
        <div style={card}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <div style={label}>Part</div>
              <div style={value}>{row.spare_parts?.name || '—'}</div>
            </div>
            <div>
              <div style={label}>Quantity</div>
              <div style={value}>{row.quantity} {row.spare_parts?.unit || ''}</div>
            </div>
            <div>
              <div style={label}>Machine / Equipment</div>
              <div style={value}>{machine || '—'}</div>
            </div>
            <div>
              <div style={label}>Purpose</div>
              <div style={value}>{row.purpose || '—'}</div>
            </div>
            <div>
              <div style={label}>Date</div>
              <div style={value}>{fmtDate(row.usage_date)}</div>
            </div>
            <div>
              <div style={label}>Issued To</div>
              <div style={value}>{row.issued_to || '—'}</div>
            </div>
          </div>
        </div>
        {row.notes && (
          <div style={card}>
            <div style={label}>Notes</div>
            <div style={{ fontSize: 14, color: '#2c2c2c', whiteSpace: 'pre-wrap' }}>{row.notes}</div>
          </div>
        )}
      </div>
    </div>
  )
}
