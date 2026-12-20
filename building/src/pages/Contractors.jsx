import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { CONTRACTOR_MANAGERS } from '../lib/roles'

const EMPTY = { name: '', trade: '', phone: '', user_id: '' }

export default function Contractors() {
  const { role } = useAuth()
  const isAdmin = role === 'admin'
  const canManage = CONTRACTOR_MANAGERS.includes(role)
  const [rows, setRows] = useState([])
  const [users, setUsers] = useState([])
  const [form, setForm] = useState(EMPTY)
  const [editId, setEditId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  async function load() {
    const { data } = await supabase.from('contractors').select('*').order('created_at', { ascending: false })
    setRows(data || [])
  }
  useEffect(() => {
    load()
    if (isAdmin) supabase.from('profiles').select('id, full_name, email').eq('role', 'contractor').order('full_name').then(({ data }) => setUsers(data || []))
  }, [isAdmin])

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    const body = { name: form.name.trim(), trade: form.trade.trim() || null, phone: form.phone.trim() || null }
    if (isAdmin) body.user_id = form.user_id || null   // ربط الحساب للمدير بس (غيره ميقدرش يشوف الحسابات)
    const q = editId ? supabase.from('contractors').update(body).eq('id', editId) : supabase.from('contractors').insert(body)
    const { error } = await q
    setBusy(false)
    if (error) { setErr('خطأ: ' + (error.message.includes('unique') ? 'الحساب ده مربوط بمقاول تاني' : error.message)); return }
    setForm(EMPTY); setEditId(null); load()
  }

  function edit(c) {
    setEditId(c.id)
    setForm({ name: c.name, trade: c.trade || '', phone: c.phone || '', user_id: c.user_id || '' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function toggle(c) {
    const { error } = await supabase.from('contractors').update({ active: !c.active }).eq('id', c.id)
    if (error) { alert('خطأ: ' + error.message); return }
    load()
  }

  async function remove(c) {
    if (!confirm('تمسح المقاول ده؟')) return
    const { error } = await supabase.from('contractors').delete().eq('id', c.id)
    if (error) { alert('مينفعش يتمسح لو عليه أوامر شغل. اوقفه بدل المسح.'); return }
    load()
  }

  const userName = id => { const u = users.find(x => x.id === id); return u ? (u.full_name || u.email) : '' }

  return (
    <div>
      <div className="page-header"><div><h1>المقاولين</h1><p>المقاولين وطبيعة أعمالهم</p></div></div>
      {canManage && (
        <form className="card card-pad" onSubmit={submit} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>{editId ? 'تعديل مقاول' : 'إضافة مقاول'}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10 }}>
            <div className="field"><label>اسم المقاول</label><input required value={form.name} onChange={set('name')} /></div>
            <div className="field"><label>طبيعة الأعمال</label><input value={form.trade} onChange={set('trade')} placeholder="مثال: سباكة، كهرباء، دهانات" /></div>
            <div className="field"><label>رقم الهاتف</label><input value={form.phone} onChange={set('phone')} /></div>
            {isAdmin && (
              <div className="field"><label>حساب الدخول (دور مقاول)</label>
                <select value={form.user_id} onChange={set('user_id')}>
                  <option value="">— بدون حساب —</option>
                  {users.map(u => <option key={u.id} value={u.id}>{u.full_name || u.email}</option>)}
                </select></div>
            )}
          </div>
          {err && <div style={{ color: 'var(--danger, #e5484d)', marginBottom: 8 }}>{err}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-primary" disabled={busy}>{busy ? 'بيتحفظ...' : 'حفظ'}</button>
            {editId && <button type="button" className="btn btn-ghost" onClick={() => { setEditId(null); setForm(EMPTY) }}>إلغاء</button>}
          </div>
        </form>
      )}
      {rows.length === 0 && <div className="card card-pad muted">لسه مفيش مقاولين</div>}
      {rows.map(c => (
        <div key={c.id} className="card card-pad" style={{ marginBottom: 8, opacity: c.active ? 1 : 0.55 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 800 }}>{c.name}{!c.active && ' (موقوف)'}</div>
              <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                {c.trade || 'بدون تحديد طبيعة الأعمال'}{c.phone ? ` — ${c.phone}` : ''}
                {isAdmin && (c.user_id ? ` — الحساب: ${userName(c.user_id)}` : ' — بدون حساب دخول')}
              </div>
            </div>
            {canManage && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => edit(c)}>تعديل</button>
                <button className="btn btn-ghost btn-sm" onClick={() => toggle(c)}>{c.active ? 'إيقاف' : 'تفعيل'}</button>
                <button className="btn btn-ghost btn-sm" onClick={() => remove(c)}>حذف</button>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
