import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { PRIORITIES, uploadPhoto, uploadPhotos } from '../lib/bm'
import PhotoPicker, { PhotoStrip, AddPhotos } from '../components/PhotoPicker'
import { PHASES } from '../lib/phases'
import { WORKERS } from '../lib/roles'

const SYSTEMS = ['كهرباء', 'سباكة', 'نجارة', 'دهانات', 'مدني', 'تكييف', 'أسانسير', 'إنذار حريق', 'نظافة', 'أخرى']
const EMPTY = { system: '', priority: '', requester: '', phase: '', building: '', location: '', problem: '', maintenance: '', responsible: '', est_cost: '', expected_end: '' }
const CLOSE_EMPTY = { had_problem: '', solved_by: '', cost: '', note: '', photo: null }

function remaining(due) {
  const ms = new Date(due).getTime() - Date.now()
  const a = Math.abs(ms) / 60000
  const txt = a >= 2880 ? `${Math.floor(a / 1440)} يوم` : a >= 60 ? `${Math.floor(a / 60)} ساعة` : `${Math.max(1, Math.floor(a))} دقيقة`
  return { late: ms < 0, txt }
}

const upload = uploadPhoto

function JobCard({ r, staff, role, canWork, onChanged }) {
  const [closing, setClosing] = useState(false)
  const [cf, setCf] = useState(CLOSE_EMPTY)
  const [busy, setBusy] = useState(false)
  const pr = PRIORITIES[r.priority]
  const closed = r.status === 'closed'
  const resp = staff.find(s => s.id === r.responsible)?.full_name
  const rem = !closed && r.due_at ? remaining(r.due_at) : null
  const metSla = closed && r.due_at ? new Date(r.closed_at) <= new Date(r.due_at) : null

  async function doClose(e) {
    e.preventDefault()
    if (!cf.photo) { alert('ارفع صورة'); return }
    setBusy(true)
    try {
      const url = await upload(cf.photo, `cm-close-${r.id}`)
      const { error } = await supabase.rpc('cm_close', {
        p_id: r.id, p_photo: url, p_had_problem: cf.had_problem === 'yes', p_solved: true,
        p_solved_by: cf.solved_by, p_material_cost: cf.cost === '' ? null : Number(cf.cost), p_note: cf.note,
      })
      if (error) throw error
      setClosing(false); setCf(CLOSE_EMPTY); onChanged()
    } catch (err) { alert('خطأ: ' + (err.message || err)) }
    setBusy(false)
  }
  async function reopen() {
    setBusy(true)
    const { error } = await supabase.rpc('cm_reopen', { p_id: r.id })
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }
  async function remove() {
    if (!confirm('تمسح الطلب ده؟')) return
    const { error } = await supabase.from('cm_requests').delete().eq('id', r.id)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }

  return (
    <div className="card card-pad" style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800 }}>{r.phase} — مبنى {r.building} — {r.location}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {pr && <span className="badge pending">{pr.short}</span>}
          {rem && <span className={'badge ' + (rem.late ? 'postponed' : 'pending')}>{rem.late ? `متأخر ${rem.txt}` : `باقي ${rem.txt}`}</span>}
          {closed && metSla === true && <span className="badge done">اتقفلت في الميعاد</span>}
          {closed && metSla === false && <span className="badge postponed">اتقفلت متأخرة</span>}
          {closed && metSla === null && <span className="badge done">مقفولة</span>}
        </div>
      </div>
      <div style={{ marginTop: 6, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        {(r.photos && r.photos.length ? r.photos : [r.photo_url]).filter(Boolean).length > 1
          ? <PhotoStrip urls={r.photos} size={64} />
          : r.photo_url && <a href={r.photo_url} target="_blank" rel="noreferrer"><img src={r.photo_url} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} /></a>}
        <div>
          {r.system && <div>النظام: {r.system}</div>}
          <div>المشكلة: {r.problem}</div>
          <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>الصيانة المطلوبة: {r.maintenance}</div>
        </div>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
        صاحب الطلب: {r.requester}
        {resp ? ` — المسؤول: ${resp}` : ''}
        {r.est_cost != null ? ` — التكلفة المبدئية: ${Number(r.est_cost).toLocaleString('en-US')}` : ''}
        {r.expected_end ? ` — الانتهاء المتوقع: ${r.expected_end}` : ''}
      </div>
      {closed && (
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
          {r.had_problem ? 'كان فيه مشكلة' : 'مكانش فيه مشكلة'} — اتحلت بـ{r.solved_by === 'material' ? ' خامات' : ' عمالة بس'}
          {r.material_cost_before != null ? ` — الخامات قبل الضريبة: ${Number(r.material_cost_before).toLocaleString('en-US')}، بعد الضريبة: ${Number(r.material_cost_after).toLocaleString('en-US')}` : ''}
          {r.close_note ? ` — ${r.close_note}` : ''}
          {r.close_photo_url && <> — <a href={r.close_photo_url} target="_blank" rel="noreferrer">صورة القفل</a></>}
        </div>
      )}
      {canWork && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          {(r.photos || []).length < 6 && <AddPhotos rpc="cm_add_photos" id={r.id} onDone={onChanged} max={6 - (r.photos || []).length} />}
          {!closed && <button className="btn btn-primary btn-sm" onClick={() => setClosing(!closing)}>{closing ? 'إلغاء' : 'قفل الشغلانة'}</button>}
          {closed && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={reopen}>إعادة فتح</button>}
          {role === 'admin' && <button className="btn btn-ghost btn-sm" onClick={remove}>حذف</button>}
        </div>
      )}
      {closing && (
        <form onSubmit={doClose} style={{ marginTop: 10, borderTop: '1px solid rgba(var(--fg),.12)', paddingTop: 10 }}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>قفل الشغلانة — لازم دليل</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            <div className="field"><label>كان فيه مشكلة؟</label>
              <select required value={cf.had_problem} onChange={e => setCf({ ...cf, had_problem: e.target.value })}>
                <option value="">— اختار —</option><option value="yes">أيوه</option><option value="no">لا</option>
              </select></div>
            <div className="field"><label>اتحلت بإيه؟</label>
              <select required value={cf.solved_by} onChange={e => setCf({ ...cf, solved_by: e.target.value })}>
                <option value="">— اختار —</option><option value="material">خامات</option><option value="manpower">عمالة بس</option>
              </select></div>
            <div className="field"><label>تكلفة الخامات قبل الضريبة</label>
              <input type="number" min="0" step="any" value={cf.cost} onChange={e => setCf({ ...cf, cost: e.target.value })} /></div>
          </div>
          <div className="field"><label>ملاحظة</label><input value={cf.note} onChange={e => setCf({ ...cf, note: e.target.value })} /></div>
          <div className="field"><label>صورة بعد الشغل (إجباري)</label>
            <input type="file" accept="image/*" required onChange={e => setCf({ ...cf, photo: e.target.files?.[0] || null })} /></div>
          <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'بيتحفظ...' : 'تأكيد القفل (اتحلت)'}</button>
        </form>
      )}
    </div>
  )
}

