import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { WORKERS } from '../lib/roles'

const ACTIONS = ['اتصال تليفون', 'رسالة واتساب', 'إيميل', 'زيارة', 'اجتماع', 'تصعيد', 'أخرى']

// سجل متابعة مرتبط بأي سجل: refType = quote | tracker | pay | case
export default function Followups({ refType, refId, label }) {
  const { role, user } = useAuth()
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(null)
  const [f, setF] = useState({ action: '', note: '' })
  const [busy, setBusy] = useState(false)

  async function load() {
    const { data } = await supabase.from('followups').select('*').eq('ref_type', refType).eq('ref_id', refId).order('created_at', { ascending: false })
    setRows(data || [])
  }
  useEffect(() => { if (open && !rows) load() }, [open])

  async function add(e) {
    e.preventDefault(); setBusy(true)
    const { error } = await supabase.from('followups').insert({ ref_type: refType, ref_id: refId, ref_label: label, action: f.action, note: f.note.trim() || null, created_by: user?.id })
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    setF({ action: '', note: '' }); load()
  }
  return (
    <div style={{ marginTop: 8 }}>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(!open)}>{open ? 'إخفاء سجل المتابعة' : 'سجل المتابعة'}</button>
      {open && (
        <div style={{ marginTop: 8 }}>
          {WORKERS.includes(role) && (
            <form onSubmit={add} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              <select required value={f.action} onChange={e => setF({ ...f, action: e.target.value })} style={{ width: 150 }}>
                <option value="">— الإجراء —</option>{ACTIONS.map(a => <option key={a}>{a}</option>)}
              </select>
              <input placeholder="ملاحظة" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} style={{ flex: 1, minWidth: 160 }} />
              <button className="btn btn-primary btn-sm" disabled={busy}>إضافة</button>
            </form>
          )}
          {rows && rows.length === 0 && <div className="muted" style={{ fontSize: 13 }}>مفيش متابعات لسه</div>}
          {(rows || []).map(r => (
            <div key={r.id} style={{ fontSize: 13, marginBottom: 3 }}>
              <span className="muted" dir="ltr">{String(r.created_at).slice(0, 16).replace('T', ' ')}</span> — <b>{r.action}</b>{r.note ? ` — ${r.note}` : ''}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
