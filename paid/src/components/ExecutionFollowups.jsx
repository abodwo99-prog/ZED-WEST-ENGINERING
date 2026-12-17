import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'

// متابعة يومية لـ Provider Dispatcher: الطلبات في التنفيذ — كلّم Provider Admin وسجّل الشغل استكمل ولا لا
export default function ExecutionFollowups() {
  const [rows, setRows] = useState(null)
  const [open, setOpen] = useState(null)
  const [f, setF] = useState({ completed: 'no', next: '', note: '' })
  const [busy, setBusy] = useState(false)

  async function load() {
    const { data } = await supabase.rpc('execution_followups_today')
    setRows(data || [])
  }
  useEffect(() => { load() }, [])
  if (!rows || rows.length === 0) return null
  const pending = rows.filter(r => !r.followed_today).length

  async function save(r) {
    setBusy(true)
    const { error } = await supabase.rpc('log_execution_followup', {
      p_order_id: r.order_id, p_completed: f.completed === 'yes',
      p_next_visit: f.next ? new Date(f.next).toISOString() : null, p_note: f.note || null,
    })
    setBusy(false)
    if (error) return alert('خطأ: ' + error.message)
    setOpen(null); setF({ completed: 'no', next: '', note: '' }); load()
  }

  return (
    <div className="card card-pad" style={{ marginBottom: 16, borderColor: pending ? 'var(--amber)' : undefined }}>
      <div className="section-title" style={{ marginTop: 0 }}>متابعة اليوم — طلبات في التنفيذ {pending > 0 && <span className="badge" style={{ marginInlineStart: 8 }}>{pending} لسه</span>}</div>
      <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>كلّم Provider Admin وتأكد الشغل استكمل ولا لا، وسجّل هيطلعوا الساعة كام للاستكمال حسب الاتفاق مع العميل.</div>
      {rows.map(r => (
        <div key={r.order_id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div>
              <Link to={`/orders/${r.order_id}`} style={{ fontWeight: 700 }}>طلب #{r.order_number}</Link> — وحدة {r.unit_number} — {r.customer_name}
              {r.last_update && <div className="muted" style={{ fontSize: 12 }}>آخر تحديث: {r.last_update}</div>}
            </div>
            {r.followed_today
              ? <span style={{ color: 'var(--good)', fontWeight: 700 }}>✅ اتتابع {r.work_completed ? '— الشغل استكمل' : r.next_visit_at ? '— الطلوع ' + new Date(r.next_visit_at).toLocaleString('ar-EG') : ''}</span>
              : <button className="btn btn-primary btn-sm" onClick={() => { setOpen(open === r.order_id ? null : r.order_id); setF({ completed: 'no', next: '', note: '' }) }}>📞 سجّل المتابعة</button>}
          </div>
          {open === r.order_id && (
            <div style={{ marginTop: 10, display: 'grid', gap: 8, maxWidth: 520 }}>
              <label style={{ display: 'flex', gap: 14 }}>
                <span><input type="radio" style={{ width: 'auto' }} checked={f.completed === 'no'} onChange={() => setF({ ...f, completed: 'no' })} /> الشغل لسه مكمّلش</span>
                <span><input type="radio" style={{ width: 'auto' }} checked={f.completed === 'yes'} onChange={() => setF({ ...f, completed: 'yes' })} /> الشغل استكمل</span>
              </label>
              {f.completed === 'no' && <div className="field"><label>هيطلعوا للاستكمال إمتى؟</label><input type="datetime-local" value={f.next} onChange={e => setF({ ...f, next: e.target.value })} /></div>}
              <div className="field"><label>ملاحظة</label><input value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
              <div><button className="btn btn-primary btn-sm" disabled={busy || (f.completed === 'no' && !f.next)} onClick={() => save(r)}>حفظ</button></div>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
