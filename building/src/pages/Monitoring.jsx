import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { PHASES } from '../lib/phases'
import { WORKERS } from '../lib/roles'
import { PRIORITIES, FLOORS, uploadPhoto, cairoToday, addDays, weekStart } from '../lib/bm'

const CHECKS = [
  'تسريب', 'حساس حركة الطرقة', 'إضاءة مكنيزم السلم', 'سبوت لايت', 'مفتاح / زرار', 'قطع كهرباء',
  'فصل كهرباء الدور / السلم', 'فحص لوحة SMDB', 'فحص الأسانسير', 'لافتة السلم الخدمي', 'لافتة سلم الطوارئ',
  'لافتات أرقام الوحدات', 'انسداد مجرى الزبالة / الريفيوج', 'لافتة غرفة الميكانيكا', 'داخل غرفة الميكانيكا',
  'لافتة غرفة التليكوم', 'قفل وغلق الأبواب', 'باب المدخل / الانتركم', 'مدني البيزمنت',
  'السطح / الواجهة / قفص التكييف', 'إضاءة الطوارئ / لافتة الخروج', 'إضاءة البلازا / الخارجية', 'زجاج مكسور',
]
const ATT = { present: 'حاضر', absent: 'غائب', leave: 'إجازة' }

// ───────── المرور ─────────
function Walk() {
  const { profile, user } = useAuth()
  const [buildings, setBuildings] = useState([])
  const [staff, setStaff] = useState([])
  const [today, setToday] = useState([])
  const [f, setF] = useState({ phase: '', building: '', floor: '', responsible: '', comment: '' })
  const [okItems, setOkItems] = useState({})
  const [faults, setFaults] = useState({})   // item -> { priority, description, photo }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const td = cairoToday()

  async function loadToday() {
    const { data } = await supabase.from('walk_rounds').select('*').eq('walk_date', td).order('created_at', { ascending: false })
    setToday(data || [])
  }
  useEffect(() => {
    loadToday()
    supabase.from('ppm_buildings').select('code').order('sort').then(({ data }) => setBuildings((data || []).map(b => b.code)))
    supabase.rpc('staff_list').then(({ data }) => setStaff(data || []))
  }, [])
  useEffect(() => {
    if (!user?.id) return
    setF(x => ({ ...x, responsible: x.responsible || user.id }))
    supabase.from('rotation').select('building').eq('week_start', weekStart(td)).eq('user_id', user.id).maybeSingle()
      .then(({ data }) => { if (data?.building) setF(x => ({ ...x, building: x.building || data.building })) })
  }, [user?.id])

  const walked = useMemo(() => new Set(today.map(r => r.building)), [today])
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const toggle = item => setFaults(p => {
    const n = { ...p }
    if (n[item]) delete n[item]; else n[item] = { priority: '', description: '', photo: null }
    return n
  })
  const upd = (item, k, v) => setFaults(p => ({ ...p, [item]: { ...p[item], [k]: v } }))

  async function submit(e) {
    e.preventDefault()
    setErr('')
    const list = Object.entries(faults)
    const unchecked = CHECKS.filter(c => !faults[c] && !okItems[c])
    if (unchecked.length) { setErr(`لسه ما اتفحصش: ${unchecked.join('، ')} — اضغط OK أو عطل على كل بند`); return }
    for (const [item, d] of list) {
      if (!d.priority || !d.description.trim() || !d.photo) { setErr(`كمّل بيانات العطل: ${item} (الأولوية + الوصف + صورة)`); return }
    }
    setBusy(true)
    try {
      const out = []
      for (const [item, d] of list) out.push({ item, priority: d.priority, description: d.description.trim(), photo: await uploadPhoto(d.photo, 'walk') })
      const { error } = await supabase.rpc('walk_submit', {
        p_phase: f.phase, p_building: f.building, p_floor: f.floor, p_responsible: f.responsible || null,
        p_total: CHECKS.length, p_comment: f.comment, p_faults: out,
      })
      if (error) throw error
      setFaults({}); setOkItems({}); setF(x => ({ ...x, floor: '', comment: '' }))
      loadToday()
    } catch (e2) { setErr('خطأ: ' + (e2.message || e2)) }
    setBusy(false)
  }

  return (
    <div>
      <div className="card card-pad" style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 800, marginBottom: 6 }}>اتمرّ النهارده على {walked.size} من {buildings.length} مبنى</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {buildings.map(b => <span key={b} className={'badge ' + (walked.has(b) ? 'done' : 'pending')}>{b}</span>)}
        </div>
      </div>

      {WORKERS.includes(profile?.role) && (
        <form className="card card-pad" onSubmit={submit} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>جولة مرور جديدة</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            <div className="field"><label>المرحلة</label>
              <select value={f.phase} onChange={set('phase')}><option value="">— اختار —</option>{PHASES.map(p => <option key={p} value={p}>{p}</option>)}</select></div>
            <div className="field"><label>رقم العمارة / المبنى</label>
              <select required value={f.building} onChange={set('building')}><option value="">— اختار —</option>{buildings.map(b => <option key={b} value={b}>{b}</option>)}</select></div>
            <div className="field"><label>الطابق</label>
              <select required value={f.floor} onChange={set('floor')}><option value="">— اختار —</option>{FLOORS.map(x => <option key={x} value={x}>{x}</option>)}</select></div>
            <div className="field"><label>المسؤول عن الجولة</label>
              <select required value={f.responsible} onChange={set('responsible')}><option value="">— اختار —</option>{staff.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></div>
          </div>
          <div className="muted" style={{ fontSize: 13, margin: '6px 0' }}>لازم تفحص كل بند: اضغط OK لو سليم أو «عطل» لو فيه مشكلة، والعطل هيفتحله شغلانة صيانة تصحيحية بالـ SLA بتاعه.</div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOkItems(o => { const n = { ...o }; CHECKS.forEach(c => { if (!faults[c]) n[c] = true }); return n })}>كل البنود اللي مش عطل سليمة ✓</button>
          {CHECKS.map(item => {
            const d = faults[item]
            return (
              <div key={item} style={{ borderTop: '1px solid rgba(var(--fg),.1)', padding: '8px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: d ? 800 : 500 }}>{item}</span>
                  <span style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className={'btn btn-sm ' + (okItems[item] && !d ? 'btn-primary' : 'btn-ghost')} onClick={() => { setOkItems(o => ({ ...o, [item]: true })); if (d) toggle(item) }}>{okItems[item] && !d ? 'OK ✓' : 'OK'}</button>
                    <button type="button" className={'btn btn-sm ' + (d ? 'btn-danger' : 'btn-ghost')} onClick={() => { if (!d) toggle(item); setOkItems(o => ({ ...o, [item]: false })) }}>{d ? 'عطل ✗' : 'عطل'}</button>
                  </span>
                </div>
                {d && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 8, marginTop: 8 }}>
                    <div className="field" style={{ marginBottom: 0 }}><label>الأولوية</label>
                      <select value={d.priority} onChange={e => upd(item, 'priority', e.target.value)}>
                        <option value="">— اختار —</option>
                        {Object.entries(PRIORITIES).map(([k, v]) => <option key={k} value={k}>{v.label} — {v.sla}</option>)}
                      </select></div>
                    <div className="field" style={{ marginBottom: 0 }}><label>الوصف</label>
                      <input value={d.description} onChange={e => upd(item, 'description', e.target.value)} /></div>
                    <div className="field" style={{ marginBottom: 0 }}><label>صورة (إجباري)</label>
                      <input type="file" accept="image/*" onChange={e => upd(item, 'photo', e.target.files?.[0] || null)} /></div>
                  </div>
                )}
              </div>
            )
          })}
          <div className="field" style={{ marginTop: 10 }}><label>تعليق عام</label><input value={f.comment} onChange={set('comment')} /></div>
          {err && <div style={{ color: 'var(--danger, #e5484d)', marginBottom: 8 }}>{err}</div>}
          <button className="btn btn-primary" disabled={busy}>{busy ? 'بيتحفظ...' : `حفظ الجولة (${Object.keys(faults).length} عطل)`}</button>
        </form>
      )}

      <div style={{ fontWeight: 800, margin: '4px 0 8px' }}>جولات النهارده ({today.length})</div>
      {today.length === 0 && <div className="card card-pad muted">لسه مفيش جولات النهارده</div>}
      {today.map(r => (
        <div key={r.id} className="card card-pad" style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div>مبنى {r.building} — {r.floor}{r.comment ? ` — ${r.comment}` : ''}</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <span className="badge done">سليم: {r.ok_count}</span>
            {r.fault_count > 0 && <span className="badge postponed">أعطال: {r.fault_count}</span>}
          </div>
        </div>
      ))}
    </div>
  )
}

