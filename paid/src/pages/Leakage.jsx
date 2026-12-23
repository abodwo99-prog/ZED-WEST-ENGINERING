import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { refOf } from '../lib/orderRef'

const COLS = [
  { key: 'pending_approval', title: 'بانتظار موافقة FM Dispatcher', color: 'var(--amber)' },
  { key: 'new', title: 'جديد — عند Zone Owners', color: 'var(--accent)' },
  { key: 'in_progress', title: 'جاري', color: '#2a9d8f' },
  { key: 'completed', title: 'تم', color: 'var(--good)' },
]
const fmt = d => (d ? new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) : '—')

// شاشة ترتيب طلبات Leakage Compensations حسب الحالة (الأقدم فوق)
export default function Leakage() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')

  useEffect(() => {
    supabase.from('orders')
      .select('id, order_number, order_ref, unit_number, customer_name, leakage_status, leakage_reason, leakage_zone, leakage_requested_at, leakage_decided_at, priority, contractors(name)')
      .not('leakage_status', 'is', null).order('leakage_requested_at', { ascending: true }).limit(1000)
      .then(({ data, error }) => { if (error) alert('خطأ: ' + error.message); setRows(data || []); setLoading(false) })
  }, [])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return rows.filter(r => !t || [r.unit_number, r.customer_name, r.leakage_zone, r.leakage_reason, r.order_ref || String(r.order_number)].some(v => (v || '').toLowerCase().includes(t)))
  }, [rows, q])

  return (
    <div>
      <div className="page-header">
        <div><h1>Leakage Compensations</h1><p>{shown.length} طلب</p></div>
        <input style={{ maxWidth: 260 }} placeholder="بحث: وحدة / عميل / Zone…" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      {loading && <div className="muted">جارِ التحميل…</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 14, alignItems: 'start' }}>
        {COLS.map(c => {
          const items = shown.filter(r => r.leakage_status === c.key)
          return (
            <div key={c.key} className="card card-pad" style={{ borderTop: `3px solid ${c.color}` }}>
              <div className="section-title" style={{ marginTop: 0 }}>{c.title} <span className="badge" style={{ marginInlineStart: 6 }}>{items.length}</span></div>
              {items.length === 0 && <div className="muted" style={{ fontSize: 13 }}>لا يوجد</div>}
              {items.map(r => (
                <Link key={r.id} to={`/orders/${r.id}`} style={{ display: 'block', borderTop: '1px solid var(--line)', padding: '8px 0', color: 'inherit', textDecoration: 'none' }}>
                  <div style={{ fontWeight: 700 }}>{refOf(r)} — وحدة {r.unit_number}</div>
                  <div style={{ fontSize: 13 }}>{r.customer_name}{r.leakage_zone ? ` • ${r.leakage_zone}` : ''}</div>
                  <div className="muted" style={{ fontSize: 12 }}>{r.leakage_reason}</div>
                  <div className="muted" style={{ fontSize: 12 }}>طُلب {fmt(r.leakage_requested_at)}{r.contractors?.name ? ` • ${r.contractors.name}` : ''}</div>
                </Link>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
