import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'

const PHASES = ['المرحلة الأولى', 'المرحلة الثانية', 'المرحلة الثالثة', 'المرحلة الرابعة']
const EMPTY = { requester: '', phase: '', building: '', location: '', problem: '', maintenance: '', est_cost: '', expected_end: '' }

export default function CmRequests() {
  const { profile, role } = useAuth()
  const isAdmin = role === 'admin'
  const canWork = profile?.role !== 'viewer'
  const [form, setForm] = useState(EMPTY)
  const [buildings, setBuildings] = useState([])
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  async function load() {
    const { data } = await supabase.from('cm_requests').select('*').order('created_at', { ascending: false }).limit(200)
    setRows(data || [])
  }
  useEffect(() => {
    load()
    supabase.from('ppm_buildings').select('code').order('sort').then(({ data }) => setBuildings((data || []).map(b => b.code)))
  }, [])

  async function submit(e) {
    e.preventDefault()
    setErr('')
    const { data: u } = await supabase.auth.getUser()
    setBusy(true)
    const { error } = await supabase.from('cm_requests').insert({
      requester: form.requester.trim(),
      phase: form.phase,
      building: form.building,
      location: form.location.trim(),
      problem: form.problem.trim(),
      maintenance: form.maintenance.trim(),
      est_cost: form.est_cost === '' ? null : Number(form.est_cost),
      expected_end: form.expected_end || null,
      created_by: u?.user?.id,
    })
    setBusy(false)
    if (error) { setErr('خطأ: ' + error.message); return }
    setForm(EMPTY)
    load()
  }

  async function remove(id) {
    if (!confirm('تمسح الطلب ده؟')) return
    const { error } = await supabase.from('cm_requests').delete().eq('id', id)
    if (error) { alert('خطأ: ' + error.message); return }
    load()
  }

  return (
    <div>
      {canWork && (
        <form className="card card-pad" onSubmit={submit} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>طلب صيانة تصحيحية جديد</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10 }}>
            <div className="field"><label>صاحب الطلب</label>
              <input className="input" required value={form.requester} onChange={set('requester')} /></div>
            <div className="field"><label>المرحلة</label>
              <select className="input" required value={form.phase} onChange={set('phase')}>
                <option value="">— اختار —</option>
                {PHASES.map(p => <option key={p} value={p}>{p}</option>)}
              </select></div>
            <div className="field"><label>رقم العمارة / المبنى</label>
              <select className="input" required value={form.building} onChange={set('building')}>
                <option value="">— اختار —</option>
                {buildings.map(b => <option key={b} value={b}>{b}</option>)}
              </select></div>
            <div className="field"><label>المكان تحديدا</label>
              <input className="input" required value={form.location} onChange={set('location')} placeholder="مثال: المدخل الأرضي، اللوبي، الدور 4" /></div>
          </div>
          <div className="field"><label>المشكلة تحديدا</label>
            <textarea className="input" rows={2} required value={form.problem} onChange={set('problem')} /></div>
          <div className="field"><label>الصيانة المطلوبة</label>
            <textarea className="input" rows={2} required value={form.maintenance} onChange={set('maintenance')} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10 }}>
            <div className="field"><label>التكلفة المبدئية</label>
              <input className="input" type="number" min="0" step="any" value={form.est_cost} onChange={set('est_cost')} /></div>
            <div className="field"><label>وقت الانتهاء المتوقع</label>
              <input className="input" type="date" value={form.expected_end} onChange={set('expected_end')} /></div>
          </div>
          {err && <div style={{ color: 'var(--danger, #e5484d)', marginBottom: 8 }}>{err}</div>}
          <button className="btn btn-primary" disabled={busy}>{busy ? 'بيتحفظ...' : 'حفظ الطلب'}</button>
        </form>
      )}

      <div style={{ fontWeight: 800, margin: '4px 0 8px' }}>الطلبات المسجلة ({rows.length})</div>
      {rows.length === 0 && <div className="card card-pad muted">لسه مفيش طلبات</div>}
      {rows.map(r => (
        <div key={r.id} className="card card-pad" style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ fontWeight: 800 }}>{r.phase} — مبنى {r.building} — {r.location}</div>
            {(isAdmin || r.created_by === profile?.id) && canWork &&
              <button className="btn btn-ghost btn-sm" onClick={() => remove(r.id)}>حذف</button>}
          </div>
          <div style={{ marginTop: 6 }}>المشكلة: {r.problem}</div>
          <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>الصيانة المطلوبة: {r.maintenance}</div>
          <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
            صاحب الطلب: {r.requester}
            {r.est_cost != null ? ` — التكلفة المبدئية: ${Number(r.est_cost).toLocaleString('en-US')}` : ''}
            {r.expected_end ? ` — الانتهاء المتوقع: ${r.expected_end}` : ''}
          </div>
        </div>
      ))}
    </div>
  )
}
