import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { WORKERS } from '../lib/roles'

export default function Todo() {
  const { role, user } = useAuth()
  const canWork = WORKERS.includes(role)
  const [rows, setRows] = useState([])
  const [staff, setStaff] = useState([])
  const [f, setF] = useState({ title: '', note: '', owner: '', due_date: '' })
  const [show, setShow] = useState('open')
  const [busy, setBusy] = useState(false)
  async function load() {
    const { data } = await supabase.from('todos').select('*').order('created_at', { ascending: false }).limit(300)
    setRows(data || [])
  }
  useEffect(() => { load(); supabase.rpc('staff_list').then(({ data }) => setStaff(data || [])) }, [])
  const today = new Date().toISOString().slice(0, 10)
  async function add(e) {
    e.preventDefault(); setBusy(true)
    const { error } = await supabase.from('todos').insert({ title: f.title.trim(), note: f.note.trim() || null, owner: f.owner || null, due_date: f.due_date || null, created_by: user?.id })
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    setF({ title: '', note: '', owner: '', due_date: '' }); load()
  }
  async function toggle(t) {
    const done = t.status !== 'done'
    const { error } = await supabase.from('todos').update({ status: done ? 'done' : 'open', done_at: done ? new Date().toISOString() : null }).eq('id', t.id)
    if (error) { alert('خطأ: ' + error.message); return }
    load()
  }
  async function remove(t) {
    if (!confirm('تمسح المهمة؟')) return
    const { error } = await supabase.from('todos').delete().eq('id', t.id)
    if (error) { alert('خطأ: ' + error.message); return }
    load()
  }
  const shown = rows.filter(r => show === 'all' || r.status === show)
  return (
    <div>
      {canWork && (
        <form className="card card-pad" onSubmit={add} style={{ marginBottom: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            <div className="field"><label>المهمة</label><input required value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></div>
            <div className="field"><label>المسؤول</label><select value={f.owner} onChange={e => setF({ ...f, owner: e.target.value })}><option value="">— اختار —</option>{staff.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></div>
            <div className="field"><label>الميعاد</label><input type="date" value={f.due_date} onChange={e => setF({ ...f, due_date: e.target.value })} /></div>
          </div>
          <div className="field"><label>ملاحظة</label><input value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
          <button className="btn btn-primary btn-sm" disabled={busy}>إضافة مهمة</button>
        </form>
      )}
      <select value={show} onChange={e => setShow(e.target.value)} style={{ width: 150, marginBottom: 10 }}><option value="open">المفتوحة</option><option value="done">المنتهية</option><option value="all">الكل</option></select>
      {shown.length === 0 && <div className="card card-pad muted">مفيش مهام</div>}
      {shown.map(t => (
        <div key={t.id} className="card card-pad" style={{ marginBottom: 6, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="checkbox" checked={t.status === 'done'} disabled={!canWork} onChange={() => toggle(t)} />
          <div style={{ flex: 1 }}>
            <div style={{ textDecoration: t.status === 'done' ? 'line-through' : 'none', fontWeight: 700 }}>{t.title}</div>
            <div className="muted" style={{ fontSize: 12 }}>{[staff.find(s => s.id === t.owner)?.full_name, t.due_date && `الميعاد: ${t.due_date}`, t.note].filter(Boolean).join(' — ')}</div>
          </div>
          {t.status === 'open' && t.due_date && t.due_date < today && <span className="badge postponed">متأخرة</span>}
          {(role === 'admin' || t.created_by === user?.id) && <button className="btn btn-ghost btn-sm" onClick={() => remove(t)}>حذف</button>}
        </div>
      ))}
    </div>
  )
}
