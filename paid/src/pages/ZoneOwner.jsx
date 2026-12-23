import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { refOf } from '../lib/orderRef'

// شاشة Zone Owner: شغلي — طلبات Leakage المعتمدة، مع تحديث الحالة وإقفالها
export default function ZoneOwner() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    supabase.from('orders')
      .select('id, order_number, order_ref, unit_number, customer_name, customer_phone, leakage_status, leakage_reason, leakage_zone, leakage_decided_at, problem_description')
      .in('leakage_status', ['new', 'in_progress']).order('leakage_decided_at', { ascending: true })
      .then(({ data, error }) => { if (error) alert('خطأ: ' + error.message); setRows(data || []); setLoading(false) })
  }, [reload])

  async function send(r, status) {
    setBusy(true)
    const { error } = await supabase.rpc('leakage_update', { p_order_id: r.id, p_status: status, p_note: note || null })
    setBusy(false)
    if (error) return alert('خطأ: ' + error.message)
    setOpen(null); setNote(''); setReload(n => n + 1)
  }

  return (
    <div>
      <div className="page-header"><div><h1>شاشة Zone Owner</h1><p>{rows.length} طلب Leakage شغال</p></div></div>
      {loading && <div className="muted">جارِ التحميل…</div>}
      {!loading && rows.length === 0 && <div className="card card-pad muted">مفيش طلبات Leakage دلوقتي.</div>}
      {rows.map(r => (
        <div key={r.id} className="card card-pad" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <Link to={`/orders/${r.id}`} style={{ fontWeight: 800 }}>طلب {refOf(r)} — وحدة {r.unit_number}</Link>
              <div>{r.customer_name}{r.customer_phone ? ` — ${r.customer_phone}` : ''}{r.leakage_zone ? ` • Zone: ${r.leakage_zone}` : ''}</div>
              <div className="muted" style={{ fontSize: 13 }}>{r.leakage_reason}</div>
            </div>
            <div><span className="badge">{r.leakage_status === 'new' ? 'جديد' : 'جاري'}</span></div>
          </div>
          {open === r.id
            ? <div style={{ marginTop: 10, display: 'grid', gap: 8, maxWidth: 520 }}>
                <div className="field"><label>تحديث الشغل (مطلوب للتحديث)</label><textarea rows={2} value={note} onChange={e => setNote(e.target.value)} /></div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn btn-ghost btn-sm" disabled={busy || !note.trim()} onClick={() => send(r, 'in_progress')}>إضافة تحديث — جاري</button>
                  <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => send(r, 'completed')}>تم — إقفال الطلب</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => { setOpen(null); setNote('') }}>إلغاء</button>
                </div>
              </div>
            : <button className="btn btn-primary btn-sm" style={{ marginTop: 10 }} onClick={() => setOpen(r.id)}>تحديث / إقفال</button>}
        </div>
      ))}
    </div>
  )
}
