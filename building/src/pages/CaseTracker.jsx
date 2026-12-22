import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { PHASES } from '../lib/phases'
import { WORKERS } from '../lib/roles'
import { FLOORS, uploadPhotos } from '../lib/bm'
import PhotoPicker, { PhotoStrip, AddPhotos } from '../components/PhotoPicker'
import { STATUS_LABEL, CLOSED, COST_CENTERS, SR_SOURCES, SR_CATEGORIES, PRIORITY_LABEL, NEXT_ACTIONS, AWAITING, KINDS } from '../lib/cases'

const EMPTY = { phase: '', building: '', floor: '', unit: '', description: '', owner: '', customer_name: '', customer_phone: '', cost_center: '', incident_date: '', source: '', category: '', priority: 'medium', next_action: '', awaiting: '', next_date: '', warranty_end: '' }
const daysSince = d => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86400000))
const badgeOf = s => (s === 'verified' || s === 'closed' ? 'done' : s === 'done' ? 'done' : s === 'in_progress' ? 'pending' : 'postponed')

function Sel({ label, value, onChange, options, required, labels }) {
  return (
    <div className="field"><label>{label}</label>
      <select required={required} value={value} onChange={onChange}>
        <option value="">— اختار —</option>
        {options.map(o => <option key={o} value={o}>{labels ? labels[o] : o}</option>)}
      </select></div>
  )
}