// ───────── الحضور ─────────
function Attendance() {
  const { profile } = useAuth()
  const can = WORKERS.includes(profile?.role)
  const [date, setDate] = useState(cairoToday())
  const [staff, setStaff] = useState([])
  const [marks, setMarks] = useState({})
  async function load() {
    const { data } = await supabase.from('attendance').select('user_id, status').eq('att_date', date)
    setMarks(Object.fromEntries((data || []).map(r => [r.user_id, r.status])))
  }
  useEffect(() => { supabase.rpc('staff_list').then(({ data }) => setStaff(data || [])) }, [])
  useEffect(() => { load() }, [date])
  async function mark(uid, status) {
    const { error } = await supabase.rpc('att_set', { p_date: date, p_user: uid, p_status: status })
    if (error) { alert('خطأ: ' + error.message); return }
    setMarks(m => ({ ...m, [uid]: status }))
  }
  const count = s => staff.filter(x => marks[x.id] === s).length
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <input type="date" value={date} onChange={e => setDate(e.target.value)} style={{ width: 170 }} />
        <span className="badge done">حاضر: {count('present')}</span>
        <span className="badge postponed">غائب: {count('absent')}</span>
        <span className="badge pending">إجازة: {count('leave')}</span>
        <span className="muted" style={{ fontSize: 13 }}>لم يُسجَّل: {staff.length - count('present') - count('absent') - count('leave')}</span>
      </div>
      {staff.length === 0 && <div className="card card-pad muted">مفيش مهندسين أو فنيين — ضيفهم من شاشة الحسابات</div>}
      {staff.map(s => (
        <div key={s.id} className="card card-pad" style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ fontWeight: 700 }}>{s.full_name} <span className="muted" style={{ fontSize: 12 }}>{s.role === 'engineer' ? 'مهندس' : s.role === 'technician' ? 'فني' : 'مدير'}</span></div>
          <div style={{ display: 'flex', gap: 6 }}>
            {Object.entries(ATT).map(([k, v]) => (
              <button key={k} disabled={!can} className={'btn btn-sm ' + (marks[s.id] === k ? 'btn-primary' : 'btn-ghost')} onClick={() => mark(s.id, k)}>{v}</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// ───────── الدوران الأسبوعي ─────────
function Rotation() {
  const { profile } = useAuth()
  const can = WORKERS.includes(profile?.role)
  const [week, setWeek] = useState(weekStart(cairoToday()))
  const [staff, setStaff] = useState([])
  const [buildings, setBuildings] = useState([])
  const [map, setMap] = useState({})
  async function load() {
    const { data } = await supabase.from('rotation').select('user_id, building').eq('week_start', week)
    setMap(Object.fromEntries((data || []).map(r => [r.user_id, r.building])))
  }
  useEffect(() => {
    supabase.rpc('staff_list').then(({ data }) => setStaff(data || []))
    supabase.from('ppm_buildings').select('code').order('sort').then(({ data }) => setBuildings((data || []).map(b => b.code)))
  }, [])
  useEffect(() => { load() }, [week])
  async function setB(uid, b) {
    const { error } = await supabase.rpc('rotation_set', { p_week: week, p_user: uid, p_building: b })
    if (error) { alert('خطأ: ' + error.message); return }
    setMap(m => { const n = { ...m }; if (b) n[uid] = b; else delete n[uid]; return n })
  }
  async function auto() {
    if (!confirm('تدوير تلقائي: كل واحد هيتنقل للمبنى اللي بعد مبنى الأسبوع اللي فات. ده هيستبدل توزيع الأسبوع ده. تكمل؟')) return
    const { data, error } = await supabase.rpc('rotation_auto', { p_week: week })
    if (error) { alert('خطأ: ' + error.message); return }
    if (!data) alert('مفيش توزيع للأسبوع اللي فات يتدوّر منه')
    load()
  }
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <button className="btn btn-ghost btn-sm" onClick={() => setWeek(addDays(week, -7))}>‹</button>
        <b dir="ltr">أسبوع {week}</b>
        <button className="btn btn-ghost btn-sm" onClick={() => setWeek(addDays(week, 7))}>›</button>
        <button className="btn btn-ghost btn-sm" onClick={() => setWeek(weekStart(cairoToday()))}>الأسبوع ده</button>
        {can && <button className="btn btn-primary btn-sm" onClick={auto}>تدوير تلقائي من الأسبوع اللي فات</button>}
      </div>
      {staff.length === 0 && <div className="card card-pad muted">مفيش مهندسين أو فنيين — ضيفهم من شاشة الحسابات</div>}
      {staff.map(s => (
        <div key={s.id} className="card card-pad" style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ fontWeight: 700 }}>{s.full_name}</div>
          <select disabled={!can} value={map[s.id] || ''} onChange={e => setB(s.id, e.target.value)} style={{ width: 160 }}>
            <option value="">— مفيش —</option>
            {buildings.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
      ))}
    </div>
  )
}

export default function Monitoring({ embedded = false }) {
  const [tab, setTab] = useState('walk')
  const tabs = [['walk', 'المرور'], ['att', 'الحضور'], ['rot', 'الدوران الأسبوعي']]
  return (
    <div>
      {!embedded && <div className="page-header"><div><h1>المرور اليومي</h1><p>جولات الفحص والحضور والدوران على المباني</p></div></div>}
      <div className="tabs" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        {tabs.map(([k, l]) => <button key={k} type="button" className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="tab-enter" key={tab}>{tab === 'walk' ? <Walk /> : tab === 'att' ? <Attendance /> : <Rotation />}</div>
    </div>
  )
}