export default function CmRequests() {
  const { role } = useAuth()
  const canWork = WORKERS.includes(role)
  const [form, setForm] = useState(EMPTY)
  const [sugg, setSugg] = useState([])
  const [photos, setPhotos] = useState([])
  const [buildings, setBuildings] = useState([])
  const [staff, setStaff] = useState([])
  const [rows, setRows] = useState([])
  const [fp, setFp] = useState('')
  const [fs, setFs] = useState('active')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  useEffect(() => {
    if (!form || !form.building) { setSugg([]); return }
    supabase.rpc('suggest_assignee', { p_building: form.building }).then(({ data }) => setSugg(data || []))
  }, [form?.building])

  async function load() {
    const { data } = await supabase.from('cm_requests').select('*').order('created_at', { ascending: false }).limit(500)
    setRows(data || [])
  }
  useEffect(() => {
    load()
    supabase.from('ppm_buildings').select('code').order('sort').then(({ data }) => setBuildings((data || []).map(b => b.code)))
    supabase.rpc('staff_list').then(({ data }) => setStaff(data || []))
  }, [])

  async function submit(e) {
    e.preventDefault()
    setErr('')
    if (!photos.length) { setErr('ارفع صورة واحدة على الأقل'); return }
    setBusy(true)
    try {
      const { data: u } = await supabase.auth.getUser()
      const urls = await uploadPhotos(photos, 'cm-open')
      const photo_url = urls[0]
      const { error } = await supabase.from('cm_requests').insert({
        system: form.system || null, priority: form.priority, requester: form.requester.trim(), phase: form.phase, building: form.building,
        location: form.location.trim(), problem: form.problem.trim(), maintenance: form.maintenance.trim(),
        responsible: form.responsible || null, photo_url, photos: urls,
        est_cost: form.est_cost === '' ? null : Number(form.est_cost), expected_end: form.expected_end || null,
        created_by: u?.user?.id,
      })
      if (error) throw error
      setForm(EMPTY); setPhotos([]); e.target.reset(); load()
    } catch (e2) { const m = String(e2.message || e2); setErr('خطأ: ' + m + (/photos/.test(m) ? ' — اتأكد إنك شغلت 30-multi-photos.sql' : '')) }
    setBusy(false)
  }

  const now = Date.now()
  const isLate = r => r.status !== 'closed' && r.due_at && new Date(r.due_at).getTime() < now
  const shown = useMemo(() => rows.filter(r =>
    (!fp || r.priority === fp) &&
    (fs === 'all' ? true : fs === 'closed' ? r.status === 'closed' : fs === 'late' ? isLate(r) : r.status !== 'closed') &&
    (!q || [r.building, r.location, r.problem, r.requester, r.maintenance].some(x => (x || '').includes(q)))
  ), [rows, fp, fs, q])

  const open = rows.filter(r => r.status !== 'closed').length
  const late = rows.filter(isLate).length
  const closedSla = rows.filter(r => r.status === 'closed' && r.due_at)
  const met = closedSla.filter(r => new Date(r.closed_at) <= new Date(r.due_at)).length

  return (
    <div>
      {canWork && (
        <form className="card card-pad" onSubmit={submit} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>شغلانة صيانة تصحيحية جديدة</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10 }}>
            <div className="field"><label>الأولوية (الـ SLA بيتحدد تلقائي)</label>
              <select required value={form.priority} onChange={set('priority')}>
                <option value="">— اختار —</option>
                {Object.entries(PRIORITIES).map(([k, v]) => <option key={k} value={k}>{v.label} — {v.sla}</option>)}
              </select></div>
            <div className="field"><label>صاحب الطلب</label>
              <input required value={form.requester} onChange={set('requester')} /></div>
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
            <div className="field"><label>المكان تحديدا</label>
              <input required value={form.location} onChange={set('location')} placeholder="مثال: المدخل الأرضي، اللوبي، الدور 4" /></div>
            <div className="field"><label>المسؤول عن التنفيذ</label>
              <select required value={form.responsible} onChange={set('responsible')}>
                <option value="">— اختار —</option>
                {staff.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}
              </select>
              {sugg[0] && (
                <div style={{ fontSize: 12, marginTop: 4 }}>
                  {`مقترح: ${sugg[0].name} (${sugg[0].in_rotation ? 'عليه دور المبنى' : 'الأقل حِمل'} — شغل مفتوح ${sugg[0].load}${sugg[0].available ? '' : ' — مش موجود النهارده'})`}
                  {form.responsible !== sugg[0].id && <button type="button" className="btn btn-ghost btn-sm" style={{ marginInlineStart: 6 }} onClick={() => setForm(f => ({ ...f, responsible: sugg[0].id }))}>اختاره</button>}
                </div>
              )}</div>
          </div>
          <div className="field"><label>النظام</label>
            <select value={form.system} onChange={set('system')}><option value="">— اختار —</option>{SYSTEMS.map(x => <option key={x}>{x}</option>)}</select></div>
          <div className="field"><label>المشكلة تحديدا</label>
            <textarea rows={2} required value={form.problem} onChange={set('problem')} /></div>
          <div className="field"><label>الصيانة المطلوبة</label>
            <textarea rows={2} required value={form.maintenance} onChange={set('maintenance')} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10 }}>
            <div className="field"><label>التكلفة المبدئية</label>
              <input type="number" min="0" step="any" value={form.est_cost} onChange={set('est_cost')} /></div>
            <div className="field"><label>وقت الانتهاء المتوقع</label>
              <input type="date" value={form.expected_end} onChange={set('expected_end')} /></div>
          </div>
          <PhotoPicker files={photos} onChange={setPhotos} required label="صور المشكلة" />
          {err && <div style={{ color: 'var(--danger, #e5484d)', marginBottom: 8 }}>{err}</div>}
          <button className="btn btn-primary" disabled={busy}>{busy ? 'بيتحفظ...' : 'فتح الشغلانة'}</button>
        </form>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <span className="badge pending">شغالة: {open}</span>
        <span className="badge postponed">متأخرة: {late}</span>
        <span className="badge done">مقفولة: {rows.length - open}</span>
        {closedSla.length > 0 && <span className="badge done">الالتزام بالـ SLA: {Math.round((met / closedSla.length) * 100)}%</span>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <button className={'btn btn-sm ' + (!fp ? 'btn-primary' : 'btn-ghost')} onClick={() => setFp('')}>الكل</button>
        {Object.entries(PRIORITIES).map(([k, v]) =>
          <button key={k} className={'btn btn-sm ' + (fp === k ? 'btn-primary' : 'btn-ghost')} onClick={() => setFp(k)}>{v.short}</button>)}
        <select value={fs} onChange={e => setFs(e.target.value)} style={{ width: 140 }}>
          <option value="active">الشغالة</option><option value="late">المتأخرة</option>
          <option value="closed">المقفولة</option><option value="all">الكل</option>
        </select>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="بحث: مبنى / مكان / مشكلة" style={{ maxWidth: 240 }} />
      </div>
      {shown.length === 0 && <div className="card card-pad muted">مفيش شغلانات</div>}
      {shown.map(r => <JobCard key={r.id} r={r} staff={staff} role={role} canWork={canWork} onChanged={load} />)}
    </div>
  )
}