function CaseCard({ c, cfg, staff, canWork, isAdmin, onChanged }) {
  const [open, setOpen] = useState(false)
  const [hist, setHist] = useState(null)
  const [u, setU] = useState({ status: c.status, note: '', next_action: c.next_action || '', awaiting: c.awaiting || '', next_date: c.next_date || '', owner: c.owner || '' })
  const [busy, setBusy] = useState(false)
  const owner = staff.find(s => s.id === c.owner)?.full_name
  const closed = CLOSED.includes(c.status)
  const stale = !closed && daysSince(c.last_movement_at)

  async function save(e) {
    e.preventDefault(); setBusy(true)
    const { error } = await supabase.rpc('fm_case_update', {
      p_id: c.id, p_status: u.status, p_note: u.note, p_next_action: u.next_action || null,
      p_awaiting: u.awaiting || null, p_next_date: u.next_date || null, p_owner: u.owner || null,
    })
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    setOpen(false); setHist(null); onChanged()
  }
  async function loadHist() {
    if (hist) { setHist(null); return }
    const { data } = await supabase.from('fm_case_events').select('*').eq('case_id', c.id).order('created_at', { ascending: false })
    setHist(data || [])
  }
  async function remove() {
    if (!confirm('تمسح الحالة دي؟')) return
    const { error } = await supabase.from('fm_cases').delete().eq('id', c.id)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }
  const s = k => e => setU(x => ({ ...x, [k]: e.target.value }))
  const where = [c.phase, c.building && `مبنى ${c.building}`, c.floor && `دور ${c.floor}`, c.unit && `وحدة ${c.unit}`].filter(Boolean).join(' — ')

  return (
    <div className="card card-pad" style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800 }}>{KINDS[c.kind].prefix}-{c.case_no}{c.category ? ` — ${c.category}` : ''}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {c.priority && c.kind === 'sr' && <span className="badge pending">{PRIORITY_LABEL[c.priority]}</span>}
          {stale > 0 && <span className="badge postponed">{`من ${stale} يوم من غير حركة`}</span>}
          <span className={'badge ' + badgeOf(c.status)}>{STATUS_LABEL[c.status]}</span>
        </div>
      </div>
      <div style={{ marginTop: 4 }}>{c.description}</div>
      <PhotoStrip urls={c.photos} />
      {c.warranty_end && (() => { const d = Math.ceil((new Date(c.warranty_end + 'T00:00:00') - new Date(new Date().toDateString())) / 864e5); return (
        <div style={{ marginTop: 4, fontSize: 13 }}><span className={'badge ' + (d < 0 ? 'postponed' : d <= 30 ? 'postponed' : 'done')}>{d < 0 ? `الضمان انتهى من ${-d} يوم` : d === 0 ? 'الضمان بينتهي النهارده' : `الضمان باقي له ${d} يوم`}</span><span className="muted">{` — ينتهي في ${c.warranty_end}`}</span></div>) })()}
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        {where}{` — المسؤول: ${owner || 'غير محدد'}`}{c.customer_name ? ` — العميل: ${c.customer_name}${c.customer_phone ? ' ' + c.customer_phone : ''}` : ''}{c.source ? ` — المصدر: ${c.source}` : ''}{c.cost_center ? ` — ${c.cost_center}` : ''}
        {c.incident_date ? ` — تاريخ الحادثة: ${c.incident_date}` : ''}
      </div>
      {(c.next_action || c.awaiting || c.next_date) && !closed && (
        <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
          {c.next_action ? `الإجراء الجاي: ${c.next_action}` : ''}{c.awaiting ? ` — مستني: ${c.awaiting}` : ''}{c.next_date ? ` — بتاريخ: ${c.next_date}` : ''}
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        {canWork && (c.photos || []).length < 6 && <AddPhotos rpc="fm_case_add_photos" id={c.id} onDone={onChanged} max={6 - (c.photos || []).length} />}
        {canWork && <button className="btn btn-primary btn-sm" onClick={() => setOpen(!open)}>{open ? 'إلغاء' : 'تحديث الحالة'}</button>}
        <button className="btn btn-ghost btn-sm" onClick={loadHist}>{hist ? 'إخفاء السجل' : 'السجل'}</button>
        {isAdmin && <button className="btn btn-ghost btn-sm" onClick={remove}>حذف</button>}
      </div>
      {open && (
        <form onSubmit={save} style={{ marginTop: 10, borderTop: '1px solid rgba(var(--fg),.12)', paddingTop: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 10 }}>
            <Sel label="الحالة" required value={u.status} onChange={s('status')} options={cfg.statuses} labels={STATUS_LABEL} />
            <Sel label="الإجراء الجاي" value={u.next_action} onChange={s('next_action')} options={NEXT_ACTIONS} />
            <Sel label="مستني إيه؟" value={u.awaiting} onChange={s('awaiting')} options={AWAITING} />
            <div className="field"><label>تاريخ الإجراء الجاي</label><input type="date" value={u.next_date} onChange={s('next_date')} /></div>
            <div className="field"><label>المسؤول</label>
              <select value={u.owner} onChange={s('owner')}><option value="">— من غير تغيير —</option>{staff.map(x => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select></div>
          </div>
          <div className="field"><label>اللي حصل (ملاحظة)</label><input value={u.note} onChange={s('note')} /></div>
          <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'بيتحفظ...' : 'حفظ'}</button>
        </form>
      )}
      {hist && (
        <div style={{ marginTop: 10 }}>
          {hist.length === 0 && <div className="muted" style={{ fontSize: 13 }}>مفيش حركات لسه</div>}
          {hist.map(h => (
            <div key={h.id} style={{ fontSize: 13, marginBottom: 4 }}>
              <span className="muted" dir="ltr">{String(h.created_at).slice(0, 16).replace('T', ' ')}</span> — <b>{STATUS_LABEL[h.status]}</b>
              {h.note ? ` — ${h.note}` : ''}{h.next_action ? ` — الإجراء الجاي: ${h.next_action}` : ''}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// شاشة حالات عامة: kinds = أنواع الحالات اللي بتتعرض (مثلا PQA و DLP مع بعض)
export default function CaseTracker({ kinds, title, subtitle }) {
  const { role, user } = useAuth()
  const canWork = WORKERS.includes(role)
  const [kind, setKind] = useState(kinds[0])
  const cfg = KINDS[kind]
  const [rows, setRows] = useState([])
  const [staff, setStaff] = useState([])
  const [buildings, setBuildings] = useState([])
  const [form, setForm] = useState(null)
  const [fs, setFs] = useState('active')
  const [fPhase, setFPhase] = useState('')
  const [fOwner, setFOwner] = useState('')
  const [fCc, setFCc] = useState('')
  const [q, setQ] = useState('')
  const [photos, setPhotos] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function load() {
    const { data } = await supabase.from('fm_cases').select('*').in('kind', kinds).order('created_at', { ascending: false }).limit(500)
    setRows(data || [])
  }
  useEffect(() => {
    load()
    supabase.rpc('staff_list').then(({ data }) => setStaff(data || []))
    supabase.from('ppm_buildings').select('code').order('sort').then(({ data }) => setBuildings((data || []).map(b => b.code)))
  }, [])

  const mine = rows.filter(r => r.kind === kind)
  const shown = useMemo(() => mine.filter(r =>
    (fs === 'all' ? true : fs === 'closed' ? CLOSED.includes(r.status) : fs === 'verify' ? r.status === 'done'
      : fs === 'review' ? (!CLOSED.includes(r.status) && (!r.reviewed_at || Date.now() - new Date(r.reviewed_at).getTime() > 7 * 864e5))
      : fs === 'overdue' ? (!CLOSED.includes(r.status) && r.next_date && r.next_date < new Date().toISOString().slice(0, 10))
      : !CLOSED.includes(r.status)) &&
    (!fPhase || r.phase === fPhase) && (!fOwner || r.owner === fOwner) && (!fCc || r.cost_center === fCc) &&
    (!q || [r.description, r.building, r.unit, r.category].some(x => (x || '').includes(q)) || `${KINDS[r.kind].prefix}-${r.case_no}`.includes(q))
  ), [mine, fs, q, fPhase, fOwner, fCc])
  const open = mine.filter(r => !CLOSED.includes(r.status)).length
  const toVerify = mine.filter(r => r.status === 'done').length

  const s = k => e => setForm(f => ({ ...f, [k]: e.target.value }))
  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    const body = {
      kind, description: form.description.trim(), phase: form.phase || null, building: form.building || null, floor: form.floor || null,
      unit: form.unit.trim() || null, owner: form.owner || null, customer_name: form.customer_name.trim() || null, customer_phone: form.customer_phone.trim() || null, created_by: user?.id,
      cost_center: form.cost_center || null, incident_date: form.incident_date || null,
      source: form.source || null, category: form.category || null, priority: cfg.fields.includes('priority') ? form.priority : null,
      next_action: form.next_action || null, awaiting: form.awaiting || null, next_date: form.next_date || null,
      ...(cfg.fields.includes('warranty') && form.warranty_end ? { warranty_end: form.warranty_end } : {}),
    }
    const dup = body.unit && mine.find(r => !CLOSED.includes(r.status) && (r.unit || '').toLowerCase() === body.unit.toLowerCase() && (r.building || '') === (body.building || ''))
    if (dup && !window.confirm(`فيه حالة مفتوحة على نفس الوحدة (${KINDS[kind].prefix}-${dup.case_no}). تضيف حالة تانية برضه؟`)) { setBusy(false); return }
    if (photos.length) {
      try { body.photos = await uploadPhotos(photos, 'case') } catch (e2) { setBusy(false); setErr('خطأ في رفع الصور: ' + (e2.message || e2)); return }
    }
    const { error } = await supabase.from('fm_cases').insert(body)
    setBusy(false)
    if (error) { setErr('خطأ: ' + error.message + (/photos/.test(error.message) ? ' — اتأكد إنك شغلت 30-multi-photos.sql' : /warranty/.test(error.message) ? ' — اتأكد إنك شغلت 31-fix-notes.sql' : '')); return }
    setForm(null); setPhotos([]); load()
  }

  return (
    <div>
      <div className="page-header"><div><h1>{title}</h1><p>{subtitle}</p></div></div>
      {kinds.length > 1 && (
        <div className="tabs" style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          {kinds.map(k => <button key={k} type="button" className={kind === k ? 'active' : ''} onClick={() => { setKind(k); setForm(null) }}>{KINDS[k].label}</button>)}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <span className="badge pending">{`شغالة: ${open}`}</span>
        {cfg.statuses.includes('verified') && <span className="badge done">{`محتاجة تحقق: ${toVerify}`}</span>}
        <span className="badge done">{`خلصانة: ${mine.length - open}`}</span>
      </div>

      {canWork && !form && <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={() => setForm({ ...EMPTY, owner: cfg.fields.includes('owner') ? user?.id || '' : '' })}>{`+ ${cfg.label} جديد`}</button>}
      {form && (
        <form className="card card-pad" onSubmit={submit} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>{`${cfg.label} جديد`}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            <Sel label="المرحلة" value={form.phase} onChange={s('phase')} options={PHASES} />
            <Sel label="رقم العمارة / المبنى" required value={form.building} onChange={s('building')} options={buildings} />
            <Sel label="الطابق" value={form.floor} onChange={s('floor')} options={FLOORS} />
            <div className="field"><label>رقم الوحدة</label><input required={cfg.unit} value={form.unit} onChange={s('unit')} placeholder="مثال: E1-K1-4-3" /></div>
            {cfg.fields.includes('source') && <Sel label="المصدر" required value={form.source} onChange={s('source')} options={SR_SOURCES} />}
            {cfg.fields.includes('category') && <Sel label="التصنيف" required value={form.category} onChange={s('category')} options={SR_CATEGORIES} />}
            {cfg.fields.includes('priority') && <Sel label="الأولوية" required value={form.priority} onChange={s('priority')} options={Object.keys(PRIORITY_LABEL)} labels={PRIORITY_LABEL} />}
            {cfg.fields.includes('cost_center') && <Sel label="مركز التكلفة" required value={form.cost_center} onChange={s('cost_center')} options={COST_CENTERS} />}
            {cfg.fields.includes('incident_date') && <div className="field"><label>تاريخ الحادثة</label><input type="date" required value={form.incident_date} onChange={s('incident_date')} /></div>}
            {cfg.fields.includes('owner') && (
              <div className="field"><label>المسؤول (Case Owner)</label>
                <select required={kind !== 'sr'} value={form.owner} onChange={s('owner')}><option value="">— اختار —</option>{staff.map(x => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select></div>
            )}
            {cfg.fields.includes('customer') && <div className="field"><label>اسم العميل</label><input value={form.customer_name} onChange={s('customer_name')} /></div>}
            {cfg.fields.includes('customer') && <div className="field"><label>تليفون العميل</label><input type="tel" dir="ltr" value={form.customer_phone} onChange={s('customer_phone')} /></div>}
            {cfg.fields.includes('warranty') && <div className="field"><label>{kind === 'dlp' ? 'تاريخ انتهاء الضمان (DLP)' : 'تاريخ انتهاء الضمان'}</label><input type="date" required={kind === 'dlp'} value={form.warranty_end} onChange={s('warranty_end')} /></div>}
            {cfg.fields.includes('chase') && <Sel label="الإجراء الجاي" required={kind !== 'sr'} value={form.next_action} onChange={s('next_action')} options={NEXT_ACTIONS} />}
            {cfg.fields.includes('chase') && <Sel label="مستني إيه؟" value={form.awaiting} onChange={s('awaiting')} options={AWAITING} />}
            {cfg.fields.includes('chase') && <div className="field"><label>تاريخ الإجراء الجاي</label><input type="date" value={form.next_date} onChange={s('next_date')} /></div>}
          </div>
          <div className="field"><label>{cfg.descLabel}</label><textarea rows={2} required value={form.description} onChange={s('description')} /></div>
          <PhotoPicker files={photos} onChange={setPhotos} label="صور (اختياري)" />
          {err && <div style={{ color: 'var(--danger, #e5484d)', marginBottom: 8 }}>{err}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-primary" disabled={busy}>{busy ? 'بيتحفظ...' : 'حفظ'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>إلغاء</button>
          </div>
        </form>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <select value={fs} onChange={e => setFs(e.target.value)} style={{ width: 150 }}>
          <option value="active">الشغالة</option>
          <option value="review">محتاجة مراجعة</option>
          <option value="overdue">ميعادها عدّى</option>
          {cfg.statuses.includes('verified') && <option value="verify">محتاجة تحقق</option>}
          <option value="closed">الخلصانة</option><option value="all">الكل</option>
        </select>
        <select value={fPhase} onChange={e => setFPhase(e.target.value)} style={{ width: 130 }}><option value="">كل المراحل</option>{[...new Set(mine.map(r => r.phase).filter(Boolean))].map(x => <option key={x}>{x}</option>)}</select>
        <select value={fOwner} onChange={e => setFOwner(e.target.value)} style={{ width: 140 }}><option value="">كل المسؤولين</option>{staff.map(x => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select>
        {cfg.fields.includes('cost_center') && <select value={fCc} onChange={e => setFCc(e.target.value)} style={{ width: 150 }}><option value="">كل مراكز التكلفة</option>{COST_CENTERS.map(c => <option key={c}>{c}</option>)}</select>}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="بحث: وصف / مبنى / وحدة / رقم" style={{ maxWidth: 240 }} />
      </div>
      {shown.length === 0 && <div className="card card-pad muted">مفيش حالات</div>}
      {shown.map(c => <CaseCard key={c.id} c={c} cfg={KINDS[c.kind]} staff={staff} canWork={canWork} isAdmin={role === 'admin'} onChanged={load} />)}
    </div>
  )
}
