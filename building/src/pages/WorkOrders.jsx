import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { prepareFile } from '../lib/media'
import { PHASES } from '../lib/phases'
import { WORKERS, DISPATCH } from '../lib/roles'

const STATUS_LABEL = { open: 'جديد', in_progress: 'شغال', closed: 'مقفول' }
const EMPTY = { contractor_id: '', phase: '', building: '', location: '', scope: '', required_by: '' }

function ymd(d) {
  const z = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`
}

function OrderCard({ wo, contractorName, role, canStaff, onChanged }) {
  const [updates, setUpdates] = useState([])
  const [open, setOpen] = useState(false)
  const [end, setEnd] = useState(wo.expected_end || '')
  const [req, setReq] = useState(wo.required_by || '')
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState(null)
  const [busy, setBusy] = useState(false)
  const today = ymd(new Date())
  const isClosed = wo.status === 'closed'
  const canTouch = !isClosed && (canStaff || role === 'contractor')
  const canDispatch = DISPATCH.includes(role)

  async function loadUpdates() {
    const { data } = await supabase.from('work_order_updates').select('*').eq('wo_id', wo.id).order('update_date', { ascending: false }).order('created_at', { ascending: false })
    setUpdates(data || [])
  }
  useEffect(() => { loadUpdates() }, [wo.id])

  const doneToday = updates.some(u => u.update_date === today)
  const late = !isClosed && !doneToday

  async function saveEnd() {
    if (!end) return
    setBusy(true)
    const { error } = await supabase.rpc('wo_set_end', { p_id: wo.id, p_date: end })
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }

  async function addUpdate(e) {
    e.preventDefault()
    if (!photo) { alert('ارفع صورة'); return }
    setBusy(true)
    try {
      const file = await prepareFile(photo)
      if (file.size > 10 * 1024 * 1024) { alert('أقصى حجم للصورة 10 ميجا'); setBusy(false); return }
      const ext = (file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '').slice(0, 5)
      const path = `${wo.id}-${Date.now()}.${ext}`
      const up = await supabase.storage.from('wo-photos').upload(path, file)
      if (up.error) { alert('خطأ: ' + up.error.message); setBusy(false); return }
      const { data } = supabase.storage.from('wo-photos').getPublicUrl(path)
      const { error } = await supabase.rpc('wo_add_update', { p_id: wo.id, p_note: note, p_photo: data.publicUrl })
      if (error) { alert('خطأ: ' + error.message); setBusy(false); return }
      setNote(''); setPhoto(null)
      await loadUpdates()
      onChanged()
    } catch (err) {
      alert('خطأ: ' + (err.message || err))
    }
    setBusy(false)
  }

  async function saveReq() {
    setBusy(true)
    const { error } = await supabase.rpc('wo_set_required', { p_id: wo.id, p_date: req || null })
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }

  async function setStatus(s) {
    setBusy(true)
    const { error } = await supabase.rpc('wo_set_status', { p_id: wo.id, p_status: s })
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }

  async function remove() {
    if (!confirm('تمسح أمر الشغل ده؟')) return
    const { error } = await supabase.from('work_orders').delete().eq('id', wo.id)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }

  return (
    <div className="card card-pad" style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800 }}>أمر #{wo.wo_no} — {contractorName}</div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {late && <span className="badge postponed">مفيش متابعة النهارده</span>}
          <span className={'badge ' + (isClosed ? 'done' : 'pending')}>{STATUS_LABEL[wo.status]}</span>
        </div>
      </div>
      <div style={{ marginTop: 6 }}>{wo.phase} — مبنى {wo.building} — {wo.location}</div>
      <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>الشغل المطلوب: {wo.scope}</div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
        <span style={{ fontSize: 13 }}>الموعد المطلوب:</span>
        {canDispatch && !isClosed ? (
          <>
            <input type="date" value={req} onChange={e => setReq(e.target.value)} style={{ width: 160 }} />
            <button className="btn btn-ghost btn-sm" disabled={busy || req === (wo.required_by || '')} onClick={saveReq}>حفظ</button>
          </>
        ) : <b>{wo.required_by || 'مش محدد'}</b>}
        {wo.required_by && !isClosed && wo.required_by < today && <span className="badge postponed">عدّى الموعد المطلوب</span>}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
        <span style={{ fontSize: 13 }}>وقت الانتهاء:</span>
        {canTouch ? (
          <>
            <input type="date" value={end} onChange={e => setEnd(e.target.value)} style={{ width: 160 }} />
            <button className="btn btn-ghost btn-sm" disabled={busy || !end || end === wo.expected_end} onClick={saveEnd}>حفظ</button>
          </>
        ) : <b>{wo.expected_end || 'لسه المقاول ما حددش'}</b>}
        {!wo.expected_end && canTouch && <span className="muted" style={{ fontSize: 12 }}>لسه ما اتحددش</span>}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <button className="btn btn-ghost btn-sm" onClick={() => setOpen(!open)}>{open ? 'إخفاء المتابعة' : `المتابعة اليومية (${updates.length})`}</button>
        {canStaff && !isClosed && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => setStatus('closed')}>قفل الأمر</button>}
        {canStaff && isClosed && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setStatus('in_progress')}>إعادة فتح</button>}
        {role === 'admin' && <button className="btn btn-ghost btn-sm" onClick={remove}>حذف</button>}
      </div>

      {open && (
        <div style={{ marginTop: 10 }}>
          {canTouch && (
            <form onSubmit={addUpdate} style={{ borderBottom: '1px solid rgba(var(--fg),.12)', paddingBottom: 10, marginBottom: 10 }}>
              <div className="field"><label>اللي حصل النهارده</label>
                <textarea rows={2} required value={note} onChange={e => setNote(e.target.value)} /></div>
              <div className="field"><label>صورة (إجباري)</label>
                <input type="file" accept="image/*" required onChange={e => setPhoto(e.target.files?.[0] || null)} /></div>
              <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'بيتحفظ...' : 'حفظ المتابعة'}</button>
            </form>
          )}
          {updates.length === 0 && <div className="muted" style={{ fontSize: 13 }}>مفيش متابعات لسه</div>}
          {updates.map(u => (
            <div key={u.id} style={{ display: 'flex', gap: 10, marginBottom: 8, alignItems: 'flex-start' }}>
              <a href={u.photo_url} target="_blank" rel="noreferrer"><img src={u.photo_url} alt="" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }} /></a>
              <div>
                <div className="muted" style={{ fontSize: 12 }} dir="ltr">{u.update_date}</div>
                <div>{u.note}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function WorkOrders() {
  const { role } = useAuth()
  const canStaff = WORKERS.includes(role)
  const [form, setForm] = useState(EMPTY)
  const [contractors, setContractors] = useState([])
  const [buildings, setBuildings] = useState([])
  const [rows, setRows] = useState([])
  const [filter, setFilter] = useState('active')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))
  const cname = id => contractors.find(c => c.id === id)?.name || ''

  async function load() {
    const { data } = await supabase.from('work_orders').select('*').order('created_at', { ascending: false }).limit(300)
    setRows(data || [])
  }
  useEffect(() => {
    load()
    supabase.from('contractors').select('id, name, trade, active').order('name').then(({ data }) => setContractors(data || []))
    supabase.from('ppm_buildings').select('code').order('sort').then(({ data }) => setBuildings((data || []).map(b => b.code)))
  }, [])

  async function submit(e) {
    e.preventDefault()
    setErr('')
    const { data: u } = await supabase.auth.getUser()
    setBusy(true)
    const { error } = await supabase.from('work_orders').insert({
      contractor_id: form.contractor_id, phase: form.phase, building: form.building,
      location: form.location.trim(), scope: form.scope.trim(), required_by: form.required_by || null, created_by: u?.user?.id,
    })
    setBusy(false)
    if (error) { setErr('خطأ: ' + error.message); return }
    setForm(EMPTY); load()
  }

  const shown = rows.filter(r => filter === 'all' ? true : filter === 'closed' ? r.status === 'closed' : r.status !== 'closed')

  return (
    <div>
      {canStaff && (
        <form className="card card-pad" onSubmit={submit} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>أمر شغل جديد</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10 }}>
            <div className="field"><label>المقاول</label>
              <select required value={form.contractor_id} onChange={set('contractor_id')}>
                <option value="">— اختار —</option>
                {contractors.filter(c => c.active).map(c => <option key={c.id} value={c.id}>{c.name}{c.trade ? ` — ${c.trade}` : ''}</option>)}
              </select></div>
            <div className="field"><label>المرحلة</label>
              <select required value={form.phase} onChange={set('phase')}>
                <option value="">— اختار —</option>
                {PHASES.map(p => <option key={p} value={p}>{p}</option>)}
              </select></div>
            <div className="field"><label>رقم العمارة / المبنى</label>
              <select required value={form.building} onChange={set('building')}>
                <option value="">— اختار —</option>
                {buildings.map(b => <option key={b} value={b}>{b}</option>)}
              </select></div>
            <div className="field"><label>الموعد المطلوب للتنفيذ</label>
              <input type="date" value={form.required_by} onChange={set('required_by')} /></div>
            <div className="field"><label>المكان تحديدا</label>
              <input required value={form.location} onChange={set('location')} placeholder="مثال: المدخل الأرضي، اللوبي، الدور 4" /></div>
          </div>
          <div className="field"><label>الشغل المطلوب</label>
            <textarea rows={3} required value={form.scope} onChange={set('scope')} /></div>
          {err && <div style={{ color: 'var(--danger, #e5484d)', marginBottom: 8 }}>{err}</div>}
          <button className="btn btn-primary" disabled={busy}>{busy ? 'بيتحفظ...' : 'إصدار أمر الشغل'}</button>
        </form>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
        <b>أوامر الشغل ({shown.length})</b>
        <select value={filter} onChange={e => setFilter(e.target.value)} style={{ width: 150 }}>
          <option value="active">الشغالة</option>
          <option value="closed">المقفولة</option>
          <option value="all">الكل</option>
        </select>
      </div>
      {shown.length === 0 && <div className="card card-pad muted">مفيش أوامر شغل</div>}
      {shown.map(wo => (
        <OrderCard key={wo.id} wo={wo} contractorName={cname(wo.contractor_id)} role={role} canStaff={canStaff} onChanged={load} />
      ))}
    </div>
  )
}
